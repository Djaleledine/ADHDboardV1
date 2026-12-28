# VeloCanvas — Local-First Rust/WASM Infinite Canvas & Live Meeting OS

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Rust/WASM Core](https://img.shields.io/badge/Core-Rust%20%2F%20WASM-orange?logo=rust)](crates/canvas-core)
[![Local-First CRDT](https://img.shields.io/badge/Sync-Yjs%20CRDT%20v2%20%2B%20IndexedDB-38bdf8)](packages/sync)
[![Self-Hosted](https://img.shields.io/badge/Deploy-Docker%20Compose%20%2B%20Helm-10b981)](docker-compose.yml)

**Think spatially. Stay in flow. Run live calls from your canvas.**

**VeloCanvas** is an open-core, local-first multiplayer infinite whiteboard built on a **mandatory Rust/WebAssembly engine**, **nested Yjs CRDT v2 sync**, **workspace modes** (including a respectful, distraction-free **Focus / ADHD Mode** toggle), **5 Company-Type Tabs**, and a deterministic **Live Call Cue Deck**—engineered to stay responsive on modest hardware (including 4 GB RAM Chromebooks and VDI sessions).

> **Positioning & Transparency:** Read **[GAME_CHANGERS.md](./GAME_CHANGERS.md)** for competitive differentiation, milestone transparency, and B2B playbooks.

---

## Core Capabilities

- **Mandatory Rust/WASM Spatial Core (`crates/canvas-core`)**: All R-Tree culling, incremental spatial diffs, stride-8 render buffers, camera/Follow-Me math, DAG auto-layout, orthogonal routing, ink smoothing, hybrid BM25+vector search, workflow math, and cue matching execute in compiled Rust/WASM inside a dedicated Web Worker—with zero duplicated TypeScript fallback engines.
- **Workspace Modes & Low-Power Toggle**:
  - **Corporate Mode**: Clean spatial collaboration toolbar with minimal visual noise.
  - **Focus / ADHD Mode**: First-class distraction-reduction toggle that dims peripheral cards, locks focus onto the active task, and offers a Pomodoro sprint timer with optional XP HUD.
  - **Meeting Mode**: Activates the Live Call Cue Deck, docked Call Bar, and presenter quick-switch controls.
  - **Low-Power Mode**: Auto-detects constrained devices (`hardwareConcurrency <= 4`, `deviceMemory <= 4`, or sustained >20 ms frames), caps DPR at `1.0`, lowers mounted DOM cap (`120 -> 40`), and disables blur/spring animations.
- **5 Company-Type Tabs**: Tailored starter templates, toolbar ordering, and cue-pack defaults for **Sales**, **Engineering**, **Product Ops**, **Agencies**, and **Regulated Enterprise**.
- **Live Call Cue Deck (Bot-Free)**: Deterministic Rust/WASM keyword, synonym, and elapsed-call timer triggers (`cue_engine.rs`) with:
  - GPU-composited **Cue Stage**, quick switcher (`1–9`, `←/→`), and Pin / `"Up Next"` anti-interruption queuing.
  - **Screen-share-safe Private Pop-Out HUD** (`Document Picture-in-Picture` with popup fallback); private battlecards stay strictly in per-user storage and never enter shared Yjs CRDT rooms.
  - Pluggable transcript sources including local mic, BYOK streaming STT, dry-run simulator, and a lightweight **Manifest V3 Chrome Extension** (`apps/caption-extension/`) reading Google Meet and Microsoft Teams live captions without meeting bots.
- **Hardened Multiplayer & Self-Hosting**:
  - Signed short-lived WebSocket tickets (no `?pass=` or `?mode=view` bypasses), `ALLOWED_ORIGINS` validation, server-side RBAC enforcement (`owner`, `admin`, `editor`, `commenter`, `viewer`), and revocable expiring viewer `?share=` links.
  - Content-addressed blob storage with magic-byte MIME verification, streaming SHA-256, `X-Content-Type-Options: nosniff`, and attachment disposition.
  - Self-hosted Docker Compose appliance (`docker-compose.yml` with Caddy, Nginx config, PostgreSQL 16, MinIO, optional Redis HA profile) and Kubernetes Helm v2 chart (`deploy/helm/velocanvas/`).

> **Security Note:** Cryptographic end-to-end encryption (E2EE) is currently deferred and is **not** claimed. No SOC 2 or ISO 27001 certification is claimed prior to independent audit.

---

## Rust-First Engine (`crates/canvas-core`)

| Rust Module | Responsibility |
| :--- | :--- |
| `rtree.rs` | `rstar` 2D R-Tree spatial index with incremental `apply_spatial_diff` updates |
| `render_buf.rs` | Flat stride-8 `Float32Array` render command buffer transferred zero-copy from worker |
| `camera.rs` | Affine transforms, zoom clamping (`[0.05, 4.0]`), spring fly-to, and safe Follow-Me math |
| `cue_engine.rs` | Deterministic word-boundary keyword/synonym matcher, cooldowns, priority ranker, and timer wheel |
| `geometry.rs` | Obstacle-aware orthogonal connector routing and batch edge routing |
| `layout.rs` | Arrow- and label-aware DAG auto-organize, alignment, distribution, and snap guides |
| `workflow.rs` | Sandboxed recursive-descent expression parser (zero `eval`), DAG sort, and live data-flow propagation |
| `gesture.rs` | Freehand shape recognizer, two-finger pinch-zoom solver, and swipe classifier |
| `analytics.rs` | Single-pass BFS cluster analysis and iterative AABB overlap resolution |
| `ink.rs` & `search.rs` | Douglas-Peucker + Catmull-Rom ink pipeline and offline hybrid BM25 + vector search |

---

## Open-Core Licensing

- **Core (MIT License — [`LICENSE`](./LICENSE))**: `apps/web`, `apps/sync-server`, `apps/caption-extension`, `packages/sync`, `packages/db`, `crates/canvas-core`, and deployment configs. Core builds, tests, and runs cleanly with `ee/` deleted.
- **Enterprise (`ee/enterprise/` — [`LICENSE-EE`](./ee/enterprise/LICENSE-EE))**: Standalone proprietary package providing offline Ed25519 license verification, SAML 2.0 SSO (with XSW/XXE guards), SCIM 2.0 provisioning (with live WebSocket revocation), and SIEM audit log export (JSONL, ArcSight CEF, signed webhooks).

---

## Quick Start

```bash
pnpm install
pnpm build:wasm     # Required: compiles crates/canvas-core to apps/web/public/wasm
pnpm dev            # Web app (http://localhost:3000) + Sync server (http://localhost:4444)
```

For production self-hosting:
```bash
docker compose up -d                 # Single-node appliance (Caddy + Web + Sync + Postgres + MinIO)
docker compose --profile ha up -d    # Adds Redis Pub/Sub for horizontal sync fanout
./scripts/backup-appliance.sh --verify
```

---

## Documentation Map

- **[GAME_CHANGERS.md](./GAME_CHANGERS.md)** — Differentiators, milestone transparency, and B2B playbooks.
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Deep dive into the Rust/WASM worker, CRDT v2, multi-tenant Postgres/S3/Redis backend, and open-core `ee/` boundary.
- **[LAUNCH_AND_GITHUB.md](./LAUNCH_AND_GITHUB.md)** — Local setup (Windows/Mac/Linux), Rust/WASM build, and CI pipeline.
- **[HOSTING_FREE.md](./HOSTING_FREE.md)** — Low-cost / free starter hosting on Vercel + Render and self-hosted Docker Compose deployment.
- **[PRODUCT_PITCH.md](./PRODUCT_PITCH.md)** — Positioning, competitive comparison, and transparent launch copy.
