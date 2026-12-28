import {
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_SOURCE,
  EXTENSION_VERSION,
  isPageToExtensionMessage,
  normalizeBridgeOrigin,
  normalizeNonce,
} from "./messages";
import type {
  ExtensionToPageMessage,
  HandshakeVerifyResult,
  RuntimeMessage,
} from "./messages";

/**
 * Isolated-world bridge injected strictly into the configured VeloCanvas origin
 * (or localhost during local development).
 *
 * Security invariants:
 * - Verifies `event.source === window` and `event.origin === window.location.origin`
 *   before forwarding any page message to the service worker.
 * - Verifies the 6-character pairing nonce with the background worker before
 *   forwarding any caption chunks.
 * - Posts every `extension-to-page` message with an explicit `targetOrigin`
 *   matching the authenticated origin (never `"*"`).
 */
const pageOrigin = normalizeBridgeOrigin(window.location.origin);

if (pageOrigin) {
  let authenticatedNonce: string | null = null;

  const postToPage = (message: ExtensionToPageMessage): void => {
    // Defense in depth: only post back to our verified non-opaque origin.
    if (window.location.origin !== pageOrigin) {
      return;
    }
    window.postMessage(message, pageOrigin);
  };

  const sendToBackground = async <TResponse = unknown>(
    message: RuntimeMessage,
  ): Promise<TResponse | null> => {
    try {
      if (!chrome?.runtime?.id) {
        return null;
      }
      return (await chrome.runtime.sendMessage(message)) as TResponse;
    } catch {
      return null;
    }
  };

  // Announce presence so the popup and background know a VeloCanvas tab is open.
  void sendToBackground({
    type: "VC_TAB_HELLO",
    origin: pageOrigin,
  });

  const handleWindowMessage = async (event: MessageEvent<unknown>): Promise<void> => {
    if (event.source !== window) {
      return;
    }
    if (event.origin !== pageOrigin) {
      return;
    }
    if (!isPageToExtensionMessage(event.data)) {
      return;
    }

    const nonce = normalizeNonce(event.data.nonce);
    if (!nonce) {
      return;
    }

    if (event.data.type === "HANDSHAKE" || event.data.type === "PING") {
      const result = await sendToBackground<HandshakeVerifyResult>({
        type: "VC_VERIFY_NONCE",
        origin: pageOrigin,
        nonce,
      });

      if (!result) {
        return;
      }

      if (result.ok) {
        authenticatedNonce = nonce;
      } else {
        authenticatedNonce = null;
      }

      postToPage({
        source: BRIDGE_SOURCE,
        direction: "extension-to-page",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "HANDSHAKE_ACK",
        ok: result.ok,
        nonce,
        extensionVersion: EXTENSION_VERSION,
        platform: result.platform,
        paused: result.paused,
        ...(result.error ? { error: result.error } : {}),
      });
    }
  };

  const onWindowMessage = (event: MessageEvent<unknown>): void => {
    void handleWindowMessage(event);
  };

  const onRuntimeMessage = (message: RuntimeMessage): void => {
    if (message.type === "VC_DELIVER_CHUNK") {
      if (message.origin !== pageOrigin) {
        return;
      }
      if (!authenticatedNonce || message.nonce !== authenticatedNonce) {
        return;
      }
      postToPage({
        source: BRIDGE_SOURCE,
        direction: "extension-to-page",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "CAPTION_CHUNK",
        nonce: message.nonce,
        chunk: message.chunk,
      });
      return;
    }

    if (message.type === "VC_DELIVER_STATUS") {
      if (message.origin !== pageOrigin) {
        return;
      }
      if (!authenticatedNonce || message.nonce !== authenticatedNonce) {
        return;
      }
      if (!message.connected) {
        authenticatedNonce = null;
      }
      postToPage({
        source: BRIDGE_SOURCE,
        direction: "extension-to-page",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "STATUS",
        nonce: message.nonce,
        connected: message.connected,
        paused: message.paused,
        platform: message.platform,
        captionRegionFound: message.captionRegionFound,
        tsMs: message.tsMs,
      });
    }
  };

  window.addEventListener("message", onWindowMessage);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  window.addEventListener(
    "pagehide",
    () => {
      window.removeEventListener("message", onWindowMessage);
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      authenticatedNonce = null;
    },
    { once: true },
  );
}
