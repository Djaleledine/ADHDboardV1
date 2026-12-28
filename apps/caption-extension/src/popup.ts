import {
  DYNAMIC_BRIDGE_SCRIPT_ID,
  generateNonce,
  normalizeBridgeOrigin,
  normalizeNonce,
  originToMatchPattern,
} from "./messages";
import type { ExtensionState, RuntimeActionResult, RuntimeMessage } from "./messages";

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required popup element: #${id}`);
  }
  return el as T;
}

const connectionPill = getEl<HTMLSpanElement>("connection-pill");
const platformBadge = getEl<HTMLSpanElement>("platform-badge");
const captionsState = getEl<HTMLSpanElement>("captions-state");
const chunksCount = getEl<HTMLSpanElement>("chunks-count");
const lastChunkTime = getEl<HTMLSpanElement>("last-chunk-time");
const nonceInput = getEl<HTMLInputElement>("nonce-input");
const saveNonceBtn = getEl<HTMLButtonElement>("save-nonce-btn");
const generateNonceBtn = getEl<HTMLButtonElement>("generate-nonce-btn");
const copyNonceBtn = getEl<HTMLButtonElement>("copy-nonce-btn");
const unpairBtn = getEl<HTMLButtonElement>("unpair-btn");
const originInput = getEl<HTMLInputElement>("origin-input");
const saveOriginBtn = getEl<HTMLButtonElement>("save-origin-btn");
const pauseToggleBtn = getEl<HTMLButtonElement>("pause-toggle-btn");
const statusMessage = getEl<HTMLDivElement>("status-message");

let currentPaused = false;

function setFeedback(text: string, tone: "neutral" | "success" | "error" = "neutral"): void {
  statusMessage.textContent = text;
  statusMessage.dataset.tone = tone;
}

function formatTimestamp(tsMs: number | null): string {
  if (!tsMs) {
    return "—";
  }
  try {
    return new Date(tsMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "—";
  }
}

function renderState(state: ExtensionState): void {
  currentPaused = state.paused;

  if (state.paused) {
    connectionPill.textContent = "Paused";
    connectionPill.className = "pill pill-paused";
  } else if (state.connected) {
    connectionPill.textContent = "Connected";
    connectionPill.className = "pill pill-connected";
  } else {
    connectionPill.textContent = "Not paired";
    connectionPill.className = "pill pill-idle";
  }

  if (state.activePlatform === "meet") {
    platformBadge.textContent = "Google Meet";
    platformBadge.className = "badge badge-meet";
  } else if (state.activePlatform === "teams") {
    platformBadge.textContent = "Microsoft Teams";
    platformBadge.className = "badge badge-teams";
  } else {
    platformBadge.textContent = "No active call";
    platformBadge.className = "badge badge-muted";
  }

  if (state.paused) {
    captionsState.textContent = "Capture paused";
  } else if (state.activePlatform && state.captionRegionFound) {
    captionsState.textContent = "Captions active";
  } else if (state.activePlatform) {
    captionsState.textContent = "Turn on captions in call";
  } else {
    captionsState.textContent = "Waiting for captions";
  }

  chunksCount.textContent = String(state.chunksForwarded);
  lastChunkTime.textContent = formatTimestamp(state.lastChunkAtMs);

  if (document.activeElement !== nonceInput) {
    nonceInput.value = state.pairingNonce;
  }
  if (document.activeElement !== originInput) {
    originInput.value = state.bridgeOrigin;
  }

  pauseToggleBtn.setAttribute("aria-pressed", state.paused ? "true" : "false");
  pauseToggleBtn.textContent = state.paused ? "Resume capture" : "Pause capture";
  unpairBtn.disabled = !state.connected;
}

async function sendRuntime<TResponse>(message: RuntimeMessage): Promise<TResponse> {
  return (await chrome.runtime.sendMessage(message)) as TResponse;
}

async function refreshState(): Promise<void> {
  try {
    const state = await sendRuntime<ExtensionState>({ type: "POPUP_GET_STATE" });
    renderState(state);
  } catch {
    setFeedback("Could not reach extension service worker.", "error");
  }
}

async function saveNonceValue(raw: string, successLabel: string): Promise<void> {
  const normalized = normalizeNonce(raw);
  if (!normalized) {
    setFeedback("Enter exactly 6 letters or numbers.", "error");
    return;
  }
  const result = await sendRuntime<RuntimeActionResult>({
    type: "POPUP_SET_NONCE",
    nonce: normalized,
  });
  if (!result.ok || !result.state) {
    setFeedback(result.error ?? "Failed to save pairing code.", "error");
    return;
  }
  nonceInput.value = result.state.pairingNonce;
  renderState(result.state);
  setFeedback(successLabel, "success");
}

function isPreauthorizedLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

async function registerCustomBridgeScript(pattern: string): Promise<void> {
  if (!chrome.scripting) {
    return;
  }
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({
      ids: [DYNAMIC_BRIDGE_SCRIPT_ID],
    });
    if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({
        ids: [DYNAMIC_BRIDGE_SCRIPT_ID],
      });
    }
    await chrome.scripting.registerContentScripts([
      {
        id: DYNAMIC_BRIDGE_SCRIPT_ID,
        matches: [pattern],
        js: ["dist/content-velocanvas.js"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      },
    ]);
  } catch (err) {
    console.warn("[VeloCanvas Captions] Could not register bridge script:", err);
  }
}

nonceInput.addEventListener("input", () => {
  const cleaned = nonceInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  nonceInput.value = cleaned;
});

saveNonceBtn.addEventListener("click", () => {
  void saveNonceValue(nonceInput.value, "Pairing code updated. Enter it in VeloCanvas.");
});

generateNonceBtn.addEventListener("click", () => {
  const nextNonce = generateNonce();
  nonceInput.value = nextNonce;
  void saveNonceValue(nextNonce, "Generated new pairing code.");
});

copyNonceBtn.addEventListener("click", () => {
  void (async () => {
    const value = normalizeNonce(nonceInput.value);
    if (!value) {
      setFeedback("No valid pairing code to copy.", "error");
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied pairing code.", "success");
    } catch {
      setFeedback("Clipboard unavailable — copy manually.", "error");
    }
  })();
});

unpairBtn.addEventListener("click", () => {
  void (async () => {
    const result = await sendRuntime<RuntimeActionResult>({ type: "POPUP_CLEAR_PAIRING" });
    if (result.ok && result.state) {
      renderState(result.state);
      setFeedback("Disconnected active VeloCanvas tab.", "neutral");
    }
  })();
});

saveOriginBtn.addEventListener("click", () => {
  const normalized = normalizeBridgeOrigin(originInput.value);
  const pattern = normalized ? originToMatchPattern(normalized) : null;
  if (!normalized || !pattern) {
    setFeedback("Use https://your-host or http://localhost:port.", "error");
    return;
  }

  // Call chrome.permissions.request synchronously inside the user gesture turn
  // (before any await) so Chrome preserves the gesture window.
  const permissionPromise = isPreauthorizedLocalOrigin(normalized)
    ? Promise.resolve(true)
    : chrome.permissions.request({
        origins: [pattern],
        permissions: ["scripting"],
      });

  void (async () => {
    const granted = await permissionPromise;
    if (!granted) {
      setFeedback("Origin permission denied.", "error");
      return;
    }
    if (!isPreauthorizedLocalOrigin(normalized)) {
      await registerCustomBridgeScript(pattern);
    }
    const result = await sendRuntime<RuntimeActionResult>({
      type: "POPUP_SET_BRIDGE_ORIGIN",
      origin: normalized,
    });
    if (!result.ok || !result.state) {
      setFeedback(result.error ?? "Could not save origin.", "error");
      return;
    }
    originInput.value = result.state.bridgeOrigin;
    renderState(result.state);
    setFeedback(`Allowed ${result.state.bridgeOrigin}. Reload that tab once.`, "success");
  })();
});

pauseToggleBtn.addEventListener("click", () => {
  void (async () => {
    const result = await sendRuntime<RuntimeActionResult>({
      type: "POPUP_SET_PAUSED",
      paused: !currentPaused,
    });
    if (result.ok && result.state) {
      renderState(result.state);
      setFeedback(
        result.state.paused ? "Caption capture paused." : "Caption capture resumed.",
        "neutral",
      );
    }
  })();
});

chrome.storage.onChanged.addListener(() => {
  void refreshState();
});

document.addEventListener("DOMContentLoaded", () => {
  void refreshState();
});
