# VeloCanvas Interface Audit Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all 68 interface audit findings (16 broken, 36 confusing, 16 polish) from `VeloCanvas-audit-psevll.pdf` on branch `feat/ui-audit-fixes`, shipping the 8 bug/trust fixes first and then replacing each screen one at a time.

**Architecture:** The work is split into two phases mirroring the audit's rollout order. **Phase 1 (Tasks 1–8)** fixes standalone bugs, scroll locking, portal/top-layer clipping, privacy defaults, light-theme contrast (`darkMode: "class"` + generated `--vc-*` tokens + Canvas2D theme passing), Focus fading, and numeric formatting without changing page layouts. **Phase 2 (Tasks 9–17)** adds self-hosted fonts and a shared marketing header, simplifies the board toolbar/top bar/menu, rewrites the homepage/demo/pricing/signup/mobile flows in plain client language, fixes toast/Undo/Escape/single-panel behavior, and aligns unit + E2E tests.

**Tech Stack:** Next.js 15 (`apps/web`), React 19, TypeScript 5.7, Tailwind CSS 3.4, Zustand 5, Yjs CRDTs, Rust/WASM (`crates/canvas-core` via `wasm-pack`), Vitest 2, Playwright 1.49.

**Spec:** `VeloCanvas-audit-psevll.pdf` (21 pages, audited against `adhdboardv1.vercel.app` / `master` commit `74a9bf7` on 30–31 December 2026), cross-checked against `VeloCanvas_Guide_Commercial_FR.pdf` and live repository code.

> **Branch Conflict Note (PR #2):** GitHub PR #2 (`feat/landing-3d-4d`, open; blueprint at `LANDING_PAGE_3D_4D_BLUEPRINT.md`) rewrites the landing page around a 3D/4D morphing cube scroll scene, which conflicts directly with Task 12 (rewriting `/` around an interactive working board). Confirm with the repo owner whether to close/park PR #2 or relocate the 3D/4D experiment before merging Task 12.

> **Commercial Guide Alignment:** `VeloCanvas_Guide_Commercial_FR.pdf` matches current pricing (`Free €0 / 3 seats`, `Team €10/€12`, `Business €19/€22`, `Enterprise custom`) and explicitly promises **3 themes (`Light / Dark / AMOLED`)**. Retain AMOLED in the theme selector alongside `Light`, `Dark`, and `System`. Do not promise unreleased Enterprise self-hosted/cert features as GA.

> **Plan Review Notes (Incorporated):** A technical review against the codebase flagged 12 blockers before execution — all resolved below: `build-tokens.mjs` + `design-tokens.test.ts` key wiring (Task 6), `onToggleHyperfocus` trap + Canvas2D arrow opacity + typing guard (Task 7), `CueStage` private-cue masking + `::backdrop` scrim + top-layer toast + all 11 missing `cue-target-*` IDs (Task 4), no `/checkout` route + EU B2C 14-day withdrawal waiver compliance (Task 14), `demo-director.test.ts` + `m/demo/page.tsx` (Task 13), keeping `formatNumberCompact` machine-safe (Task 8), `NodeFrame` fixed inline height + R-Tree sync + exporting `createStarterBoard` + safe SSR checkbox rendering (Task 2), viewer-only share backend honesty (Task 5), Canvas2D edge hit-testing for hover pills (Task 8), full affected E2E selector inventory (Tasks 9–17), magic-link GDPR ToS consent logging (Task 15), and AMOLED theme retention (Task 10).

---

## Global Constraints

- **Self-hosted / zero-CDN:** `apps/web/src/middleware.ts` enforces strict per-request nonce CSP (`default-src 'self'`). All fonts (`Inter`, `JetBrains Mono`), icons, and WASM artifacts must load from `'self'` (no Google Fonts or external CDN links).
- **Design tokens source of truth:** Never hand-edit `apps/web/src/styles/tokens.css`. Edit `apps/web/src/styles/tokens.json` **plus** `scripts/build-tokens.mjs` and `tests/unit/design-tokens.test.ts` whenever adding keys, regenerate with `node scripts/build-tokens.mjs`, and verify `tests/unit/design-tokens.test.ts` passes (WCAG AA >= 4.5:1 contrast, zero `!important` in `tokens.css` or `globals.css`).
- **Light, Dark & AMOLED parity:** Components must reference semantic `--vc-*` tokens (or `dark:` utilities once `darkMode: "class"` is enabled) — never raw dark-only colors like `text-slate-950` / `bg-slate-900` without light counterparts. Keep `AMOLED` theme supported (`tokens.json` + `design-tokens.test.ts:107`).
- **Size & ergonomics floor:** Minimum text size `13px` (15–16px inside cards, ~50px for key headline metrics); button height `44px` (`36px` inside grouped controls); touch targets `>= 44px` on mobile.
- **Motion:** Only animate to explain state changes (arrow pulse, changed-number flash, subtle fade), `< 500ms`, and respect `prefers-reduced-motion: reduce` and `html.low-power`.
- **Keyboard & overlays:** `Escape` always closes the topmost open surface (modal, popover, menu, drawer, or Focus mode) without double-closing background layers. Display `Ctrl` on Windows/Linux and `⌘` on macOS (SSR-safe to avoid hydration mismatch). Opening one panel closes the previously open panel via a shared `activePanel` coordinator.
- **Plain client copy:** Replace internal jargon across UI strings per the audit's terminology table (see Task 17). Keep engine metrics behind a debug flag (`?devui=1`), while preserving `[data-engine-backend="rust-wasm"]` on `CanvasViewport.tsx:2878` and `[data-sync-status]` on `TopBar.tsx:308` for E2E health checks.
- **Rust/WASM rebuild:** Any edit inside `crates/canvas-core/` requires rebuilding WASM (`pnpm run build:wasm && rm -f apps/web/public/wasm/.gitignore`) and running `pnpm run test:rust`.

## Review Focus

- **Scroll lock regression on non-canvas routes:** Verify mouse wheel and touch swipe scroll smoothly on `/`, `/pricing`, `/trust`, and `/legal/privacy`, while wheel pan/zoom remains locked strictly on `/room/[roomId]` and `/m/room/[roomId]` (without putting `position: fixed` on `html`/`body`, and without breaking inner scroll of `MobileBoardCanvas`'s vertical card feed).
- **Starter & template boards error-free on arrival:** Any newly created starter or `connected-live-workflow` board must render zero `UNKNOWN_VARIABLE` diagnostics and zero raw markdown markers (`#`, `**`, `- [x]`) in client views or the meeting prompter.
- **Portal/dialog stacking under `CallDock` and `backdrop-blur`:** Any popover opened from `Toolbar.tsx` (`More cards`, `Stencils`, `Ink`) and `CueRuleEditorModal` must escape CSS containing blocks and render above `CallDock` (`z-[var(--vc-z-hud-dock)]` = `150`), with a proper dimmed `::backdrop` scrim and a toast strategy that remains visible while a `<dialog>` is open.
- **OS dark-mode vs in-app light-mode mismatch:** Testing Light theme while OS prefers Dark (and vice versa) must never produce unreadable button text (contrast >= 4.5:1 for all primary/secondary buttons, mode tabs, and Share button).
- **Legal/backend contract preservation:** Pricing B2C orders must still capture the EU 14-day withdrawal waiver required by `POST /api/billing/checkout` (`400 withdrawal_waiver_required`), magic-link signup must record GDPR ToS consent, and Share dialog must not advertise editor invite links that the viewer-only Ed25519 share API does not implement.

## Audit Findings Traceability (All 68 Spots)

| Spots | Area | Task(s) |
| --- | --- | --- |
| Checklist #1 | Scroll lock on `html`/`body` (all marketing/legal pages) | Task 1 |
| #27, #30, #31, #32, #34 | Starter board error, `- [x]` checkbox, frame-obstacle arrow routing, card cropping, double frame title | Task 2 |
| #35, #36 | Clipped `More cards` / `Stencils` popovers & unified card picker | Task 3, Task 9 |
| #52, #53, #54, #55, #56, #57 | Private cues default, `<dialog>` top layer, simple cue form, rendered markdown in prompter, `soc 2` & profile sample cues, CallDock layout & duplicate Dry-Run | Task 4 |
| #58, #59, #60 | Share dialog server-setup message, disabled button, honest access labeling | Task 5 |
| #43, #44, #45, #46, #47 | Light theme contrast (`darkMode: "class"`), ModeSwitcher, Share/Meeting, Frame fill, shortcut badges | Task 6 |
| #48, #49, #50, #51 | Focus mode 10% fade (+ arrows), auto-select/lock card, minimal bar, Escape & Done exit | Task 7 |
| #37, #38, #39, #40, #41, #42 | Keypad collapse, per-card tab bars, hover edge labels, human variable labels, `Intl.NumberFormat` EUR + KPI progress bar, Gantt scaling | Task 8 |
| #28, #29, #33, #61, #62, #63, #64 | Toolbar (`Add a card`, `Undo`, `Redo`), TopBar cleanup, debug-gated engine stats, Control menu (6 actions + theme incl. AMOLED), grouped Export/Import, drawing-tool-only toggles | Task 9, Task 10 |
| Fonts & Shared Header (p.21) + Trust backticks (p.21) | Self-hosted Inter / JetBrains Mono, single Header component, remove stray backticks on `/trust` | Task 11 |
| #1–#7 | Homepage rewrite around live working board, single CTA pair, plain Sign in / Start free, templates section below fold | Task 12 |
| #8–#15 | Demo simplification: 1 scenario, no center blocker, 3 steps, 1 header CTA, labeled slider, draggable title bar | Task 13 |
| #16–#21 | Pricing: 2 controls (people, billing period), live totals on every plan, highlighted Team, Enterprise contact action, plain feature copy, pre-checkout waiver/VAT step | Task 14 |
| #22–#26 | Signup/Login: OAuth first with logos, email magic-link default (+ GDPR consent, no scrypt copy), passkey on login only, inline ToS links, un-squeezed heading | Task 15 |
| #65–#68 | Mobile 390px: single-row header, stacked interactive hero (no demo overlay), default vertical card list, single `Work / Focus / Call` switch | Task 16 |
| Page 20–21 rules & E2E sync | Plain-language terminology sweep, Undo toasts (add/delete/link), global Escape stack, `activePanel` coordinator, SSR-safe `Ctrl`/`⌘`, updated E2E + unit suites | Task 17 |

---

## Phase 1: Bugs & Trust Fixes (Ship Independently)

### Task 1: Restore Native Scrolling Outside Canvas Routes

**Files:**
- Modify: `apps/web/src/app/globals.css:6-31`
- Modify: `apps/web/src/app/layout.tsx:54`
- Test: `tests/e2e/scroll-and-trust.spec.ts` (create)

**Interfaces:**
- Consumes: `.vc-canvas-lock` class applied on `apps/web/src/app/room/[roomId]/RoomClientLoader.tsx:213`, `apps/web/src/canvas/CanvasViewport.tsx:2888`, `apps/web/src/app/m/room/[roomId]/page.tsx:491,647`.
- Produces: Native wheel and touch scrolling on all non-canvas routes; viewport lock strictly scoped to `html:has(.vc-canvas-lock)` / `body:has(.vc-canvas-lock)` (without placing `position: fixed` on `html`/`body`, which breaks `<dialog>`, portals, and mobile viewport resizing).

- [ ] **Step 1: Write the failing E2E scroll test**

Create `tests/e2e/scroll-and-trust.spec.ts` testing mouse wheel (`page.mouse.wheel(0, 400)`) and touch swipe scroll offset (`window.scrollY > 0`) on `/`, `/pricing`, `/trust`, and `/legal/privacy` at both `1280x800` and `390x844` (setting `vc_device_pref=desktop` where needed to avoid `/m` redirect on `/`). Assert `window.scrollY > 0` after wheel/swipe on each route, and assert `/room/sandbox-scroll-test` keeps `overflow: hidden` via `.vc-canvas-lock`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/scroll-and-trust.spec.ts`
Expected: FAIL — `window.scrollY` remains `0` on `/`, `/pricing`, `/trust`, and `/legal/privacy` because `html, body` catch gestures with `overflow-x: hidden; overflow-y: auto; overscroll-behavior: none;`.

- [ ] **Step 3: Move overflow and overscroll locks strictly to `.vc-canvas-lock`**

- In `apps/web/src/app/globals.css:6-25`, change `html, body` to `overflow: visible; overscroll-behavior: auto;`. Keep `overflow-x: clip` only on inner page wrappers if needed so `html`/`body` never become scroll containers.
- Keep `html:has(.vc-canvas-lock), body:has(.vc-canvas-lock) { overflow: hidden; height: 100dvh; overscroll-behavior: none; }` (do **not** set `position: fixed` on `html`/`body`). Apply `position: fixed; inset: 0; overflow: hidden; overscroll-behavior: none;` on `.vc-canvas-lock` itself only if needed, and verify `apps/web/src/app/m/room/[roomId]/page.tsx:491` preserves inner scrolling (`flex-1 min-h-0 overflow-y-auto`) for `MobileBoardCanvas`'s vertical card feed (Task 16).
- In `apps/web/src/app/layout.tsx:54`, remove `overscroll-none` from `<body>`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/scroll-and-trust.spec.ts`
Expected: PASS — all non-canvas routes scroll with wheel and swipe; canvas rooms remain locked.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/globals.css apps/web/src/app/layout.tsx tests/e2e/scroll-and-trust.spec.ts
git commit -m "fix(scroll): scope overscroll and overflow locks strictly to canvas routes"
```

---

### Task 2: Fix Starter Board Errors, Frame Routing, Double Titles & Card Cropping

**Files:**
- Modify: `apps/web/src/hooks/useWorkspace.ts:181-392` (export `createStarterBoard`, seed variables via `doc.setVariable(variable, "seed")`)
- Modify: `apps/web/src/nodes/MarkdownNode.tsx:65-95,317` (export `renderSanitizedMarkdown` + pure-TS SSR task-list renderer)
- Modify: `crates/canvas-core/src/lib.rs:145-185` (`route_connector`, `route_edges_batch`)
- Modify: `crates/canvas-core/src/geometry.rs:126-170` (`route_orthogonal_connector`)
- Modify: `apps/web/src/canvas/CanvasViewport.tsx:946` (fix fallback buffer `node_type_id` `8` → `NODE_TYPE_IDS.frame` (`9`); `canvas2d-static-layer.ts:71-80,289-291` maps `8` to `"kanban"` and `9` to `"frame"`)
- Modify: `apps/web/src/canvas/renderer.ts:189-193,413-423` (skip Canvas2D frame title text when DOM `FrameNode` renders it)
- Modify: `apps/web/src/nodes/FrameNode.tsx:52-62`
- Modify: `apps/web/src/nodes/NodeFrame.tsx:123,270` (allow non-doc/non-table cards to auto-grow and sync measured height via `ResizeObserver`)
- Test: `crates/canvas-core/src/geometry.rs` (unit test), `tests/unit/starter-board.test.ts` (create), `tests/e2e/starter-board.spec.ts` (create)

**Interfaces:**
- Consumes: `NODE_TYPE_IDS.frame === 9` (`apps/web/src/workers/engine-types.ts:12`), `SpatialRect.node_type_id` (`crates/canvas-core/src/rtree.rs:14`), `doc.setVariable(variable, "seed")` (`packages/sync/src/crdt-doc.ts:953`).
- Produces: Exported `createStarterBoard` seeding a real sales-deal example (`50` licences, `15%` discount, `€5,100` monthly quote, rollout checklist — matching Task 12's hero board so `/room/sandbox-deal` opens seamlessly) with zero `UNKNOWN_VARIABLE` diagnostics, orthogonal routes ignoring `frame` obstacles, single rendered frame title fitted below TopBar, bulletless checkboxes on both SSR and client, and `ResizeObserver`-synced card heights so Canvas2D/R-Tree/connectors stay aligned.

- [ ] **Step 1: Write failing tests for starter board diagnostics, frame obstacle filtering, and checkbox rendering**

- In `tests/unit/starter-board.test.ts`, import exported `createStarterBoard`, assert every variable referenced by any node expression is seeded via `doc.setVariable(..., "seed")` (zero `UNKNOWN_VARIABLE` diagnostics from `dataflow/errors.ts`), assert zero engine jargon (`Incremental R-Tree`, `stride-8`, `Rust/WASM`), and assert deal values (`50` licences, `15%` discount, `€5,100` quote).
- In `crates/canvas-core/src/geometry.rs`, add unit test `route_orthogonal_ignores_enclosing_frame_obstacle` with an enclosing `SpatialRect` (`node_type_id: 9`) and two child cards side by side; assert the routed polyline stays strictly inside frame bounds (never loops outside `frame.min_x` or `frame.max_x`).
- In `tests/e2e/starter-board.spec.ts`, open `/room/sandbox-fresh` and assert: (a) zero visible `"Unknown variable"` text, (b) checkboxes inside markdown cards render without disc bullets (`list-style-type: none`), (c) frame title appears once and sits below the top bar's `bottom`, and (d) no vertical scrollbar on starter cards.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm run test -- tests/unit/starter-board.test.ts && pnpm run test:rust && pnpm run test:e2e -- tests/e2e/starter-board.spec.ts`
Expected: FAIL — `createStarterBoard` is not exported, `input` variable is undefined (`UNKNOWN_VARIABLE`), orthogonal connector routes around frame boundary, task lists show bullets, and frame title prints twice.

- [ ] **Step 3: Implement starter board, SSR-safe markdown checkbox, frame-routing, and height-sync fixes**

- `apps/web/src/hooks/useWorkspace.ts:181-392`: Export `createStarterBoard`. Replace engine-jargon starter content with the working sales deal (`licences: 50`, `discount: 0.15`, `hourly_rate: 120`, `quote: 5100`, rollout checklist with `- [x]` items matching the completion badge) seeded via `doc.setVariable(variable, "seed")`.
- `apps/web/src/nodes/MarkdownNode.tsx:65-95,317`: Export `renderSanitizedMarkdown`. Because `DOMPurify` is browser-only (`DOMPurify.isSupported` is `false` in Node/SSR), write a small pure-TS HTML-escaped SSR fallback renderer for `- [x]` / `- [ ]` task lists, headings, and `**bold**` (do **not** pass unsanitized HTML on SSR). Apply `list-none pl-0` to task-list `<ul>`s containing checkboxes (`[&_ul:has(.vc-md-checkbox)]:list-none [&_ul:has(.vc-md-checkbox)]:pl-0`).
- `crates/canvas-core/src/lib.rs:149,175` & `geometry.rs:131-160`: Filter out frame obstacles (`o.node_type_id == 9`) in `route_connector`, `route_edges_batch`, and `route_orthogonal_connector`. Auto-select ports facing the target so arrows never exit left and loop behind their own card.
- `apps/web/src/canvas/CanvasViewport.tsx:946`: Replace literal `8` with `NODE_TYPE_IDS.frame` (`9`). Ensure initial camera fit applies `topPad >= 72px` so the frame title clears the TopBar.
- `apps/web/src/canvas/renderer.ts:189-193,413-423`: Skip drawing Canvas2D frame title text when zoom >= DOM overlay threshold (so only `FrameNode.tsx:52` renders it once).
- `apps/web/src/nodes/NodeFrame.tsx:123,270`: Change fixed `height: collapsed ? 38 : node.height` on non-document/non-table cards to `minHeight: node.height` (`height: "auto"`), attach a `ResizeObserver` (throttled via `requestAnimationFrame`) that patches measured height back to the node only when `Math.abs(measured - node.height) > 2` so `getAnchorPoint`, `toSpatialRect` R-Tree bounds, and `drawLodCard` stay synchronized. Keep internal `overflow-y-auto` strictly for `markdown`, `pdf`, and large `table` cards.
- Rebuild WASM: `pnpm run build:wasm && rm -f apps/web/public/wasm/.gitignore`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test:rust && pnpm run test -- tests/unit/starter-board.test.ts && pnpm run test:e2e -- tests/e2e/starter-board.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crates/canvas-core/ apps/web/src/hooks/useWorkspace.ts apps/web/src/nodes/MarkdownNode.tsx apps/web/src/nodes/FrameNode.tsx apps/web/src/nodes/NodeFrame.tsx apps/web/src/canvas/CanvasViewport.tsx apps/web/src/canvas/renderer.ts tests/unit/starter-board.test.ts tests/e2e/starter-board.spec.ts
git commit -m "fix(board): repair starter board variables, frame arrow routing, double titles, and height sync"
```

---

### Task 3: Un-hide Toolbar Popovers via React Portal

> **Rollout Note:** If Phase 1 ships independently before Phase 2, this unblocks all 6 suite cards immediately with minimal styling investment (Task 9 later replaces the 17-icon `<nav>` rail with `Add a card`, `Undo`, `Redo` while reusing this portal logic).

**Files:**
- Modify: `apps/web/src/components/Toolbar.tsx:244,281,322-433`
- Test: `tests/e2e/reactive-arrows-and-suite.spec.ts`

**Interfaces:**
- Consumes: `createPortal` from `react-dom`, button ref `getBoundingClientRect()` clamped inside `window.innerWidth` / `window.innerHeight`.
- Produces: Ink swatches, `More cards` picker, and `Stencils` popovers rendered to `document.body` outside the `50px` blurred `overflow-y-auto` `<nav>`, fully visible, clickable, wheel-isolated, and keyboard-accessible.

- [ ] **Step 1: Add bounding-box visibility check to E2E test**

In `tests/e2e/reactive-arrows-and-suite.spec.ts`, after clicking `More cards` and `Stencils`, assert the dialog's `getBoundingClientRect().width >= 200` and all 6 suite options (`Gantt`, `Table`, `Chart`, `Slider`, `Mind map`, `Decision`) pass Playwright hit-testing (`click({ trial: true })`).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts`
Expected: FAIL — popover is clipped inside the `50px` `<nav>` containing block created by `backdrop-blur-xl` + `overflow-y-auto`.

- [ ] **Step 3: Portal all three popovers in `Toolbar.tsx` to `document.body`**

- Render ink palette (`lines 322-345`), card picker (`lines 347-387`), and cloud stencils (`lines 389-433`) via `createPortal(..., document.body)` with `position: "fixed"`, computed `left: rect.right + 12`, `top` clamped to viewport, and `z-[var(--vc-z-popover)]` (`300`).
- Add `onPointerDown={(e) => e.stopPropagation()}` and `data-wheel-trap="true"` on portaled containers so canvas drag/wheel handlers ignore clicks/scrolls inside popovers.
- Add `aria-haspopup="dialog"` on the Stencils trigger (`Toolbar.tsx:281`). Ignore clicks on the active trigger button inside the outside-click handler (prevents close-then-reopen flicker). Restore focus to the trigger button when closing with `Escape`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts`
Expected: PASS — all popovers render unclipped beside the toolbar and stay clickable.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/Toolbar.tsx tests/e2e/reactive-arrows-and-suite.spec.ts
git commit -m "fix(toolbar): portal card, stencil, and ink popovers to escape clipping"
```

---

### Task 4: Make Cues Private by Default, Elevate Dialog to Top Layer & Clean Up Meeting Mode

**Files:**
- Modify: `apps/web/src/components/meeting/CueRuleEditorModal.tsx:50,227,342-575`
- Modify: `apps/web/src/components/meeting/CueStage.tsx:36-42,416-445`
- Modify: `apps/web/src/components/meeting/CallDock.tsx:539,666-673,742,935`
- Modify: `apps/web/src/canvas/templates.ts:176-367` (all 11 `cue-target-*` IDs across the 5 profiles)
- Modify: `apps/web/src/hooks/useWorkspace.ts:680-690` (materialize starter cue target cards when seeding profile templates)
- Test: `tests/unit/meeting-copilot.test.ts` (preserve `makeCueRule` helper behavior at line 20 while testing editor default), `tests/e2e/modes-and-meeting.spec.ts`

**Interfaces:**
- Consumes: `renderSanitizedMarkdown` exported from `apps/web/src/nodes/MarkdownNode.tsx` (Task 2), native `<dialog>` `showModal()` via ref.
- Produces: Private-by-default cue rules (`visibility: "private"`), top-layer `<dialog>` with a dimmed scrim `::backdrop`, simplified primary form (`When I hear ___, show me ___`) with advanced controls inside `<details>` (`More options`), clearly separated **Private Prompter** (renders formatted answer for the host only, labeled `"Only you can see this"`) vs **Shared Stage** (respects private masking when screen-sharing), valid node targets for all 11 starter cues across all 5 company profiles, and an opaque docked CallDock side panel with a single Dry-Run trigger.

- [ ] **Step 1: Write failing unit & E2E tests**

- In `tests/unit/meeting-copilot.test.ts`, assert new cue rules created from editor defaults have `visibility: "private"`, and assert every `starterCuePack` entry across all 5 profiles in `templates.ts:176-367` links to a real node created when seeding that profile (specifically `"soc 2"` resolves to a `"Security answers"` card). Keep existing `makeCueRule` (`line 20`) unit fixtures working.
- In `tests/e2e/modes-and-meeting.spec.ts`, open Meeting mode and click New Rule: assert the `<dialog>` is open in the top layer (header title does not overlap `CallDock`), default scope is Private, the private prompter renders formatted HTML (zero raw `**`, `# `, or `- [x]` markers, while `node.type === "code"` stays inside `<pre><code>`), shared-stage masking still hides private cues unless viewing Private Prompter, and only one `Dry-Run` button is visible.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm run test -- tests/unit/meeting-copilot.test.ts && pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: FAIL — default scope is `"team"`, raw `z-50` sits below `CallDock` (`150`), raw markdown prints in `<pre>`, 11 `cue-target-*` IDs do not exist on boards, and duplicate `Dry-Run` button is rendered.

- [ ] **Step 3: Fix `CueRuleEditorModal`, `CueStage`, `CallDock`, and starter cue targets**

- `CueRuleEditorModal.tsx`: Change line 50 default `visibility` from `"team"` to `"private"` (make team sharing a deliberate secondary toggle). Replace `<div className="fixed inset-0 z-50 ...">` with a native `<dialog>` opened via `dialogRef.current?.showModal()`. Use a dark translucent `::backdrop` scrim (`rgba(2, 6, 23, 0.55)` — **not** `--vc-surface-popover`, which is opaque white in light mode!). Wire `onCancel={(e) => { e.preventDefault(); onClose(); }}` so React state stays synced. Render any inline validation/save feedback inside the `<dialog>` itself (since `<dialog>.showModal()` sits in the Top Layer above `Toast` `z-[600]`). Lead with two fields (`"When I hear..."` and `"Show me..."`) and tuck cooldown, priority, synonyms, auto-switch, and scope inside a collapsed `More options` `<details>`.
- `CueStage.tsx:36-42,416-445`: Keep `private-cue-masked` ONLY in explicit shared-screen mode; inside the host's Private Prompter panel (`"Only you can see this"`), render card preview text in large readable type (`>= 15px`). For checklist items (`lines 39-42`), prefix with `"- [x] "` / `"- [ ] "` before passing to `renderSanitizedMarkdown` (and copy the `[&_h1]`, `[&_ul]`, `[&_ul:has(.vc-md-checkbox)]:list-none` Tailwind typography classes from `MarkdownNode.tsx:317` so Preflight doesn't strip styles). Leave `node.type === "code"` rendered verbatim inside `<code>` / `<pre>` rather than running markdown on code comments.
- `templates.ts:176-367` & `useWorkspace.ts:680-690`: Set starter cues to `visibility: "private"`. Add/map real node IDs for all 11 `cue-target-*` references across all 5 profiles (`pricing`, `security`, `next-steps`, `latency`, `rollback`, `kpi`, `wrap`, `scope`, `feedback`, `residency`, `rbac`) — including a real `"Security answers"` card (Frankfurt/Amsterdam residency, SOC 2 status) linked to `"soc 2"`.
- `CallDock.tsx`: Convert translucent floating 4-row overlay (`line 539`) into an opaque docked side panel (`var(--vc-surface)`) with `"Only you can see this"` as the top line, one primary button, mic selection moved to settings, and remove the duplicate `Dry-Run` button (`line 666` vs `line 742`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test -- tests/unit/meeting-copilot.test.ts && pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/meeting/ apps/web/src/canvas/templates.ts apps/web/src/hooks/useWorkspace.ts tests/unit/meeting-copilot.test.ts tests/e2e/modes-and-meeting.spec.ts
git commit -m "fix(meeting): default cues to private, use native dialog top layer, render cue markdown, and wire all cue targets"
```

---

### Task 5: Hide Unconfigured Share Options & Label Access Truthfully

**Files:**
- Modify: `apps/web/src/components/ShareDialog.tsx:57-80,132-135,260,290,307,354`
- Test: `tests/e2e/security-readonly.spec.ts`

**Interfaces:**
- Consumes: `serviceUnavailable` / `error` state, `/api/boards/[boardId]/share` (strictly mints Ed25519 `role: "viewer"` expiring links; **no backend editor-invite link system exists yet**).
- Produces: Truthful share UI anchored beside the Share trigger with zero developer/server-setup messages, zero disabled dead-end forms, and accurate access descriptions reflecting what the backend actually supports.

- [ ] **Step 1: Add E2E assertion to `tests/e2e/security-readonly.spec.ts`**

Open the Share dialog on an unauthenticated sandbox board and assert: (a) text `"not configured on this server"` is absent, (b) no disabled `"Create Read-Only Share Link"` button is shown, (c) `"Read-Only Viewer Access"` heading does not appear above a live-room URL copy button, and (d) `"Your call prompter and private notes are never shared."` is visible. Also cover signed-in unsaved-board HTTP `401`/`404` states showing a friendly `"Save this board to create share links"` message instead of raw errors.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/security-readonly.spec.ts`
Expected: FAIL — developer setup message, disabled button, and misleading Read-Only heading are present.

- [ ] **Step 3: Update `ShareDialog.tsx`**

- When `serviceUnavailable` is `true` (unauthenticated sandbox or HTTP `503`), hide the expiring view-only link form and developer setup banner completely. Show a concise honest message (e.g., `"This board is saved in your browser. Sign in to create view-only share links."`) plus a single `Copy link` button for local URL sharing only when a real synced room is active (do **not** advertise `"Can edit — They need a free account"` unless backed by real server-enforced edit invitations!).
- When authenticated on a saved board where expiring viewer links **are** configured, offer `"Can look — They see live numbers but can't change them"` with one `Create & copy link` action. (For unsaved board `404` / expired session `401`, display a clear action prompt rather than raw error text.)
- Always display: `"Your call prompter and private notes are never shared."`

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/security-readonly.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/ShareDialog.tsx tests/e2e/security-readonly.spec.ts
git commit -m "fix(share): hide unconfigured link form and label share access truthfully"
```

---

### Task 6: Repair Light Theme (`darkMode: "class"`, Semantic Tokens, Canvas2D & Contrast)

**Files:**
- Modify: `apps/web/tailwind.config.ts:1-15` (add `darkMode: "class"`)
- Modify: `apps/web/src/styles/tokens.json` + `scripts/build-tokens.mjs:20-44,67-108` + regenerate `apps/web/src/styles/tokens.css` via `node scripts/build-tokens.mjs`
- Modify: `tests/unit/design-tokens.test.ts:6-30,39-63,110-133`
- Modify: `apps/web/src/app/layout.tsx:8` (update light `theme-color` `#f8fafc` → `#e3edf5` in `THEME_INIT_SCRIPT`)
- Modify: `apps/web/src/app/page.tsx:333,343,351`
- Modify: `apps/web/src/components/topbar/ModeSwitcherBar.tsx:31,47-51,71`
- Modify: `apps/web/src/components/topbar/BrandHeader.tsx:59,82`
- Modify: `apps/web/src/components/topbar/PeerPresenceBar.tsx:63`
- Modify: `apps/web/src/components/topbar/ExportShareMenu.tsx:208,217`
- Modify: `apps/web/src/components/TopBar.tsx:327,345-354,380,405,562-578`
- Modify: `apps/web/src/canvas/renderer.ts:413-458` (pass active theme colors to `drawFrameBackdrop` and `drawLodCard`)
- Modify: `apps/web/src/nodes/FrameNode.tsx:56-62` (title pill only; slab fill lives in `renderer.ts:413`)
- Test: `tests/unit/design-tokens.test.ts`, `tests/e2e/ui-visual-regression.spec.ts`

**Interfaces:**
- Consumes: `scripts/build-tokens.mjs`, `html.light` / `html.dark` / `html.amoled` classes set by `THEME_INIT_SCRIPT`.
- Produces: Tailwind `dark:` synchronized with in-app theme toggle (verified safe across all 17 existing `dark:` usages); reuse existing `--vc-canvas-bg` (`#e3edf5` light / `#1a1f26` dark), `--vc-accent` (`#1f5fd6`), and `--vc-accent-contrast` (`#ffffff`) and add only `--vc-input-card` (`#ffe692` light / `#4b4020` dark / `#332b12` amoled) + `--vc-input-card-text` across `tokens.json`, `build-tokens.mjs`, and `design-tokens.test.ts`; outline-only frame backdrops in all themes; WCAG AA `>= 4.5:1` contrast across all controls.

- [ ] **Step 1: Add light-theme contrast assertions & new token contract test**

- In `tests/unit/design-tokens.test.ts`, add `inputCard` and `inputCardText` to `ThemeTokens`, `REQUIRED_THEME_KEYS`, and the WCAG AA `>= 4.5:1` contrast pair list (plus verify `accentContrast` on `accent` stays `>= 4.5:1` across `dark`, `light`, and `amoled`).
- In `tests/e2e/ui-visual-regression.spec.ts`, emulate OS `colorScheme: "dark"` while toggling in-app theme to `light`; assert effective contrast `>= 4.5:1` on homepage CTAs (`Play Live Scenario`, `Start Blank ... Board`), `ModeSwitcherBar` tabs, `Share` button, and tooltip shortcuts (`>= 13px`), and verify `renderer.ts` renders no grey slab fill inside frames.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test -- tests/unit/design-tokens.test.ts && pnpm run test:e2e -- tests/e2e/ui-visual-regression.spec.ts`
Expected: FAIL — `darkMode: "class"` is missing so OS dark preference bleeds light text onto light backgrounds (`1.12:1`–`2.29:1` contrast), and `inputCard` token is missing from `build-tokens.mjs`.

- [ ] **Step 3: Enable `darkMode: "class"`, extend `build-tokens.mjs` + `tokens.json`, and replace hardcoded dark utilities**

- Add `darkMode: "class"` to `apps/web/tailwind.config.ts`.
- Update `apps/web/src/styles/tokens.json`: align `--vc-canvas-bg` (`#e3edf5` light / `#1a1f26` dark), `--vc-accent` (`#1f5fd6`), `--vc-accent-contrast` (`#ffffff`), and add `inputCard` (`#ffe692` light / `#4b4020` dark / `#332b12` amoled) + `inputCardText`. Update `THEME_KEYS` and `renderPaletteBlock` in `scripts/build-tokens.mjs` so the new keys actually emit into `tokens.css`, then run `node scripts/build-tokens.mjs`.
- Update `layout.tsx:8` `THEME_INIT_SCRIPT` light `theme-color` to `#e3edf5`.
- Replace hardcoded `slate-950`/`slate-900`/`slate-800`/`text-sky-300`/`text-indigo-400` in `ModeSwitcherBar.tsx`, `TopBar.tsx`, `BrandHeader.tsx`, `PeerPresenceBar.tsx`, `ExportShareMenu.tsx`, `FrameNode.tsx` (title pill), and `page.tsx` with semantic `var(--vc-*)` tokens. Give `ModeSwitcherBar` dark text on pale grey with a white active pill in light mode. Make `Share` one solid primary blue button. Move shortcut hints out of `8px` badges into `13px` tooltips/titles.
- Update `renderer.ts:413-458` (`drawFrameBackdrop` + `drawLodCard`) to accept active theme colors, draw a thin outline (`1px`) with `fillStyle = "transparent"` (removing the `rgba(30, 41, 59, 0.35)` slab).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test -- tests/unit/design-tokens.test.ts && pnpm run test:e2e -- tests/e2e/ui-visual-regression.spec.ts`
Expected: PASS — all contrast checks `>= 4.5:1` and `tokens.css` matches `generateTokensCss(tokens.json)` with zero `!important`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/tailwind.config.ts apps/web/src/styles/ scripts/build-tokens.mjs apps/web/src/app/layout.tsx apps/web/src/components/ apps/web/src/nodes/FrameNode.tsx apps/web/src/canvas/renderer.ts apps/web/src/app/page.tsx tests/unit/design-tokens.test.ts tests/e2e/ui-visual-regression.spec.ts
git commit -m "fix(theme): enable Tailwind class dark mode, extend token generator, and fix light contrast"
```

---

### Task 7: Make Focus Mode Actually Fade Other Cards & Arrows, and Exit Cleanly

**Files:**
- Modify: `apps/web/src/stores/useModeStore.ts:210`
- Modify: `apps/web/src/nodes/NodeOverlayLayer.tsx:159,184,335`
- Modify: `apps/web/src/canvas/renderer.ts:196-212,257` (add `alpha` parameter to `drawConnector`)
- Modify: `apps/web/src/canvas/canvas2d-static-layer.ts:306` (`0.12` → `0.1`)
- Modify: `apps/web/src/canvas/CanvasViewport.tsx:735-736,915-950,1439-1449,3184-3189,3473-3481`
- Modify: `apps/web/src/components/TopBar.tsx:226-230` (call `onSelectMode(next)` cleanly instead of toggle trap)
- Modify: `apps/web/src/components/HyperfocusOverlay.tsx:37-42,152,230-286`
- Test: `tests/e2e/modes-and-meeting.spec.ts`

**Interfaces:**
- Consumes: `useModeStore`, `camera.flyTo`, `isTyping` check from `useKeyboardShortcuts.ts`.
- Produces: Entering Focus mode auto-targets the selected card (or first non-frame card), glides the camera to center it, fades all sibling cards **and Canvas2D arrows** to `opacity: 0.1` (`pointer-events: none`), allows leaving Focus mode from TopBar without trapping, cycles cards with `ArrowLeft` / `ArrowRight` (only when NOT typing in an input/textarea/contentEditable), simplifies bar to `Timer`, `Pause`, `Next card`, `Done`, and exits via `Done` or `Escape`.

- [ ] **Step 1: Add Focus mode E2E checks to `tests/e2e/modes-and-meeting.spec.ts`**

Enter Focus mode with NO card selected and assert: (a) a card is automatically focused (`opacity: 1`), (b) sibling cards have computed `opacity <= 0.1` and `pointer-events: none`, (c) `"Select a card to lock focus"` never renders, (d) clicking `Work` in TopBar cleanly exits Focus mode (no mode trap!), (e) pressing `ArrowRight` advances focus when not editing text, and does **not** advance focus while typing inside an `<input>`, and (f) pressing `Escape` exits Focus mode back to Work mode.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: FAIL — `focusTargetNodeId` is `null` so nothing fades, `0.12` opacity hardcoded in 3 places, `onToggleHyperfocus` traps users in Focus mode, `"Select a card to lock focus"` persists, and `Escape` does not exit Focus mode.

- [ ] **Step 3: Fix Focus mode targeting, fading (cards + arrows), TopBar toggle trap, typing guard, and bar**

- `CanvasViewport.tsx:3184-3189` & `TopBar.tsx:226-230`: Pass `hyperfocusActive={mode === "focus"}` AND fix `onToggleHyperfocus` to toggle (`setMode(mode === "focus" ? "corporate" : "focus")`) — or better, have `TopBar`'s `handleModeChange` call `onSelectMode(next)` directly so clicking `Work` or `Call` always leaves Focus mode cleanly.
- `CanvasViewport.tsx:735-736,3473-3481`: On entering Focus mode, default `focusTargetNodeId` to `selectedNodes[0]?.id ?? firstNonFrameNode?.id ?? null` and fly the camera to center it. Never set `focusTargetLocked = true` when `focusTargetNodeId` is `null`.
- `NodeOverlayLayer.tsx:184,335`, `canvas2d-static-layer.ts:306`, `renderer.ts:196-212,257`, `CanvasViewport.tsx:915-950`: Lower unfocused opacity from `0.12` to `0.1` with `pointer-events: none` and `transition: opacity 350ms` (disabled under `prefers-reduced-motion`). Add `alpha?: number` to `drawConnector` in `renderer.ts` so arrows dim to `0.1` during Focus mode too.
- `CanvasViewport.tsx:1439-1449`: Handle `Escape` to exit Focus mode when no overlay/dialog is above it; handle `ArrowLeft` / `ArrowRight` to cycle cards only when focus is not inside `INPUT`/`TEXTAREA`/`SELECT`/`isContentEditable`.
- `HyperfocusOverlay.tsx`: Replace crowded bar (`4 noise types + volume + XP HUD`) with `Timer`, `Pause`, `Next card`, `Done`; tuck sounds inside one optional `Sounds` button.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/stores/useModeStore.ts apps/web/src/nodes/NodeOverlayLayer.tsx apps/web/src/canvas/renderer.ts apps/web/src/canvas/canvas2d-static-layer.ts apps/web/src/canvas/CanvasViewport.tsx apps/web/src/components/TopBar.tsx apps/web/src/components/HyperfocusOverlay.tsx tests/e2e/modes-and-meeting.spec.ts
git commit -m "fix(focus): auto-target card, fade siblings and arrows to 10%, fix TopBar exit trap, and simplify bar"
```

---

### Task 8: Fix Calculator Keypad Collapse, Display-Only EUR Formatting, Edge Hit-Targets & Gantt Scaling

**Files:**
- Modify: `apps/web/src/dataflow/errors.ts:182-188` (keep `formatNumberCompact` **machine-safe/ungrouped**; add new `formatCurrencyEUR` and `formatNumberDisplay` helpers!)
- Modify: `apps/web/src/nodes/MiniAppNode.tsx:44-54,87,124-161,398-629`
- Modify: `apps/web/src/nodes/ChartNode.tsx:58-69,117-136,520,1081-1165`
- Modify: `apps/web/src/nodes/GanttNode.tsx:627,667`
- Modify: `apps/web/src/canvas/templates.ts:412-752` (`connected-live-workflow`)
- Modify: `apps/web/src/canvas/CanvasViewport.tsx:3005-3030` (add SVG `<path>` hit targets + hover/focus state for edges)
- Test: `tests/unit/dataflow-adapters.test.ts`, `tests/e2e/reactive-arrows-and-suite.spec.ts`

**Interfaces:**
- Consumes: Existing `formatNumberCompact` remains unchanged across all 12+ formula/interpolation callers (`adapters.ts:550,578,623`, `useAutoDataFlow.ts:608`, `TableNode.tsx:65,133`, `SendViaArrowPopover.tsx:309,442`).
- Produces: New display-only `formatCurrencyEUR(value: number, locale?: string): string` and `formatNumberDisplay(value: number, locale?: string): string`; non-overlapping keypad (hidden when formula uses live variables); single-job cards without repeated tab bars; interactive invisible SVG `<path>` hit targets so edge labels reveal reliably on hover/focus (while error pills remain always visible); human variable labels (`Licences`, `Discount 15%`, `Quote`); KPI goal progress bar (`"€900 short of €6,000"`); responsive Gantt columns with `"Live in 6 weeks"` summary.

- [ ] **Step 1: Add unit & E2E assertions**

- In `tests/unit/dataflow-adapters.test.ts`, verify `formatNumberCompact(5100)` stays `"5100"` (machine-safe for formulas/interpolation!), `formatCurrencyEUR(5100, "en-IE") === "€5,100"`, and `formatCurrencyEUR(5100, "fr-FR")` includes grouped `5`, `100`, and `€`.
- In `tests/e2e/reactive-arrows-and-suite.spec.ts` (update labels from `"Parameter Slider"` / `"Live Chart / KPI"` / etc. to the plain labels in Step 3), assert: (a) calculator keypad does not overlap (hidden when bound variables drive formula), (b) KPI displays `"€5,100"` and updates a progress bar when `Licences` drags from `50` to `80`, (c) normal edge pills are hidden until hovering/focusing the edge's SVG hit target (error pills stay visible), and (d) Gantt task bars stay inside card bounds with no horizontal clipping.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test -- tests/unit/dataflow-adapters.test.ts && pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts`
Expected: FAIL — `formatCurrencyEUR` missing, `€5100` ungrouped, no progress bar, keypad collapses, Gantt fixed `252px` clips bars, and edges have no hover hit targets.

- [ ] **Step 3: Implement formatting, keypad, hoverable edge hit targets, card simplification, and Gantt fixes**

- `errors.ts`: Leave `formatNumberCompact` untouched. Export `formatCurrencyEUR` and `formatNumberDisplay` using `Intl.NumberFormat`.
- `MiniAppNode.tsx`: Hide the keypad automatically when the expression references bound variables (with a compact toggle to show it), and set `min-h-[210px]` / `auto-rows-[minmax(36px,auto)]` when visible so rows never stack. Remove the repeated 5-tab bar (`APP_TABS`) from card chrome and expose card type switching inside the card's `...` menu. Display friendly labels (`label ?? name`) and percentage formatting (`15%` instead of `0.15 ratio`), keeping raw variable keys in an advanced drawer.
- `ChartNode.tsx`: Use `formatCurrencyEUR` (`~50px` headline figure), calm goal copy (`"€900 short of €6,000"` / `"€2,160 over goal"` in green), and a reactive horizontal progress bar (`< 400ms` transition). Replace raw `{{name}}` chips with human labels.
- `CanvasViewport.tsx:3005-3030`: Add transparent clickable/hoverable SVG `<path strokeWidth="14" stroke="transparent" pointerEvents="stroke" />` hit targets (keyboard-focusable with `tabIndex={0}` where interactive) matching each edge curve so `pillText` reveals on hover/focus. Keep `hasError` pills always visible so users never miss broken links. Pulse along the arrow and flash the updated number yellow on change (`prefers-reduced-motion` aware).
- `GanttNode.tsx:627`: Replace fixed `252px` left column with `minmax(120px, 34%) 1fr` so weeks scale to card width without overflow; add concise summary footer (`"Live in 6 weeks"`). Update `line 667` linked-icon tooltip from raw `{{varName}}` to human label.
- `templates.ts:412-752`: Update `connected-live-workflow` labels to plain business English (`Deal`, `Licences`, `Discount`, `Quote, per month`, `Monthly goal`, `Before Thursday`, `Getting them started`) and style editable input cards with `--vc-input-card`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test -- tests/unit/dataflow-adapters.test.ts && pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/nodes/MiniAppNode.tsx apps/web/src/nodes/ChartNode.tsx apps/web/src/nodes/GanttNode.tsx apps/web/src/dataflow/errors.ts apps/web/src/canvas/templates.ts apps/web/src/canvas/CanvasViewport.tsx tests/unit/dataflow-adapters.test.ts tests/e2e/reactive-arrows-and-suite.spec.ts
git commit -m "fix(dataflow): split display EUR formatting, prevent keypad collapse, add edge hover targets, and scale Gantt"
```

---

## Phase 2: Screen-by-Screen Redesign & Simplification

### Task 9: Replace 17-Icon Toolbar with Unified "Add a card", Undo & Redo Bar

**Files:**
- Modify: `apps/web/src/components/Toolbar.tsx`
- Modify: `apps/web/src/canvas/FloatingSelectionToolbar.tsx`
- Modify: `apps/web/src/canvas/CanvasViewport.tsx:3323-3341` (bottom status bar → `-`, `See all`, `+`; **preserve** `[data-engine-backend="rust-wasm"]` on `line 2878`!)
- Modify: `tests/e2e/reactive-arrows-and-suite.spec.ts`, `tests/e2e/multiplayer-sync.spec.ts:45,51`, `tests/e2e/security-readonly.spec.ts:56`

**Interfaces:**
- Consumes: `onUndo`, `onRedo`, `onZoomIn`, `onZoomOut`, `onZoomToFit`, `onCreateNode`.
- Produces: Bottom-left pill with `Add a card`, `Undo`, `Redo` (always visible, `44px` tall); portaled searchable card picker showing 6 plain-named cards first (`Checklist`, `Note`, `Timeline`, `Sliders`, `Calculator`, `Text`) + `Show all 15 cards` (keeping `data-tool="<type>"` attributes inside the picker for testability and accessibility); dragging any card title bar moves it (no tool modes); clicking a card surfaces `Focus`, `Connect`, `Duplicate`, `Delete` in `FloatingSelectionToolbar`; bottom-right zoom bar (`-`, `See all`, `+`), with `Rust/WASM · N/N · ms` telemetry gated behind `?devui=1`.

- [ ] **Step 1: Update E2E tests for new toolbar controls & picker selectors**

- In `tests/e2e/reactive-arrows-and-suite.spec.ts`, assert `Add a card`, `Undo`, `Redo`, and `See all` are visible without opening any menu, picker shows 6 cards + search + `Show all 15 cards`, and `Rust/WASM` text is absent unless `?devui=1`.
- Update `tests/e2e/multiplayer-sync.spec.ts:45,51` and `tests/e2e/security-readonly.spec.ts:56` to open `Add a card` before selecting `[data-tool="sticky"]` / `[data-tool="code"]`.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts tests/e2e/multiplayer-sync.spec.ts tests/e2e/security-readonly.spec.ts`
Expected: FAIL — `Add a card`, `Undo`, `Redo`, and `See all` are not visible on main canvas chrome.

- [ ] **Step 3: Refactor `Toolbar.tsx`, `FloatingSelectionToolbar.tsx`, and bottom-right bar**

- Replace the 17-icon left rail in `Toolbar.tsx` with the bottom-left floating bar (`Add a card`, `Undo`, `Redo`) and portaled searchable picker (`Checklist`, `Note`, `Timeline`, `Sliders`, `Calculator`, `Text`, then `Show all 15 cards`), preserving `data-tool="..."` attributes on picker items.
- Surface `Focus`, `Connect`, `Duplicate`, `Delete` in `FloatingSelectionToolbar.tsx`; keep drawing-tool preferences (`Palm Reject`, `Auto-Shape`) visible only when drawing mode is active.
- Replace `CanvasViewport.tsx:3323-3341` status text with `-`, `See all`, `+`, gating telemetry behind `?devui=1` (keep `data-engine-backend="rust-wasm"` untouched on `CanvasViewport.tsx:2878`!).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test:e2e -- tests/e2e/reactive-arrows-and-suite.spec.ts tests/e2e/multiplayer-sync.spec.ts tests/e2e/security-readonly.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/Toolbar.tsx apps/web/src/canvas/FloatingSelectionToolbar.tsx apps/web/src/canvas/CanvasViewport.tsx tests/e2e/reactive-arrows-and-suite.spec.ts tests/e2e/multiplayer-sync.spec.ts tests/e2e/security-readonly.spec.ts
git commit -m "feat(toolbar): replace 17-icon rail with Add a card, Undo/Redo, and See all zoom bar"
```

---

### Task 10: Streamline Board TopBar & Control Menu to 6 Actions + Theme Choice (Retaining AMOLED)

**Files:**
- Modify: `apps/web/src/components/TopBar.tsx:308,327-906` (**preserve** `[data-sync-status]` at `line 308`!)
- Modify: `apps/web/src/components/topbar/ModeSwitcherBar.tsx`
- Modify: `apps/web/src/components/topbar/ExportShareMenu.tsx:60-151`
- Modify: `tests/e2e/modes-and-meeting.spec.ts:32-53`

**Interfaces:**
- Consumes: `ThemeToggle` / theme setter (`light`, `dark`, `amoled`, `system`), `handleAutoArrange`, export/import handlers, `formatShortcut` (Task 17 — inline tiny helper or create in Task 10 and reuse in Task 17!).
- Produces: TopBar with Board name + save state (`Saved` / `Live with your team`, keeping `data-sync-status`) on left, single `Work` / `Focus` / `Call` switcher in center, and `Search`, `Menu`, single blue `Share` button on right. Menu contains 6 plain actions (`Present`, `Export`, `Import`, `Version history`, `Connect your phone`, `Tidy up` — combining Auto-Organize + Resolve Overlaps) + `Appearance` (`Light`, `Dark`, `AMOLED`, `System`). Everything else searchable via `Ctrl K` / `⌘K`.

- [ ] **Step 1: Update TopBar & Menu assertions in `tests/e2e/modes-and-meeting.spec.ts`**

Update legacy `/corporate/i`, `/meeting/i`, and `[data-testid="toggle-low-power"]` checks (`lines 32-53`) to verify `Work`, `Focus`, `Call` (keeping `data-mode` attributes for clarity), zero duplicate `Meeting` button, no `Low-Power` toggle, no `fx`/`Templates` clutter, 6 menu actions, `Export`/`Import` format sub-steps, and `Appearance` supporting `Light`, `Dark`, `AMOLED`, and `System`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: FAIL — `TopBar` shows duplicate `Meeting`, `Low-Power`, 25 menu items, and `Auto-Organize DAG (WASM)`.

- [ ] **Step 3: Simplify `TopBar.tsx`, `ModeSwitcherBar.tsx`, and `ExportShareMenu.tsx`**

- Left: editable board title + concise saved status (`Saved` or `Live with your team`) keeping `data-sync-status`.
- Center: `Work`, `Focus`, `Call` (auto-detect low-power via `navigator.deviceMemory <= 4` instead of exposing a toggle).
- Right: `Search` (OS-aware shortcut tooltip; default neutral on SSR and update on client mount via `useEffect`), `Menu`, single blue `Share` button.
- `Menu`: `Present`, `Export` (format picker sub-view), `Import` (format picker sub-view), `Version history`, `Connect your phone`, `Tidy up` (layout + overlap resolution), and `Appearance` (`Light`, `Dark`, `AMOLED`, `System`). Remove `Undo`/`Redo`/`Fit` (on screen via Task 9) and `Palm Reject`/`Auto-Shape` from global menu.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/modes-and-meeting.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/TopBar.tsx apps/web/src/components/topbar/ModeSwitcherBar.tsx apps/web/src/components/topbar/ExportShareMenu.tsx tests/e2e/modes-and-meeting.spec.ts
git commit -m "feat(topbar): simplify header and collapse menu to 6 actions plus Light/Dark/AMOLED/System theme selector"
```

---

### Task 11: Self-Host Inter & JetBrains Mono, Build Shared Marketing Header, Fix Trust Backticks

**Files:**
- Add: `apps/web/public/fonts/Inter-Variable.woff2`, `apps/web/public/fonts/JetBrainsMono-Variable.woff2`, and `apps/web/public/fonts/OFL.txt` (from official SIL OFL releases: `rsms/inter` and `JetBrains/JetBrainsMono` — record exact version and SHA-256 in commit message)
- Modify: `apps/web/src/app/globals.css` (`@font-face` declarations with `font-display: swap`)
- Create: `apps/web/src/components/SiteHeader.tsx` (shared header for `/`, `/pricing`, `/trust`, `/signup`, `/login`, `/legal/*`)
- Modify: `apps/web/src/app/trust/page.tsx:41,51` (remove stray backticks — line 59 is `icon: Globe,`, verify zero backticks remain)
- Test: `tests/e2e/scroll-and-trust.spec.ts`

**Interfaces:**
- Consumes: `apps/web/src/middleware.ts:309` matcher (already excludes `woff2?` from redirect/auth).
- Produces: Real self-hosted `Inter` rendering with zero external requests, one consistent header (`VeloCanvas`, `How it works`, `Templates`, `Pricing`, `Security`, plain `Sign in` link, solid blue `Start free` button), and clean prose on `/trust` with zero stray backticks.

- [ ] **Step 1: Add font, header, and trust-page assertions to `tests/e2e/scroll-and-trust.spec.ts`**

Assert: (a) `document.fonts` reports `Inter` status `"loaded"` with zero network requests outside `origin`, (b) `/`, `/pricing`, and `/trust` render the exact same header nav items (`How it works`, `Templates`, `Pricing`, `Security`, `Sign in`, `Start free`) with no duplicate `Dashboard` icon, and (c) `/trust` visible text contains zero literal backticks (`` `fra1` `` / `` `ams` ``).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/scroll-and-trust.spec.ts`
Expected: FAIL — `Inter` is not loaded, headers differ across pages, and `/trust` displays literal backticks on lines 41 and 51.

- [ ] **Step 3: Bundle fonts, create `SiteHeader.tsx`, and clean `/trust`**

- Download/copy official SIL OFL Latin subset `.woff2` files into `apps/web/public/fonts/` alongside `OFL.txt`, and declare `@font-face` for `Inter` and `JetBrains Mono` in `globals.css` with `font-display: swap`.
- Create `apps/web/src/components/SiteHeader.tsx` with logo left, 4 centered links (`How it works`, `Templates`, `Pricing`, `Security`), and right actions (`Sign in` plain text link, `Start free` solid blue button `#1f5fd6`). At `<= 640px`, show only logo, `Sign in`, and `Start free` (single row, no wrapping) with remaining links in the footer/menu.
- Remove literal backticks on `apps/web/src/app/trust/page.tsx:41` and `51`, and replace its custom header with `<SiteHeader />`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/scroll-and-trust.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/public/fonts/ apps/web/src/app/globals.css apps/web/src/components/SiteHeader.tsx apps/web/src/app/trust/page.tsx tests/e2e/scroll-and-trust.spec.ts
git commit -m "feat(brand): self-host Inter and JetBrains Mono fonts, unify site header, and remove trust backticks"
```

---

### Task 12: Rewrite Homepage Around a Working Interactive Board

**Files:**
- Create: `apps/web/src/components/marketing/HeroLiveBoard.tsx`
- Modify: `apps/web/src/app/page.tsx`
- Test: `tests/e2e/homepage-hero.spec.ts` (create), `tests/e2e/modes-and-meeting.spec.ts:9-19`

**Interfaces:**
- Consumes: `<SiteHeader />` (Task 11), `formatCurrencyEUR` (Task 8), semantic tokens (Task 6).
- Produces: Hero headline `"Change one number. The whole deal updates."`, plain 2-line intro, two buttons (`Start free` solid blue `/signup`, `Open this board` outline `/room/sandbox-deal?template=connected-live-workflow`), real interactive mini-board where dragging `Licences` (`50` → `80`) pulses down arrows and live-updates `Quote, per month` (`€5,100` → `€8,160`), `Monthly goal`, `Before Thursday`, `Discount approval`, and `Getting them started`. The 5-tab `Templates` section moves below the fold while keeping `aria-label="company type workspace presets"` (so `modes-and-meeting.spec.ts:9-19` stays valid).

- [ ] **Step 1: Write failing E2E test `tests/e2e/homepage-hero.spec.ts`**

Assert: (a) badge/copy omits `"Rust/WASM Spatial Engine"` and `"Local-First CRDT"`, (b) hero `<h1>` reads `"Change one number. The whole deal updates."`, (c) hero renders exactly two primary actions (`Start free` and `Open this board`) with no workspace-name input box, (d) moving the `Licences` slider from `50` to `80` updates the quote from `€5,100` to `€8,160` live, (e) clicking `Open this board` loads the matching deal board cleanly with zero errors, and (f) at `390px` the header fits on one row.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm run test:e2e -- tests/e2e/homepage-hero.spec.ts`
Expected: FAIL — old homepage shows `VeloCanvas` headline, 5 competing CTAs, engine badge, and launcher above the fold.

- [ ] **Step 3: Build `HeroLiveBoard.tsx` and update `apps/web/src/app/page.tsx`**

- Use `<SiteHeader />` at the top of `page.tsx`.
- Remove the `"Rust/WASM Spatial Engine"` badge (optional subtle line: `"Free for up to 3 people. Hosted in the EU."`), replace `<h1>` and intro copy, drop `#vc-room-input` (move workspace naming to post-signup), and reduce CTAs to `Start free` (`/signup`) and `Open this board` (`/room/sandbox-deal?template=connected-live-workflow`, matching Task 2/8's deal numbers).
- Implement `HeroLiveBoard.tsx` with sliders (`Licences` 10–150, `Discount` 0–30%), animated SVG arrow pulse on change (`prefers-reduced-motion` aware), and reactive Deal / Quote / Monthly Goal / Before Thursday / Discount Approval / Timeline cards. On mobile (`< 768px`), stack vertically as touch-friendly cards with downward arrows.
- Move the 5-profile `Templates` switcher below the fold with plain titles and previews, keeping `aria-label="company type workspace presets"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test:e2e -- tests/e2e/homepage-hero.spec.ts tests/e2e/modes-and-meeting.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/marketing/HeroLiveBoard.tsx apps/web/src/app/page.tsx tests/e2e/homepage-hero.spec.ts tests/e2e/modes-and-meeting.spec.ts
git commit -m "feat(home): rewrite homepage around interactive live deal board"
```

---

### Task 13: Simplify Interactive Demo to 1 Scenario, 3 Steps & Visible Arrows

**Files:**
- Modify: `apps/web/src/app/demo/page.tsx:139,217-226,323,398-417`
- Modify: `apps/web/src/app/m/demo/page.tsx`
- Modify: `apps/web/src/demo/demo-script.ts:12,97-330`
- Modify: `apps/web/src/demo/ScenarioSelectorBar.tsx:50-95`
- Modify: `apps/web/src/demo/TabChaosCollapseIntro.tsx:36-107`
- Modify: `apps/web/src/demo/DemoPlayerDock.tsx:60,208-214`
- Modify: `tests/unit/demo-director.test.ts:15,75-92` (currently hard-asserts 7 scenarios and 9 acts!)
- Modify: `tests/e2e/interactive-demo.spec.ts:33,53`

**Interfaces:**
- Consumes: `<SiteHeader />` (Task 11), `HeroLiveBoard` (Task 12) for mobile `/m/demo`.
- Produces: Single sales-deal demo with real visible arrows connecting cards, no center overlay dimming the board, 3 outcome-named steps (`Change a number`, `Focus`, `Take a call`), one CTA in the header only, labeled slider (`Licences: 80` separated from Quote card), whole card title bars acting as drag handles (no `"Drag card"` buttons), and updated unit/E2E tests.

- [ ] **Step 1: Update `tests/unit/demo-director.test.ts` and `tests/e2e/interactive-demo.spec.ts`**

- In `demo-director.test.ts`, update assertions from 7 scenarios / 9 acts (`simulatedOffline` at index 2) to the streamlined single-scenario 3-step demo.
- In `interactive-demo.spec.ts`, assert: (a) no horizontal-scrolling 7-scenario strip, (b) no centered `"7 Tabs → 1 Spatial OS"` overlay blocking cards, (c) exactly 3 outcome-named steps, (d) only one `Start free` CTA (in header), (e) slider reads `Licences` with numeric value, (f) no `"Drag card"` buttons, (g) interactive drag/take-control works directly without a separate `"Take Control Now"` wall, and (h) phone UA redirect `/demo` → `/m/demo` renders the stacked interactive board without a dock covering the cards.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test -- tests/unit/demo-director.test.ts && pnpm run test:e2e -- tests/e2e/interactive-demo.spec.ts`
Expected: FAIL against the 9-act, 7-scenario overlay demo.

- [ ] **Step 3: Refactor desktop & mobile demo files**

- Remove `TabChaosCollapseIntro` blocking overlay from the initial stage.
- Replace the 7-scenario scrolling strip with the single focused deal scenario and plain instruction `"Drag Licences and watch the quote."`.
- Trim `demo-script.ts` from 9 code-named acts to 3 outcome-named steps: `Change a number`, `Focus`, `Take a call`.
- Remove duplicate `Start Free EU Workspace` buttons from `DemoPlayerDock.tsx` and `demo/page.tsx` (keep the single header CTA).
- Label the input slider `"Licences"` with its current number and show the quote on its own card with live SVG arrows between them.
- Make each card header `cursor-grab` / `active:cursor-grabbing` and remove `"Drag card"` buttons.
- On phone viewports (`apps/web/src/app/m/demo/page.tsx`), render the stacked interactive `HeroLiveBoard` without the floating `DemoPlayerDock`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test -- tests/unit/demo-director.test.ts && pnpm run test:e2e -- tests/e2e/interactive-demo.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/demo/ apps/web/src/app/m/demo/ apps/web/src/demo/ tests/unit/demo-director.test.ts tests/e2e/interactive-demo.spec.ts
git commit -m "feat(demo): streamline demo to one interactive scenario with 3 plain steps and visible arrows"
```

---

### Task 14: Simplify Pricing to Two Questions, Live Totals & Compliant Pre-Checkout Sheet

**Files:**
- Modify: `apps/web/src/app/pricing/page.tsx:61-66,112,161-416`
- Modify: `tests/e2e/auth-dashboard.spec.ts:58-76`

**Interfaces:**
- Consumes: `<SiteHeader />` (Task 11), `formatCurrencyEUR` (Task 8), existing `POST /api/billing/checkout` (which requires `withdrawalWaiverAccepted === true` for `!isB2B` orders per `route.ts:57-66` and forwards `automatic_tax`, `tax_id_collection`, and `billing_address_collection` to Stripe Checkout per `stripe.ts:272-274`).
- Produces: Clean pricing screen asking only **People** and **Yearly (save 17%) / Monthly**; live totals on every plan (`"€50 a month for 5 people, billed €600 a year"`); `Free` fades out above 3 people; `Team` highlighted with `"Recommended"` and solid blue button; `Enterprise` links to `"Talk to us"`; plain feature copy; and a **lightweight pre-checkout confirmation modal** opened when clicking `Choose Team` / `Choose Business` that asks `With VAT` / `Without VAT` (`isB2B`) + the legally required EU 14-day withdrawal waiver checkbox for B2C (letting Stripe's hosted Checkout collect country & VAT ID securely — **no nonexistent `/checkout` route!**).

- [ ] **Step 1: Update pricing assertions in `tests/e2e/auth-dashboard.spec.ts`**

Update legacy checks (`"Business (HT / VIES)"`, `"Personal (TTC)"`, `"VIES|VAT"` on `/pricing`) to assert: (a) no `"EU VAT OSS & VIES Reverse Charge · 3DS2"` top pill, (b) no country/VAT tax form before clicking a plan, (c) changing `People` to `10` updates `Team` total to `€100 a month for 10 people` and fades `Free`, (d) `Team` displays `"Recommended"` with filled primary button while `Business` is outlined, (e) `Enterprise` CTA reads `"Talk to us"`, (f) feature copy omits `"air-gapped ee/ container"` and `"SCIM 2.0 & SIEM"`, and (g) clicking `Choose Team` opens the pre-checkout modal with `With VAT` / `Without VAT` and B2C withdrawal waiver before submitting to `/api/billing/checkout`.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm run test:e2e -- tests/e2e/auth-dashboard.spec.ts`
Expected: FAIL — 5-control tax form sits above cards, totals do not update, and Enterprise links to `/trust`.

- [ ] **Step 3: Refactor `apps/web/src/app/pricing/page.tsx`**

- Use `<SiteHeader />`.
- Keep only `People` (`+/-` stepper + number input, default `5`) and `Yearly, save 17%` / `Monthly` toggle on the pricing page. Put `"How can I pay?"` in the FAQ below.
- Render live monthly & annual totals using `formatCurrencyEUR` inside every plan card. Dim `Free` (`"Up to 3 people"`) when `people > 3`.
- Give `Team` `"Recommended"` badge + filled primary blue button; outline buttons for `Free`, `Business`, and `Enterprise` (`"Talk to us"` → contact mailto/dialog).
- Rewrite features in plain words (`"Run it on your own servers"`, `"Automatic user management"`, `"Audit logs"`, `"Private call prompter"`, `"Phone as a second screen"`).
- Add a clean pre-checkout `<dialog>` modal triggered by `Choose Team` / `Choose Business` collecting `With VAT` / `Without VAT` (`isB2B`), optional org selection, and the required B2C 14-day withdrawal waiver (`withdrawalWaiverAccepted`) before calling `POST /api/billing/checkout` (relying on Stripe's hosted `automatic_tax`, `tax_id_collection`, and `billing_address_collection`).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/auth-dashboard.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/pricing/page.tsx tests/e2e/auth-dashboard.spec.ts
git commit -m "feat(pricing): simplify pricing to 2 questions with live totals and pre-checkout waiver modal"
```

---

### Task 15: Put One-Click Sign-In First & Streamline Magic-Link Sign-Up (with GDPR Consent)

**Files:**
- Modify: `apps/web/src/components/auth/AuthCard.tsx:266-320,421,508-533,595-631`
- Modify: `apps/web/src/app/api/auth/magic-link/route.ts:13-16` & `apps/web/src/app/api/auth/magic-link/verify/route.ts:38-43` (accept & record `acceptTos` GDPR consent + optional `name`, matching `register/route.ts:25,123`!)
- Modify: `apps/web/src/i18n/messages/en.ts:19-55` (and sync keys across `fr.ts`, `de.ts`, `es.ts`, `nl.ts`)
- Modify: `apps/web/src/app/signup/page.tsx` (show compact board preview alongside form on desktop)
- Modify: `tests/e2e/auth-dashboard.spec.ts:18,24-32`

**Interfaces:**
- Consumes: Existing Google/Microsoft/GitHub OAuth handlers, magic-link flow (which auto-provisions accounts via `ensurePersonalWorkspaceForUser`), Passkey handler (login only).
- Produces: Single-line `"Create your workspace"` heading (language picker in page corner), full-width OAuth buttons with inline SVG logos first (`Continue with Google`, `Continue with Microsoft`, `Continue with GitHub`), email-only magic-link signup default with GDPR ToS consent recording (`consent_records`) and no password / `"Hashed with Node scrypt"` copy on signup, Passkey strictly on `/login`, and inline Terms/Privacy links (no duplicate `"ToS · Privacy"` suffix).

- [ ] **Step 1: Update auth assertions in `tests/e2e/auth-dashboard.spec.ts`**

Update legacy signup password checks (`lines 18, 24-32`): on `/signup`, assert (a) `"Create your workspace"` does not overlap the language selector, (b) `"Continue with Google"` appears before the email input with an SVG logo, (c) `"Node scrypt"` and `"Sign in with Passkey"` are absent, (d) `"terms"` and `"privacy policy"` are each linked once inline, and (e) submitting magic-link signup logs GDPR consent (or blocks if explicit acceptance checkbox is unchecked when required). On `/login`, assert `"Sign in with Passkey"` and password login remain available.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm run test:e2e -- tests/e2e/auth-dashboard.spec.ts`
Expected: FAIL — OAuth buttons sit at the bottom without logos, scrypt password copy shows on signup, passkey renders on signup, and ToS is duplicated.

- [ ] **Step 3: Refactor `AuthCard.tsx`, magic-link consent logging, `signup/page.tsx`, and `i18n` labels**

- Move the language `<select>` out of the card title row to a corner position so the heading never wraps onto two lines.
- Render full-width OAuth buttons with crisp inline SVG logos (`Google`, `Microsoft`, `GitHub`) first.
- Default `mode === "signup"` to email-only magic link (`"Email me a sign-in link"`). Pass `acceptTos: true` (via clear checkbox or explicit agreement recorded in DB, matching `register/route.ts:25,123`) into `POST /api/auth/magic-link` → `verify/route.ts` so `consent_records` preserves GDPR auditability. Delete `"Hashed with Node scrypt"` from user copy.
- Gate `"Sign in with Passkey"` strictly to `mode === "login"`.
- Link `"terms"` and `"privacy policy"` directly inside one clean sentence (no duplicate suffix).
- On `/signup` desktop, render a compact preview of the deal card beside the form (`"The board you just changed is saved to your workspace."`).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm run test:e2e -- tests/e2e/auth-dashboard.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/auth/AuthCard.tsx apps/web/src/app/api/auth/magic-link/ apps/web/src/app/signup/page.tsx apps/web/src/i18n/messages/ tests/e2e/auth-dashboard.spec.ts
git commit -m "feat(auth): lead with OAuth logos, default signup to magic link with GDPR consent, drop scrypt copy"
```

---

### Task 16: Turn Phone Board Into a Vertical Card List & Simplify Mobile Header

**Files:**
- Modify: `apps/web/src/components/mobile/MobileBoardCanvas.tsx:790,2765-2796,2972,3482`
- Modify: `apps/web/src/components/mobile/MobileAppShell.tsx`
- Modify: `apps/web/src/app/m/page.tsx`
- Modify: `tests/e2e/mobile-board.spec.ts:25,29,61`, `tests/e2e/mobile-pwa-accessibility.spec.ts`, `tests/e2e/reactive-arrows-and-suite.spec.ts:178`

**Interfaces:**
- Consumes: `Work` / `Focus` / `Call` switcher.
- Produces: Mobile board defaults to `"cards"` vertical scrollable reading-order list with downward arrows between connected cards and `>= 44px` thumb sliders; `Call` slides the private prompter up from the bottom; header keeps only board name, `Menu`, `Share`, and single `Work / Focus / Call` switch. Secondary utilities (`Desktop View`, `ThemeToggle`, `AccountMenuButton`, sync status pill, `Search`, `Map / Canvas`, `Frames`) tuck cleanly inside `Menu` — nothing is lost!

- [ ] **Step 1: Update mobile E2E tests**

In `tests/e2e/mobile-board.spec.ts` (fixing stale `"Switch to List View"` / `"Switch to Canvas View"` selectors) and `tests/e2e/reactive-arrows-and-suite.spec.ts:178`, open `/m/room/demo-mobile` at `390x844` and assert: (a) vertical readable card list renders immediately on load (not zoomed-out minimap canvas), (b) inner list scrolls smoothly inside `.vc-canvas-lock` with zero horizontal overflow, (c) `Work / Focus / Call` is the primary switch with `>= 44px` targets, (d) `Desktop View`, theme toggle, account menu, search, and map/frames views remain reachable inside `Menu`, and (e) opening `Call` slides the prompter up from the bottom with `"Only you can see this"`.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test:e2e -- tests/e2e/mobile-board.spec.ts tests/e2e/mobile-pwa-accessibility.spec.ts`
Expected: FAIL — `viewMode` defaults to `"canvas"` mini-map and stale tab assertions fail.

- [ ] **Step 3: Default `MobileBoardCanvas` to vertical card list and streamline header**

- Change `MobileBoardCanvas.tsx:790` default `viewMode` from `"canvas"` to `"cards"`.
- Render downward connector indicators between linked cards in reading order; verify slider thumbs and buttons meet `44px` minimum height.
- Replace the inline `Canvas / Cards / Frames` tab row + search bar above content with the clean `Work / Focus / Call` switch, moving `Desktop View`, `ThemeToggle`, `AccountMenuButton`, sync status, `Search`, `Map`, and `Frames` neatly into the mobile `Menu` drawer.
- Rename `"Voice Dump"` → `"Voice note"` and `"AMOLED Call Remote"` → `"Call remote"` on `apps/web/src/app/m/page.tsx`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm run test:e2e -- tests/e2e/mobile-board.spec.ts tests/e2e/mobile-pwa-accessibility.spec.ts tests/e2e/reactive-arrows-and-suite.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/mobile/ apps/web/src/app/m/page.tsx tests/e2e/mobile-board.spec.ts tests/e2e/mobile-pwa-accessibility.spec.ts tests/e2e/reactive-arrows-and-suite.spec.ts
git commit -m "feat(mobile): default board to vertical card list with Work/Focus/Call switch and menu drawer"
```

---

### Task 17: Plain-Language Copy Sweep, Actionable Undo Toasts, Overlay Coordinator, Escape Stack & Full Verification

**Files:**
- Modify: `apps/web/src/components/Toast.tsx` (add optional `actionLabel` + `onAction` Undo button, keep button clickable while container stays click-through)
- Create: `apps/web/src/stores/useUiOverlayStore.ts` (shared `activePanel` coordinator + LIFO `escapeStack`)
- Create: `apps/web/src/lib/shortcuts.ts` (SSR-safe `formatShortcut(key)` returning neutral fallback on SSR, `Ctrl` on non-Mac, `⌘` on Mac post-mount)
- Modify: `apps/web/src/canvas/CanvasViewport.tsx:340-344,1423-1449`
- Modify: `apps/web/src/canvas/useCanvasActions.ts:75-81` (pass `{ actionLabel: "Undo", onAction }` for add, delete, and link actions!)
- Modify: `apps/web/src/hooks/useKeyboardShortcuts.ts:59-62`
- Modify: Terminology sweep across `apps/web/src/i18n/messages/en.ts` (note: keep French locale idiomatic — `Travail / Focus / Appel` vs marketing `Entreprise / Focus / Réunion` as appropriate), `apps/web/src/app/`, `apps/web/src/components/`, `TopBar.tsx:381`, `ModeSwitcherBar.tsx:42`, `useWorkspace.ts:228,244`
- Test: `tests/e2e/eu-launch-gate.spec.ts`, `tests/e2e/reactive-arrows-and-suite.spec.ts:48-55,80,145,179`

**Terminology Replacements (Audit Page 20):**

| Replace | Use Instead |
| --- | --- |
| `Spatial OS`, `Spatial Engine` | `Board` |
| `Parameter Slider`, `variables` (user-facing) | `Numbers you can change` |
| `CRDT sync` | `Saved`, or `Live with your team` |
| `Run Live Data-Flow (WASM)` | Remove (runs automatically) |
| `Auto-Organize DAG` | `Tidy up` |
| `Cue Rule`, `Cue Stage`, `Private HUD` | `Prompter` |
| `Spawn Actions` | `Make tasks from this call` |
| `Time-Travel Checkpoints` | `Version history` |
| `Quick-Start Cross-List` | `Getting started` |
| `Low-Power` | Remove (auto-detect) |
| `Voice Dump`, `AMOLED Call Remote` | `Voice note`, `Call remote` |
| `Personal (TTC)`, `Business (HT / VIES)` | `With VAT`, `Without VAT` |
| `EU Workspace` | `Workspace` |

- [ ] **Step 1: Add Toast Undo, single-panel, Escape stack, and OS shortcut tests**

Verify: (a) deleting, adding, and linking a card each show a toast lasting `>= 5000ms` (paused on hover/focus) with a working `Undo` button that restores/reverts the action, (b) opening one panel (`Menu`, `Share`, `Inspector`, `Comments`, `Templates`, `Add a card`) automatically closes the previously open panel, (c) pressing `Escape` closes **only** the topmost open surface (priority: native `<dialog>` → portaled popover/menu → drawer/command palette → Focus mode) with zero double-close, and (d) Windows UA displays `Ctrl K` (not `⌘K`) with zero React hydration warnings.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm run test:e2e -- tests/e2e/eu-launch-gate.spec.ts`
Expected: FAIL on missing Undo toast actions, overlapping panels, inconsistent `Escape`, and hardcoded `⌘`.

- [ ] **Step 3: Implement `useUiOverlayStore`, actionable `Toast`, `formatShortcut`, and copy sweep**

- `useUiOverlayStore.ts`: Track `activePanel: string | null` (setting a new panel automatically closes the previous one) and a LIFO `escapeStack` with explicit priority order (`dialog` → `popover` → `drawer`/`palette` → `focus`). Ensure native `<dialog>` `onCancel` stops propagation so pressing `Escape` inside a dialog doesn't also exit Focus mode underneath.
- `Toast.tsx`: Accept `{ text, tone, actionLabel?, onAction? }`. Increase auto-dismiss for actionable toasts from `2600ms` to `5500ms` and pause the timer on pointer hover / keyboard focus.
- `useCanvasActions.ts` & `CanvasViewport.tsx`: Fire Undo toasts on delete, add, and link mutations (replacing silent `onDeleteSelected`).
- `apps/web/src/lib/shortcuts.ts`: Export SSR-safe `useShortcutLabel(combo)` (renders platform-neutral or hidden during SSR, switches to `Ctrl` vs `⌘` in `useEffect`) and wire into `TopBar.tsx:381`, `ModeSwitcherBar.tsx:42`, and `useWorkspace.ts:228,244`.
- Apply the Page 20 terminology table across user-facing strings (leaving legally required sub-processor notes accurate on `/trust` and `/legal/*`). Update remaining E2E label expectations in `reactive-arrows-and-suite.spec.ts:48-55,80,145,179`.

- [ ] **Step 4: Run full verification suite**

Run:
```bash
pnpm run typecheck
pnpm run lint
pnpm run test:rust
pnpm run test
pnpm run test:e2e
```
Expected: All typechecks, lint, Rust tests, Vitest unit tests, and Playwright E2E specs PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(ux): add Undo toasts, overlay coordinator, Escape priority stack, OS shortcuts, and plain copy"
```
