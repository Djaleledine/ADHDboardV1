# VeloCanvas — Step-by-Step Production Plan

A hands-on engineering blueprint to build **VeloCanvas**—a 60 FPS multiplayer local-first infinite canvas powered by TypeScript, CRDTs, and Rust/WASM.

---

## 1. Prerequisites & Toolchain Setup
- **Frontend:** Node.js 22+, `pnpm`, Next.js 15 / React 19, TypeScript `strict: true`.
- **Rust/WASM:** `rustup` + `wasm-pack` + `wasm-bindgen`.
- **Core Libraries:** `loro-crdt` or `yjs`, `idb` (IndexedDB wrapper), `rstar` (Rust R-tree), `pdfjs-dist` (PDF cards).
- **Testing:** Vitest, `wasm-bindgen-test`, Playwright (multi-tab multiplayer E2E tests).

---

## 2. Target Repository Directory Layout

```text
velocanvas/
├── apps/web/
│   ├── src/canvas/           # Camera matrix, viewport culling, Canvas2D/WebGL renderer
│   ├── src/nodes/            # Sticky, Markdown, PDF, Video, CodeCell, Connector nodes
│   ├── src/workers/          # Web Worker hosting Rust/WASM spatial index + search
│   └── src/app/              # Next.js routes & multiplayer room shell
├── crates/canvas-core/       # Rust R-tree (rstar), spline/arrow routing, geometry
├── apps/sync-server/         # Lightweight Node/Rust WebSocket CRDT relay
└── tests/                    # Spatial benchmarks & Playwright 2-client sync tests
```

---

## 3. Step-by-Step Build Blueprint

### Phase 0: Monorepo, Rust/WASM Bridge & CI
1. Set up `pnpm` workspace + `crates/canvas-core` compiling to `apps/web/src/wasm/`.
2. Load the WASM module inside a dedicated **Web Worker** so spatial queries never block the 60 FPS UI thread.
- **Definition of Done:** `pnpm build` compiles Rust->WASM and Next.js cleanly in CI.

### Phase 1: Core Vertical Slice — Infinite Camera & Rust R-Tree Viewport
1. Implement world-to-screen / screen-to-world 2D affine camera transforms (pan + cursor-centered zoom).
2. Store node bounding boxes in Rust `rstar` R-tree; query only visible nodes on each frame (`viewport_cull`).
3. Render 10,000 synthetic nodes on HTML5 Canvas2D/WebGL with smooth zoom and drag selection.
- **Definition of Done:** Panning and zooming across 10,000 nodes stays locked at `<16.6ms` frame time.

### Phase 2: Mixed-Media Nodes & Freehand Vector Drawing
1. Implement hybrid rendering: Canvas layer for connectors/shapes/freehand strokes + culled HTML DOM overlay layer for interactive Markdown, PDF, Video, and CodeMirror cards.
2. Add pressure-sensitive freehand ink smoothing (Catmull-Rom / Douglas-Peucker simplification) + smart orthogonal connectors between nodes.
- **Definition of Done:** Drop a PDF, Markdown note, and vector arrow onto the canvas and connect them smoothly.

### Phase 3: Local-First Persistence & CRDT Multiplayer
1. Model canvas nodes, edges, and freehand strokes inside a CRDT (`Loro` or `Yjs` `Y.Map` + `Y.Array`).
2. Persist CRDT binary snapshots & incremental updates to **IndexedDB** on every local edit.
3. Build `apps/sync-server` (WebSocket relay) broadcasting CRDT deltas and ephemeral **Awareness** state (live multiplayer cursors & selections).
- **Definition of Done:** Open two browser tabs, go offline in Tab B, edit both, reconnect Tab B, and verify zero-conflict merge via Playwright.

### Phase 4: Offline Semantic Search & Export
1. Index node text and PDF text locally using a lightweight in-browser embedding model (`Transformers.js` / ONNX WebGPU) or BM25+vector index in WASM.
2. Add `Cmd/Ctrl+K` spatial jump-to-node search and Markdown/SVG/PNG board export.
- **Definition of Done:** Search by concept offline and smoothly animate the camera directly to the matching cluster.

### Phase 5: Polish & v1.0 Release
1. Add presentation frames, keyboard shortcuts, and Docker self-hosting image for `sync-server`.

---

## 4. Common Engineering Pitfalls & How to Avoid Them
- **Putting 5,000 DOM elements on screen at once:** Only mount DOM overlays for nodes currently inside the camera viewport; render distant/zoomed-out nodes as simplified Canvas rectangles.
- **Storing full-res images/PDFs inside the CRDT document:** Store only content-addressed blob hashes inside the CRDT and sync binary media separately via chunked blob transfer.

---

## 5. Curated Learning & Reference Resources
- **Local-First Software: You Own Your Data, in spite of the Cloud** — Ink & Switch (`https://www.inkandswitch.com/local-first/`)
- **How Figma's Multiplayer Technology Works** — Evan Wallace (`https://www.figma.com/blog/how-figmas-multiplayer-technology-works/`)
- **Yjs Documentation** — `https://docs.yjs.dev/` & **Loro CRDT** — `https://loro.dev/`
- **tldraw Open-Source Architecture** — `https://github.com/tldraw/tldraw`
- **Rust `rstar` R-Tree Crate** — `https://docs.rs/rstar/`
- **MDN IndexedDB & Web Workers APIs** — `https://developer.mozilla.org/`
