# VeloCanvas — Architectural Decisions & Tradeoffs (ADR Review)

> **Document Purpose:** A candid, code-grounded architectural review of every major system boundary, engineering choice, and tradeoff in **VeloCanvas** (`ADHDboardV1`), with concrete file/line references and explicit **"What Could Be Done Differently"** tables in every section.
>
> **Baseline Commit Inspected:** `60d17fb` (`fix(track-a): keep TopBar single-row & clickable, fit Toolbar, fix Light Mode contrast on /, suppress guest 401s, fix demo vs. typo`).
> **Implementation Status Convention:** Sections 1–6 reflect code **currently on disk**. Sections 7–8 cover **Track B architectural designs** (explicitly distinguishing what already exists in `packages/sync` / `crates/canvas-core` from Track B additions not yet merged into `60d17fb`).

---

## Executive Summary — System At a Glance

VeloCanvas is an EU-sovereign, local-first collaborative infinite canvas and meeting co-pilot built around three hard constraints: **60 FPS on 4 GB Chromebooks/VDI desktops**, **zero runtime CDN dependencies / strict CSP**, and **offline-tolerant multi-user sync** without paying per-seat SaaS CRDT tax.

| Architectural Pillar | Chosen Approach | Primary Payoff | Primary Cost / Risk |
|---|---|---|---|
| **Deployment** | Split Next.js 15 (`fra1`) + Node/WS `sync-server` (`ams`) | Independent scaling, EU residency, low WS cost | Cross-origin CORS/CSP/ticket choreography |
| **Rendering & Spatial** | Rust/WASM `rstar` R-Tree + Worker + React-free Canvas2D + DOM overlay | 60 FPS culling, off-thread math, accessible rich cards | WASM build pipeline & JS↔Rust buffer contract drift |
| **Sync & State** | Nested Yjs CRDT (`v2` today, `v3` target) + IndexedDB + custom `lib0` WS | Offline-first, zero vendor lock-in, tiny updates | Full-snapshot cloning overhead; manual scaling |
| **Security & Auth** | Per-request `x-nonce` CSP + opaque-origin iframe + HMAC WS tickets | Eliminates `'unsafe-inline'` scripts & XSS escapes | Forces dynamic SSR (no static ISR); E2EE deferred |
| **Input & Overlays** | Non-passive `useWheelIsolation` + `--vc-z-*` tokens + 3-theme CSS vars | Reliable trackpad/wheel & AMOLED/Light parity | Requires discipline across every scrollable child |
| **Mobile PWA** | Dedicated `/m/*` Canvas2D + native `BarcodeDetector` + pure-TS QR | Zero app-store friction & tiny bundle | `MobileBoardCanvas.tsx` is 4,104 LOC; iOS QR gaps |
| **Reactive Graph (Track B)** | Edge-embedded `EdgeTransferBinding[]` + CRDT `variables` + custom parser | Single atomic CRDT doc, no `eval`/`mathjs` bloat | Cycle/cascade complexity & custom parser maintenance |
| **Rich Cards (Track B)** | Zero-dependency React/SVG/CSS-Grid card components | CSP-safe, tiny bundle, native 3-theme parity | Shallower feature depth than AG-Grid / dhtmlxGantt |

---

## 1. System Topology & EU Sovereign Deployment

### Decision
Split the runtime into two independently deployable EU-hosted services plus optional backing infrastructure:

- **Frontend / BFF (`apps/web`):** Next.js 15 deployed on **Vercel EU (`fra1`)** — configured in [apps/web/vercel.json](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/vercel.json#L1-L7) (`"regions": ["fra1"]`, `"buildCommand": "bash ../../scripts/vercel-build.sh"`).
- **Stateful Real-Time Sync Server (`apps/sync-server`):** Custom Node.js HTTP + WebSocket server deployed on **Railway EU (`ams`)** via Docker — configured in [railway.toml](file:///home/antigravity/Djaleledine/ADHDboardV1/railway.toml#L1-L18) (`dockerfilePath = "apps/sync-server/Dockerfile"`, `healthcheckPath = "/health"`).
- **Storage Modes:** Pluggable `STORAGE_BACKEND=disk|postgres` ([apps/sync-server/src/postgres-adapter.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/postgres-adapter.ts#L48-L80)), content-addressed blobs on disk ([blob-store.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/blob-store.ts)) or S3/R2/MinIO ([s3-blob-store.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/s3-blob-store.ts)), and optional Redis Pub/Sub cluster bus ([redis-bus.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/redis-bus.ts#L22-L60)).
- **Self-Hosted Parity:** Full appliance stack in `docker-compose.yml` (`caddy`, `web`, `sync-server`, `postgres:16-alpine`, `minio`, optional `--profile ha` `redis:7-alpine`) and HA Kubernetes Helm chart in `deploy/helm/velocanvas/` (per [ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L69-L73)).

### Why This Was Chosen
- Vercel excels at Next.js 15 App Router, Edge middleware, and preview deployments, but **cannot host persistent stateful WebSocket rooms**.
- Separating `apps/sync-server` keeps long-lived Yjs room memory, 25 s ping/pong heartbeats, and advisory-locked Postgres compaction out of serverless cold starts.
- Dynamic `import("pg")` ([postgres-adapter.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/postgres-adapter.ts#L67-L79)) and dynamic `import("ioredis")` ([redis-bus.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/redis-bus.ts#L44-L59)) allow single-node community installs to boot cleanly without Postgres or Redis installed.
- Both `fra1` (Frankfurt) and `ams` (Amsterdam) keep user data strictly in the EU.

### Candid Weaknesses
- **Cross-origin friction:** Every WS upgrade requires explicit `ALLOWED_ORIGINS` allowlisting, CORS headers, `connect-src` CSP entries ([middleware.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/middleware.ts#L95-L107)), and short-lived tickets instead of sharing a single `HttpOnly` cookie directly on the WS upgrade.
- **Two operational bills & control planes:** Deploying web on Vercel and sync on Railway splits logs, alerts, and env-var synchronization across two dashboards.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **Single EU VPS Monolith (Hetzner/OVH + Docker Compose + Caddy)** | Simplest ops, lowest cost (~€10–40/mo), same-origin cookies/WS, zero cross-region latency | Single point of failure, manual TLS/backups/deploys, no Vercel PR preview URLs |
| **Cloudflare Workers + Durable Objects** | Built-in per-room actor isolation, global edge latency, zero idle server cost | Vendor lock-in to DO storage/alarm APIs, harder self-hosted appliance story, Node/Yjs edge-runtime incompatibilities |
| **Fly.io (EU `fra`/`ams`) for both Next.js & WS** | Single platform, Replay routing to room owner region, native volumes + Postgres | Slightly heavier container management than Vercel for Next.js frontend builds and previews |

---

## 2. Spatial Rendering & Computation Engine

### Decision
A three-stage hybrid pipeline that keeps pan/zoom/animation completely off React's reconciler:

1. **Mandatory Rust/WASM Worker (`crates/canvas-core` → [spatial.worker.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/workers/spatial.worker.ts#L1-L70)):**
   - Backed by `rstar::RTree<SpatialRect>` ([rtree.rs](file:///home/antigravity/Djaleledine/ADHDboardV1/crates/canvas-core/src/rtree.rs#L6-L100)).
   - Incremental mutations use `apply_spatial_diff` in $O(k \log n)$ ([render_buf.rs](file:///home/antigravity/Djaleledine/ADHDboardV1/crates/canvas-core/src/render_buf.rs#L20-L36)) rather than full `bulk_load`.
   - Emits a flat **stride-8 `Float32Array`** copied out of WASM linear memory into an owned typed array before zero-copy `postMessage(..., [owned.buffer])` transfer ([spatial.worker.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/workers/spatial.worker.ts#L182-L189)) so the WASM heap is never detached.
   - Offloads camera spring physics (`camera.rs`), DAG layout (`layout.rs`), orthogonal connector routing (`geometry.rs`), expression parsing (`workflow.rs`), diacritic-folding search (`search.rs`), ink smoothing (`ink.rs`), and Live Call Cue matching (`cue_engine.rs`).
2. **React-Free Canvas2D Engine ([engine-controller.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/engine-controller.ts#L66-L80)):**
   - Owns `<canvas>` sizing via `ResizeObserver` and schedules `requestAnimationFrame` **only when dirty, spring-flying, or actively animating** (0 idle `rAF` calls).
   - Switches to a pure **static Canvas2D node layer** when `visibleNodeIds.length > 80 || lowPower` ([CanvasViewport.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/CanvasViewport.tsx#L854-L855), [canvas2d-static-layer.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/canvas2d-static-layer.ts#L76-L160)).
3. **Culled Interactive DOM Overlay (`apps/web/src/nodes/NodeOverlayLayer.tsx`):**
   - Mounts React nodes (`sticky`, `markdown`, `checklist`, `miniapp`, `pdf`, `video`, `code`, `kanban`, `frame`, `image`) strictly for viewport-visible nodes above the LOD threshold (`MAX_MOUNTED_DOM_NODES` 120 normal / 40 low-power per [ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L16)).

### Candid Weaknesses (Real Bug Found During Review)
- **Stride-8 Buffer Contract Drift:**
  - Rust [render_buf.rs](file:///home/antigravity/Djaleledine/ADHDboardV1/crates/canvas-core/src/render_buf.rs#L41-L77) packs: `[x, y, w, h, z_index, lod_level, node_type_id, color_packed]`.
  - TypeScript [canvas2d-static-layer.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/canvas2d-static-layer.ts#L74-L112) unpacks slots 4–6 as: `[x, y, w, h, typeCode, colorInt, flags]`.
  - If `renderStaticNodesCanvas2d` is fed the raw Rust `build_render_buffer` output without remapping, `z_index` is misread as `typeCode`, `lod_level` as `colorInt`, and `node_type_id` as `flags`. This binary layout **must** be unified via a single generated/tested contract.
- **No JS fallback & heavy toolchain:** `wasm-pack` + `wasm32-unknown-unknown` is mandatory in CI ([.github/workflows/ci.yml](file:///home/antigravity/Djaleledine/ADHDboardV1/.github/workflows/ci.yml#L24-L42)) and Vercel builds, slowing clean builds.
- **Main-thread Canvas2D text cost:** Above ~1,000 visible cards at mid-zoom, Canvas2D text wrapping and shadow blurring still compete on the main thread (mitigated only by Low-Power mode disabling shadows at [canvas2d-static-layer.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/canvas2d-static-layer.ts#L152-L160)).

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **Pure WebGL / PixiJS / CanvasKit** | GPU-accelerated 10,000+ sprite rendering, smooth shader effects | Poor accessibility & text editing ergonomics, larger bundle, WebGL context loss on VDI/older Chromebooks |
| **Konva / Fabric.js** | Mature hit-testing, transforms, and React bindings out of the box | Still 2D Canvas without R-Tree culling; fights custom LOD/worker architecture |
| **Pure DOM / ReactFlow** | Effortless rich HTML cards, native CSS/a11y/text selection, fast prototyping | Severe DOM layout thrashing and frame drops past ~150–300 nodes on 4 GB Chromebooks |
| **Pure JS Spatial Index (`rbush` + TypeScript)** | Zero Rust/`wasm-pack` build overhead, faster onboarding for TS devs | Slower batch DAG/cue/ink math, GC pauses on large boards, harder to share single binary core |

---

## 3. Real-Time Collaboration & Offline State Architecture

### Decision
- **Nested Yjs CRDT (`CRDT_SCHEMA_VERSION = 2` today, `v3` planned in Track B):**
  - Defined in [packages/sync/src/schema.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/schema.ts#L1) and [packages/sync/src/crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L1-L119).
  - Node scalar properties live in nested `Y.Map`s; collaborative prose/code fields (`title`, `text`, `markdown`, `code` at [crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L46-L57)) use `Y.Text` with contiguous minimal diffing via `computeMinimalTextDiff` ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L80-L107)); ordered lists (checklists, kanban columns) use `Y.Array<Y.Map>` with in-place fast-path patching ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L167-L196)).
  - Emits granular `BoardDelta` events (`upsertedIds`, `removedIds`, `geometryChangedIds`, `edgesChanged`, `strokesChanged`, `cueRulesChanged`) ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L22-L30)).
  - **Privacy split:** Team cue rules sync in `doc.getArray("cueRules")`; private presenter battlecards stay in local IndexedDB / user-scoped `private_cue_rules` Postgres table ([ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L38)).
- **Offline Persistence:** IndexedDB (`packages/sync/src/idb-store.ts`) appends binary updates immediately and compacts asynchronously; expired tickets (`4401`) keep local edits writable without reconnect storms.
- **Custom Binary WS Protocol:** Compact `lib0`-encoded framing in [packages/sync/src/protocol.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/protocol.ts#L4-L14) with 9 message types (`SyncStep1`, `SyncStep2`, `SyncUpdate`, `Awareness`, `BlobRequest`, `BlobChunk`, `Ping`, `Pong`, `Signal`). `Signal` multiplexes WebRTC offer/answer/ICE, companion pairing/laser, and workshop voting/timer events ([protocol.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/protocol.ts#L23-L36)) capped at 64 KiB (`MAX_SIGNAL_PAYLOAD_BYTES`).
- **React Sync Bridge:** Coalesces CRDT mutations into `BoardSnapshot` emissions via `requestAnimationFrame`.

### Candid Weaknesses
- **Full-snapshot cloning overhead:** `yMapToPlainObject` + `structuredClone` ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L66-L74), [L143-L165](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L143-L165)) materializes plain JS objects on updates, creating GC pressure and unnecessary React re-renders for unrelated nodes when a single sticky is dragged.
- **In-memory replay cache is single-node:** `TicketReplayCache` ([apps/sync-server/src/auth.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/auth.ts#L54-L119)) prevents ticket replay inside a single Node process, not across replicas (multi-replica deployments must back JTI consumption with Postgres `ws_tickets` or Redis).
- **Non-keyed array rewrite on reorder:** In `syncKeyedYMapArray` ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L190-L195)), any order change deletes the entire `Y.Array` and re-pushes all items — causing LWW-like overwrites if two peers concurrently reorder and edit items.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **Liveblocks / PartyKit (Managed)** | Zero sync-server ops, built-in presence, webhooks, and edge rooms | Per-MAU pricing, US/vendor dependency conflicts with strict EU self-hosting goal |
| **Server-Authoritative OT (Google Docs / Miro style)** | Smaller server history, strict global ordering, easy RBAC validation per op | Complex offline merge behavior; loses effortless local-first IndexedDB editing |
| **Automerge 2 (Rust/WASM)** | Strong formal CRDT guarantees, cleaner Rust integration with `canvas-core` | Larger WASM binary & historically slower update encoding than Yjs on large text/map docs |
| **Per-Node Zustand / Fine-Grained Subscriptions** | Eliminates full-board snapshot cloning and unrelated card re-renders | More wiring boilerplate than a single RAF snapshot (worth doing as a refactor — see §9) |

---

## 4. Security, CSP Nonces, Auth & Sandboxing

### Decision
- **Dynamic Per-Request CSP Nonces:**
  - [apps/web/src/middleware.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/middleware.ts#L55-L122) generates a 16-byte cryptographic nonce per request (`crypto.getRandomValues`) and builds `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'` with zero `'unsafe-inline'` in `script-src` and scoped `connect-src` origins.
  - [apps/web/src/app/layout.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/app/layout.tsx#L41-L52) is an `async` Server Component calling `await headers()` to extract `x-nonce` and stamp the pre-paint theme script.
  - **Context:** Earlier static generation caused a hydration blackout when middleware emitted fresh nonces against cached HTML lacking matching nonces (documented in [AUDIT_AND_REWORK_PLAN.md](file:///home/antigravity/Djaleledine/ADHDboardV1/AUDIT_AND_REWORK_PLAN.md#L55)).
- **Opaque-Origin Code Sandbox:**
  - [CodeCellNode.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/nodes/CodeCellNode.tsx#L30-L31) executes user JavaScript inside `/sandbox/code-runner.html` with `<iframe sandbox="allow-scripts">` (never `allow-same-origin`).
  - [apps/web/public/sandbox/code-runner.html](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/public/sandbox/code-runner.html#L43-L58) shadows `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator`, `document`, `window`, `parent`, `top`, `frames`, `self`, and `globalThis` before executing `new Function(...)`, enforced with a `1500 ms` timeout ([CodeCellNode.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/nodes/CodeCellNode.tsx#L30); note doc drift: [ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L19) still says `1000 ms`).
- **HMAC/Ed25519 WS Tickets + Non-HttpOnly Hint Cookie:**
  - Constant-time string comparison via SHA-256 hashing + `crypto.timingSafeEqual` ([apps/sync-server/src/auth.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/auth.ts#L45-L49)).
  - Client checks non-sensitive `vc_logged_in=1` cookie ([apps/web/src/lib/auth/session.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/lib/auth/session.ts#L16), [RoomClientLoader.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/app/room/%5BroomId%5D/RoomClientLoader.tsx#L128)) before hitting `/api/auth/ticket` or `/api/boards`, eliminating noisy `401` console errors for anonymous guests.
- **Honest E2EE Deferral:** True client-side cryptographic E2EE is **explicitly deferred** past M3 and excluded from UI security claims ([ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L75)).

### Candid Weaknesses
- **No static ISR / edge-cached HTML:** Calling `await headers()` in `RootLayout` forces dynamic SSR on every route (higher TTFB and Vercel Fluid Compute invocations).
- **Infinite loops in iframe sandbox:** `code-runner.html` runs JS inside a single-origin-null iframe, so a tight `while(true){}` can still peg that iframe's renderer thread until the parent tears down the iframe (and can stall same-process tabs in browsers without full site isolation).
- **Non-HttpOnly hint cookie staleness:** `vc_logged_in=1` can desync from the real `HttpOnly` `vc_session` cookie (e.g., if the session is revoked server-side), causing one failed fetch until cleared.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **Static ISR + `'unsafe-inline'` CSP** | Instant CDN HTML caching, lowest TTFB, works offline cleanly | Weakens XSS defense dramatically; unacceptable for enterprise/regulated EU customers |
| **`srcdoc` iframe sandbox** | No extra HTTP request for `/sandbox/code-runner.html` | Harder to apply independent headers, behaves inconsistently with strict CSP in Safari/Firefox |
| **QuickJS-WASM inside Web Worker** | True deterministic gas/memory limits, kills infinite loops cleanly, zero DOM | ~500 KB–1 MB extra WASM payload, slower startup, lacks modern Web/ES conveniences |
| **Server-side MicroVM Sandbox (Firecracker / E2B)** | Supports Python/arbitrary runtimes with full kernel isolation | Major infra cost, network round-trip latency, breaks offline mode |
| **Zero-Knowledge Client-Side E2EE Today** | Maximum confidentiality even against compromised sync server | Breaks server-side search, magic-link preview thumbnails, and server-side compaction/diffing |

---

## 5. Input, Scroll & Overlay Architecture

### Decision
- **Non-Passive Wheel Isolation:**
  - [apps/web/src/canvas/useWheelIsolation.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/useWheelIsolation.ts#L25-L115) attaches a native `el.addEventListener("wheel", handleWheel, { passive: false })` listener (avoiding React's passive synthetic `onWheel` warning).
  - Walks up from `event.target` to `containerRef`: any ancestor with `data-wheel-trap="true"` or scrollable overflow (`auto`/`scroll`/`overlay` with actual overflow along the active delta axis) keeps the scroll natively; `ctrlKey`/`metaKey` pinches always zoom the canvas.
  - Global viewport locking uses CSS `:has(.vc-canvas-lock)` ([apps/web/src/app/globals.css](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/app/globals.css#L21-L31)) so marketing/hub routes (`.vc-hub-scroll`) keep normal vertical scrolling while active boards lock to `100dvh`.
- **Semantic `--vc-z-*` Layering Scale & TopBar Offset:**
  - Single source of truth in [apps/web/src/styles/tokens.css](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/styles/tokens.css#L57-L66): `--vc-z-canvas: 0`, `--vc-z-hud: 100`, `--vc-z-hud-dock: 150`, `--vc-z-drawer: 200`, `--vc-z-popover-backdrop: 290`, `--vc-z-popover: 300`, `--vc-z-modal: 400`, `--vc-z-lightbox: 500`, `--vc-z-toast: 600`, `--vc-z-dev: 700`.
  - Floating HUDs (`Toolbar`, `Inspector`, `TaskModeDrawer`, `CommentsDrawer`, `HyperfocusOverlay`) position cleanly below `calc(var(--vc-topbar-h, 64px) + 0.75rem)` instead of hardcoded pixel offsets.
- **3-Theme Semantic Token System (Dark / Light / AMOLED):**
  - Defined in [apps/web/src/styles/tokens.css](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/styles/tokens.css#L7-L120) (`:root` dark, `html.light`, `html.amoled`) with a nonced pre-paint inline script in [layout.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/app/layout.tsx#L8) preventing FOUC and updating `<meta name="theme-color">`.

### Candid Weaknesses
- **`getComputedStyle` on every wheel event:** `findScrollableAncestor` ([useWheelIsolation.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/useWheelIsolation.ts#L40)) calls `window.getComputedStyle(current)` up the DOM tree on non-pinch wheel ticks — usually fast, but measurable on deep cards inside high-refresh trackpad flicks.
- **Fallback `--vc-topbar-h` reliance:** While HUDs consume `var(--vc-topbar-h, 64px)`, `TopBar.tsx` does not yet register its own `ResizeObserver` to dynamically update `--vc-topbar-h` on window/font zoom (only `engine-controller.ts` uses `ResizeObserver` today).
- **Hardcoded Tailwind color leakage:** Several components (e.g., [CanvasViewport.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/CanvasViewport.tsx#L3588-L3612)) still contain hardcoded `bg-slate-800/80` classes that bypass `--vc-*` light-mode tokens.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **CSS-only `touch-action` / `overscroll-behavior` + React `onWheel`** | Zero custom event listener code | React attaches `wheel` as passive in modern browsers; `preventDefault()` fails and triggers console errors during pinch-zoom |
| **Portal-only Overlay Layout Manager (Radix/Floating UI)** | Automatic collision flipping, focus trapping, and portal stacking | Extra runtime dependencies and harder to coordinate with fixed canvas HUD docks & minimap slots |
| **Tailwind `dark:` Class Only** | Standard utility ergonomics | Only 2 states (no true-black AMOLED theme for OLED phones) and requires repeating `dark:` on every element |

---

## 6. Mobile Companion PWA & Camera QR Pairing

### Decision
- **Dedicated `/m/*` Mobile PWA Route Tree:**
  - Middleware ([apps/web/src/middleware.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/middleware.ts#L137-L200)) redirects phone UAs / `Sec-CH-UA-Mobile: ?1` to `/m`, `/m/demo`, `/m/boards`, and `/m/room/:id`, while excluding tablets/iPads and honoring the `vc_device_pref` cookie override.
  - [MobileBoardCanvas.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/components/mobile/MobileBoardCanvas.tsx#L739) provides a 3-way mobile view switcher: `canvas` | `cards` | `frames` ([L2312-L2314](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/components/mobile/MobileBoardCanvas.tsx#L2312-L2314)), paired with touch Canvas2D pan/zoom, bottom sheets (`MobileBottomSheet.tsx`), call teleprompter (`MobileCallTeleprompter.tsx`), capture studio (`MobileCaptureStudio.tsx`), and focus tasks (`MobileFocusTasks.tsx`).
- **Zero-Dependency QR Pairing:**
  - **Encoder (PC):** Custom pure-TypeScript ISO/IEC 18004 QR generator with Reed-Solomon ECC block interleaving inside [PairMobileModal.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/components/companion/PairMobileModal.tsx#L142-L196).
  - **Scanner (Mobile):** Uses native browser `window.BarcodeDetector({ formats: ["qr_code"] })` with `getUserMedia` + snapshot/file upload fallback and URL parsing for `/m/pair?code=...`, `/m/remote?room=...`, `/m/room/...`, and `/room/...` ([MobileQrScanner.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/components/mobile/MobileQrScanner.tsx#L11-L74)).
- **Dual-Mode Sync:** Pairs via short-lived room codes for remote control, or falls back gracefully to direct Yjs room sync (`vc_logged_in=1` gated ticket fetch in [apps/web/src/app/m/room/[roomId]/page.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/app/m/room/%5BroomId%5D/page.tsx#L44-L188)).

### Candid Weaknesses
- **iOS Safari lacks `BarcodeDetector`:** On stock iOS Safari (where `window.BarcodeDetector` is unavailable), live camera QR scanning cannot decode frames automatically; users must fall back to typing the code or OS Camera app deep-link.
- **Monolithic `MobileBoardCanvas.tsx` (4,104 LOC):** Even larger than desktop `CanvasViewport.tsx` (3,635 LOC), mixing touch math, Canvas2D rendering, Yjs wiring, and modal UI in one file.
- **Hand-rolled QR encoder maintenance:** Implementing ISO/IEC 18004 Galois-field ECC and mask scoring manually saves ~15 KB gzipped but carries subtle edge-case risks if pairing URLs ever exceed the implemented version ceiling (V1–V10).

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **React Native / Expo or Capacitor Wrapper** | Native camera (`AVFoundation`/`CameraX`), haptics, App Store discovery, push notifications | Separate build/release pipeline, Apple/Google store review delays, duplicates UI unless WebView-wrapped |
| **Bundle `jsqr` + `qrcode` npm packages** | Works identically in iOS Safari live camera, battle-tested ISO/IEC 18004 compliance | Adds runtime JS dependencies (~25–45 KB gzipped) to mobile bundle |
| **Responsive CSS on Single Desktop Route** | Zero duplicated route code between `/` and `/m` | Desktop floating HUDs, hover popovers, and dense toolbars break ergonomics on 375 px phone screens |

---

## 7. Reactive Arrow Data-Transfer & Named Variable System (Track B Design)

> **Status at `60d17fb`:** The math foundation **already exists** in Rust (`crates/canvas-core/src/workflow.rs:45-91` — pure-Rust recursive-descent evaluator with `+ - * / % ^`, `pi`/`e`, and math functions, plus `topological_sort_board` and `propagateDataFlow` exposed in [spatial.worker.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/workers/spatial.worker.ts#L39-L43)). The **CRDT v3 `variables` map** and **edge-embedded `EdgeTransferBinding[]`** described below are the **Track B architecture** layered on top of that foundation (`CRDT_SCHEMA_VERSION` is still `2` at [packages/sync/src/schema.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/schema.ts#L1)).

### Design Decision
- **Edge-Embedded Bindings (`EdgeTransferBinding[]`):** Store data-transfer rules directly on `CanvasEdge` objects alongside a top-level CRDT `variables` map (`v3` schema bump), so arrows *are* the live wiring diagram and deleting or copying an arrow moves its binding atomically inside the same Yjs transaction.
- **Custom Word-Boundary Recursive-Descent Parser:** Extend the pure-Rust/TS recursive-descent evaluator ([workflow.rs](file:///home/antigravity/Djaleledine/ADHDboardV1/crates/canvas-core/src/workflow.rs#L42-L91)) with word-boundary named-variable substitution rather than executing dynamic JS.
- **Last-Writer-Outward Two-Way Sync with Visited Guards:** For bidirectional bindings, the most recently mutated endpoint propagates outward once using a `visited` set per propagation wave to prevent infinite feedback loops.
- **Safe Unlink-on-Delete:** Deleting a referenced node or variable marks downstream bindings as unlinked with inline actionable error diagnostics & tips rather than silently cascade-deleting user cards or wiping historical values.

### Candid Tradeoffs
- **Dual parser parity risk:** Maintaining both Rust (`workflow.rs`) and any synchronous TypeScript UI preview parser risks subtle precedence/formatting drift unless all formula evaluation goes strictly through one shared engine (Rust/WASM).
- **LWW-outward is heuristic:** Unlike true mathematical bidirectional lenses, two simultaneous offline edits to linked endpoints converge cleanly via Yjs, *then* require deterministic tie-breaking on replay to avoid oscillation.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **Separate Reactive Graph Store (MobX / Signals / Jotai)** | Fast fine-grained propagation, zero CRDT schema bump | Splits truth between CRDT doc and ephemeral runtime graph; breaks offline persistence and undo/redo |
| **`mathjs` / `expr-eval` / `eval()`** | Instant support for matrices, units, and complex expressions | `eval()` violates strict CSP (`'unsafe-eval'`); `mathjs` adds >150 KB gzipped to client bundle |
| **Bidirectional CRDT Lenses (True Invertible Transforms)** | Formally sound two-way consistency without oscillation | Only works for strictly invertible formulas; fails on `sum()`, `min()`, `round()`, or multi-input nodes |
| **Cascade Delete on Unreferenced Variable/Node** | Keeps graph always valid with zero dangling bindings | Catastrophic UX for ADHD/brainstorming workflows where deleting a scratch node shouldn't erase downstream work |

---

## 8. Full Suite Zero-Dependency Card Components (Track B Design)

> **Status at `60d17fb`:** [packages/sync/src/schema.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/schema.ts#L163-L173) currently defines 10 node types: `sticky`, `markdown`, `checklist`, `miniapp`, `pdf`, `video`, `code`, `kanban`, `frame`, `image`. Track B expands this suite with **Gantt**, **Table**, **Chart**, **Mind-Map**, **Decision Gate**, and **Parameter Slider** cards built strictly in React + SVG + CSS Grid with **zero third-party widget dependencies**.

### Design Decision
- Build bespoke, lightweight React/SVG/CSS-Grid card renderers styled exclusively with `--vc-*` semantic tokens so they inherit **Dark / Light / AMOLED** themes, Low-Power mode, and strict CSP automatically.
- Keep card data schemas flat and JSON/Yjs-native so every card type participates in `EdgeTransferBinding[]`, undo/redo, JSON export, and `/m/*` mobile card views without adapter translation layers.

### Candid Tradeoffs
- **Feature-depth ceiling:** A custom CSS-Grid Table will never match AG-Grid's Excel pivot tables or virtualized 1M-row scrolling; a custom SVG Gantt will lack complex resource-leveling heuristics found in `dhtmlxGantt`.
- **Accessibility burden:** Zero-dependency interactive widgets (especially keyboard-navigable spreadsheets, mind-map trees, and draggable Gantt bars) require explicit ARIA roles, roving tabindex, and arrow-key handlers that mature libraries ship out of the box.

### What Could Be Done Differently (Alternatives & Tradeoffs)

| Alternative | Strengths | Weaknesses / Why Rejected |
|---|---|---|
| **`dhtmlxGantt` / `frappe-gantt`** | Rich critical-path, drag-rescheduling, and export features | Commercial license traps (GPL/paid), rigid CSS that breaks AMOLED/Light tokens, large bundle |
| **`AG-Grid` / `TanStack Table`** | Enterprise filtering, pinning, sorting, virtualization | AG-Grid is heavy & license-gated; TanStack Table is headless (reasonable middle ground if Tables grow complex) |
| **`Recharts` / `ECharts` / `Chart.js`** | Broad chart catalog, tooltips, animations | 40–300 KB gzipped bundle impact; canvas-only charts degrade sharp vector zoom inside infinite canvas |
| **`Cytoscape.js` / `ReactFlow` for Mind-Map** | Built-in force/tree layouts and edge dragging | Duplicates `crates/canvas-core/src/layout.rs` and fights the outer canvas pan/zoom event loop |

---

## 9. Honest Technical Debt & Future Refactoring Opportunities

Ordered by highest engineering ROI:

1. **Decompose the two "God Components" (`MobileBoardCanvas.tsx` 4,104 LOC & `CanvasViewport.tsx` 3,635 LOC):**
   - Extract dedicated hooks/modules for: pointer/touch state machine, keyboard shortcuts, context menus, selection box & alignment guides, and Yjs mutation adapters. Target `< 500 LOC` per orchestration shell.
2. **Fix the Stride-8 Buffer Contract (`render_buf.rs` vs `canvas2d-static-layer.ts`):**
   - Align slots 4–7 between Rust [render_buf.rs](file:///home/antigravity/Djaleledine/ADHDboardV1/crates/canvas-core/src/render_buf.rs#L41-L77) and TS [canvas2d-static-layer.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/canvas2d-static-layer.ts#L74-L112), and add a cross-language round-trip unit test so future edits cannot silently corrupt rendering.
3. **Replace Full-Snapshot RAF Cloning with Fine-Grained Node Selectors:**
   - Instead of rebuilding a full `BoardSnapshot` via `yMapToPlainObject`/`structuredClone` on every frame mutation, back visible React overlay cards with per-node `id`-keyed Zustand/external-store subscriptions driven directly by `BoardDelta.upsertedIds` ([crdt-doc.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/packages/sync/src/crdt-doc.ts#L22-L30)).
4. **Automate Full E2E + Typecheck + Lint + Static-Buffer Tests in CI:**
   - Expand [.github/workflows/ci.yml](file:///home/antigravity/Djaleledine/ADHDboardV1/.github/workflows/ci.yml) with cross-theme contrast checks (Dark/Light/AMOLED), CSP violation assertions (`securitypolicyviolation` listener = 0 errors), non-passive wheel regression tests, and `tsc --noEmit` + `eslint` gates on every PR.
5. **Production Multi-Replica Sync Hardening:**
   - Back `TicketReplayCache` ([apps/sync-server/src/auth.ts](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/sync-server/src/auth.ts#L54)) with Postgres `ws_tickets` or Redis `SET NX EX` so ticket single-use guarantees hold across multiple Railway/K8s replicas.
   - Standardize on `STORAGE_BACKEND=postgres` + `redis-bus.ts` Pub/Sub + Prometheus alerts for room eviction and compaction duration.
6. **Dynamic `--vc-topbar-h` Measurement & Semantic Token Sweep:**
   - Attach a `ResizeObserver` to `TopBar.tsx` to publish `--vc-topbar-h` dynamically, and replace remaining hardcoded `bg-slate-800/80` utilities ([CanvasViewport.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/canvas/CanvasViewport.tsx#L3588-L3612)) with `--vc-surface-*` tokens.
7. **Post-M3 Client-Side E2EE Path:**
   - Design an opt-in "Confidential Room" tier using WebCrypto `AES-GCM-256` symmetric room keys exchanged via URL `#fragment` (never sent to the server) + wrapped per-user keys for team workspaces. Encrypt Yjs binary updates and media blobs client-side *before* hitting `sync-server`, keeping server-side search and preview generation explicitly disabled for E2EE rooms.
8. **Consolidate Doc Drift:**
   - Update [ARCHITECTURE.md](file:///home/antigravity/Djaleledine/ADHDboardV1/ARCHITECTURE.md#L19) (`1000 ms` → `1500 ms` sandbox timeout matching [CodeCellNode.tsx](file:///home/antigravity/Djaleledine/ADHDboardV1/apps/web/src/nodes/CodeCellNode.tsx#L30)) and add a brief note on the `v2` → `v3` CRDT migration path once Track B lands.
