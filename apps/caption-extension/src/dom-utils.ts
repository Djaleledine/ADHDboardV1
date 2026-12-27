import type { CaptionPlatform, TranscriptChunk } from "./deduplicator";
import { CaptionDeduplicator, sanitizeCaptionText, sanitizeSpeaker } from "./deduplicator";
import { STORAGE_KEYS } from "./messages";
import type { RuntimeMessage } from "./messages";

export interface ExtractedCaptionEntry {
  element: Element;
  speaker: string;
  text: string;
}

export interface PlatformObserverConfig {
  platform: CaptionPlatform;
  /** Debounce window for DOM caption mutations (120 ms keeps CPU/RAM near zero). */
  debounceMs?: number;
  /** Locate the narrowest live caption container element, or null if not mounted. */
  findContainer: () => Element | null;
  /** Extract visible speaker+text caption blocks from a caption container. */
  extractEntries: (container: Element) => ExtractedCaptionEntry[];
}

/** Return the first matching element from an ordered list of CSS selectors. */
export function queryFirst(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    try {
      const el = root.querySelector(selector);
      if (el) {
        return el;
      }
    } catch {
      // Ignore malformed/unsupported selector on older Chromium builds.
    }
  }
  return null;
}

/** Return elements matching the first selector in priority order that yields results. */
export function queryAllFirstMatch(root: ParentNode, selectors: readonly string[]): Element[] {
  for (const selector of selectors) {
    try {
      const list = root.querySelectorAll(selector);
      if (list.length > 0) {
        return Array.from(list);
      }
    } catch {
      // Ignore malformed/unsupported selector on older Chromium builds.
    }
  }
  return [];
}

/** Safely send a runtime message, swallowing extension-context invalidation on reload. */
export async function safeSendRuntimeMessage(message: RuntimeMessage): Promise<void> {
  try {
    if (!chrome?.runtime?.id) {
      return;
    }
    await chrome.runtime.sendMessage(message);
  } catch {
    // Background service worker waking up or extension reloaded.
  }
}

/**
 * Shared resilient MutationObserver lifecycle for Google Meet & Microsoft Teams.
 *
 * Watches `document.body` lightly until a caption container mounts, then attaches
 * a debounced (120 ms) observer strictly to that container. Uses a `WeakMap` so
 * unchanged earlier caption blocks never flip the active speaker or leak memory.
 */
export function startCaptionObserver(config: PlatformObserverConfig): () => void {
  const debounceMs = config.debounceMs ?? 120;
  const deduplicator = new CaptionDeduplicator(config.platform);
  const lastSeenByElement = new WeakMap<Element, string>();

  let paused = false;
  let stopped = false;
  let activeContainer: Element | null = null;
  let containerObserver: MutationObserver | null = null;
  let bodyObserver: MutationObserver | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let lastReportedFound: boolean | null = null;

  const reportStatus = async (active: boolean, captionRegionFound: boolean): Promise<void> => {
    if (!active || lastReportedFound !== captionRegionFound) {
      lastReportedFound = captionRegionFound;
      await safeSendRuntimeMessage({
        type: "MEETING_STATUS",
        platform: config.platform,
        active,
        captionRegionFound,
        tsMs: Date.now(),
      });
    }
  };

  const emitChunk = (chunk: TranscriptChunk): void => {
    if (!chunk.text) {
      return;
    }
    void safeSendRuntimeMessage({
      type: "CAPTION_CHUNK",
      chunk,
    });
  };

  const scanContainer = (): void => {
    flushTimer = null;
    if (stopped || paused || !activeContainer) {
      return;
    }
    if (!activeContainer.isConnected) {
      detachContainer();
      void reportStatus(true, false);
      return;
    }

    const entries = config.extractEntries(activeContainer);
    const nowMs = Date.now();
    for (const entry of entries) {
      const cleanSpeaker = sanitizeSpeaker(entry.speaker);
      const cleanText = sanitizeCaptionText(entry.text);
      if (!cleanText) {
        continue;
      }

      const combinedKey = `${cleanSpeaker}\u0000${cleanText}`;
      if (lastSeenByElement.get(entry.element) === combinedKey) {
        continue;
      }
      lastSeenByElement.set(entry.element, combinedKey);

      const chunk = deduplicator.ingest(cleanSpeaker, cleanText, nowMs);
      if (chunk) {
        emitChunk(chunk);
      }
    }
  };

  const scheduleScan = (): void => {
    if (stopped || paused || flushTimer !== null) {
      return;
    }
    flushTimer = setTimeout(scanContainer, debounceMs);
  };

  const detachContainer = (): void => {
    if (containerObserver) {
      containerObserver.disconnect();
      containerObserver = null;
    }
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (activeContainer) {
      const finalChunk = deduplicator.finalize(Date.now());
      if (finalChunk && !stopped) {
        void reportStatus(true, false);
      }
      activeContainer = null;
    }
  };

  const attachContainer = (container: Element): void => {
    if (activeContainer === container) {
      return;
    }
    detachContainer();
    activeContainer = container;

    containerObserver = new MutationObserver(() => {
      scheduleScan();
    });
    containerObserver.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    void reportStatus(true, true);
    scheduleScan();
  };

  const checkForContainer = (): void => {
    if (stopped) {
      return;
    }
    const found = config.findContainer();
    if (found) {
      attachContainer(found);
    } else if (activeContainer && !activeContainer.isConnected) {
      detachContainer();
      void reportStatus(true, false);
    } else if (lastReportedFound === null) {
      void reportStatus(true, false);
    }
  };

  // Load initial paused state and subscribe to live toggle changes.
  const initStorage = async (): Promise<void> => {
    try {
      const result = await chrome.storage.local.get({ [STORAGE_KEYS.paused]: false });
      paused = Boolean(result[STORAGE_KEYS.paused]);
    } catch {
      paused = false;
    }
    checkForContainer();
  };

  const handleStorageChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (areaName !== "local") {
      return;
    }
    const pauseChange = changes[STORAGE_KEYS.paused];
    if (pauseChange) {
      paused = Boolean(pauseChange.newValue);
      if (paused && flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      } else if (!paused && activeContainer) {
        scheduleScan();
      }
    }
  };

  let bodyCheckTimer: ReturnType<typeof setTimeout> | null = null;
  bodyObserver = new MutationObserver(() => {
    if (stopped || bodyCheckTimer !== null) {
      return;
    }
    // Check lightly when container is missing or detached.
    if (!activeContainer || !activeContainer.isConnected) {
      bodyCheckTimer = setTimeout(() => {
        bodyCheckTimer = null;
        checkForContainer();
      }, 400);
    }
  });

  if (document.body) {
    bodyObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  chrome.storage.onChanged.addListener(handleStorageChange);
  void initStorage();

  const cleanup = (): void => {
    if (stopped) {
      return;
    }
    stopped = true;
    detachContainer();
    if (bodyCheckTimer !== null) {
      clearTimeout(bodyCheckTimer);
      bodyCheckTimer = null;
    }
    if (bodyObserver) {
      bodyObserver.disconnect();
      bodyObserver = null;
    }
    chrome.storage.onChanged.removeListener(handleStorageChange);
    void reportStatus(false, false);
  };

  window.addEventListener("pagehide", cleanup, { once: true });
  return cleanup;
}
