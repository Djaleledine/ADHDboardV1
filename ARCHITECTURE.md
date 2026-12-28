# VeloCanvas — Engineering Architecture

## 1. Hybrid Rendering Pipeline (Rust/WASM + React-Free Canvas2D)

Mounting thousands of interactive HTML DOM elements simultaneously causes layout thrashing and frame drops, especially on 4 GB Chromebooks and VDI desktops. VeloCanvas uses a strict three-part pipeline:

1. **Mandatory Rust/WASM Spatial & Cue Worker (`apps/web/src/workers/spatial.worker.ts`)**:
   - Hosts the compiled Rust/WASM `crates/canvas-core` engine backed by `rstar::RTree`.
   - Applies incremental mutations via `applySpatialDiff` ($O(k \log n)$) instead of full-board rebuilds.
   - Emits a flat **stride-8 `Float32Array`** (`[x, y, w, h, z, lod, type_id, color_packed]`) copied to an owned buffer before zero-copy transfer (`postMessage(..., [buf.buffer])`) so WASM linear memory is never detached.
   - Executes camera/Follow-Me math (`camera.rs`), DAG layout (`layout.rs`), orthogonal routing (`geometry.rs`), expression parsing (`workflow.rs`), hybrid search (`search.rs`), and deterministic Live Call Cue matching (`cue_engine.rs`) off the main thread.
   - No duplicated TypeScript fallback engines exist; WASM compilation is mandatory.
2. **React-Free Canvas2D Engine (`apps/web/src/canvas/engine-controller.ts` & `renderer.ts`)**:
   - Owns the `requestAnimationFrame` loop and `ResizeObserver` outside React state so pan/zoom and animations never trigger React re-render storms.
   - Draws the adaptive dot grid, frames, connectors, ink strokes, marquee selection, cursors, and Canvas2D LOD primitives.
   - Supports **Low-Power Mode** (caps DPR at `1.0`, lowers `MAX_MOUNTED_DOM_NODES` from `120` to `40`, strips blur filters and spring animations, throttles non-essential motion).
3. **Culled Interactive DOM Overlay (`apps/web/src/nodes/NodeOverlayLayer.tsx`)**:
   - Mounts interactive React components (Sticky, Markdown, Checklist, MiniApp, PDF, Video, CodeCell, Kanban, Frame) only for viewport-visible nodes above the LOD threshold.
   - `CodeCellNode` executes user snippets strictly inside an opaque-origin `<iframe sandbox="allow-scripts">` (never `allow-same-origin` or `new Function`) with a `1000 ms` timeout and strict `event.source` / `event.origin === "null"` checks.
   - `PdfNode` loads `/pdfjs/pdf.worker.min.mjs` locally (zero runtime CDN dependencies).

---

## 2. State Management & Workspace Modes

Client state is partitioned into modular Zustand stores decoupled from the render loop:

- `useCameraStore`: viewport camera, dimensions, and Follow-Me peer ID.
- `useSelectionStore`: selected node IDs, selected edge ID, and active tool.
- `useModeStore`: `mode` (`corporate` | `focus` | `meeting`), `companySegment` (`sales` | `engineering` | `product_ops` | `agencies` | `regulated_enterprise`), `lowPower`, `focusTargetNodeId`, `xpHudEnabled`, `theme`, and `soundEnabled`.
- `useMeetingStore`: call clock, active cue card, pin/snooze/auto-switch state, `"Up Next"` queue, transcript log, and rule synchronization.

---

## 3. Nested Yjs CRDT v2 & Offline-Tolerant Persistence

- **CRDT Schema v2 (`packages/sync/src/crdt-doc.ts`)**: Nodes store scalar properties in nested `Y.Map`s, prose/code in `Y.Text`, and structured lists in `Y.Array<Y.Map>`. Edits emit granular `BoardDelta` events (`upsertedIds`, `removedIds`, `geometryChangedIds`, `edgesChanged`, `strokesChanged`, `cueRulesChanged`).
- **Private vs. Team Cue Rules**: Team-shared cue rules sync through `doc.getArray("cueRules")`. Private presenter battlecards stay exclusively in per-user IndexedDB locally (or user-scoped `private_cue_rules` in PostgreSQL) and never enter the shared Yjs document.
- **IndexedDB & Offline Session Queue (`packages/sync/src/idb-store.ts`)**: Appends binary updates immediately and runs serialized compaction. When a short-lived auth ticket expires offline (`4401`), local edits remain editable and queue in IndexedDB without reconnect storms until re-authenticated.
- **Content-Addressed Media Blobs**: Files are hashed with SHA-256 and stored outside the CRDT in either local disk (`DiskBlobStore`) or S3/R2/MinIO (`S3BlobStore`). Uploads verify MIME types via magic bytes against a strict allowlist (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`, `video/webm`, `audio/webm`), compute streaming SHA-256, and serve downloads with `X-Content-Type-Options: nosniff` and sanitized `Content-Disposition: attachment`.

---

## 4. Multi-Tenant Backend, Security & Horizontal Scale

- **Database & RBAC (`packages/db`)**: PostgreSQL 16 schema (`0001_init.sql`) managed with Drizzle ORM across `users`, `organizations`, `org_memberships`, `workspaces`, `boards`, `board_memberships`, `board_share_tokens`, `ws_tickets`, `magic_link_tokens`, `board_snapshots`, `board_updates`, `room_checkpoints`, `blob_objects`, `comments`, `comment_mentions`, `private_cue_rules`, `webhooks`, `webhook_deliveries`, `integration_connections`, `integration_links`, `scim_tokens`, and `audit_logs`. Enforces a 5-role hierarchy (`owner > admin > editor > commenter > viewer`) sharing `BoardRole` from `@velocanvas/sync`.
- **Hardened Sync Server (`apps/sync-server`)**:
  - Enforces `ALLOWED_ORIGINS`, `maxPayload: 2 MiB`, per-connection rate limiting (`1008` close on abuse), 25 s ping/pong heartbeats, 60 s idle room eviction, and deduplicated `loadingRooms` creation.
  - Authenticates WebSocket upgrades via short-lived single-use tickets (`POST /tickets` in community mode; `ws_tickets` / Ed25519 JWTs in multi-tenant mode) or revocable viewer-only `?share=` tokens. Never accepts `?pass=` or `?mode=view` bypasses.
  - Supports `STORAGE_BACKEND=disk|postgres` (compaction serialized with `pg_advisory_xact_lock`) and optional Redis Pub/Sub horizontal fanout with live revocation channels (`revoke_share`, `revoke_user` closing open sockets with `4403`).
- **Live Meeting Co-Pilot & Caption Bridge**:
  - Browser `apps/caption-extension/` (strict Manifest V3, no `<all_urls>`, no `tabCapture`) reads Google Meet / MS Teams live captions via debounced `MutationObserver`, deduplicates rolling text in `CaptionDeduplicator`, and bridges chunks to the VeloCanvas tab over a nonce-authenticated channel.
  - Call audio/video sits behind `CallTransport` (P2P WebRTC default; optional Zoom Meeting SDK Component View and LiveKit SFU).

---

## 5. Open-Core Boundary (`ee/enterprise/`)

- Core MIT packages define `EnterpriseProvider` and `noopEnterpriseProvider` inside `@velocanvas/sync`.
- Standalone `ee/enterprise/` (with its own `package.json`, `tsconfig.json`, and proprietary `LICENSE-EE`) implements:
  - Offline Ed25519 license verification (`src/license.ts`) with feature flags (`saml`, `scim`, `audit_siem`) and 30-day renewal warnings.
  - SAML 2.0 assertion verifier (`src/saml.ts`) with XSW guards (single assertion, single signature, unique IDs, matching reference URI), XXE blocking, Audience/InResponseTo/clock-skew checks, and JIT mapping.
  - SCIM 2.0 `/Users` & `/Groups` handler (`src/scim.ts`) with session revocation and live disconnect events.
  - Structured SIEM Audit Logger (`src/audit.ts`) supporting JSONL, ArcSight CEF (`formatCefEvent`), and signed webhook streaming.
- Core builds, tests, and runs cleanly if `ee/` is physically removed.

---

## 6. Deployment Topologies

1. **Single-Node Community**: `apps/sync-server` with `STORAGE_BACKEND=disk` (e.g., Render Blueprint `render.yaml` with persistent disk or standalone container).
2. **Self-Hosted Docker Compose Appliance (`docker-compose.yml`)**: `caddy` (or `deploy/nginx/velocanvas.conf`), `web`, `sync-server`, `postgres:16-alpine`, `minio`, and optional `--profile ha` `redis:7-alpine`. Backed up and verified via `scripts/backup-appliance.sh [--verify]`.
3. **High-Availability Kubernetes (`deploy/helm/velocanvas/`)**: Helm v2 chart with Deployments (`livenessProbe` `/health`, `readinessProbe` `/ready`, graceful `preStop` drain), Services, WebSocket-tuned Ingress, HPAs, PDBs, NetworkPolicy, and optional Prometheus `ServiceMonitor`.

> **Deferred Security Feature:** True cryptographic client-side E2EE is not yet implemented and is intentionally excluded from UI claims and documentation.
