# ADHDboardV1 — Rust-First 60 FPS Infinite Whiteboard & Hyperfocus Studio

[![Rust/WASM Core](https://img.shields.io/badge/Core-Rust%20%2F%20WASM-orange?logo=rust)](crates/canvas-core)
[![Local-First CRDT](https://img.shields.io/badge/Sync-Yjs%20CRDT%20%2B%20IndexedDB-38bdf8)](packages/sync)
[![Offline PWA](https://img.shields.io/badge/Mobile-Offline%20PWA%20%2B%20Voice-10b981)](apps/web/public/manifest.json)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-8b5cf6)](.github/workflows/ci.yml)

**Think spatially. Stay in flow. Never lose a thought.**

**ADHDboardV1** is a blazing-fast, local-first multiplayer infinite whiteboard engineered with a **Rust/WebAssembly spatial core**, **1-click Hyperfocus Pomodoro mode**, **mobile Voice-to-Card capture**, **live data-flow arrows**, and **true offline PWA sync**.

> **New here?** Read **[LAUNCH_AND_GITHUB.md](./LAUNCH_AND_GITHUB.md)** to run locally & push to GitHub, **[HOSTING_FREE.md](./HOSTING_FREE.md)** to host free with friends, and **[PRODUCT_PITCH.md](./PRODUCT_PITCH.md)** for the full positioning & launch kit.

---

## Why ADHDboardV1?
- **Instant Brain Dump → Instant Order**: Drop sticky notes, checklists, Kanban boards, code cells, PDFs, or videos anywhere—then hit **Rust DAG Auto-Organize** or **Resolve Overlaps** to spring-glide chaos into structure.
- **1-Click Hyperfocus Mode**: Hide every distracting toolbar and lock onto your active card with a floating 25-minute Pomodoro sprint timer.
- **Mobile Companion Built for Speed**: Install on your phone as an offline PWA with **Voice-to-Card dictation**, **Swipe-to-Complete tasks**, **Rust Smart Sketch Pad** (draw shapes with your finger → convert to board cards), and two-finger pinch-zoom + 2-finger tap Undo.
- **Live Data-Flow Workflows**: Connect Checklists, Counters, and scientific Rust-parsed Calculators with animated arrows (`flow`, `pulse`, `spark`) and propagate live numbers across your board automatically.
- **Multiplayer Without Friction**: Live cursors, **Follow Me** peer spotlight, threaded `@mention` comments, Time-Travel checkpoints, `?mode=view` read-only share links, optional room passcodes, and WebSocket rate-limiting.

---

## Rust-First Engine (`crates/canvas-core`)
All heavy geometry, layout, gesture, math, analytics, and render-buffer work lives in Rust/WASM inside a dedicated Web Worker (with automatic 1:1 TypeScript parity if WASM isn't pre-compiled):

| Rust Module | Responsibility |
| :--- | :--- |
| `rtree.rs` | `rstar` 2D R-Tree spatial index (`0.09ms` culling across 10,000 nodes) |
| `render_buf.rs` | Flat `Float32Array` stride-6 render command buffer + $O(k \log n)$ incremental R-Tree diffing |
| `geometry.rs` | Obstacle-aware orthogonal connector routing + single-call batch routing |
| `layout.rs` | Arrow- & label-aware DAG auto-organize, align/distribute, and magnetic smart snap guides |
| `workflow.rs` | Sandboxed recursive-descent math parser (zero `eval`), critical-path DAG stats, and live `propagate_data_flow` |
| `gesture.rs` | Freehand shape recognizer (`circle`, `rectangle`, `triangle`, `line`), two-finger pinch-zoom solver, swipe classifier |
| `analytics.rs` | Single-pass BFS cluster analyzer, task velocity/overdue tracker, and iterative AABB collision resolver |
| `ink.rs` & `search.rs` | Douglas-Peucker + Catmull-Rom ink pipeline & offline hybrid BM25 + vector search |

---

## Quick Start (60 Seconds)
```bash
pnpm install
pnpm build:wasm              # Optional: compile Rust/WASM core (falls back to TS parity if skipped)
node scripts/verify-core.mjs # Verify all 73 core files, RPC contracts & 10k-node culling
pnpm dev                     # Web app at http://localhost:3000 + Sync server at :4444
```

## Documentation Map
- **[LAUNCH_AND_GITHUB.md](./LAUNCH_AND_GITHUB.md)** — Local setup (Windows/Mac/Linux), phone testing, and pushing to GitHub with CI.
- **[PRODUCT_PITCH.md](./PRODUCT_PITCH.md)** — Sales pitch, feature comparison matrix, monetization ideas, and launch posts (Product Hunt, Reddit, X).
- **[HOSTING_FREE.md](./HOSTING_FREE.md)** — Deploy live for $0 on Vercel + Render and share room links with friends.
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Deep dive into the monorepo, Yjs CRDT protocol, and Rust/WASM worker bridge.
