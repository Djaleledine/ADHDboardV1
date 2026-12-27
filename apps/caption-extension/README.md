# VeloCanvas Live Captions Bridge (Manifest V3)

Lightweight Chrome Extension (`< 15 MB` footprint, zero meeting bots, zero audio capture) that reads live captions directly from Google Meet and Microsoft Teams tabs, deduplicates rolling DOM updates, and forwards clean transcript deltas to your paired **VeloCanvas** tab via a nonce-authenticated bridge.

## Permissions & Security Model

- **Required permissions:** `["storage"]` only (no `tabs`, no `webRequestBlocking`, no `tabCapture`, no `desktopCapture`, no `<all_urls>`).
- **Required host permissions:** strictly scoped to:
  - `https://meet.google.com/*`
  - `https://teams.microsoft.com/*`
  - `https://teams.live.com/*`
- **Optional permissions:** `scripting` and per-origin host access requested **only** when you click **Allow** for a custom self-hosted HTTPS VeloCanvas domain.
- **Bridge authentication:** Every `window.postMessage` exchange between the extension and VeloCanvas verifies both the exact origin (`window.location.origin`, never `"*"`) and a user-paired 6-character session nonce checked with constant-time comparison.
- **Ephemeral MV3 service worker:** Zero persistent global variables; settings live in `chrome.storage.local` and live tab state lives in `chrome.storage.session`.

## Build & Load Unpacked

```bash
pnpm --filter @velocanvas/caption-extension build
```

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select `apps/caption-extension/`.
4. Click the **VeloCanvas Live Captions Bridge** toolbar icon to view your 6-character pairing code.
5. In VeloCanvas, switch to **Meeting Co-Pilot** mode, choose **Chrome Extension Captions**, and enter the 6-character pairing code.
6. Join a Google Meet or Microsoft Teams call and turn on **Live Captions** (`CC`).

## Testing

```bash
pnpm --filter @velocanvas/caption-extension test
pnpm --filter @velocanvas/caption-extension typecheck
```

## Bridge Message Schema (`window.postMessage`)

All messages use:
- `source`: `"velocanvas-caption-bridge"`
- `version`: `1`
- `direction`: `"page-to-extension"` | `"extension-to-page"`
- `targetOrigin`: exact VeloCanvas origin (never `"*"`)

### Page → Extension (`HANDSHAKE` / `PING`)
```json
{
  "source": "velocanvas-caption-bridge",
  "direction": "page-to-extension",
  "version": 1,
  "type": "HANDSHAKE",
  "nonce": "ABC234"
}
```

### Extension → Page (`HANDSHAKE_ACK`)
```json
{
  "source": "velocanvas-caption-bridge",
  "direction": "extension-to-page",
  "version": 1,
  "type": "HANDSHAKE_ACK",
  "ok": true,
  "nonce": "ABC234",
  "extensionVersion": "1.0.0",
  "platform": "meet",
  "paused": false
}
```

### Extension → Page (`CAPTION_CHUNK`)
```json
{
  "source": "velocanvas-caption-bridge",
  "direction": "extension-to-page",
  "version": 1,
  "type": "CAPTION_CHUNK",
  "nonce": "ABC234",
  "chunk": {
    "id": "meet-12",
    "seq": 12,
    "speaker": "Alice",
    "text": "enterprise pricing",
    "fullText": "Let's review enterprise pricing",
    "isFinal": false,
    "tsMs": 1735300000000,
    "platform": "meet"
  }
}
```

### Extension → Page (`STATUS`)
```json
{
  "source": "velocanvas-caption-bridge",
  "direction": "extension-to-page",
  "version": 1,
  "type": "STATUS",
  "nonce": "ABC234",
  "connected": true,
  "paused": false,
  "platform": "teams",
  "captionRegionFound": true,
  "tsMs": 1735300000000
}
```
