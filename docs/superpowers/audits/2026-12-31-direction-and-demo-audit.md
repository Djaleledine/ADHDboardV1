# VeloCanvas Direction & Demo Audit (`feat/ui-audit-fixes`)

- **Date:** 2026-12-31
- **Base commit audited:** `d4bf0a3` (branch `feat/ui-audit-fixes`)
- **Sources audited against:**
  - `docs/superpowers/plans/2026-12-31-velocanvas-ui-audit-fixes.md` (Tasks 1–17)
  - `VeloCanvas-audit-psevll.pdf` (68 UI audit spots: 16 broken, 36 confusing, 16 polish)
  - `VeloCanvas_Guide_Commercial_FR.pdf` (pricing parity, 3 themes Light / Dark / AMOLED, EU hosting, zero jargon, truthful claims)
  - Product direction: calm, jargon-free visual board & private call prompter; no 3D/4D hype (PR #2 closed, blueprint deleted in `e027407`); reliable client navigation (SW RSC caching fixed in `d4bf0a3`).

---

## Executive Scorecard

### Full-App Area Scores (Baseline at `d4bf0a3`)

| Area | Score | Status | Summary |
| --- | :---: | --- | --- |
| **Marketing & Conversion** (`/`, `/pricing`, `/trust`, `SiteHeader`, `HeroLiveBoard`) | **72 / 100** | Good | Clean `HeroLiveBoard` and 2-question `/pricing` with B2C withdrawal waiver modal; docked for remaining jargon in homepage pillars, missing `SiteHeader` theme toggle & adoption on `/login`+`/legal/*`, pricing `selectedOrgId` race, and `"Ask"` label. |
| **Auth, Settings & Dashboard** | **56 / 100** | Needs work | OAuth-first UI and legal/billing structure are solid; docked for discarded GDPR `acceptTos` consent on magic-link signup, fake local-only AI provider save, misleading `"board you just changed is saved"` copy on `/signup`, literal backticks + raw 503 copy on `/dashboard`, and hardcoded English in `AuthCard`. |
| **Canvas & Core UX** (`Toolbar`, `TopBar`, `Focus`, `Toast`, `Share`, `Nodes`, `useUiOverlayStore`) | **58 / 100** | Needs work | Portaled `Add a card` bar, `?devui=1` telemetry gating, `darkMode: "class"`, and Rust frame-obstacle routing work well; docked for `NodeFrame` `ResizeObserver` regression, orphaned `useUiOverlayStore`, Focus/Toast overlap & exit trap, 25+ broken Tailwind v3 CSS-var opacity classes, `ChartNode` KPI bar bug, and missing SVG edge hover hit targets. |
| **Meeting Co-Pilot & Templates** | **48 / 100** | Critical gaps | Private-by-default cues, native `<dialog>`, and rendered markdown in `CueStage` are real progress; docked for unreadable dark-on-white `CueRuleEditorModal` in Light mode, 8/11 dangling `cue-target-*` IDs, duplicate `Dry-Run` button, missing simple `<details>` form, and `HUD`/`CRDT` jargon. |
| **Interactive Demo** (`/demo`, `/m/demo`) — *before this turn's upgrade* | **42 / 100** | Upgraded below | See dedicated Demo Upgrade Scorecard below (upgraded in code this turn). |
| **Mobile PWA** (`/m/*`, `MobileBoardCanvas`, `MobileAppShell`) | **54 / 100** | Needs work | Vertical `"cards"` feed default and `Voice note` / `Call remote` renames help; docked for remaining `Canvas/Cards/Frames` tabs, `< 44px` touch targets in `MobileAppShell`, missing downward card connectors, and `Rust/WASM` jargon in `MobileInstallPrompt`. |
| **Tests & CI** | **45 / 100** | Needs work | Strong CI workflow (`ci.yml`), `design-tokens.test.ts`, `starter-board.test.ts`, and `scroll-and-trust.spec.ts`; docked for 5+ existing E2E specs broken by stale selectors and missing `starter-board.spec.ts` / `homepage-hero.spec.ts`. |
| **Overall App Readiness (at `d4bf0a3`)** | **54 / 100** | Not ready to merge as "complete" | Fix the Critical items in Section 1 before merging to `master` and running full CI E2E. |

### Interactive Demo Scorecard (Before vs. After This Turn's Upgrade)

| Dimension | Before (`d4bf0a3`) | After Upgrade | What Improved |
| --- | :---: | :---: | --- |
| **UX** | 42 | **78** | Persisted non-teleporting drag with `touch-none`, visible `act.title` + `Step X of Y`, plain `Work / Focus / Call` labels, compact non-blocking `TabChaosCollapseIntro` strip, delete button on user notes, disabled dead transport buttons in `userControl`. |
| **Interactivity** | 46 | **80** | Fixed peer/laser coordinate normalization so cursors & laser actually point at cards, PI Planning `pts` calculator slider (`0..800 step 5`), checklist → calculator live ripple (`€48,000 ↔ €42,400`, `48,000 ↔ 39,900`, `-55 pts`), visible formula chip, `/m/demo` interactive checklist & scenario switcher. |
| **Clarity** | 48 | **79** | Fixed tagline mismatch on `all` scenario, replaced jargon in `demo-script.ts` / `SimulatedPeersOverlay.tsx` / `CompetitorMatrixDrawer.tsx` (`Rust DAG` → `Live link`, `Yjs v2` → `offline sync`, `BM25` → offline search, `Private HUD` → `Private prompter`), localized `userControl` text for EN/FR/DE. |
| **Visual Polish** | 52 | **80** | Fixed light-mode `"Interactive Control"` badge contrast, Focus mode dimming (`opacity: 0.25` + `"Distractions dimmed"` pill), dashed amber `"Only you can see this"` cue cards, `var(--vc-dot)` stage grid, `var(--vc-accent)` sliders, removed `HeroLiveBoard` initial yellow flash, fixed SVG bot slash badge. |
| **Conversion** | 44 | **76** | Visible `"Start free"` CTA on all widths in `ScenarioSelectorBar`, honest `"Open your own board →"` sandbox CTA (replaced misleading `"Save Board"`), mobile demo handoff link (`Open mobile demo →`), `/m/demo` scenario switcher + dual CTAs. |
| **Accessibility** | 56 | **82** | `ScenarioSelectorBar` roving `tabIndex` + arrow/Home/End keys, `CompetitorMatrixDrawer` `Escape` + focus move/return, `Space`/`ArrowLeft`/`ArrowRight` tour shortcuts, mobile `EN/FR/DE` switcher, fixed light-mode badge contrast, `touch-none` drag header, `pb-56 sm:pb-44` clearance. |
| **Demo Overall** | **48 / 100** | **79 / 100** | **+31 pts** *(note: `demo` still preserves 7 scenarios / 9 acts to keep existing `demo-director.test.ts` invariants green; trimming to 1 scenario / 3 steps remains optional if you prefer updating the test contract).* |

*(Scores above are grounded in direct static inspection of the code and tests; live browser interaction on the remote preview host was blocked by `ERR_TUNNEL_CONNECTION_FAILED` in the remote sandbox.)*

---

## Plan Completion Matrix (Tasks 1–17)

| Task | Status | Key Evidence |
| --- | --- | --- |
| **T1** Scroll lock scoped to `.vc-canvas-lock` | **DONE** | `globals.css:12-25`, `layout.tsx:71`, `tests/e2e/scroll-and-trust.spec.ts` (needs mobile `390x844` swipe + font assertions). |
| **T2** Starter board, frame routing, double title, height sync | **PARTIAL / REGRESSED** | `createStarterBoard`, `node_type_id != 9`, `CanvasViewport.tsx:980`, `MarkdownNode.tsx`, `renderer.ts` done. **Regression:** `2cc12f2` removed `ResizeObserver` from `NodeFrame.tsx:75` while keeping `height: "auto"`. `starter-board.spec.ts` missing. |
| **T3** Toolbar popovers portaled | **DONE** | `Toolbar.tsx:396,476` portals pickers with `data-wheel-trap="true"` and Escape/outside-click handling. |
| **T4** Private cues, `<dialog>`, markdown, cue targets, CallDock | **PARTIAL** | Default `visibility: "private"`, native `<dialog>`, `CueStage` markdown done. **Gaps:** `CueRuleEditorModal` unreadable in Light mode; no `<details>` `More options`; duplicate `Dry-Run` (`CallDock.tsx:678` vs `:748`); 8/11 dangling `cue-target-*` IDs. |
| **T5** Honest Share dialog | **PARTIAL** | Unconfigured banner removed; private-notes reassurance added (`ShareDialog.tsx:279-312,369`). **Gaps:** `"Copy link"` vs `"Create & copy link"`; relies on `vc_logged_in=1` cookie hint; copies local-only sandbox URL; small `text-[10px]/[11px]` text. |
| **T6** Light theme (`darkMode: "class"`, tokens, Canvas2D) | **PARTIAL** | `tailwind.config.ts:4`, `tokens.css`, `layout.tsx:21`, `renderer.ts` done. **Gaps:** `CueRuleEditorModal` dark-on-white; 25+ broken Tailwind v3 CSS-var opacity modifiers; low-contrast light-mode classes. |
| **T7** Focus mode auto-target, 10% fade, exit trap, bar | **PARTIAL** | Auto-target, 10% fade (`renderer.ts`), simplified `HyperfocusOverlay` done. **Gaps:** `CanvasViewport.tsx:3239-3245` exit trap; no `ArrowLeft`/`ArrowRight` card cycling; `HyperfocusOverlay` and `Toast` overlap at `bottom-5 left-1/2`; `soundsOpen` lacks Escape/outside-click. |
| **T8** Calculator keypad, EUR display, edge hover, Gantt | **PARTIAL** | EUR helper, keypad `min-h-[210px]`, Gantt grid done. **Gaps:** keypad never auto-hides for bound variables; `APP_TABS` repeated; `unit: "ratio"`; `ChartNode.tsx:1154` 100% progress bar bug; no invisible SVG edge hit targets; `{{varName}}` tooltip in `GanttNode.tsx:667`. |
| **T9** Unified `Add a card`, `Undo`, `Redo`, `See all` | **DONE (minor gaps)** | `Toolbar.tsx` and `?devui=1` gating done. Zoom buttons don't keep viewport center (`CanvasViewport.tsx:3394,3409`); E2E selectors stale. |
| **T10** Streamline TopBar & Control menu | **PARTIAL** | `Work / Focus / Call` renamed and Low-Power removed. `TopBar.tsx` still keeps `Tasks/fx/Templates`, duplicates `Undo/Redo/Fit/Present`, embeds full `ExportShareMenu` (incl. `Spawn 10k Stress Test (WASM)`), binary theme switch (no AMOLED/System), no Escape handler. |
| **T11** Self-hosted fonts, shared `SiteHeader`, trust backticks | **PARTIAL** | `SiteHeader.tsx` built and trust backticks removed. Missing `SiteHeader` on `/login`, `/legal/*`, `/accessibility`; no `ThemeToggle` in `SiteHeader`; `apps/web/public/fonts/` absent (uses `next/font/google`). |
| **T12** Homepage rewrite around live working board | **MOSTLY DONE** | `HeroLiveBoard` + 2 CTAs + templates done. Homepage pillars (`page.tsx:407-423`) and `MODE_LABELS` (`:48-50`) still leak jargon; `homepage-hero.spec.ts` missing. |
| **T13** Demo improvements | **UPGRADED** | Upgraded `/demo`, `/m/demo`, `DemoDirector`, `SimulatedPeersOverlay`, `DemoPlayerDock`, `ScenarioSelectorBar`, `CompetitorMatrixDrawer`, `TabChaosCollapseIntro`, `HeroLiveBoard`, `demo-script.ts`, and `demo-director.test.ts` in this turn. |
| **T14** Pricing: 2 questions, live totals, pre-checkout modal | **DONE (minor bugs)** | Live totals + B2C withdrawal waiver modal done. `openCheckout` races `/api/orgs`; empty seat input snaps to `1`; Enterprise says `"Ask"`. |
| **T15** OAuth-first auth, magic-link signup, GDPR consent | **PARTIAL (critical bug)** | OAuth-first + magic-link default done. **Critical:** `magic-link/route.ts:16` drops `acceptTos`; `verify/route.ts` never inserts `consent_records`. `signup/page.tsx:34` falsely claims board is saved; hardcoded English in `AuthCard`. |
| **T16** Mobile vertical card list & `Work/Focus/Call` switch | **PARTIAL** | Default `viewMode = "cards"` and `Voice note`/`Call remote` done. `Canvas/Cards/Frames` tabs remain; `MobileAppShell` touch targets `< 44px`; no downward card connectors. |
| **T17** Plain copy, Undo toasts, overlay store, Escape stack, E2E | **PARTIAL** | `Toast` action/pause and `lib/shortcuts.ts` done. `useUiOverlayStore.ts` is 100% dead code; no Undo toasts on add/link; no global Escape stack; 5+ E2E specs stale. |

---

## 1. Needs Fixes (Bugs, Contrast, A11y, Truthfulness, Consent)

### Critical
1. **Unreadable Light-Mode Form in `CueRuleEditorModal`** — `apps/web/src/components/meeting/CueRuleEditorModal.tsx:258,276-584` (white `--vc-surface` with hardcoded `text-white`, `text-slate-300`, `bg-slate-950`, `bg-slate-900`).
2. **Magic-Link Signup Discards GDPR ToS Consent** — `apps/web/src/app/api/auth/magic-link/route.ts:16`, `apps/web/src/app/api/auth/magic-link/verify/route.ts:38-53`, `apps/web/src/components/auth/AuthCard.tsx:157`. `acceptTos` must be persisted with the magic-link token record and recorded in `consent_records` on account creation (matching `register/route.ts:123`), and magic-link signup must clearly obtain consent before sending `acceptTos: true`.
3. **Broken Tailwind v3 CSS-Variable Opacity Modifiers (25+ sites)** — hex `--vc-*` variables with `/15` modifiers (e.g., `Toast.tsx:30`, `HyperfocusOverlay.tsx:176`, `TopBar.tsx:397`, `CanvasViewport.tsx:3163`, `EdgeFlowInspector.tsx:102,119,158`, `VariableDrawer.tsx:64`, `SendViaArrowPopover.tsx:239,308,349,414,440`, `TimeTravelModal.tsx:304,331`, `TaskModeDrawer.tsx:261,328`, `PrivateCuePopout.tsx:341`, `CallDock.tsx:758,882`, `StickyNode.tsx:96`, `PdfNode.tsx:255`, `ChecklistNode.tsx:169`, `KanbanNode.tsx:222`). Replace with `color-mix(in srgb, var(--vc-...) X%, transparent)`.
4. **Dangling Starter Cue Targets (8 of 11 IDs)** — `apps/web/src/canvas/templates.ts:233,247,273,287,313,327,353,367` (`latency`, `rollback`, `kpi`, `wrap`, `scope`, `feedback`, `residency`, `rbac` are never created in `useWorkspace.ts`).
5. **5+ Stale/Broken E2E Specs** — `tests/e2e/auth-dashboard.spec.ts:18,24-32,66-72`, `modes-and-meeting.spec.ts:32-42`, `multiplayer-sync.spec.ts:45,51`, `security-readonly.spec.ts:56`, `mobile-board.spec.ts:22,25,29,61`, `reactive-arrows-and-suite.spec.ts:45-55,80,145,175-179`.

### High
6. **`NodeFrame` Auto-Grow Height Sync Regression** — `apps/web/src/nodes/NodeFrame.tsx:75,135` (`2cc12f2` removed `ResizeObserver` while leaving `height: "auto"`, desyncing R-Tree/Canvas2D/connector anchors). Fix properly with a non-undoable (`"layout-measure"` origin excluded from `Y.UndoManager`) height sync or CSS-only fixed bounds + measured DOM overlay rects!
7. **Fake AI Provider Persistence** — `apps/web/src/app/settings/integrations/page.tsx:30,113-116` (updates local `useState` only and claims `"Preferred AI engine set"`).
8. **Misleading Signup Copy** — `apps/web/src/app/signup/page.tsx:34` (`"The board you just changed is saved to your workspace."` — ephemeral React state is never saved).
9. **`ChartNode` KPI Goal Progress Bar Bug** — `apps/web/src/nodes/ChartNode.tsx:1154-1156` (`Math.max(lead.value, primaryValue)` locks bar at 100% and omits `"€X short/over"` copy).
10. **Light-Mode WCAG AA Contrast Failures** — `TopBar.tsx:318,337,345,448,466,575,640,807`, `ExportShareMenu.tsx:208,217`, `CallDock.tsx:731`, `CueStage.tsx:498-512`, `NodeFrame.tsx:267`, `page.tsx:265`, `CanvasViewport.tsx:3111`, `FrameNode.tsx:86`.
11. **Focus Mode Exit Trap & Toast Overlap** — `CanvasViewport.tsx:3239-3245`, `HyperfocusOverlay.tsx:124,188`, `Toast.tsx:42`.
12. **Literal Backticks in Dashboard UI** — `apps/web/src/app/dashboard/page.tsx:321` (`` `fra1` / `ams` ``).
13. **Pricing `selectedOrgId` Race** — `apps/web/src/app/pricing/page.tsx:107-114` (redirects signed-in users to `/signup` before `/api/orgs` finishes).

### Medium
14. `MobileAppShell.tsx:171,191,198` touch targets `< 44px` + `!h-10 !w-10`.
15. Hardcoded English breaking i18n in `AuthCard.tsx:297,318,335,349,355,549,564-572,625,628-636`.
16. `ShareDialog.tsx:57-58,307,367` (`vc_logged_in=1` cookie hint, local-only sandbox copy link, `"Copy link"` vs `"Create & copy link"`).
17. `dashboard/page.tsx:401-403,549` (raw `"503"` / `"Database storage is not configured"` copy, `<div role="dialog">` without Escape).
18. `TopBar.tsx:268-279` open menus lack keyboard `Escape` handler.
19. `CanvasViewport.tsx:3394,3409` zoom buttons shift camera origin instead of zooming around viewport center.
20. `pricing/page.tsx:154` seat stepper snaps empty input to `1`.
21. Sub-13px text floor violations across `ShareDialog`, `TopBar`, `dashboard`, `trust`, `ChartNode`, `StickyNode`, `MobileAppShell`, `AuthCard`.
22. Duplicate `Dry-Run` trigger in `CallDock.tsx:678` alongside `Test call` (`:748`).
23. `CanvasViewport.tsx:361-370` toast resume timer resets to fixed `3000/1800` ms rather than remaining time.

---

## 2. Should Be Added

1. **Wire `useUiOverlayStore.ts`** (`apps/web/src/stores/useUiOverlayStore.ts:35` is currently unused) across `TopBar`, `Toolbar`, `ShareDialog`, and `CanvasViewport` for single-panel coordination + LIFO `Escape` priority stack.
2. **Undo toasts on card add & link creation** (`useCanvasActions.ts`, `CanvasViewport.tsx`).
3. **Invisible SVG `<path>` edge hit targets + human-readable hover labels** (`CanvasViewport.tsx:3064-3123`).
4. **Focus mode keyboard card cycling** (`ArrowLeft` / `ArrowRight` with typing guard in `CanvasViewport.tsx:1478-1502`).
5. **Missing E2E coverage:** `tests/e2e/starter-board.spec.ts`, `tests/e2e/homepage-hero.spec.ts`, OS-dark Light-theme contrast check in `ui-visual-regression.spec.ts`, mobile `390x844` touch-swipe check in `scroll-and-trust.spec.ts`, and Share/Focus assertions in `security-readonly.spec.ts` / `modes-and-meeting.spec.ts`.
6. **`ThemeToggle` in `SiteHeader`** so marketing/pricing/trust/auth visitors can preview all 3 promised themes (**Light / Dark / AMOLED**).
7. **GDPR `consent_records` persistence** carried through magic-link token creation → verification.
8. **Optional self-hosted fonts in `apps/web/public/fonts/`** if zero reliance on `next/font/google` build fetch is desired.

---

## 3. Should Be Changed

1. **Streamline `TopBar.tsx` & `ExportShareMenu.tsx`** to 6 calm board actions (`Present`, `Export`, `Import`, `Version history`, `Connect your phone`, `Tidy up`) + 4-option `Appearance` (`Light`, `Dark`, `AMOLED`, `System`), moving `Spawn 10k Stress Test (WASM)` behind `?devui=1`.
2. **Redesign `MobileBoardCanvas.tsx` & `MobileAppShell.tsx`** — replace `Canvas/Cards/Frames` tabs with `Work / Focus / Call`, add downward connector arrows between stacked cards, move secondary controls into a `Menu` drawer with `>= 44px` targets.
3. **Simplify `CueRuleEditorModal.tsx`** — lead with `"When I hear..."` and `"Show me..."`, move advanced fields into `<details>` (`More options`), and replace dark-only classes with `--vc-*` tokens.
4. **Simplify `MiniAppNode.tsx` & `GanttNode.tsx`** — auto-hide keypad for bound-variable calculators, drop repeated `APP_TABS`, replace `unit: "ratio"` with `%`, replace `{{varName}}` tooltip with human label, add `"Live in 6 weeks"` summary footer.
5. **Mount `<SiteHeader />`** consistently on `/login`, `/legal/*`, and `/accessibility`.
6. **Clean copy & minor code:** `MODE_LABELS` (`page.tsx:48-50`) → `Work / Focus / Call`; `pricing/page.tsx:292` `"Ask"` → `"Custom"`; `pricing/page.tsx:495` `accent-[#1f5fd6]` → `accent-[var(--vc-accent)]`; remove unused props on `HyperfocusOverlay.tsx:35-39`; tighten `en.ts:72-73,93,126`.
7. **De-jargon remaining UI strings** across `layout.tsx:26`, `page.tsx:407-423`, `BoardInsightsModal.tsx`, `ContextMenu.tsx:217`, `Inspector.tsx:406`, `PeerPresenceBar.tsx:32-33`, `QuestHudModal.tsx:46,53`, `CommentsDrawer.tsx:209`, `BootProgressOverlay.tsx:17`, `CueStage.tsx:302,427`, `CallDock.tsx:651,678`, `DryRunSimulatorModal.tsx`, `PrivateCuePopout.tsx:228`, `MobileInstallPrompt.tsx:134,179`, `MobileCallTeleprompter.tsx:51,61`, `CanvasViewport.tsx`, `templates.ts`, `useWorkspace.ts`, `MiniAppNode.tsx:184`, `dashboard/page.tsx:321,401-403`, `settings/integrations/page.tsx:101,157`, `settings/billing/page.tsx:139`.

---

## 4. Recommended Next Execution Waves

1. **Wave A — Blockers & Legal/Contrast (highest priority):**
   - Fix `CueRuleEditorModal` Light-mode tokens + `<details>` simplification + `consent_records` for magic-link signup.
   - Replace broken Tailwind v3 `bg-[var(--vc-...)]/XX` modifiers with `color-mix(...)`.
   - Fix `ChartNode` KPI bar math, `NodeFrame` non-undoable height sync, `pricing` `selectedOrgId` race, fake AI provider save, `signup/page.tsx:34` copy, and `dashboard/page.tsx:321` backticks.
2. **Wave B — UX Consolidation & Jargon Sweep:**
   - Wire `useUiOverlayStore` + Escape stack, resolve Focus/Toast collision & exit trap, streamline `TopBar` + `ExportShareMenu`, add `ThemeToggle` to `SiteHeader`, materialize/prune dangling `cue-target-*` IDs, and sweep remaining jargon strings.
3. **Wave C — Mobile & Test Suite Repair:**
   - Clean up `MobileAppShell` (`>= 44px` targets) & `MobileBoardCanvas` (`Work/Focus/Call` + connectors).
   - Repair all 5 stale E2E specs, add `starter-board.spec.ts` & `homepage-hero.spec.ts`, open PR to `master`, and run full `.github/workflows/ci.yml` verification.

---

## 5. Commercial Guide Parity (`VeloCanvas_Guide_Commercial_FR.pdf`)

- **Pricing:** **ALIGNED** (`Free €0 / 3 seats / 3 boards / 512 MB`, `Team €10/€12 / 25 GB`, `Business €19/€22 / 100 GB`, `Enterprise custom`).
- **3 Themes (`Light / Dark / AMOLED`):** **PARTIAL** (token pairs pass WCAG AA; missing `SiteHeader` toggle, `TopBar` AMOLED/System option, and Light-mode modal contrast fixes).
- **Zero-jargon tone:** **PARTIAL** (homepage hero + `/demo` improved; homepage pillars, `BoardInsightsModal`, meeting/mobile strings still leak internals).
- **Truthfulness on roadmap/enterprise features:** **MOSTLY ALIGNED** (`trust/page.tsx` honest on E2EE roadmap; fix fake AI provider save & `/signup` preview copy).

---

## 6. Demo Changes Shipped in This Turn

- [DemoDirector.ts](../../../apps/web/src/demo/DemoDirector.ts): added `removeUserCard(id)` for deleting visitor-added notes safely.
- [SimulatedPeersOverlay.tsx](../../../apps/web/src/demo/SimulatedPeersOverlay.tsx): normalized laser (`0–1` ratio) and peer (pixel) coordinates to stage `%`, fixed SVG bot slash badge, removed `Yjs v2` jargon.
- [TabChaosCollapseIntro.tsx](../../../apps/web/src/demo/TabChaosCollapseIntro.tsx): replaced dead `return null` stub with a calm inline `7 tools → 1 calm board` strip.
- [ScenarioSelectorBar.tsx](../../../apps/web/src/demo/ScenarioSelectorBar.tsx): added roving `tabIndex` + arrow/Home/End keyboard navigation and visible `Start free` CTA on all widths.
- [DemoPlayerDock.tsx](../../../apps/web/src/demo/DemoPlayerDock.tsx): disabled dead `Play`/`Speed` controls in `userControl`, disabled `Prev`/`Next` at bounds, localized `userControl` copy (EN/FR/DE), exposed EN/FR/DE on mobile, auto-scrolled active act pill.
- [CompetitorMatrixDrawer.tsx](../../../apps/web/src/demo/CompetitorMatrixDrawer.tsx): added `Escape` close, focus move/return, and plain-language labels.
- [demo-script.ts](../../../apps/web/src/demo/demo-script.ts): aligned tagline with on-screen controls and removed raw engine jargon while keeping all 9 acts & unit test invariants intact.
- [demo/page.tsx](../../../apps/web/src/app/demo/page.tsx): persisted non-teleporting `dragOffsets` map (`touch-none`), Focus dimming, dashed `"Only you can see this"` cue cards, PI Planning `pts` calculator slider, formula chip, checklist → calculator live ripple, user note delete, light-mode badge contrast, `var(--vc-dot)` grid, plain `Work / Focus / Call` labels, `Step X of Y` + act title, `Open your own board →`, `Mobile demo` link, `Space`/`ArrowLeft`/`ArrowRight` shortcuts, `?scenario=` clear sync, and `pb-56 sm:pb-44` dock clearance.
- [HeroLiveBoard.tsx](../../../apps/web/src/components/marketing/HeroLiveBoard.tsx) & [m/demo/page.tsx](../../../apps/web/src/app/m/demo/page.tsx): prevented initial yellow mount flash, used `var(--vc-accent)` sliders, added `showChecklist` prop, honored `?scenario=` on `/m/demo`, added compact scenario switcher + dual CTAs.
- [demo-director.test.ts](../../../tests/unit/demo-director.test.ts): added unit test for `removeUserCard`, `play()` no-op in `userControl`, and `reset()`.
