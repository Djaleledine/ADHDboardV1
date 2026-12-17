# VeloCanvas — Engineering Architecture

## 1. Hybrid Rendering Pipeline (60 FPS @ 10,000+ Nodes)
Mounting thousands of interactive HTML DOM elements simultaneously causes layout thrashing and frame drops. VeloCanvas solves this with a strict two-layer hybrid architecture:

1. **Spatial Index in a Dedicated Web Worker (`apps/web/src/workers/spatial.worker.ts`)**:
   - Hosts the compiled Rust/WASM `crates/canvas-core` engine backed by `rstar::RTree` (STR bulk-loaded).
   - Every camera move queries `viewport_cull(minX, minY, maxX, maxY)` off the UI thread.
   - If the WASM bundle has not been compiled yet in a fresh checkout, the worker transparently falls back to `fallback-engine.ts` (a spatial hash-grid + identical routing/ink/BM25+vector implementation).
2. **Canvas2D Vector & LOD Layer (`apps/web/src/canvas/renderer.ts`)**:
   - Draws the adaptive dot grid, presentation frames, smart orthogonal connectors, pressure-sensitive ink strokes, marquee selection, and screen-space multiplayer cursors.
   - When `camera.zoom < 0.28` (`DOM_LOD_THRESHOLD`) or visible nodes exceed `160` (`MAX_MOUNTED_DOM_NODES`), all visible cards render as lightweight rounded Canvas2D LOD primitives.
3. **Culled Interactive DOM Overlay (`apps/web/src/nodes/NodeOverlayLayer.tsx`)**:
   - Mounts interactive React components (Markdown, PDF, Video, CodeCell, Kanban, Sticky) **only** for the subset of nodes currently intersecting the viewport above the LOD threshold.

## 2. Local-First CRDT & Content-Addressed Blob Store
- **CRDT State (`packages/sync/src/crdt-doc.ts`)**: Uses Yjs (`Y.Doc` with typed `Y.Map` collections for `nodes`, `edges`, and `strokes`) + `Y.UndoManager` scoped to `"local"` transactions.
- **IndexedDB Persistence (`packages/sync/src/idb-store.ts`)**: Appends every binary Yjs update immediately to the `updates` object store and compacts into a merged snapshot in `snapshots` every 50 updates.
- **Media Outside the CRDT (`packages/sync/src/blob-store.ts` & `apps/sync-server/src/blob-store.ts`)**: PDFs and videos are hashed via Web Crypto SHA-256, stored locally in IndexedDB (`velocanvas-blob-store`), and synced over immutable HTTP `PUT/GET /blobs/:hash` endpoints with server-side SHA-256 verification. Only the 64-character hash is stored inside the CRDT node.

## 3. Offline Hybrid Search (BM25 + Dense Vector RRF)
- Implemented in `crates/canvas-core/src/search.rs` (and mirrored in `fallback-engine.ts`).
- Indexes titles (2.5× weight), tags (2.0× weight), body text, code, Kanban cards, and extracted PDF text (`pdfjs-dist`).
- Combines Okapi BM25 (`k1 = 1.5, b = 0.75`) with cosine similarity over 128-dimensional local character trigram vectors (or external 384-d ONNX/Transformers.js embeddings) using Reciprocal Rank Fusion (RRF).
