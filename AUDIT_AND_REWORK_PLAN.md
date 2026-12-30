# VeloCanvas — Full Forensic Bug Audit, Cleanup Report & Rework Implementation Plan

> **Audit Date:** 2026-12-29  
> **Branch / Baseline:** `feat/velocanvas-v2` (audited right after `639043d`)  
> **Scope:** Complete codebase scan across Desktop PC, Mobile Web App (`/m/*`), CSP/Hydration, Scroll/Wheel mechanics, Overlay layout & z-index stacking, Boot/Loading progress, Authentication/Login entry points, Dark/Light/AMOLED theming, QR Pairing & Camera Scanner, Performance/Optimization hazards, and Repository Cleanup.  
> **Mode:** Scan + Outdated File Cleanup + Complete Implementation Plan ONLY (no feature/fix code changes made yet — ready for approval before execution).

---

## Executive Summary — Root-Cause Matrix

Every symptom reported in live testing maps directly to verified defects in the current codebase:

| Severity | User-Reported Symptom | Verified Root Cause(s) in Code | Exact File(s) & Line(s) |
| :--- | :--- | :--- | :--- |
| **P0 (Blocker)** | **"On mobile everything is behind a loading screen"** & frozen static pages | **CSP Nonce Hydration Blackout:** `middleware.ts` emits `script-src 'self' 'nonce-<rand>' 'strict-dynamic' 'wasm-unsafe-eval'`, while `app/layout.tsx` does not opt into dynamic rendering (`await headers()` / `connection()`). All 28 statically generated pages (`/`, `/m`, `/m/demo`, `/m/pair`, `/m/capture`, `/m/focus`, `/m/remote`, `/demo`, `/signup`, `/pricing`, `/trust`, etc.) ship `<script>` tags **with NO `nonce` attribute**. Under CSP3, `'nonce-...'` + `'strict-dynamic'` **nullifies `'self'`**, causing Chrome/Safari/Firefox to **block every Next.js JS bundle** so React never hydrates and every `<Suspense fallback="Loading…">` stays frozen forever! | `apps/web/src/middleware.ts:111`, `apps/web/src/app/layout.tsx:37-55` |
| **P0 (Blocker)** | **Pages cannot scroll vertically** (`/login`, `/pricing`, `/trust`, `/settings/*`, `/dashboard`, `/demo`) | `globals.css` sets `html, body { overflow: hidden; }` globally and ONLY unlocks scrolling for `.vc-hub-scroll`, which exists on `/` (`page.tsx:158`) and **nowhere else**. | `apps/web/src/app/globals.css:6-23`, `apps/web/src/app/page.tsx:158` |
| **P0 (Blocker)** | **"On PC when I scroll inside something the whole page moves"** | 1) React's synthetic `onWheel={handleWheel}` uses a **passive** wheel listener so `e.preventDefault()` silently fails and the page scrolls anyway.<br>2) `handleWheel` **never checks** whether `e.target` is inside a scrollable card/textarea/drawer/modal.<br>3) `Math.abs(e.deltaY) >= 4` treats every normal mouse-wheel vertical scroll as canvas zoom.<br>4) Only 1 of 25+ scrollable UI components (`TaskModeDrawer.tsx:190`) stops wheel propagation; all 10 node types and modals leak wheel events straight into `CanvasViewport`. | `apps/web/src/canvas/CanvasViewport.tsx:1277-1289, 2521`, `apps/web/src/nodes/*.tsx`, `apps/web/src/components/*.tsx` |
| **P0 (Blocker)** | **"Infinite loading with no progress bar"** | 1) `SpatialWorkerClient.rpc()` has **no timeout** — if `/wasm/canvas_core.js` or `.wasm` hangs in Safari/WebView/SW cache, `await spatial.init()` hangs forever.<br>2) `idb.load()` has **no timeout or `onblocked` recovery**.<br>3) `RoomClientLoader.tsx` & `/m/room/[roomId]` show static text with **zero progress bar**, zero boot-stage indicators, and no retry/skip-to-local escape hatch. | `apps/web/src/workers/spatial-client.ts:145-160`, `apps/web/src/hooks/useWorkspace.ts:538-618`, `apps/web/src/app/room/[roomId]/RoomClientLoader.tsx:13-31`, `apps/web/src/app/m/room/[roomId]/page.tsx:112` |
| **P0 (Blocker)** | **"Mobile version of the board is shit, stuff not appearing, not optimized"** | 1) Hardcoded `cameraRef = { x: 40, y: 40, zoom: 0.85 }` **never auto-fits** board nodes on load — desktop boards sit completely off-screen!<br>2) No `ResizeObserver` on canvas container — `100dvh` flex settle leaves `<canvas>` at `1×1` or clipped.<br>3) Renderer draws bare grey boxes with 1 truncated 64-char line: **zero edges/arrows**, **zero ink strokes**, **zero images** (draws literal `"image"` text), no sticky colors, no word wrapping, no checklist/kanban/calculator/code previews.<br>4) Cannot drag/move or delete cards; `MobileBottomSheet` only edits `sticky` and `markdown` and renders every other node type as a dead `<p>` string.<br>5) `QuickAdd` FAB uses `window.innerWidth/Height / 2` instead of canvas container rect.<br>6) Auto-organize ignores `node.width`/`height` (overlapping pileups). | `apps/web/src/components/mobile/MobileBoardCanvas.tsx:48-61, 116, 159-270, 602, 701-705`, `apps/web/src/app/m/room/[roomId]/page.tsx:304-317` |
| **P0 (Blocker)** | **"QR code scan does not work"** | **Triple failure:**<br>1) **PC QR generator breaks in production:** `PairMobileModal.tsx:32,88` caps QR matrix at Version 4 (**78 bytes max**), while `/api/companion/pair` emits a **107-byte** URL (`https://adhdboardv1.vercel.app/m/pair?code=<64-hex>`), so `encodeQrMatrix()` **always returns `null`** and never renders a QR SVG!<br>2) **Phone `/m/pair` has ZERO camera scanner:** Only a plain text `<input>` to paste a 64-char hex string manually — zero `getUserMedia`, zero `BarcodeDetector`, zero QR decoding.<br>3) **DB-less dead end:** `/api/companion/pair` & `/claim` return 401/503 when `DATABASE_URL` is unset, with no direct room-sync QR fallback. | `apps/web/src/components/companion/PairMobileModal.tsx:22-33, 86-89`, `apps/web/src/app/m/pair/page.tsx:121-146`, `apps/web/src/app/api/companion/pair/route.ts` |
| **P1 (High)** | **"Where is the login?"** | Zero Login / Sign Up / Account / Dashboard links in `/room/[roomId]` (`TopBar.tsx`) or anywhere inside `/m/*` (`MobileAppShell.tsx`, `/m/page.tsx`). Mobile visitors to `/` are 307-redirected to `/m` where no login link exists. Clicking `/m/boards` redirects to `/login` which returns 503 when `DATABASE_URL` isn't attached yet. | `apps/web/src/components/TopBar.tsx`, `apps/web/src/components/mobile/MobileAppShell.tsx`, `apps/web/src/app/m/page.tsx`, `apps/web/src/middleware.ts:206-211, 260-274` |
| **P1 (High)** | **"Dark / light mode toggle is missing"** | 1) Only exists buried inside `TopBar`'s overflow "More" menu (`TopBar.tsx:615`) on `/room/[roomId]`. Completely absent from `/`, `/demo`, `/m`, `/m/*`, `/login`, `/signup`, `/dashboard`, `/pricing`, `/trust`, `/settings/*`, `/legal/*`.<br>2) `layout.tsx:39` hardcodes `className="dark"` with no pre-paint theme hydrator.<br>3) `useModeStore.ts:56-60` ignores `"amoled"`.<br>4) **330 hardcoded dark-only Tailwind classes** (`bg-slate-900`, `text-slate-100`, `border-slate-700`) across 25 components ignore `html.light`. | `apps/web/src/app/layout.tsx:39`, `apps/web/src/components/TopBar.tsx:615`, `apps/web/src/stores/useModeStore.ts:56-60`, 25 files in `apps/web/src/components/` |
| **P1 (High)** | **"There are overlays problems"** | 6 overlapping fixed-position collision zones (`TopBar` vs `CallDock`/`HyperfocusOverlay`/`FloatingSelectionToolbar`; `Inspector` vs `CommentsDrawer`; `Minimap` vs `CueStage` vs `DlpWatermarkOverlay`; `SandboxBanner` vs Workshop bar vs `PresentationMode` vs `Toast`), plus `TopBar` backdrop `z-30` sits below `z-40` toolbars, and flat `z-50` modals compete with `Toast`/`HyperfocusOverlay`. | `CanvasViewport.tsx:2948, 3102`, `TopBar.tsx:272, 284`, `FloatingSelectionToolbar.tsx:46, 60`, `Inspector.tsx:80, 291`, `CommentsDrawer.tsx:198`, `CallDock.tsx:537`, `CueStage.tsx:239`, `Minimap.tsx:72, 102`, `SandboxBanner.tsx:94` |
| **P1 (Perf)** | **Performance & optimization hazards** | 1) `CanvasViewport.tsx` is a **3,408-LOC monolith** with dozens of states causing broad tree re-renders.<br>2) `useWorkspace.ts:530` rebuilds and clones full board snapshot on every single Yjs keystroke.<br>3) `MobileBoardCanvas.tsx:180-186` calls `window.getComputedStyle()` **7 times on every animation frame / pointermove**.<br>4) 3 built modules (`stencils/cloud-icons.ts`, `useCanvasActions.ts`, `usePointerGestures.ts`) remain unwired; `canvas2d-static-layer.ts` is only referenced in unit tests. | `CanvasViewport.tsx`, `useWorkspace.ts:528-532`, `MobileBoardCanvas.tsx:81-85, 180-186` |

---

## Part 1 — Repository Cleanup Completed

Verified zero imports/references across `apps/`, `packages/`, `tests/`, `scripts/`, and `.github/` before removing **11 obsolete/duplicate files**:

| Removed Path | Reason |
| :--- | :--- |
| `render.yaml` | Obsolete Render.com free-tier config; superseded by `railway.toml` + `apps/web/vercel.json`. |
| `HOSTING_FREE.md` | Obsolete pre-Railway free-hosting guide. |
| `LAUNCH_AND_GITHUB.md` | Obsolete v1 launch notes; superseded by `docs/EU_LAUNCH_RUNBOOK.md` and `README.md`. |
| `PRODUCTION_PLAN.md` | Obsolete v1 production plan; superseded by `prod_version.md`. |
| `AUDIT_V2.md` | Pre-Wave 1 audit; superseded by this fresh audit (`AUDIT_AND_REWORK_PLAN.md`). |
| `new_things.md` | Completed ideation scratchpad whose features were merged into VeloCanvas. |
| `docs/superpowers/plans/2026-12-27-milestone-1-core-rust-security.md` | Historical completed Dec 27 planning draft. |
| `docs/superpowers/plans/2026-12-27-milestone-1-modes-meeting-copilot.md` | Historical completed Dec 27 planning draft. |
| `docs/superpowers/plans/2026-12-27-milestones-2-3-enterprise-scale.md` | Historical completed Dec 27 planning draft. |
| `docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md` | Historical completed Dec 27 design spec. |
| `apps/web/src/canvas/CommandPalette.tsx` | Unused duplicate of `apps/web/src/components/CommandPalette.tsx` (0 imports anywhere). |

**Retained intentionally (active docs & unwired-but-needed modules):**
- Docs: `README.md`, `ARCHITECTURE.md`, `GAME_CHANGERS.md`, `PRODUCT_PITCH.md`, `prod_version.md`, `docs/EU_LAUNCH_RUNBOOK.md`, `docs/SSO_RECIPES_EU.md`.
- Modules to wire during rework (not dead): `apps/web/src/canvas/stencils/cloud-icons.ts`, `apps/web/src/canvas/useCanvasActions.ts`, `apps/web/src/canvas/usePointerGestures.ts`, `apps/web/src/canvas/canvas2d-static-layer.ts`.

---

## Part 2 — Detailed Forensic Scan Findings

### 1. Static CSP Nonce Hydration Blackout (CRITICAL — Explains Mobile Frozen Loading Screens)

Verified directly against live production HTML from `https://adhdboardv1.vercel.app`:

- On **dynamic routes** (`/login`, `/m/room/demo-mobile`): Next.js reads `x-nonce` and emits:
  ```html
  <script src="/_next/static/chunks/main-app-9fdbb57895c084ef.js" async="" nonce="cIMsyCuiKBJb7hdlNYioCA==">
  ```
- On **all 28 static routes** (`/`, `/m`, `/m/demo`, `/m/pair`, `/m/capture`, `/m/focus`, `/m/remote`, `/m/offline`, `/demo`, `/pricing`, `/signup`, `/trust`, `/accessibility`, `/legal/*`): Next.js serves pre-rendered HTML with **NO `nonce` attribute**:
  ```html
  <script src="/_next/static/chunks/main-app-9fdbb57895c084ef.js" async="">
  ```
- Meanwhile `apps/web/src/middleware.ts:111` sends:
  ```
  Content-Security-Policy: ... script-src 'self' 'nonce-<random>' 'strict-dynamic' 'wasm-unsafe-eval'
  ```
- **Why this breaks the entire app:** Per the W3C CSP Level 3 specification, whenever `'nonce-...'` and `'strict-dynamic'` are present in `script-src`, browsers **ignore `'self'`**. Every `<script>` tag without the matching nonce is blocked by the browser security engine.
- **Observed user impact:**
  - `/m/pair`, `/m/capture`, `/m/focus`, `/m/remote`, `/m/demo`, and `/demo` wrap their client body in `<Suspense fallback="Loading ...">` — because JS is blocked from executing, React never mounts and the user sees `"Loading pairing screen…"` / `"Loading capture studio…"` / `"Loading mobile demo…"` **forever**.
  - `/` renders SSR HTML, then fails to hydrate — tabs, room launch form, and client state never become interactive.

**Fix Strategy (No Security Regression):**
- In `apps/web/src/app/layout.tsx`, make `RootLayout` an `async` Server Component that reads `(await headers()).get("x-nonce")` (or calls `await connection()` from `next/server` so Next.js 15 dynamically renders with the exact per-request `x-nonce` injected into EVERY Next.js runtime `<script>` tag across all routes, AND pass `nonce` to our inline pre-paint theme-hydration `<script>`).
- Keep strict nonce CSP (`zero 'unsafe-inline'` in `script-src`) intact!
- Verify via live HTML probe on `/`, `/m`, `/m/demo`, `/m/pair`, `/m/capture`, `/m/focus`, `/m/remote`, `/demo`, `/pricing`, `/signup` that EVERY `<script>` tag carries `nonce="<matching x-nonce header>"` and zero CSP console errors occur.

---

### 2. Global Scroll Lockout (`globals.css:6-23`) + PC Inner Scroll Moves Canvas (`CanvasViewport.tsx:1277-1289`)

#### Defect 2A — Document Scroll Broken on Non-Canvas Pages
- `apps/web/src/app/globals.css:6-13` enforces `html, body { overflow: hidden; }` on the entire app, unlocking it only via `html:has(.vc-hub-scroll)` which is only applied to `/`.
- Result: `/login`, `/signup`, `/pricing`, `/trust`, `/accessibility`, `/dashboard`, `/settings/*`, `/legal/*`, and `/demo` clip content below the fold with no vertical scrollbar!
- **Fix:** Flip the default! `html, body { overflow-x: hidden; overflow-y: auto; }` by default, and lock viewport overflow **only** on full-bleed spatial canvas shells via `html:has(.vc-canvas-lock), body:has(.vc-canvas-lock) { overflow: hidden; height: 100dvh; }` applied strictly to `CanvasViewport` and `MobileAppShell`.

#### Defect 2B — PC Wheel Inside Cards/Modals Zooms & Moves the Canvas
- `apps/web/src/canvas/CanvasViewport.tsx:1277-1289` uses React's `onWheel={handleWheel}` (passive listener → `e.preventDefault()` fails!) and zooms on `Math.abs(e.deltaY) >= 4` without checking if the pointer is inside a scrollable element.
- **Fix:**
  1. Remove React `onWheel={handleWheel}` from the outer container and attach a **native non-passive wheel listener** (`container.addEventListener("wheel", onWheel, { passive: false })`) inside `useEffect`.
  2. Implement a deterministic `findScrollableAncestor(target: EventTarget | null, boundary: HTMLElement, deltaX: number, deltaY: number): HTMLElement | null` helper:
     - Walk up from `target` to `boundary`.
     - If an element has `data-wheel-trap="true"` (modals, drawers, popovers, dropdowns, PDF/Code/Markdown/Checklist/Kanban/Sticky/Inspector/Comments/CallDock) OR has computed `overflowY`/`overflowX` in `("auto", "scroll", "overlay")` AND can scroll in the wheel direction (`scrollHeight > clientHeight + 1` or `scrollWidth > clientWidth + 1`), **do NOT zoom or pan the canvas** — let the native browser scroll that inner element cleanly (and apply `overscroll-behavior: contain` on all inner scrollable panels so scroll chaining never leaks to the page or canvas when hitting top/bottom!).
     - Only when the wheel occurs over open canvas (or when `e.ctrlKey || e.metaKey` pinch-zoom gesture is explicitly held), call `e.preventDefault()` and zoom/pan smoothly:
       - `Ctrl/Cmd + wheel` (including macOS/Windows trackpad pinch): zoom around cursor.
       - Plain trackpad 2-finger pan (`deltaX` / small `deltaY`) vs mouse wheel: add a clear user preference (**Scroll to Pan** vs **Scroll to Zoom**, default **Ctrl+Scroll Zoom / Scroll Pan** or standard Miro/Figma trackpad auto-detection) so mouse-wheel scrolling never hijacks inner content.

---

### 3. Infinite Loading With Zero Progress Bar & Unbounded Boot Hangs

**Verified Hangs & Blind Loading Screens:**
1. **`SpatialWorkerClient.rpc()` (`spatial-client.ts:145-160`):** Never times out. If `spatial.worker.ts` stalls fetching `/wasm/canvas_core.js` / `canvas_core_bg.wasm` (network hiccup, Safari module worker issue, stale SW cache), `await spatial.init()` hangs forever.
2. **`IndexedDBPersistence.load()` (`useWorkspace.ts:548`):** No timeout and no `onblocked` handler. A locked or slow IndexedDB leaves `boot()` stuck before `setReady(true)`.
3. **`RoomClientLoader.tsx:13-31` & `CanvasViewport.tsx`:** Displays static `"Starting VeloCanvas Workspace"` with **no progress bar**, no percentage/step feedback, and no degraded-mode fallback if WASM fails/times out.
4. **`/m/room/[roomId]`, `/m/boards`, `/dashboard`, `/m/pair`:** Plain `"Loading…"` text with no determinate progress bar, no skeleton cards, and no timeout error + retry action.

**Fix Strategy:**
- Build a unified **`BootProgressOverlay`** component (`apps/web/src/components/BootProgressOverlay.tsx`) with a real staged progress bar (`0% → 100%`, `role="progressbar"`, `aria-valuenow`, smooth CSS width transition) reporting exact phases:
  1. `15%` — Loading workspace bundle
  2. `45%` — Initializing Rust/WASM spatial engine (hard **6,000 ms** timeout in `SpatialWorkerClient.init()` → automatic JS fallback engine + non-blocking warning toast so the board **never** hangs!)
  3. `75%` — Restoring local offline board from IndexedDB (hard **4,000 ms** timeout + `onblocked` detection → graceful memory-only fallback with retry button)
  4. `100%` — Workspace ready (WebSocket sync connects asynchronously in background — **never blocks first interactive paint!**)
- Add a real **top slim indeterminate/determinate progress bar** for route transitions and API loads (`/dashboard`, `/m/boards`, `/m/pair`, `/settings/*`) plus an automatic **8-second timeout guard** with a visible **"Retry"** or **"Continue Offline"** action on every async loader.

---

### 4. Overlay Z-Index & Layout Collisions (Complete Audit)

**Current Broken Layering & Collisions:**
- `TopBar` (`z-40`, `top-3`, wraps onto 2 rows at `< 1400px`) collides with `CallDock` (`top-14`, `z-40`), `HyperfocusOverlay` (`top-16`, `z-50`), and `FloatingSelectionToolbar` (`clampedTop = Math.max(12, anchorY - 52)`).
- `Inspector` (`right-3 top-20`, `z-40`) collides with `CommentsDrawer` (`right-4 top-16 bottom-20`, `z-40`).
- `Minimap` (`right-3 bottom-5`, `z-40`) collides with `CueStage` (`bottom-4 right-4`, `z-40`) and `DlpWatermarkOverlay` badge (`bottom-3 right-3`, `z-40`).
- `SandboxBanner` (`bottom-4 left-1/2`, `z-40`) collides with Workshop Timer pill (`bottom-4 left-1/2`, `z-40`), `PresentationMode` (`bottom-6 left-1/2`, `z-50`), and `Toast` (`bottom-5 left-1/2`, `z-50`).
- `TopBar` dropdown backdrop (`z-30`) sits beneath sibling `z-40` chrome (`Toolbar`, `Inspector`, `Minimap`), so clicking outside a dropdown onto another HUD panel doesn't close it.

**Fix Strategy — Strict Semantic Z-Index Scale & Mutual-Exclusion HUD Slots:**
Define semantic CSS z-index tokens in `tokens.json` / `tokens.css`:
- `--vc-z-canvas: 0` (Canvas2D + Node overlays)
- `--vc-z-hud: 100` (TopBar, Toolbar, Minimap, FloatingSelectionToolbar)
- `--vc-z-hud-dock: 150` (CallDock, HyperfocusOverlay, PresentationMode, SandboxBanner/Workshop stack)
- `--vc-z-drawer: 200` (Inspector, CommentsDrawer, TaskModeDrawer)
- `--vc-z-popover-backdrop: 290` & `--vc-z-popover: 300` (TopBar menus, ContextMenu)
- `--vc-z-modal: 400` (CanvasModalsHost, ShareDialog, PairMobileModal, TimeTravelModal, CommandPalette, MobileBottomSheet)
- `--vc-z-lightbox: 500` (ImageNode fullscreen viewer, Close button `z-[510]`)
- `--vc-z-toast: 600` (Toast notifications — always visible above modals, never overlapped)
- `--vc-z-dev: 700` (UiDevInspector)

**Slot Coordination Rules in `CanvasViewport.tsx`:**
1. **Top safe offset (`--vc-topbar-h`):** Measure `TopBar` height dynamically via `ResizeObserver` (`~56px` single-row, or higher if wrapped) and position `CallDock`, `HyperfocusOverlay`, `Inspector`, `CommentsDrawer`, and `FloatingSelectionToolbar` (`Math.max(topbarH + 12, anchorY - 56)`) strictly BELOW `TopBar`.
2. **Right-panel mutual exclusion:** Opening `CommentsDrawer` auto-closes `Inspector` (and vice versa); when `CueStage` is visible, `Minimap` auto-shifts left (`right-[416px]`) or collapses cleanly so zero pixel overlap occurs.
3. **Bottom-center stack:** Render `SandboxBanner`, Workshop Timer pill, and `PresentationMode` inside a single vertical `flex-col-reverse items-center gap-2` bottom HUD stack so they neatly stack instead of colliding on the exact same pixel.

---

### 5. Complete Mobile Board & `/m/*` PWA Rework (Built From the Ground Up for Real Phones)

The current `MobileBoardCanvas.tsx` feels broken because it was a minimal placeholder Canvas2D rectangle loop with no edges, no images, no text wrapping, no auto-fit camera, no card dragging, and a barebones bottom sheet.

#### Reworked Mobile Architecture (`apps/web/src/components/mobile/*` & `apps/web/src/app/m/*`)

1. **Instant Auto-Fit + `ResizeObserver` + Zero-Alloc Render Loop (`MobileBoardCanvas.tsx` rework):**
   - Attach `ResizeObserver` to `containerRef` so canvas resolution updates immediately on mount, orientation change, virtual keyboard open/close, and iOS Safari URL bar transitions.
   - **Auto-Fit Camera on First Data:** Whenever `nodes` transitions from `0` → `N > 0` (initial IndexedDB hydrate or Yjs sync) or `roomId` changes, automatically compute bounding box and fit the entire board cleanly inside the viewport with safe margins (and clamp zoom `0.2..2.5`).
   - **Cached Theme Palette:** Read `--vc-*` CSS variables ONCE on mount + on theme mutation (`MutationObserver` on `document.documentElement` class) instead of calling `getComputedStyle()` 7 times per frame.
   - **High-Fidelity Card Rendering (All 10 Node Types + Edges + Ink):**
     - Pass `edges` and `strokes` into `MobileBoardCanvas`!
     - Render **Frames** first as tinted rounded section containers with crisp header badges.
     - Render **Edges / Arrows** with smooth orthogonal/bezier paths, arrowheads, and readable pill labels.
     - Render **Freehand Ink Strokes** cleanly in world space.
     - Render **Sticky Notes** with real sticky tint background, dark/light adaptive ink text, and **multi-line word-wrapped text** (up to 6 visible lines!).
     - Render **Checklists** with live completion progress bar (`3/5`) and checkmarks (`☑`/`☐`) directly on the canvas card.
     - Render **Kanban** with live mini-column strips and card counts.
     - Render **Images** with real decoded `ImageBitmap` / `HTMLImageElement` thumbnails cached by `id`/`blobHash` (resolved from IndexedDB `blobStore` or safe `src` URL) — never the word `"image"`.
     - Render **Markdown**, **Code** (language badge + monospace preview), **MiniApp/Calculator** (giant live computed value!), **PDF** (page badge + filename), and **Video** (play badge + filename) with distinct visual hierarchy and type icons!
   - **True Direct-Manipulation Touch UX:**
     - **1-finger pan** on empty canvas with smooth momentum inertia.
     - **2-finger pinch-zoom** anchored at exact midpoint.
     - **Tap card** → selects card with crisp accent ring + shows quick floating pill bar (**Edit**, **Move**, **Color**, **Duplicate**, **Delete**); double-tap (or tap **Edit**) opens the full rich **`MobileBottomSheet`**.
     - **Drag selected card** (or press-and-drag handle) to reposition cards directly on the canvas with snap-to-grid + live Yjs sync!
     - **3-Way View Switcher:** `Canvas` (spatial 2D board) · `Cards` (rich interactive feed where you can directly check off Checklist items, move Kanban cards, read Markdown, view Images, and run Calculators without even opening a sheet!) · `Frames` (slide/section jump list!).
   - **Rich `MobileBottomSheet` Editor (Full Parity for Every Node Type):**
     - `sticky`: Title, multi-line body, 6-color swatch picker, tags, Duplicate, Delete.
     - `markdown`: Write / Preview toggle, formatting quick-bar (`H2`, `Bold`, `- [ ]`, Code), Delete.
     - `checklist`: Interactive tick/untick checkboxes, priority pill (`low`/`med`/`high`), inline add-item input, delete item, progress bar.
     - `kanban`: Column tabs (`To Do` / `In Progress` / `Done`), tap card to move column or toggle done, add card inline.
     - `code`: Language selector (`TS/JS/JSON/SQL/Mermaid`), monospace editor, Run (Worker-isolated) + output console.
     - `miniapp`: Live Calculator expression buttons & result, Focus Timer controls, Goal Counter `+1`/`-1`.
     - `image`: Full preview, caption editor, pinned comment markers list + add marker.
     - `pdf` / `video` / `frame`: Metadata, title/color edit, jump/open controls, Delete.
   - **Full Mobile Quick-Add Sheet (`+` FAB fixed to container center):**
     - Add Sticky, Checklist, Markdown Note, **Photo/Whiteboard Camera** (direct WebP resize → `ImageNode`), **Voice Brain-Dump**, Kanban Board, Calculator, or Frame — placed at exact visible canvas viewport center!
   - **Smart Mobile Auto-Organize:**
     - Use actual `node.width` & `node.height` (via `autoArrangeGrid` / shelf-packing from `apps/web/src/canvas/organize.ts`) instead of hardcoded 300×200 overlaps, then smoothly animate `fitView()`.

2. **Real Working QR Pairing + Live Camera QR Scanner (`PairMobileModal.tsx` + `/m/pair/page.tsx`):**
   - **Fix PC QR Code Generation (`PairMobileModal.tsx`):**
     - Expand pure-TS GF(256)/Reed-Solomon QR encoder to support **Versions 1–10** (handling up to **271 bytes** — multi-block Reed-Solomon interleaving per ISO/IEC 18004) so ANY URL length renders a crisp, high-contrast scannable SVG with proper 4-module quiet zone!
     - Also shorten server pairing token to 16 random bytes base64url (22 chars = 128-bit entropy, total URL only ~65 chars → ultra-dense, fast-scanning Version 3/4 QR!).
     - **Dual-Mode Pairing (Works With OR Without Postgres!):**
       - When signed in with DB: uses authenticated `POST /api/companion/pair` → single-use 120s encrypted pairing code.
       - When in Sandbox / DB-not-yet-attached mode: generates a **Live Room Sync QR** (`https://<host>/m/remote?room=<roomId>&pair=direct`) so scanning from phone IMMEDIATELY opens the synced remote/board for that exact room over Railway WebSocket without hitting a 401/503 wall!
   - **Build Real Live Camera QR Scanner in `/m/pair/page.tsx`:**
     - Primary **"Scan PC QR Code"** live camera viewfinder using `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } })`.
     - Uses native hardware-accelerated **`BarcodeDetector({ formats: ["qr_code"] })`** (Chrome Android, Edge, modern browsers) with an automatic **iOS Safari / Firefox canvas-frame fallback** (snapshot/decode + clear native iOS Camera deep-link hint since iOS Camera natively opens `https://.../m/pair?code=...` directly into the PWA!).
     - Accepts either a full scanned URL (`https://.../m/pair?code=...` or `.../m/remote?room=...`) OR a raw pairing code pasted manually — automatically parses `?code=` or `?room=` and connects cleanly with a progress bar!

3. **Unblock Mobile Boards (`/m/boards` & `/m`):**
   - Remove `/m/boards` from hard server-side `/login` redirect in `middleware.ts` — instead, `/m/boards` ALWAYS loads immediately showing:
     - **Local & Offline Boards** (from IndexedDB + `velocanvas_recent_rooms`) with **"New Board"** creator (name + template picker),
     - **Synced Cloud Boards** when signed in (or a clean inline **"Sign in to sync across devices"** card linking to `/login` when signed out — never blocking local use!).

---

### 6. Global Dark / Light / AMOLED Theme System & Visible Toggle Everywhere

**Current State:** Hidden inside TopBar's "More" menu on `/room/[roomId]` only; broken on 25 components with 330 hardcoded `bg-slate-9*` classes; no pre-paint restoration; `"amoled"` unexposed.

**Fix Strategy:**
1. **Shared `ThemeToggle` Component (`apps/web/src/components/ThemeToggle.tsx`):**
   - Cycles or selects **Dark · Light · AMOLED** (compact icon button on mobile/TopBar; segmented pill in Settings & Landing nav).
   - Persists to `localStorage["velocanvas_theme"]` AND syncs with `useModeStore` + `document.documentElement.classList` (`dark`, `light`, `dark amoled`) + updates `<meta name="theme-color">` dynamically (`#090d16` Dark, `#f8fafc` Light, `#000000` AMOLED).
2. **Zero-Flash Pre-Paint Hydration in `apps/web/src/app/layout.tsx`:**
   - Emit a tiny nonce-signed inline `<script nonce={nonce}>` in `<head>` that reads `localStorage["velocanvas_theme"]` (falling back to `prefers-color-scheme`) and sets `document.documentElement.className` BEFORE first paint.
3. **Mount `ThemeToggle` Visibly Everywhere:**
   - Desktop Landing `/` header nav
   - Desktop Workspace `TopBar` primary bar (next to Account/Login — NOT hidden in overflow!)
   - Mobile `MobileAppShell` top header (compact 44×44 sun/moon/sparkle button)
   - `/demo`, `/m/demo`, `/login`, `/signup`, `/dashboard`, `/pricing`, `/trust`, `/settings/*`, `/legal/*`
4. **Semantic `--vc-*` Token Sweep:**
   - Replace the 330 hardcoded dark-only `bg-slate-900`/`bg-slate-950`/`text-slate-100`/`border-slate-700` classes across all 25 desktop/overlay components (`Inspector`, `CommentsDrawer`, `Minimap`, `TaskModeDrawer`, `ShareDialog`, `CommandPalette`, `TimeTravelModal`, `HyperfocusOverlay`, `SandboxBanner`, `CallDock`, `CueStage`, `PrivateCuePopout`, `PairMobileModal`, `BoardInsightsModal`, `QuestHudModal`, `TaskDetailModal`, `ErrorBoundary`, `Toast`, `ContextMenu`, `TopBar`) with semantic `--vc-surface`, `--vc-surface-elevated`, `--vc-surface-glass`, `--vc-text`, `--vc-text-muted`, `--vc-border` tokens so Light Mode looks genuinely crisp and studio-grade!

---

### 7. Visible Login / Account Access Everywhere & Graceful Auth UX

1. **Desktop `TopBar.tsx`:** Add a visible **Account / Sign In** pill in the right zone:
   - Calls `GET /api/auth/me` (cached in session/state, silent on 401/503).
   - When signed in: shows user initials avatar + dropdown (**Dashboard**, **Settings**, **Billing**, **Sign Out**).
   - When signed out: shows clean **"Sign In"** link → `/login?redirectTo=<currentPath>` + **"Dashboard"** link.
2. **Mobile `MobileAppShell.tsx` & `/m/page.tsx`:** Add a 44×44 **Account / Sign In** button in the header (or prominent card on `/m` home) linking to `/login?redirectTo=/m` (or showing signed-in user badge + `/settings` when authenticated).
3. **Graceful Auth UX When `DATABASE_URL` Is Not Yet Configured:**
   - Update `AuthCard.tsx` so if `/api/auth/login` or `/api/auth/register` returns `503 db_unavailable`, it shows a clear, helpful message (instead of a raw error) with a 1-click **"Continue in Offline / Sandbox Mode"** button straight into `/room/team-workspace` (desktop) or `/m/room/sandbox-local` (mobile).

---

### 8. Performance & Code Health Optimizations

1. **`useWorkspace.ts` Snapshot Throttling (`useWorkspace.ts:528-532`):**
   - Currently calls `setSnapshot(crdtDoc.getSnapshot())` synchronously on every single Yjs delta (every character typed in a sticky/markdown/code card clones every node/edge/stroke array!).
   - Batch snapshot updates via `requestAnimationFrame` coalescing (`scheduleSnapshotSync`) so rapid typing/dragging never exceeds 1 React state commit per frame (60 FPS cap).
2. **`CanvasViewport.tsx` Decomposition (3,408 LOC → Clean Modular Shell):**
   - Wire already-built `useCanvasActions.ts`, `usePointerGestures.ts`, and `stencils/cloud-icons.ts` (add Cloud/Architecture Stencil picker to Toolbar!).
   - Extract `ImportBoardModal.tsx`, `WorkshopToolbar.tsx`, and `useWheelIsolation.ts` out of `CanvasViewport.tsx` to cut main-component render scope and improve maintainability.
3. **Wire `canvas2d-static-layer.ts` into Low-Power / High-Node Mode:**
   - Activate `renderStaticNodesCanvas2d` automatically when visible node count exceeds `80` (or Low-Power mode is on) to keep RAM `< 150 MB` on budget laptops/tablets.
4. **Heavy Module Code-Splitting:**
   - Keep `pdfjs-dist`, `slide-exporter`, and `importers/*` dynamically imported (`await import(...)`) on demand so `/m` and `/room` initial JS bundles stay lean.

---

## Part 3 — Step-by-Step Rework Implementation Plan (8 Phases)

> **Execution Strategy:** When approved, execute in clean, Neon-reviewed waves with strict disjoint file ownership, zero new npm dependencies (keeping `pnpm-lock.yaml` frozen), and **live real-browser + Vercel + Railway verification** after every milestone.

### Phase 1 — Unblock Hydration & Page Scrolling (P0 Emergency Fix)
- **Files:**
  - `apps/web/src/app/layout.tsx` (make `async`, read `x-nonce` via `await headers()` so Next.js 15 injects the per-request nonce into ALL `<script>` tags on EVERY route; add nonce-signed pre-paint theme script)
  - `apps/web/src/middleware.ts` (remove `/m/boards` from hard login redirect; keep `/dashboard` & `/settings/*` protected; verify CSP headers)
  - `apps/web/src/app/globals.css` (flip default `html, body` to `overflow-y: auto; overflow-x: hidden;`; scope `overflow: hidden` strictly to `html:has(.vc-canvas-lock), body:has(.vc-canvas-lock)`)
- **Verification:** Live `web_fetch_vercel_url` confirms `<script ... nonce="...">` matches `x-nonce` header on `/`, `/m`, `/m/demo`, `/m/pair`, `/m/capture`, `/m/focus`, `/m/remote`, `/demo`, `/pricing`, `/signup`; vertical scrolling works on `/pricing`, `/trust`, `/login`, `/signup`, `/settings/*`, `/legal/*`.

### Phase 2 — Staged Boot Progress Bar & Zero Infinite Loading (P0)
- **Files:**
  - Create `apps/web/src/components/BootProgressOverlay.tsx` (determinate progress bar `0–100%`, stage labels, 8s timeout recovery + "Continue Local / Retry" CTA)
  - Modify `apps/web/src/workers/spatial-client.ts` (add configurable RPC timeout: `6_000ms` for `init()`, `8_000ms` default for RPCs so no promise ever hangs forever)
  - Modify `apps/web/src/hooks/useWorkspace.ts` (expose `bootStage: "wasm" | "storage" | "sync" | "ready"`, `bootProgress: number`, add `4_000ms` IDB timeout + non-blocking WASM fallback, coalesce `setSnapshot` via RAF)
  - Modify `apps/web/src/app/room/[roomId]/RoomClientLoader.tsx`, `apps/web/src/app/m/room/[roomId]/page.tsx`, `apps/web/src/app/m/boards/page.tsx`, `apps/web/src/app/dashboard/page.tsx` (mount `BootProgressOverlay` & skeleton loaders with timeout fallback)
- **Verification:** Simulated slow/blocked WASM & IDB unit tests confirm workspace always reaches interactive state within timeout with visible progress bar.

### Phase 3 — PC Precision Scroll & Wheel Isolation (P0)
- **Files:**
  - Create `apps/web/src/canvas/useWheelIsolation.ts` (`findScrollableAncestor` + non-passive `{ passive: false }` wheel listener + trackpad vs mouse wheel detection + pan/zoom mode preference)
  - Modify `apps/web/src/canvas/CanvasViewport.tsx` (attach `useWheelIsolation`, add `vc-canvas-lock` class, remove passive React `onWheel`)
  - Modify `apps/web/src/nodes/{MarkdownNode,ChecklistNode,KanbanNode,CodeCellNode,PdfNode,StickyNode,VideoNode,MiniAppNode,ImageNode}.tsx` & `apps/web/src/components/{Inspector,CommentsDrawer,ShareDialog,TimeTravelModal,CommandPalette,TopBar,meeting/CallDock,meeting/CueStage}.tsx` (add `overscroll-contain` + `data-wheel-trap="true"` on scrollable bodies)
- **Verification:** Playwright E2E test scrolls inside Markdown, Kanban, Checklist, CodeCell, Inspector, and CommentsDrawer and asserts **canvas camera `(x, y, zoom)` AND `window.scrollY` remain 100% unchanged** while the inner container scrolls!

### Phase 4 — Unified Overlay Z-Index Scale & Collision-Free HUD Slots (P1)
- **Files:**
  - Modify `apps/web/src/styles/tokens.json` & regenerate `apps/web/src/styles/tokens.css` via `node scripts/build-tokens.mjs` (add semantic `--vc-z-*` scale)
  - Modify `apps/web/src/canvas/CanvasViewport.tsx`, `apps/web/src/canvas/FloatingSelectionToolbar.tsx`, `apps/web/src/components/TopBar.tsx`, `apps/web/src/components/Inspector.tsx`, `apps/web/src/components/CommentsDrawer.tsx`, `apps/web/src/components/Minimap.tsx`, `apps/web/src/components/SandboxBanner.tsx`, `apps/web/src/components/PresentationMode.tsx`, `apps/web/src/components/Toast.tsx`, `apps/web/src/components/HyperfocusOverlay.tsx`, `apps/web/src/components/meeting/{CallDock,CueStage}.tsx`
- **Verification:** Playwright E2E bounding-box overlap test at `1280×800`, `1440×900`, and `1024×768` asserts **zero bounding-box intersection** between active HUD overlays (`TopBar` vs `CallDock`/`HyperfocusOverlay`/`FloatingSelectionToolbar`; `Inspector`/`CommentsDrawer`; `Minimap` vs `CueStage`; bottom-center stack).

### Phase 5 — Universal Dark / Light / AMOLED Theme System & Semantic Token Sweep (P1)
- **Files:**
  - Create `apps/web/src/components/ThemeToggle.tsx`
  - Modify `apps/web/src/stores/useModeStore.ts` (support `"dark" | "light" | "amoled"` + `meta[name="theme-color"]` sync)
  - Mount `<ThemeToggle />` in `apps/web/src/app/page.tsx`, `apps/web/src/components/TopBar.tsx` (visible primary bar!), `apps/web/src/components/mobile/MobileAppShell.tsx`, `apps/web/src/app/demo/page.tsx`, `apps/web/src/app/m/demo/page.tsx`, `apps/web/src/app/login/page.tsx`, `apps/web/src/app/signup/page.tsx`, `apps/web/src/app/pricing/page.tsx`, `apps/web/src/app/dashboard/page.tsx`, `apps/web/src/app/settings/layout.tsx`
  - Replace hardcoded dark-only `bg-slate-9*` / `text-slate-1*` / `border-slate-7*` across the 25 overlay/node components with `--vc-*` semantic variables.
- **Verification:** Playwright E2E test toggles Dark → Light → AMOLED on `/`, `/room/demo`, `/m`, and `/m/room/demo-mobile`, verifies persistence across reload, and confirms WCAG AA contrast.

### Phase 6 — Global Login / Account Entry Points & Sandbox Auth Continuity (P1)
- **Files:**
  - Create `apps/web/src/components/auth/AccountMenuButton.tsx` (shared desktop + mobile compact Sign In / User Avatar menu calling `GET /api/auth/me` gracefully)
  - Mount `<AccountMenuButton />` in `apps/web/src/components/TopBar.tsx`, `apps/web/src/components/mobile/MobileAppShell.tsx`, and `apps/web/src/app/m/page.tsx`
  - Modify `apps/web/src/components/auth/AuthCard.tsx` (graceful `503 db_unavailable` message + 1-tap **"Continue in Local Workspace"** fallback)
- **Verification:** Login/Account CTA is visible in 1 tap on `/`, `/room/[id]`, `/m`, `/m/room/[id]`, `/demo`, and `/m/demo`.

### Phase 7 — Complete Mobile Board Rework + Real Camera QR Scanner & Fixed PC QR Encoder (P0)
- **Files:**
  - **Rework** `apps/web/src/components/mobile/MobileBoardCanvas.tsx` (auto-fit camera on first data, `ResizeObserver`, cached CSS theme tokens, full 10-node-type + edges + ink + ImageBitmap renderer, direct card drag-to-move, floating selection pill bar, 3-way Canvas / Rich Interactive Cards / Frames switcher, full editable `MobileBottomSheet` for ALL 10 node types + Delete/Duplicate/Color, container-centered Quick-Add with Camera Photo & Voice Note)
  - **Rework** `apps/web/src/app/m/room/[roomId]/page.tsx` (pass `edges`, `strokes`, `deleteNodes`, `duplicateNodes`, `autoArrangeGrid`, `BootProgressOverlay`, Template picker, Share/Export sheet)
  - **Rework** `apps/web/src/app/m/boards/page.tsx` (always accessible without login wall: Local/IndexedDB Boards + Create New Board + optional Synced Cloud Boards section)
  - **Fix PC QR Generator** `apps/web/src/components/companion/PairMobileModal.tsx` & `apps/web/src/app/api/companion/pair/route.ts` (ISO/IEC 18004 QR Versions 1–10 up to 271 bytes + compact 22-char base64url code + automatic direct room-sync QR fallback when DB is unconfigured)
  - **Build Live Camera QR Scanner** `apps/web/src/components/mobile/MobileQrScanner.tsx` + wire into `apps/web/src/app/m/pair/page.tsx` (`getUserMedia` rear camera viewfinder + `BarcodeDetector("qr_code")` + pure-TS fallback + URL/code auto-parser + manual fallback)
- **Verification:**
  - Unit tests for QR Versions 1–10 round-trip encoding (107+ byte URLs produce valid non-null matrices!), `MobileBoardCanvas` auto-fit math, and `useWheelIsolation`.
  - Playwright mobile E2E (`390×844` & `360×800`) verifying cards/edges/images render visibly inside viewport on mount, tapping opens full interactive bottom sheet, editing/deleting persists across reload, `/m/boards` loads local boards without redirect loop, and `/m/pair` renders camera viewfinder controls + manual code flow cleanly.

### Phase 8 — Performance Hardening, Wiring Remaining Modules & End-to-End Verification Gate
- **Files:**
  - Extract `ImportBoardModal.tsx` and `WorkshopToolbar.tsx` from `CanvasViewport.tsx`; wire `useCanvasActions.ts`, `stencils/cloud-icons.ts`, and `canvas2d-static-layer.ts`.
  - Update Playwright E2E suites (`tests/e2e/eu-launch-gate.spec.ts`, `tests/e2e/mobile-board.spec.ts`, `tests/e2e/mobile-pwa-install.spec.ts`) to assert zero CSP console errors, zero scroll leaks, zero overlay collisions, working theme toggle, and non-null PC QR SVG.
- **Final Verification Gate (all must pass before claiming done):**
  - `cargo test --manifest-path crates/canvas-core/Cargo.toml`
  - `node scripts/build-tokens.mjs --check`
  - Vercel production build `READY` (0 ESLint / 0 TS errors) + 0 runtime errors
  - Live HTML check confirming `<script nonce="...">` matches `x-nonce` on ALL static & dynamic routes
  - Railway EU `sync-server` verifier `✓ VERIFIED` (`/health`, `/ready`, CORS, `wss://` `101`, disallowed origin `403`).
