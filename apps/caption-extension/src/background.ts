import type { CaptionPlatform } from "./deduplicator";
import {
  DEFAULT_BRIDGE_ORIGIN,
  STORAGE_KEYS,
  generateNonce,
  isMeetingOrigin,
  isValidTranscriptChunk,
  normalizeBridgeOrigin,
  normalizeNonce,
  timingSafeEqualString,
} from "./messages";
import type {
  ActiveMeetingInfo,
  ExtensionState,
  HandshakeVerifyResult,
  PairedTabInfo,
  RuntimeActionResult,
  RuntimeMessage,
} from "./messages";

interface LocalConfig {
  pairingNonce: string;
  bridgeOrigin: string;
  paused: boolean;
}

interface SessionState {
  meetings: Record<string, ActiveMeetingInfo>;
  pairedTab: PairedTabInfo | null;
  chunksForwarded: number;
  lastChunkAtMs: number | null;
}

async function readLocalConfig(): Promise<LocalConfig> {
  const raw = await chrome.storage.local.get({
    [STORAGE_KEYS.pairingNonce]: "",
    [STORAGE_KEYS.bridgeOrigin]: DEFAULT_BRIDGE_ORIGIN,
    [STORAGE_KEYS.paused]: false,
  });
  const storedNonce =
    typeof raw[STORAGE_KEYS.pairingNonce] === "string"
      ? (normalizeNonce(raw[STORAGE_KEYS.pairingNonce]) ?? "")
      : "";
  const storedOrigin =
    typeof raw[STORAGE_KEYS.bridgeOrigin] === "string"
      ? (normalizeBridgeOrigin(raw[STORAGE_KEYS.bridgeOrigin]) ?? DEFAULT_BRIDGE_ORIGIN)
      : DEFAULT_BRIDGE_ORIGIN;

  return {
    pairingNonce: storedNonce,
    bridgeOrigin: storedOrigin,
    paused: Boolean(raw[STORAGE_KEYS.paused]),
  };
}

async function ensureInitialized(): Promise<LocalConfig> {
  const config = await readLocalConfig();
  if (!config.pairingNonce) {
    const pairingNonce = generateNonce();
    await chrome.storage.local.set({
      [STORAGE_KEYS.pairingNonce]: pairingNonce,
      [STORAGE_KEYS.bridgeOrigin]: config.bridgeOrigin,
      [STORAGE_KEYS.paused]: config.paused,
    });
    return { ...config, pairingNonce };
  }
  return config;
}

async function readSessionState(): Promise<SessionState> {
  const raw = await chrome.storage.session.get({
    [STORAGE_KEYS.meetings]: {},
    [STORAGE_KEYS.pairedTab]: null,
    [STORAGE_KEYS.chunksForwarded]: 0,
    [STORAGE_KEYS.lastChunkAtMs]: null,
  });
  const meetingsRaw = raw[STORAGE_KEYS.meetings];
  const meetings: Record<string, ActiveMeetingInfo> =
    meetingsRaw && typeof meetingsRaw === "object"
      ? (meetingsRaw as Record<string, ActiveMeetingInfo>)
      : {};
  const pairedRaw = raw[STORAGE_KEYS.pairedTab];
  const pairedTab: PairedTabInfo | null =
    pairedRaw && typeof pairedRaw === "object" ? (pairedRaw as PairedTabInfo) : null;
  const chunksForwarded =
    typeof raw[STORAGE_KEYS.chunksForwarded] === "number" ? raw[STORAGE_KEYS.chunksForwarded] : 0;
  const lastChunkAtMs =
    typeof raw[STORAGE_KEYS.lastChunkAtMs] === "number" ? raw[STORAGE_KEYS.lastChunkAtMs] : null;

  return { meetings, pairedTab, chunksForwarded, lastChunkAtMs };
}

function selectPrimaryMeeting(
  meetings: Record<string, ActiveMeetingInfo>,
): ActiveMeetingInfo | null {
  const list = Object.values(meetings);
  if (list.length === 0) {
    return null;
  }
  // Prefer a meeting tab where live captions are actively visible, then most recently updated.
  list.sort((a, b) => {
    if (a.captionRegionFound !== b.captionRegionFound) {
      return a.captionRegionFound ? -1 : 1;
    }
    return b.updatedAtMs - a.updatedAtMs;
  });
  return list[0] ?? null;
}

async function buildExtensionState(): Promise<ExtensionState> {
  const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
  const primary = selectPrimaryMeeting(session.meetings);
  return {
    pairingNonce: config.pairingNonce,
    bridgeOrigin: config.bridgeOrigin,
    paused: config.paused,
    connected: session.pairedTab !== null,
    pairedOrigin: session.pairedTab?.origin ?? null,
    activePlatform: primary?.platform ?? null,
    captionRegionFound: primary?.captionRegionFound ?? false,
    chunksForwarded: session.chunksForwarded,
    lastChunkAtMs: session.lastChunkAtMs,
  };
}

async function updateBadge(state: ExtensionState): Promise<void> {
  try {
    if (state.paused) {
      await chrome.action.setBadgeText({ text: "OFF" });
      await chrome.action.setBadgeBackgroundColor({ color: "#64748b" });
    } else if (state.connected && state.captionRegionFound) {
      await chrome.action.setBadgeText({ text: "LIVE" });
      await chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
    } else if (state.connected) {
      await chrome.action.setBadgeText({ text: "ON" });
      await chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
  } catch {
    // Ignore transient action API errors when popup/browser shuts down.
  }
}

async function sendToPairedTab(
  pairedTab: PairedTabInfo,
  message: RuntimeMessage,
): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(pairedTab.tabId, message);
    return true;
  } catch {
    // Paired tab navigated away or closed; clear stale pairing record.
    await chrome.storage.session.set({ [STORAGE_KEYS.pairedTab]: null });
    return false;
  }
}

async function pushStatusToPairedTab(
  config: LocalConfig,
  session: SessionState,
  connectedOverride?: boolean,
): Promise<void> {
  if (!session.pairedTab || !config.pairingNonce) {
    return;
  }
  const primary = selectPrimaryMeeting(session.meetings);
  await sendToPairedTab(session.pairedTab, {
    type: "VC_DELIVER_STATUS",
    nonce: config.pairingNonce,
    origin: session.pairedTab.origin,
    connected: connectedOverride ?? true,
    paused: config.paused,
    platform: primary?.platform ?? null,
    captionRegionFound: primary?.captionRegionFound ?? false,
    tsMs: Date.now(),
  });
}

function getSenderOrigin(sender: chrome.runtime.MessageSender): string | null {
  const urlStr = sender.origin ?? sender.url ?? sender.tab?.url;
  if (!urlStr) {
    return null;
  }
  try {
    return new URL(urlStr).origin;
  } catch {
    return null;
  }
}

function isAllowedBridgeSenderOrigin(senderOrigin: string, configuredOrigin: string): boolean {
  const normalizedSender = normalizeBridgeOrigin(senderOrigin);
  if (!normalizedSender) {
    return false;
  }
  if (normalizedSender === configuredOrigin) {
    return true;
  }
  // Allow loopback dev origins during initial local pairing.
  const parsed = new URL(normalizedSender);
  return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
}

function isPopupSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id || sender.tab) {
    return false;
  }
  if (sender.url) {
    return sender.url.startsWith(chrome.runtime.getURL(""));
  }
  return true;
}

async function handleMeetingStatus(
  sender: chrome.runtime.MessageSender,
  platform: CaptionPlatform,
  active: boolean,
  captionRegionFound: boolean,
  tsMs: number,
): Promise<{ ok: boolean }> {
  const tabId = sender.tab?.id;
  const senderOrigin = getSenderOrigin(sender);
  if (tabId === undefined || !senderOrigin || !isMeetingOrigin(senderOrigin)) {
    return { ok: false };
  }

  const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
  const key = String(tabId);
  const meetings = { ...session.meetings };

  if (active) {
    meetings[key] = {
      tabId,
      platform,
      captionRegionFound,
      updatedAtMs: tsMs,
    };
  } else {
    delete meetings[key];
  }

  const nextSession: SessionState = { ...session, meetings };
  await chrome.storage.session.set({ [STORAGE_KEYS.meetings]: meetings });

  await pushStatusToPairedTab(config, nextSession);
  await updateBadge(await buildExtensionState());
  return { ok: true };
}

async function handleCaptionChunk(
  sender: chrome.runtime.MessageSender,
  rawChunk: unknown,
): Promise<{ ok: boolean }> {
  const senderOrigin = getSenderOrigin(sender);
  if (sender.tab?.id === undefined || !senderOrigin || !isMeetingOrigin(senderOrigin)) {
    return { ok: false };
  }
  if (!isValidTranscriptChunk(rawChunk) || !rawChunk.text.trim()) {
    return { ok: false };
  }

  const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
  if (config.paused || !config.pairingNonce || !session.pairedTab) {
    return { ok: false };
  }
  if (!isAllowedBridgeSenderOrigin(session.pairedTab.origin, config.bridgeOrigin)) {
    return { ok: false };
  }

  const delivered = await sendToPairedTab(session.pairedTab, {
    type: "VC_DELIVER_CHUNK",
    nonce: config.pairingNonce,
    origin: session.pairedTab.origin,
    chunk: rawChunk,
  });

  if (!delivered) {
    await updateBadge(await buildExtensionState());
    return { ok: false };
  }

  const nextCount = session.chunksForwarded + 1;
  const nowMs = Date.now();
  await chrome.storage.session.set({
    [STORAGE_KEYS.chunksForwarded]: nextCount,
    [STORAGE_KEYS.lastChunkAtMs]: nowMs,
  });
  return { ok: true };
}

async function handleVerifyNonce(
  sender: chrome.runtime.MessageSender,
  origin: string,
  nonce: string,
): Promise<HandshakeVerifyResult> {
  const tabId = sender.tab?.id;
  const senderOrigin = getSenderOrigin(sender);
  const config = await readLocalConfig();
  const normalizedOrigin = normalizeBridgeOrigin(origin);
  const normalizedNonce = normalizeNonce(nonce);

  if (
    tabId === undefined ||
    !senderOrigin ||
    !normalizedOrigin ||
    senderOrigin !== normalizedOrigin ||
    !isAllowedBridgeSenderOrigin(normalizedOrigin, config.bridgeOrigin)
  ) {
    return {
      ok: false,
      platform: null,
      paused: config.paused,
      error: "Origin not authorized in extension settings.",
    };
  }

  if (!config.pairingNonce || !normalizedNonce) {
    return {
      ok: false,
      platform: null,
      paused: config.paused,
      error: "Invalid 6-character pairing code.",
    };
  }

  if (!timingSafeEqualString(config.pairingNonce, normalizedNonce)) {
    return {
      ok: false,
      platform: null,
      paused: config.paused,
      error: "Pairing code does not match the extension popup.",
    };
  }

  const session = await readSessionState();
  const pairedTab: PairedTabInfo = {
    tabId,
    origin: normalizedOrigin,
    pairedAtMs: Date.now(),
  };

  await chrome.storage.session.set({ [STORAGE_KEYS.pairedTab]: pairedTab });
  const primary = selectPrimaryMeeting(session.meetings);
  await updateBadge(await buildExtensionState());

  return {
    ok: true,
    platform: primary?.platform ?? null,
    paused: config.paused,
  };
}

async function handleMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  switch (message.type) {
    case "MEETING_STATUS":
      return handleMeetingStatus(
        sender,
        message.platform,
        message.active,
        message.captionRegionFound,
        message.tsMs,
      );

    case "CAPTION_CHUNK":
      return handleCaptionChunk(sender, message.chunk);

    case "VC_TAB_HELLO": {
      const senderOrigin = getSenderOrigin(sender);
      const config = await readLocalConfig();
      if (!senderOrigin || !isAllowedBridgeSenderOrigin(senderOrigin, config.bridgeOrigin)) {
        return { ok: false };
      }
      return { ok: true };
    }

    case "VC_VERIFY_NONCE":
      return handleVerifyNonce(sender, message.origin, message.nonce);

    case "POPUP_GET_STATE":
      if (!isPopupSender(sender)) {
        return { ok: false, error: "Unauthorized sender." } satisfies RuntimeActionResult;
      }
      await ensureInitialized();
      return buildExtensionState();

    case "POPUP_SET_NONCE": {
      if (!isPopupSender(sender)) {
        return { ok: false, error: "Unauthorized sender." } satisfies RuntimeActionResult;
      }
      const normalized = normalizeNonce(message.nonce);
      if (!normalized) {
        return {
          ok: false,
          error: "Pairing code must be 6 letters or numbers.",
        } satisfies RuntimeActionResult;
      }
      const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
      // Rotating the nonce invalidates any prior paired tab until it re-handshakes.
      if (session.pairedTab && session.pairedTab.origin && config.pairingNonce !== normalized) {
        await pushStatusToPairedTab(config, session, false);
        await chrome.storage.session.set({ [STORAGE_KEYS.pairedTab]: null });
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.pairingNonce]: normalized });
      const state = await buildExtensionState();
      await updateBadge(state);
      return { ok: true, state } satisfies RuntimeActionResult;
    }

    case "POPUP_CLEAR_PAIRING": {
      if (!isPopupSender(sender)) {
        return { ok: false, error: "Unauthorized sender." } satisfies RuntimeActionResult;
      }
      const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
      await pushStatusToPairedTab(config, session, false);
      await chrome.storage.session.set({ [STORAGE_KEYS.pairedTab]: null });
      const state = await buildExtensionState();
      await updateBadge(state);
      return { ok: true, state } satisfies RuntimeActionResult;
    }

    case "POPUP_SET_PAUSED": {
      if (!isPopupSender(sender)) {
        return { ok: false, error: "Unauthorized sender." } satisfies RuntimeActionResult;
      }
      const paused = Boolean(message.paused);
      await chrome.storage.local.set({ [STORAGE_KEYS.paused]: paused });
      const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
      await pushStatusToPairedTab(config, session);
      const state = await buildExtensionState();
      await updateBadge(state);
      return { ok: true, state } satisfies RuntimeActionResult;
    }

    case "POPUP_SET_BRIDGE_ORIGIN": {
      if (!isPopupSender(sender)) {
        return { ok: false, error: "Unauthorized sender." } satisfies RuntimeActionResult;
      }
      const normalized = normalizeBridgeOrigin(message.origin);
      if (!normalized) {
        return {
          ok: false,
          error: "Enter a valid HTTPS origin (or http://localhost / http://127.0.0.1).",
        } satisfies RuntimeActionResult;
      }
      const [config, session] = await Promise.all([readLocalConfig(), readSessionState()]);
      if (session.pairedTab && session.pairedTab.origin !== normalized) {
        await pushStatusToPairedTab(config, session, false);
        await chrome.storage.session.set({ [STORAGE_KEYS.pairedTab]: null });
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.bridgeOrigin]: normalized });
      const state = await buildExtensionState();
      await updateBadge(state);
      return { ok: true, state } satisfies RuntimeActionResult;
    }

    case "VC_DELIVER_CHUNK":
    case "VC_DELIVER_STATUS":
      return { ok: false };
  }
}

// Register all listeners synchronously at module top level for MV3 service worker replay.
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    await ensureInitialized();
  }
  await updateBadge(await buildExtensionState());
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const session = await readSessionState();
  let changed = false;
  const meetings = { ...session.meetings };
  const key = String(tabId);
  if (meetings[key]) {
    delete meetings[key];
    changed = true;
  }
  let pairedTab = session.pairedTab;
  if (pairedTab && pairedTab.tabId === tabId) {
    pairedTab = null;
    changed = true;
  }
  if (changed) {
    await chrome.storage.session.set({
      [STORAGE_KEYS.meetings]: meetings,
      [STORAGE_KEYS.pairedTab]: pairedTab,
    });
    const config = await readLocalConfig();
    if (pairedTab) {
      await pushStatusToPairedTab(config, { ...session, meetings, pairedTab });
    }
    await updateBadge(await buildExtensionState());
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!message || typeof message !== "object" || typeof (message as { type?: unknown }).type !== "string") {
    return false;
  }
  (async () => {
    try {
      const response = await handleMessage(message as RuntimeMessage, sender);
      sendResponse(response);
    } catch (err) {
      console.error("[VeloCanvas Captions] Worker error:", err);
      sendResponse({ ok: false, error: "Internal extension error." });
    }
  })();
  return true;
});
