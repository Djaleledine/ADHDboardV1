# VeloCanvas Direction & Demo Re-Audit (v2) — `feat/ui-audit-fixes`

- **Date:** 2026-12-31
- **Branch:** `feat/ui-audit-fixes`
- **Progression audited:**
  - `d4bf0a3` — v1 baseline (post SW/RSC navigation fix)
  - `e5bc553` — v1 audit report + interactive demo upgrade
  - `8616a2a` — remediation waves (62 files changed, `+857 / -505`) — **independently re-audited by 2 read-only subagents**
  - Final polish commit (this report + fixes for `dpl_F2ArNjk7gWLCtTbxT67Yo7AwRb5j` ESLint error & top re-audit catches)
- **Method & Limitations:** Static read-only code audit grounded in exact `file:line` checks, local Node scripts (`scripts/build-tokens.mjs --check`, grep checks), and Vercel preview build results. **`vitest`, `tsc`, `eslint`, `cargo test`, `playwright`, and live browser checks on the remote preview host could not be run locally** (offline VM; remote browser tunnel blocked with `ERR_TUNNEL_CONNECTION_FAILED`). Open a PR to `master` to run `.github/workflows/ci.yml`.

---

## Executive Scorecard — Before vs. After

### Full-App Area Scores (6 Non-Demo Areas — Independent v2 Re-Audit of `8616a2a`)

| Area | `d4bf0a3` (v1) | `8616a2a` (v2) | Delta | Weight | Status |
| --- | :---: | :---: | :---: | :---: | --- |
| **Marketing & Conversion** (`/`, `/pricing`, `/trust`, `SiteHeader`, `HeroLiveBoard`) | 72 | **84 / 100** | **+12** | 15% | Strong |
| **Auth, Settings & Dashboard** (`/login`, `/signup`, `/dashboard`, `/settings/*`, `AuthCard`, magic-link) | 56 | **68 / 100** | **+12** | 20% | Needs DB-backed consent + i18n |
| **Canvas & Core UX** (`Toolbar`, `TopBar`, `Focus`, `Toast`, `Share`, `Nodes`, `useUiOverlayStore`) | 58 | **74 / 100** | **+16** | 25% | Good progress |
| **Meeting Co-Pilot & Templates** (`CueRuleEditorModal`, `CallDock`, `CueStage`, `PrivateCuePopout`, `DryRunSimulatorModal`, `templates.ts`) | 48 | **78 / 100** | **+30** | 15% | Much improved |
| **Mobile PWA** (`/m/*`, `MobileAppShell`, `MobileBoardCanvas`, `MobileInstallPrompt`, `MobileCallTeleprompter`) | 54 | **64 / 100** | **+10** | 10% | Partial |
| **Tests & CI** (`tests/e2e/*`, `tests/unit/*`, `.github/workflows/ci.yml`) | 45 | **60 / 100** | **+15** | 15% | Partial |
| **6-Area Simple Mean** | 55.5 | **71.3 / 100** | **+15.8** | — | — |
| **Weighted Readiness (non-demo)** | 54* | **72 / 100** | **+18** | 100% | Close; finish 3 blockers below |

*\*v1 overall baseline included the un-upgraded demo (`48/100`).*

### Interactive Demo Scorecard (Independent v2 Re-Audit of `8616a2a`)

| Dimension | `d4bf0a3` | `e5bc553` (v1) | `8616a2a` (v2) | Delta vs `d4bf0a3` | Delta vs `e5bc553` |
| --- | :---: | :---: | :---: | :---: | :---: |
| **UX** | 42 | 78 | **79** | +37 | +1 |
| **Interactivity** | 46 | 80 | **80** | +34 | 0 |
| **Clarity** | 48 | 79 | **84** | +36 | **+5** |
| **Visual Polish** | 52 | 80 | **80** | +28 | 0 |
| **Conversion** | 44 | 76 | **76** | +32 | 0 |
| **Accessibility** | 56 | 82 | **81** | +25 | −1 *(recalibrated)* |
| **Demo Overall** | **48 / 100** | **79 / 100** | **80 / 100** | **+32** | **+1** |

---

## Verified Fixes Landed in `8616a2a`

- **Broken Tailwind v3 `[var(--vc-...)]/XX` opacity utilities:** **0 remaining** across `apps/web/src/` (replaced with `color-mix(in srgb, var(--vc-...) X%, transparent)` or theme tokens).
- **`CueRuleEditorModal` Light mode & `<details>`:** Fully converted to `--vc-*` tokens; primary fields simplified (`Rule name`, `Show me`, `When I hear`, `Who can see this`), advanced options collapsed under `<details><summary>More options</summary>`.
- **`NodeFrame` `ResizeObserver` height sync:** Restored with non-undoable `"layout-measure"` origin forwarded cleanly through `NodeOverlayLayer` → `useWorkspace.ts` → `crdt-doc.ts` (`trackedOrigins: new Set(["local", "restore"])`).
- **Dangling starter cue targets:** **0 `cue-target-*` references remaining** in `templates.ts`; all 11 starter cues link to real starter card IDs (`node-overview`, `node-tips`, `node-checklist-starter`, `node-calc-starter`, `node-roadmap`).
- **`ChartNode` KPI bar math:** Uses `targetValue` directly with `"X over goal"` / `"X short of Y"` copy.
- **Pricing, Dashboard, Signup & Integrations truthfulness/UX:**
  - `pricing/page.tsx`: `orgsLoaded` guard, `seatsDraft` clearable typing, `"Custom"`, `accentColor: "var(--vc-accent)"`.
  - `dashboard/page.tsx`: removed backticks, softened 503 copy, Escape closes create-board dialog.
  - `signup/page.tsx`: accurate preview caption.
  - `settings/integrations/page.tsx`: honest `localStorage` persistence with `"Saved locally in this browser."`.
- **TopBar, Focus, Toast, Share, Header, Login, Toolbar, MobileAppShell:**
  - `TopBar.tsx`: Escape closes open menus, 3-theme cycle label (`Dark / Light / AMOLED`), token contrast on pills/icons, `showDevTools` gating for `"Add 10,000 test cards"`.
  - `Toast.tsx` & `CanvasViewport.tsx`: `bottomOffsetClass="bottom-24"` prevents Focus bar overlap; zoom buttons now preserve viewport center; `HyperfocusOverlay` `soundsOpen` supports Escape & outside-click dismissal.
  - `SiteHeader.tsx` & `login/page.tsx`: `<ThemeToggle variant="icon" />` mounted in `SiteHeader`; `/login` adopts `<SiteHeader active="auth" />`.
  - `MobileAppShell.tsx` & `Toolbar.tsx`: header and draw/arrow buttons bumped to `>= 44px` touch targets.
- **Banned jargon sweep in `/demo` & `en.ts`:** **0 matches** for `Yjs`, `CRDT`, `R-Tree`, `WASM`, `DAG`, `BM25`, `zero JS eval`, `HUD`, `Cue Stage`, `auto_organize_dag` across `apps/web/src/demo/**`, `demo/page.tsx`, `m/demo/page.tsx`, `HeroLiveBoard.tsx`, and `en.ts`.
- **Demo unit-test invariants (`tests/unit/demo-director.test.ts`):** Verified statically — 7 scenarios in `DEMO_SCENARIO_LIST`, 9 acts in `DEMO_SCENARIOS.all.acts`, `simulatedOffline: true` on act index 2, all 33 acts define EN/FR/DE captions and `contrastPill`.

---

## Follow-Up Fixes Applied Right After the v2 Re-Audit

1. **`apps/web/src/app/dashboard/page.tsx`** *(fixed the single Vercel ESLint error on `8616a2a`)*: Moved `Escape` handling from `<div role="dialog" onKeyDown={...}>` to a `window` `keydown` `useEffect` (`jsx-a11y/no-noninteractive-element-interactions`).
2. **`apps/web/src/i18n/messages/{fr,de,es,nl}.ts:128`**: Removed remaining `Rust/WASM` jargon from `demo.subtitle` in all 4 non-EN locales.
3. **`apps/web/src/app/demo/page.tsx:206,282`**: Aligned `sales-discovery` `s2` checklist ripple (`42400`, matching Act 3) and removed the duplicate tagline line in `userControl`.
4. **`apps/web/src/components/TopBar.tsx:467`**: Replaced low-contrast `bg-sky-500/20 border-sky-400 text-sky-400` on active company segment tab with `color-mix` + `var(--vc-accent)`.
5. **`apps/web/src/app/api/auth/magic-link/verify/route.ts:51-69`**: Deduplicated `consent_records` inserts so repeat logins with `&tos=1` do not append duplicate consent rows.
6. **`tests/e2e/mobile-board.spec.ts` & `tests/e2e/reactive-arrows-and-suite.spec.ts`**: Updated stale `"Switch to List View"` / `"Switch to Canvas View"` assertions to match default `"cards"` view and `Board view mode` tabs.

---

## Remaining Open Gaps (Prioritized Next Wave)

### Critical / High (before merging to `master` as complete)
1. **DB-backed magic-link GDPR consent:** Add `accept_tos` (boolean) to `magic_link_tokens` via migration so `mintMagicLinkRecord` persists consent server-side instead of passing an unsigned `&tos=1` query parameter (`apps/web/src/app/api/auth/magic-link/route.ts:40-45`, `apps/web/src/lib/auth/magic-link.ts:79-84`, `verify/route.ts:114,132`).
2. **Self-hosted fonts truthfulness:** `apps/web/public/fonts/` does not exist while `apps/web/src/app/trust/page.tsx:50` claims `"All fonts... ship self-hosted"`. Either bundle local woff2 fonts or update the wording on `/trust`.
3. **Missing E2E specs & full selector audit:** Add `tests/e2e/starter-board.spec.ts` and `tests/e2e/homepage-hero.spec.ts`; update remaining `reactive-arrows-and-suite.spec.ts:84,149` selectors if template card names change; run Playwright in CI.
4. **Dead `useUiOverlayStore.ts`:** `apps/web/src/stores/useUiOverlayStore.ts:35` still has zero callers (no global LIFO `Escape` stack).

### Medium
5. **Hardcoded English in `AuthCard.tsx`** (`:322,339,353,568,631,652,656`) breaks non-EN locales.
6. **`DryRunSimulatorModal.tsx:197-233`** still uses dark-only `bg-slate-900`/`text-white` and `:79,116` `"WASM cue engine"` error strings.
7. **`CallDock.tsx`** duplicate simulator button (`"Test cue"` `:678` vs `"Test call"` `:748`), active `text-rose-400` (`:644`), and `"instant Rust matcher"` (`:909`).
8. **Remaining demo/scenario jargon & factual drift:**
   - `apps/web/src/demo/scenarios/enterprise-sovereign.ts` (infra/DB/HTTP terms: `fra1/ams`, `consent_records`, `vc:control`, `403`/`409`, `docker compose`).
   - `apps/web/src/demo/scenarios/agency-workshop.ts:122-123` (`board_approvals`).
   - `apps/web/src/demo/scenarios/focus-commute.ts:27,118-120` (`0.12 opacity` vs actual `0.25`, `IndexedDB`, `Web Audio API`, `Corporate Clean`).
   - `apps/web/src/demo/scenarios/product-pi-planning.ts:76` (`Low-Power Mode ON`).
   - `apps/web/src/app/m/demo/page.tsx:64` renders static `<HeroLiveBoard>` regardless of selected scenario pill; lacks EN/FR/DE toggle.
9. **Focus mode polish:** Remove unused props in `HyperfocusOverlay.tsx:14-18,35-39`; either implement `ArrowLeft`/`ArrowRight` card cycling in `CanvasViewport.tsx` or update the `"(Right arrow)"` tooltip (`HyperfocusOverlay.tsx:183`).
10. **`CanvasViewport.tsx` polish:** Toast resume timer remaining duration (`:361-370`); invisible SVG `<path>` edge hit targets (`:3064-3123`); remaining jargon in command palette / labels (`:2545-2552,2570,3446`).
11. **`ShareDialog.tsx:57-58,307`:** cookie hint `vc_logged_in=1` and `"Copy link"` on live-room branch.
12. **`legal/*` & `/accessibility`:** adopt shared `<SiteHeader />`.
13. **`MobileBoardCanvas.tsx:790,2773-2774`:** `Canvas / Cards / Frames` tabs instead of `Work / Focus / Call` + downward card connectors.
14. **`MiniAppNode.tsx:44,87,134,189`** & **`GanttNode.tsx:667`:** deduplicate `APP_TABS`, replace `unit: "ratio"` with `%`, replace `{{variableName}}` tooltip with friendly label.
15. **`CompetitorMatrixDrawer.tsx` & Demo A11y:** add Tab focus trap loop, `aria-hidden` on backdrop button, bump remaining `< 44px` demo touch targets and `< 13px` labels (`EmbeddedMobileFrame.tsx`, `DemoPlayerDock.tsx`, `demo/page.tsx:479`).
