# VeloCanvas — Enterprise Rust-First Spatial Workspace & Live Meeting Co-Pilot Design Specification

**Date:** 2026-12-27
**Status:** Ready for Approval
**Product Brand:** **VeloCanvas** (unifies `@velocanvas/*` packages, headers, docs, and B2B UI; retains **Focus / ADHD Mode** as a first-class mode toggle)
**License Model:** **Open-Core** — MIT for core client, Rust/WASM engine, CRDT sync, and community sync server (`LICENSE` at repo root); cleanly isolated `ee/` package boundary for SAML 2.0 SSO, SCIM provisioning, and SIEM Audit Logs (core must build and run with zero dependency on `ee/`).

---

## 1. Intent & Why

A strict audit of the current `ADHDboardV1` codebase identified three classes of blockers preventing commercial B2B sales:
1. **Critical security blockers:** Unsandboxed `new Function` JS execution across multiplayer rooms (`CodeCellNode.tsx`), `?mode=view` bypassing `ROOM_PASSCODE` (`apps/sync-server/src/index.ts`), unauthenticated blob store allowing Stored XSS & OOM DoS, client-only broken read-only mode, wildcard CORS/missing WS origin checks, external `cdnjs.cloudflare.com` PDF worker, and vulnerable Next.js `15.1.3`.
2. **Severe performance regressions contradicting the Rust-first pitch:** An infinite React re-render loop in `CanvasViewport.tsx`, 60 FPS full-tree React re-renders for animated edges while idle, `O(N log N)` full-board clone/sort + full R-Tree `bulkLoad` on every edit, dead Rust `render_buf.rs` code, and 1,637 lines of duplicated TS fallback logic.
3. **B2B product mismatch:** Consumer ADHD/XP gamification branding, fake `setTimeout` workflow runner, missing multi-tenant auth/RBAC/Postgres/S3, near-zero ARIA accessibility, and no differentiated enterprise wedge over Miro/FigJam/Notion.

**Objective:** Transform the codebase into **VeloCanvas**, a **production-grade, Rust-first, low-end-device-friendly B2B Spatial Workspace** differentiated by a **Live Meeting Co-Pilot** (Zoom / Google Meet / built-in WebRTC calls with AI- and user-programmed keyword & timing cue notes that animate smoothly on screen), paired with **switchable workspace modes**, **company-type preset tabs**, and a B2B sales playbook (`GAME_CHANGERS.md`).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Zero-compromise security & enterprise readiness:** Eliminate every critical/high audit vulnerability; deliver multi-tenant Auth (OIDC/Magic-Link in core; SAML 2.0/SCIM/Audit Logs in `ee/`), server-enforced RBAC, scoped S3/MinIO blob storage, Postgres + Redis scalable sync, strict CSP/HSTS headers, and WCAG 2.1 AA baseline.
- **True Rust-first performance on low-end devices:** Make compiled Rust/WASM (`crates/canvas-core`) the single source of truth; achieve steady 60 FPS (or locked 30 FPS in Low-Power mode) on 4 GB RAM Chromebooks, older office laptops, and budget Android phones with `< 150 MB` JS+WASM heap footprint and `< 1%` idle CPU usage.
- **Mode Toggles + Company-Type Tabs:** Instant switching between 4 workspace modes (*Corporate Clean*, *Focus / Hyperfocus*, *Meeting Co-Pilot*, *Low-Power*) and 5 company-type tabs (*Sales & Client Calls*, *Software & Architecture*, *Product & Ops*, *Agencies & Consulting*, *Regulated / Self-Hosted Enterprise*).
- **Live Meeting Co-Pilot with Programmed Cue Notes:** Support Zoom, Google Meet/Teams, and built-in WebRTC huddles with deterministic Rust/WASM keyword & timing triggers (`< 0.1 ms`), AI pre-call deck generation & optional semantic intent matching, GPU-composited cue animations, 1-click/hotkey card switching, and a Private Pop-Out Cue HUD hidden from screen sharing.
- **Fix every broken/theater feature** identified in the audit (nested Yjs CRDTs, Follow Me math, exact Time-Travel restore, real Markdown rendering, local PDF worker, PWA icons, real CI).
- **Deliver `GAME_CHANGERS.md`:** A company-segmented B2B sales & positioning document explaining concrete advantages over Miro, FigJam, Notion, and meeting-bot tools.

### Non-Goals
- Building custom SFU video infrastructure from scratch (use P2P WebRTC behind a `CallTransport` interface in Milestone 1/2, swapping to LiveKit SFU + Zoom Meeting SDK in Milestone 3).
- True cryptographic client-side End-to-End Encryption (E2EE) in this release cycle — **explicitly deferred** so Postgres Yjs compaction, server-side RBAC, and magic-byte blob validation work cleanly; **no E2EE badge** will appear in the UI until real E2EE ships.
- Legacy production server database migration (backend storage starts as a clean greenfield v2 schema; only a lightweight client-side v1→v2 IndexedDB reader is included for local browser boards).
- Supporting non-WASM legacy browsers.

### Anti-Goals (Failure even if code compiles)
- **Shipping fake/theater features** (zero `setTimeout` mock workflows, zero fake E2EE badges, zero `"Rust Engine"` UI labels running JS fallbacks, zero string-matching CI scripts pretending to run unit/E2E tests).
- **Draining battery or lagging on low-end laptops** (zero idle React re-renders, zero full-board clones per keystroke, zero in-browser 250 MB Whisper WASM models blowing the 150 MB Chromebook heap budget).
- **Exposing private cue cards during screen share** (cue stage must support a separate Private Pop-Out / Document PiP window).
- **Injecting intrusive visible "Notetaker Bots"** into external client calls.

---

## 3. Hard Constraints
- **Google Meet / Teams iframe restriction:** Google Meet and MS Teams forbid third-party `<iframe>` embedding (`X-Frame-Options` / CSP `frame-ancestors`).
- **Browser audio & low-end memory constraints:** Browser `SpeechRecognition` accepts microphone input only (not `getDisplayMedia` remote audio tracks), and in-browser Whisper WASM (~150–300 MB RAM + `COOP`/`COEP` headers) breaks both the 4 GB Chromebook heap budget and Zoom embeds. Therefore, remote-speaker transcription uses a **zero-RAM Chrome Extension caption reader** (reading Meet/Teams live captions directly) AND/OR an **optional streaming STT endpoint** (BYOK cloud or self-hosted Whisper server alongside Ollama).
- **Air-gapped / EU Sovereign deployability:** All core runtime assets (WASM, `pdf.worker.min.mjs`, fonts, icons) are self-hosted with zero runtime CDN calls. AI and cloud STT are strictly opt-in and support self-hosted OpenAI-compatible / Ollama / local Whisper endpoints.
- **Open-Core boundary:** `apps/web`, `apps/sync-server`, `packages/sync`, and `crates/canvas-core` must compile, pass tests, and run cleanly without `ee/` present.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :---: |
| **Approach 1: Hybrid Rust-First Core + Universal Meeting Bridge** | Zoom Meeting SDK embed + built-in WebRTC huddles + remote Meet/Teams transcription via lightweight Chrome Extension caption reader + optional streaming STT endpoint (BYOK or self-hosted Whisper). Rust/WASM runs deterministic keyword/time triggers (`< 0.1 ms`); AI handles pre-call deck generation, optional semantic intent matching, and post-call summaries. | Slightly wider integration surface across Zoom SDK & Meet bridge, **but** works with companies' existing call tools, zero visible bots, near-zero RAM/CPU on low-end devices, near-instant cue latency. | **Selected** |
| **Approach 2: Built-In WebRTC Calls Only** | Replace Zoom/Meet completely with an in-board WebRTC call dock. | Simplest single-stack UX, **but** fails B2B adoption because companies refuse to leave Zoom/Google Meet for client calls. | Rejected |
| **Approach 3: Cloud Meeting Bot (Recall.ai) + Server AI** | Virtual bot joins Zoom/Meet/Teams and pushes transcripts over WebSocket. | Zero browser setup, **but** visible bots hurt sensitive sales/exec calls, adds ~$0.50–$1.50/hr recurring COGS + 1.5–3s trigger lag, and weakens privacy positioning. | Rejected |

---

## 5. Shippable Milestone Cutlines

To prevent big-bang scope creep, delivery is structured into **3 independently shippable milestones**:

### Milestone 1 — Hardened Rust-First Core, Mode Toggles, Company Tabs, Tier-1 Meeting Co-Pilot & `GAME_CHANGERS.md`
*Shippable as a rock-solid local-first + self-hosted community release & B2B design-partner demo.*
- All critical security fixes (`CodeCellNode` sandbox/read-only, `ROOM_PASSCODE` bypass removed, authenticated/scoped blob store with MIME allowlist + streaming upload, server-enforced read-only mode, Next.js upgrade, CSP/HSTS headers, local `pdf.worker.min.mjs`, `LICENSE` + unified **VeloCanvas** branding).
- Nested Yjs CRDT schema (v2) with incremental delta emission + client-side v1→v2 IndexedDB reader + serialized IDB compaction queue.
- Hardened single-node sync server: async split-brain fix, 60s idle room eviction, 2 MiB `maxPayload`, 25s ping/pong heartbeat, per-IP rate limiting + socket close `1008`, SHA-256 disk keys + atomic unique temp writes, `ALLOWED_ORIGINS` check.
- Mandatory compiled Rust/WASM (`crates/canvas-core`): delete 1,637 LOC of duplicate TS fallbacks (`fallback-engine.ts`, `rust-parity.ts`), wire `apply_spatial_diff`, transferable stride-8 `Float32Array` `build_render_buffer`, new `camera.rs` (fixed Follow Me math), new `cue_engine.rs` (deterministic keyword/phrase + time trigger engine), WASM-wired `gamify.rs` (opt-in only).
- React-free `CanvasEngineController` `rAF` render loop (kills infinite `setFrameTimeMs` loop & 60 FPS `setAnimTimeSec` re-render storm), modular Zustand stores decomposing `CanvasViewport.tsx`, and **Low-Power Mode** (auto-detect + manual toggle).
- **4 Workspace Modes** + **5 Company-Type Tabs** (curated templates, toolbars, and AI cue-pack presets).
- **Tier-1 Meeting Co-Pilot:** Animated Cue Stage + 1–9 / `←/→` / `Cmd+K` quick switcher, Private Pop-Out Cue HUD (`Document Picture-in-Picture` + fallback popup), AI Cue Deck Builder (BYOK / Ollama) + Dry-Run Simulator, local mic + timer triggers + pluggable Streaming STT client + Built-in P2P WebRTC huddle (`CallTransport` interface).
- All audit bug fixes: real GFM Markdown + DOMPurify, exact Yjs Time-Travel snapshots in IndexedDB, debounced auto Data-Flow propagation, removal of fake `WorkflowRunnerApp`, real PWA icons + versioned `sw.js`, WCAG 2.1 AA keyboard/ARIA baseline, real CI (`cargo test`, `wasm-pack`, ESLint, `typecheck`, Vitest, `next build`, Playwright E2E).
- Deliverable: **`GAME_CHANGERS.md`** in repo root.

### Milestone 2 — Multi-Tenant Team SaaS & Self-Hosted Docker Appliance
*Shippable for paid Team & Self-Hosted B2B contracts.*
- Control-plane Auth & REST API in Next.js Route Handlers sharing Postgres + JWT signing keys with `sync-server`: OIDC (Google, Microsoft Entra ID, GitHub) + Email Magic-Link; `Organization -> Workspace -> Board` hierarchy; RBAC (`owner`, `admin`, `editor`, `commenter`, `viewer`).
- Short-lived one-time WebSocket tickets (`POST /api/boards/:id/ws-ticket`), revocable expiring server-signed read-only client share tokens (`?share=<token>`), unauthenticated local-only IndexedDB sandbox on first visit, and offline-tolerant IDB queue when a short-lived session expires mid-flight.
- Production `StorageAdapter`: PostgreSQL (orgs, memberships, boards, compacted Yjs snapshots/updates) + S3/R2/MinIO presigned blob store + Redis Pub/Sub horizontal sync adapter.
- Single-node production **Docker Compose** self-hosted appliance (`web` + `sync-server` + `postgres` + `minio` + optional `redis` + reverse proxy TLS config).
- Threaded comments with workspace `@mention` autocomplete and webhook notification dispatch.

### Milestone 3 — Enterprise Scale, Deep Meeting Bridges & Ecosystem Integrations
*Shippable for Enterprise contracts.*
- **Chrome Extension** (Manifest V3) reading Google Meet & MS Teams live captions and bridging transcript chunks to the open VeloCanvas tab ($0 cost, near-zero RAM).
- **Zoom Meeting SDK** (Component View) embedded in the Call Dock + **LiveKit SFU** drop-in implementing `CallTransport` for large team huddles.
- **`ee/` Enterprise Package:** SAML 2.0 SSO, SCIM 2.0 user/group provisioning, SIEM-exportable Audit Logs, and configurable license-key / build-flag gating.
- Kubernetes **Helm Chart** for HA multi-replica deployment + Prometheus/OpenTelemetry metrics.
- 2-way external card adapters (**Jira**, **Linear**, **GitHub Issues**, **Slack** unfurls/notifications) built atop the clean integration adapter interface established in Milestone 2.

---

## 6. Detailed Subsystem Specifications

### 6.1 Security & Access Control
- **`CodeCellNode`:** Default mode is syntax-highlighted read/edit/copy snippet (zero execution). Optional workspace-enabled JS execution runs strictly inside `<iframe sandbox="allow-scripts">` (opaque null origin, no `allow-same-origin`, CSP `default-src 'none'`, 1,000 ms termination timeout).
- **WebSocket & HTTP Security:**
  - Validate `Origin` header on WS `upgrade` against `ALLOWED_ORIGINS`.
  - Milestone 1 community/dev mode uses signed short-lived session tokens (or explicit local-only mode) — **never** `?pass=` in URLs and **never** bypassing auth on `?mode=view`.
  - Server validates `role` on every WS frame; `viewer` frames of type `SyncUpdate`/`SyncStep2` are dropped and rate-abusers closed with `1008`.
- **Blob Store Security:**
  - Magic-byte MIME verification against strict allowlist (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`, `video/webm`, `audio/webm`).
  - Streaming SHA-256 verification and streaming disk/S3 write (zero 50 MB RAM buffer spikes).
  - Serve blobs with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment; filename="..."`.
- **Next.js & Assets:** Upgrade `next` to latest patched release; add `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`; bundle `pdf.worker.min.mjs` locally in `apps/web/public/pdfjs/`.

### 6.2 Nested Yjs CRDT Schema (v2)
- `doc.getMap("nodes")` maps `nodeId -> Y.Map`:
  - Scalars (`x`, `y`, `width`, `height`, `zIndex`, `color`, `type`, `locked`, `collapsed`, `updatedAt`) as individual keys.
  - Text fields (`title`, `text`, `markdown`, `code`) as nested `Y.Text`.
  - Lists (`items`, `columns`, `comments`, `bookmarks`) as nested `Y.Array<Y.Map>`.
- `doc.getArray("cueRules")` stores team-shared `CallCueRule` entries; private presenter cue rules persist in per-user IndexedDB / user-scoped API table so collaborators never see private battlecards.
- `VeloCanvasDoc` emits granular change deltas (`upsertedIds`, `removedIds`, `geometryChangedIds`) rather than full-board array clones.

### 6.3 Rust-First Engine (`crates/canvas-core`) & Low-End Device Pipeline
- **Mandatory WASM Build:** `wasm-pack build crates/canvas-core --target web --release --out-dir ../../apps/web/public/wasm`. Delete `fallback-engine.ts` and `rust-parity.ts` once wired and verified.
- **Rust Modules:**
  - `rtree.rs` + `render_buf.rs`: Incremental `apply_spatial_diff` (`O(k log n)`) + stride-8 `Float32Array` `build_render_buffer` transferred zero-copy from Web Worker (`postMessage(..., [buf.buffer])`).
  - `camera.rs` (new): Affine world↔screen math, spring/fly-to interpolation, pinch-zoom solver, and corrected Follow-Me math (`cam.x = peer.x - viewportW / (2 * zoom)`).
  - `cue_engine.rs` (new): Case-insensitive normalized multi-phrase keyword matcher (word-boundary aware, synonym sets, per-rule cooldown, priority ranking) + elapsed-call timer wheel (`< 0.1 ms` per transcript chunk).
  - `geometry.rs`, `layout.rs`, `workflow.rs`, `gesture.rs`, `analytics.rs`, `ink.rs`, `search.rs`, `gamify.rs`: All invoked exclusively through the typed Worker RPC bridge (`spatial-client.ts` with `worker.onerror` rejection + auto-restart).
- **React-Free Render Loop:** `CanvasEngineController` owns `<canvas>` drawing and `rAF` scheduling; renders only when camera/data is dirty or edges/springs are actively animating (`0%` idle CPU). `<canvas>` backing store resizes only inside `ResizeObserver`.
- **Low-Power Mode (Auto-Detect & Manual Toggle):**
  - Triggers automatically if `navigator.hardwareConcurrency <= 4`, `navigator.deviceMemory <= 4`, or rolling frame time > 20 ms for 3 seconds (with a dismissible banner).
  - Caps DPR at `1.0`, reduces `MAX_MOUNTED_DOM_NODES` from `120` → `40`, strips `backdrop-blur-*` CSS filters, disables spring animations, and steps animated edges to static or 15 FPS.

### 6.4 Workspace Mode Toggles & Company-Type Tabs
- **4 Modes (Instant switch + `Cmd+Shift+M`):**
  1. **Corporate Clean (Default):** Clean B2B chrome; hides XP/Quests/SFX/Stress-Test; highlights Share, Permissions, Comments, Export, and Integrations.
  2. **Focus / Hyperfocus:** Dims non-focused cards to `opacity: 0.12`, centers/locks selected card or task list, runs Pomodoro sprint timer with completion alert, and optionally enables personal WASM XP/streak HUD.
  3. **Meeting Co-Pilot:** Docks Call Bar + Animated Cue Stage + Quick Card Switcher (`1–9`, `←/→`) alongside the canvas.
  4. **Low-Power / Lite:** Independent toggleable performance profile usable in combination with any mode above.
- **5 Company-Type Tabs (Workspace Hub `/` + Template Switcher):**
  1. **Sales & Client Calls** (Discovery Battlecards, Objection Cue Deck, Connected Pricing Calculator, Mutual Action Plan)
  2. **Software & Architecture** (System Architecture + Orthogonal Auto-Layout, RFC Review, Incident War Room, Sprint Kanban + Code Snippets)
  3. **Product & Ops** (Quarterly Roadmap, User Journey, Time-Boxed Ops Review Cues, Cross-List Task Mode)
  4. **Agencies & Consulting** (Client Workshop Presentation Frames, Feedback Board, Deliverable Tracker, Branded Read-Only Client Share)
  5. **Regulated / Self-Hosted Enterprise** (Air-Gapped Deployment Checklist, Compliance/Audit Review Board, Local-Only AI/STT Policy Badge)

### 6.5 Live Call Cue Deck & AI Co-Pilot
- **Audio & Caption Sources:**
  - Built-in local microphone (`SpeechRecognition` / streaming STT) + deterministic call timer (works zero-setup in Milestone 1).
  - Pluggable Streaming STT adapter (BYOK Deepgram/OpenAI Realtime or self-hosted Whisper server alongside Ollama) for remote speakers.
  - Built-in P2P WebRTC huddle (`CallTransport` interface in Milestone 1; LiveKit SFU + Zoom Meeting SDK in Milestone 3).
  - Manifest V3 Chrome Extension reading Google Meet & MS Teams live captions over `BroadcastChannel`/WebSocket (Milestone 3).
- **Cue Rule Authoring:**
  - Manual visual rule editor + **AI Cue Deck Builder** (paste agenda/brief/RFP → generates structured canvas cards + `CallCueRule[]` via BYOK OpenAI/Anthropic/Gemini or local Ollama) + **Dry-Run Simulator** (type mock spoken phrases or scrub call clock to preview animations before the meeting).
- **Animated Cue Stage & Anti-Interruption UX:**
  - GPU-composited (`transform`/`opacity`) slide transitions (disabled in Low-Power / `prefers-reduced-motion`).
  - Numbered quick-switch dock (`1–9`, `←/→`, mobile swipe, `Cmd+K`).
  - **Pin / Auto-Switch protection:** If a presenter is actively reading or has pinned a card, newly triggered cues queue cleanly as an animated `"⚡ Up Next: Security"` chip instead of yanking the current card away.
  - **Private Pop-Out Cue HUD:** Opens via `Document Picture-in-Picture API` (with fallback popup window) so screen sharing the main board window never leaks private battlecards.

### 6.6 `GAME_CHANGERS.md` Deliverable
Committed at repo root (`/GAME_CHANGERS.md`) with:
- Core category-creating differentiators (Live Call Cue Deck without bots, True Rust/WASM Low-End Hardware Engine, Local-First & EU Sovereign Self-Hostable Appliance, Adaptive Corporate + Focus Modes).
- Competitive matrix vs. Miro, FigJam, Notion, Excalidraw, and Gong/Otter.
- Dedicated company-type tabs/sections (ICP pain point, killer workflow, must-have integrations, objection handling, and pricing anchor) for all 5 company segments.

---

## 7. Designer Calls Made (Review & Override If Needed)
1. **3-Milestone Phased Delivery:** Split the full vision into Milestone 1 (Hardened Rust-First Core + Modes/Tabs + Tier-1 Meeting Co-Pilot + `GAME_CHANGERS.md`), Milestone 2 (Multi-Tenant Auth + Postgres/Redis/MinIO + Docker Compose), and Milestone 3 (Chrome Extension + Zoom SDK + LiveKit + `ee/` SAML/SCIM/Audit + Helm + Jira/Linear/GitHub/Slack).
2. **Product Name:** Standardized on **VeloCanvas** (already used by `@velocanvas/*` packages and headers) with **Focus / ADHD Mode** preserved as a mode toggle.
3. **Onboarding & Offline Auth UX:** Instant unauthenticated local-only IndexedDB sandbox on first visit; revocable expiring server-signed capability tokens (`?share=<token>`) for read-only client share links; offline cached boards stay editable and queue CRDT deltas if a short-lived session expires mid-flight.
4. **Control-Plane & WebRTC Partitioning:** Auth/REST API routes live in Next.js Route Handlers sharing Postgres & JWT signing keys with `sync-server`; Built-in Huddles begin with P2P WebRTC signaling over `sync-server` behind a swappable `CallTransport` adapter.
5. **Anti-Interruption Cue UX:** Newly fired cues queue as an `"Up Next"` chip when a card is pinned rather than hijacking the presenter's screen mid-sentence.

## 8. Left to the Implementation Plan / Builder
- Exact pinned npm/Cargo dependency versions (within latest patched constraints).
- Concrete Postgres SQL schema & Drizzle/Prisma migration tooling in Milestone 2.
- Specific Tailwind design tokens and CSS keyframe timings (respecting `prefers-reduced-motion` and Low-Power mode).
- Exact Vitest, Cargo, and Playwright test file decomposition and benchmark harnesses.
