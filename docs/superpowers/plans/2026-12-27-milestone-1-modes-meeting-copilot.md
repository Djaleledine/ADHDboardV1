# VeloCanvas Milestone 1 (Part B) — Workspace Modes, Company Tabs, Rust Cue Engine & Meeting Co-Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver VeloCanvas's differentiated B2B experience on top of the hardened Rust-first core from Part A: 4 switchable workspace modes, 5 company-type preset tabs, a deterministic `< 0.1 ms` Rust/WASM Cue Engine with Tier-1 Live Meeting Co-Pilot (Animated Cue Stage, Quick Switcher, Private Pop-Out Cue HUD, AI Cue Deck Builder, Dry-Run Simulator, and P2P WebRTC huddle), plus the remaining audit fixes (GFM Markdown + DOMPurify, exact IndexedDB Yjs Time-Travel checkpoints, debounced auto Data-Flow, fake `WorkflowRunnerApp` removal, PWA assets/SW hardening, and WCAG 2.1 AA baseline).

**Architecture:** Mode and meeting state live in dedicated Zustand stores (`useModeStore` consumed from Part A, new `useMeetingStore`) decoupled from the React-free canvas render loop. Cue matching runs off the main thread in compiled Rust/WASM (`crates/canvas-core/src/cue_engine.rs`) exposed through `SpatialWorkerClient`. Team cue rules sync via Yjs (`doc.getArray("cueRules")`) while private presenter battlecards persist exclusively in per-user IndexedDB and render in a `Document Picture-in-Picture` window (or popup fallback) so screen sharing never leaks them.

**Tech Stack:** Rust (`wasm-bindgen`, `serde`), TypeScript 5.7, React 19, Next.js 15 (patched in Part A), Tailwind CSS 3.4, Yjs 13.6, `idb`, Zustand (from Part A), `marked` + `DOMPurify`, Vitest 2.1, Cargo test, Playwright 1.49.

**Spec:** [2026-12-27-enterprise-rust-meeting-os-design.md](file:///home/antigravity/Djaleledine/ADHDboardV1/docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md)

## Global Constraints

- **Product Brand:** **VeloCanvas** everywhere in UI headers, manifest, metadata, and starter templates; retain **Focus / ADHD Mode** respectfully as a first-class mode toggle.
- **No E2EE badge:** True cryptographic client-side E2EE is deferred; **no E2EE badge** or claim may appear anywhere in the UI.
- **No fake/theater features:** Zero `setTimeout` mock workflows, zero `"Rust Engine"` UI labels running JS fallbacks, zero runtime CDN dependencies (self-hosted assets only).
- **Open-Core boundary:** Zero imports from `ee/`; `apps/web`, `apps/sync-server`, `packages/sync`, and `crates/canvas-core` must build and pass tests standalone.
- **Low-end device budget:** `< 150 MB` JS+WASM heap footprint, `< 1%` idle CPU, steady 60 FPS (or locked 30 FPS in `lowPower`), no in-browser 250 MB Whisper WASM models, no `backdrop-blur-*` in `lowPower`, GPU-composited (`transform`/`opacity`) cue animations disabled in `lowPower` and `prefers-reduced-motion`.
- **Cue Engine latency:** `< 0.1 ms` per transcript chunk across 200 rules in Rust/WASM (`cue_engine.rs`).
- **Google Meet / Teams iframe restriction:** Never attempt to embed Meet or Teams in an `<iframe>`; browser `SpeechRecognition` is microphone-only, and remote-speaker audio uses pluggable Streaming STT (BYOK cloud or self-hosted Whisper) in Milestone 1 or the Chrome Extension caption reader in Milestone 3.
- **Anti-interruption UX:** When a presenter has pinned a card or disabled auto-switch, newly fired cues queue as an `"⚡ Up Next: <label>"` chip instead of replacing the active card.
- **Screen-share privacy:** Private cue rules must never enter the Yjs CRDT (`doc.getArray("cueRules")`) or render automatically inside the shared canvas viewport when the pop-out window is blocked.

## Review Focus

1. **STT partial-chunk revisions & substring false positives:** Streaming STT emits incremental chunks (`"pric"`, `"pricing."`, `"enterprise-pricing"`) and words containing shorter keywords (`"soc"` inside `"associate"`). The matcher must normalize Unicode/punctuation, enforce token word boundaries, ignore substrings, and apply per-rule cooldowns across duplicate/revised chunks. → Pinned by `cue_engine_ignores_substrings_and_enforces_cooldown_across_revised_chunks` (Task 1).
2. **Private battlecard leakage & blocked Pop-Out HUD:** Toggling a rule between `team` and `private` visibility must atomically move it between `doc.getArray("cueRules")` and per-user IndexedDB so collaborators never receive private rules; if `documentPictureInPicture` is unavailable and `window.open` is blocked, the UI must render a masked notice rather than exposing private battlecard text on the shared stage. → Pinned by `private_rules_never_enter_yjs_doc_and_visibility_toggle_moves_cleanly` (Task 2) and `popout_hud_fallback_masks_private_content_when_popup_blocked` (Task 6).
3. **Time-Travel Checkpoint restore merging instead of deleting & corrupt snapshots:** Restoring an older checkpoint after new nodes, edges, and strokes were added must delete the newer entities atomically (while remaining undoable via `undoManager`), and a truncated/corrupt binary blob must fail gracefully without wiping the active board. → Pinned by `restore_checkpoint_deletes_newer_entities_atomically_and_handles_corrupt_snapshot` (Task 10).
4. **Auto Data-Flow feedback loops & cyclic graphs:** Automatic 150 ms `propagate_data_flow` writes back to Yjs must not re-trigger themselves infinitely, and cycles (`A -> B -> A`) must surface a non-blocking warning instead of oscillating. → Pinned by `auto_dataflow_ignores_dataflow_origin_and_guards_cycles` (Task 11).
5. **AI Cue Deck Builder SSRF / malformed LLM JSON & Markdown XSS:** The BYOK Next.js route proxy accepts custom Ollama/OpenAI-compatible base URLs (must reject link-local metadata IPs like `169.254.169.254` and non-http(s) schemes), must strip code fences and schema-validate LLM JSON before returning rules, and `MarkdownNode` must sanitize `<img onerror>`, `javascript:` links, and raw HTML via `DOMPurify`. → Pinned by `ai_cue_builder_blocks_metadata_ssrf_and_validates_cue_json` (Task 7) and `markdown_node_strips_xss_and_unsafe_links_while_preserving_gfm_checkboxes` (Task 9).

## Cross-Plan Interfaces

### Consumes from Milestone 1 Part A (`2026-12-27-milestone-1-core-rust-security.md`)
- `VeloCanvasDoc` v2 delta API (`packages/sync/src/crdt-doc.ts`): `doc: Y.Doc`, `subscribeDelta(cb: (delta: BoardDelta) => void): () => void` where `BoardDelta = { upsertedIds: string[]; removedIds: string[]; geometryChangedIds: string[]; origin: unknown }`, `nodesMap`, `edgesMap`, `strokesMap`, `cueRulesArray`, `undoManager` (with `"local"` and `"restore"` in `trackedOrigins`), `replaceFromYjsSnapshot(snapshot: Uint8Array, origin?: string): void`, `encodeStateAsUpdate()`, `applyUpdate(update, origin)`.
- `SpatialWorkerClient` WASM-only RPCs (`apps/web/src/workers/spatial-client.ts`, re-exporting `apps/web/src/workers/engine-types.ts`): `init()`, `applySpatialDiff()`, `buildRenderBuffer()`, `evaluateExpression()`, `topologicalSortBoard()`, `propagateDataFlow()`, `analyzeBoard()`, `autoOrganizeDag()`, `resolveOverlaps()`, `search()`, `computeGamificationState()`. (Part A already deletes `fallback-engine.ts` and `rust-parity.ts`, creates `engine-types.ts`, and repoints modal imports.)
- `CanvasEngineController` (`apps/web/src/canvas/engine-controller.ts`): `flyTo(target: CameraState, durationMs?: number): void` (`0` snaps instantaneously for `lowPower` / `prefers-reduced-motion`), `markDirty(): void`, `setDimmedPredicate(fn: ((nodeId: string) => boolean) | null): void`.
- `useCameraStore`: `{ camera, viewportSize, followingPeerId, setCamera, setViewportSize, setFollowingPeerId, resetCamera }`.
- `useSelectionStore`: `{ selectedIds, selectedEdgeId, activeTool, selectNode, selectMultiple, clearSelection, setSelectedEdgeId, setActiveTool }`.
- `useModeStore`: Part A creates the store shell with `mode: WorkspaceMode`, `lowPower: boolean`, `companySegment: CompanySegment`, `setMode(mode: WorkspaceMode): void`, `setLowPower(enabled: boolean): void`, `setCompanySegment(segment: CompanySegment): void` (persisted in `localStorage` key `velocanvas_prefs`, applying `html.low-power`). Part B extends it with `cycleMode()`, `focusTargetNodeId`, `xpHudEnabled`, `soundEnabled`, `setFocusTargetNodeId`, `setXpHudEnabled`, and `setSoundEnabled`.
- `AuthSession` (minimal Milestone 1 community session / local-only mode) and `StorageAdapter` contract exported by Part A.

### Produces for Milestones 2–3 (`2026-12-27-milestones-2-3-enterprise-scale.md`)
- **`CallCueRule`** (`packages/sync/src/cue-schema.ts`) — dual-scope (`team` in `doc.getArray("cueRules")`, `private` in per-user IndexedDB / Milestone 2 user-scoped API table).
- **`CueRuleStoreAdapter`** (`packages/sync/src/cue-private-store.ts`) — per-user private rule persistence interface (IndexedDB in M1, REST/Postgres adapter in M2).
- **`CallTransport`** (`apps/web/src/meeting/types.ts`) — `connect(roomId, token)`, `disconnect()`, `publishAudio(stream)`, `setMuted(muted)`, `onParticipantJoin`, `onParticipantLeave`, `onRemoteStream`, `getParticipants()`, `getState()`. Implemented by `WebRtcP2pTransport` in M1; swapped to LiveKit SFU & Zoom Meeting SDK in M3.
- **`TranscriptSource`** (`apps/web/src/meeting/types.ts`) — `id`, `kind: "mic" | "stt-stream" | "extension-caption" | "simulator"`, `start(onChunk)`, `stop()`, `onError`. Implemented by `WebSpeechMicSource`, `StreamingSttSource`, and `DryRunSimulatorSource` in M1; consumed by the Manifest V3 Chrome Extension bridge (`apps/caption-extension/`) in M3.
- **`IntegrationCardAdapter`** (`packages/sync/src/integrations.ts`) — `{ provider: "jira" | "linear" | "github" | "slack"; fetchItem(externalId): Promise<ExternalCardSnapshot>; pushUpdate(nodeId, patch): Promise<void>; parseUrl(url): string | null; }` — contract established in M1 Part B so M2/M3 plug in 2-way adapters cleanly.
- **`CueEngineRuleInput`**, **`CueMatchResult`** & Rust `CanvasCoreEngine` cue RPCs (`loadCueRules`, `matchTranscriptChunk`, `tickCueClock`, `resetCueEngine`).
- **`WorkspaceMode` (`"corporate" | "focus" | "meeting"`)**, **`CompanySegment` (`"sales" | "engineering" | "product_ops" | "agencies" | "regulated_enterprise"`)**, and **`useMeetingStore`**.

## File Structure

| Path | Action | Responsibility |
| :--- | :--- | :--- |
| `crates/canvas-core/src/cue_engine.rs` | Create | Deterministic normalized keyword/word-boundary/synonym matcher, priority ranker, per-rule cooldowns, and elapsed-call timer wheel (`< 0.1 ms` over 200 rules) |
| `crates/canvas-core/src/lib.rs` | Modify | Export `cue_engine` module and `CanvasCoreEngine` WASM bindings (`load_cue_rules`, `match_transcript_chunk`, `tick_cue_clock`, `reset_cue_engine`) |
| `crates/canvas-core/src/gamify.rs` | Keep/Test | Already exists (`compute_gamification_state`); ensure unit tests cover XP curve & badge unlocks |
| `apps/web/src/workers/spatial.worker.ts` | Modify | Add cue engine RPC handlers (no TS fallback; `computeGamificationState` wired by Part A) |
| `apps/web/src/workers/engine-types.ts` | Modify | Add `CueEngineRuleInput`, `CueMatchResult`, and `CueTriggerType` (re-exported via `spatial-client.ts`) |
| `apps/web/src/workers/spatial-client.ts` | Modify | Export cue engine typed RPC methods (`loadCueRules`, `matchTranscriptChunk`, `tickCueClock`, `resetCueEngine`) |
| `packages/sync/src/cue-schema.ts` | Create | `CallCueRule`, `CueVisibility`, `CueTriggerType`, validation helpers, `CueQueueItem` |
| `packages/sync/src/cue-private-store.ts` | Create | Per-user IndexedDB store for `private` cue rules implementing `CueRuleStoreAdapter` |
| `packages/sync/src/integrations.ts` | Create | `IntegrationCardAdapter` & `ExternalCardSnapshot` interface for M2/M3 |
| `packages/sync/src/checkpoint-store.ts` | Create | IndexedDB binary Yjs snapshot store for exact Time-Travel checkpoints |
| `packages/sync/src/protocol.ts` | Modify | Add `MessageType.Signal = 8` + encode/decode helpers for WebRTC P2P signaling |
| `packages/sync/src/crdt-doc.ts` | Modify | Add CRUD helpers & observers for Part A's `cueRulesArray` (consuming Part A's `replaceFromYjsSnapshot`) |
| `packages/sync/src/index.ts` | Modify | Re-export cue schema, private store, checkpoint store, integration types, signaling helpers |
| `apps/sync-server/src/room-manager.ts` | Modify | Relay `MessageType.Signal` targeted/broadcast frames within authenticated room (including role checks) |
| `apps/web/src/stores/useModeStore.ts` | Modify | Extend Part A shell with `cycleMode`, `focusTargetNodeId`, `xpHudEnabled`, `soundEnabled`, persisted in `velocanvas_prefs` |
| `apps/web/src/stores/useMeetingStore.ts` | Create | Meeting call clock, active cue card, pin/snooze/auto-switch, `"Up Next"` queue, transcript log, rule list sync |
| `apps/web/src/canvas/company-profiles.ts` | Create | 5 `CompanySegment` definitions (templates, toolbar defaults, starter AI Cue Packs, policy copy) |
| `apps/web/src/canvas/templates.ts` | Modify | Add curated B2B templates mapped to the 5 segments; remove `verify-core.mjs` references |
| `apps/web/src/app/page.tsx` | Modify | VeloCanvas Workspace Hub with 5 Company-Type Tabs and starter template/cue-pack launchers |
| `apps/web/src/app/layout.tsx` | Modify | VeloCanvas metadata & title (remove `ADHDboardV1` branding) |
| `apps/web/src/components/TopBar.tsx` | Modify | VeloCanvas brand, mode switcher (`Corporate`/`Focus`/`Meeting` + `Low-Power`), gate XP/Quests/SFX/Stress-Test by mode, ARIA labels |
| `apps/web/src/components/HyperfocusOverlay.tsx` | Modify | Real Focus lock/center controls, Pomodoro chime + Web Notification, opt-in XP HUD toggle |
| `apps/web/src/components/QuestHudModal.tsx` | Modify | Update copy to `"Optional Focus XP Engine (Rust/WASM)"`, add focus trap & ARIA dialog attrs |
| `apps/web/src/meeting/types.ts` | Create | `CallTransport`, `TranscriptSource`, `TranscriptChunk`, `MeetingParticipant` |
| `apps/web/src/meeting/webrtc-transport.ts` | Create | Milestone 1 P2P WebRTC `CallTransport` signaling over `sync-server` (`MessageType.Signal`) |
| `apps/web/src/meeting/transcript-sources.ts` | Create | `WebSpeechMicSource`, `StreamingSttSource` (BYOK Deepgram/OpenAI Realtime/self-hosted Whisper), `DryRunSimulatorSource` |
| `apps/web/src/meeting/call-clock.ts` | Create | Deterministic start/pause/reset/scrub call clock emitting elapsed seconds |
| `apps/web/src/components/meeting/CallBar.tsx` | Create | Docked Call Bar (audio toggle, mic/STT selector, call clock, Pop-Out HUD button, rule editor, dry-run) |
| `apps/web/src/components/meeting/CueStage.tsx` | Create | Animated Cue Stage (GPU `transform`/`opacity`), Quick Switcher (`1–9`, `←/→`, swipe), Pin/Snooze/Auto-Switch, `"⚡ Up Next"` chip |
| `apps/web/src/components/meeting/PrivatePopOutHud.tsx` | Create | `Document Picture-in-Picture` window + popup fallback + blocked-popup masking |
| `apps/web/src/components/meeting/CueRuleEditorModal.tsx` | Create | Manual rule editor, visibility toggle (`team`/`private`), AI Cue Deck Builder form, Dry-Run Simulator, Post-Call "Spawn Action Cards" |
| `apps/web/src/app/api/ai/cue-deck/route.ts` | Create | Provider-agnostic BYOK proxy (OpenAI/Anthropic/Gemini/local Ollama) with SSRF guard & strict JSON validation |
| `apps/web/src/nodes/MarkdownNode.tsx` | Modify | Replace toy renderer with `marked` + `DOMPurify`, interactive checkboxes, safe external links |
| `apps/web/src/nodes/MiniAppNode.tsx` | Modify | Remove fake `setTimeout` `WorkflowRunnerApp`; route `CalculatorApp` through Rust `evaluateExpression` RPC |
| `apps/web/src/components/TimeTravelModal.tsx` | Modify | Render metadata-only checkpoint list backed by `IndexedDBCheckpointStore` (IndexedDB binary Yjs) |
| `apps/web/src/hooks/useAutoDataFlow.ts` | Create | 150 ms debounced automatic Rust `propagateDataFlow` hook with `topologicalSortBoard` cycle guard & `"dataflow"` origin filter |
| `apps/web/src/hooks/useFocusTrap.ts` | Create | Shared WCAG 2.1 AA modal focus trap + `Escape` + focus restoration hook |
| `apps/web/src/hooks/useKeyboardShortcuts.ts` | Modify | Add `Cmd+Shift+M` mode switcher, `1–9` & `←/→` cue quick-switch when in `meeting` mode |
| `apps/web/src/nodes/NodeOverlayLayer.tsx` | Modify | Real Focus dimming (`opacity: 0.12` on non-focused nodes when `mode === "focus"`) |
| `apps/web/src/components/Toolbar.tsx` | Modify | Segment-aware toolbar ordering + `aria-pressed` / `aria-label` keyboard navigation |
| `apps/web/src/components/CommentsDrawer.tsx` | Modify | ARIA `complementary` landmark, live announcements, keyboard escape/focus handling |
| `apps/web/src/components/BoardInsightsModal.tsx` | Modify | Add `useFocusTrap`, `role="dialog"`, `aria-modal`, `aria-labelledby` |
| `apps/web/src/components/CommandPalette.tsx` | Modify | Add cue card jumping entries in `meeting` mode, `role="dialog"`, `useFocusTrap` |
| `apps/web/src/components/TaskDetailModal.tsx` | Modify | Add `useFocusTrap`, `role="dialog"`, `aria-modal`, `aria-labelledby` |
| `apps/web/src/app/globals.css` | Modify | `@media (prefers-reduced-motion: reduce)` and `html.low-power` animation/blur overrides, `:focus-visible` ring |
| `apps/web/public/manifest.json` | Modify | Rebrand to VeloCanvas, add `192x192` & `512x512` icons (+ maskable) |
| `apps/web/public/icons/icon-192.png`, `icon-512.png` | Create | Generated crisp VeloCanvas PNG icons (192x192, 512x512) |
| `apps/web/public/sw.js` | Modify | Versioned cache `velocanvas-v2-static`, strip query params, skip `/api/` & sensitive params, cap at 80 entries |

---

### Task 1: Rust Cue Engine (`cue_engine.rs`) & Worker/Client RPC Wiring

**Files:**
- Create: `crates/canvas-core/src/cue_engine.rs`
- Modify: `crates/canvas-core/src/lib.rs` (pre-Part-A baseline: lines 1–48, 425–432; Part A Task 7 adds `pub mod camera;` first)
- Modify: `apps/web/src/workers/engine-types.ts`
- Modify: `apps/web/src/workers/spatial.worker.ts`
- Modify: `apps/web/src/workers/spatial-client.ts`
- Test: `crates/canvas-core/src/cue_engine.rs` (inline `#[cfg(test)]`), `tests/benchmarks/cue-engine-200.bench.ts`

**Interfaces:**
- Consumes: `CanvasCoreEngine` (`crates/canvas-core/src/lib.rs`), Part A WASM-only `SpatialWorkerClient` RPC transport, `engine-types.ts`, and Part A's `computeGamificationState`.
- Produces:
  - Rust structs: `CueRuleInput { id: String, target_node_id: String, label: String, trigger_type: CueTriggerType, phrases: Vec<String>, synonyms: Vec<String>, trigger_at_sec: Option<u32>, priority: i32, cooldown_ms: u64, enabled: bool }`, `CueMatch { rule_id: String, target_node_id: String, label: String, reason: String, score: f64, matched_phrase: Option<String>, triggered_at_ms: u64 }`
  - WASM methods on `CanvasCoreEngine`: `load_cue_rules(rules_js: JsValue) -> Result<usize, JsValue>`, `match_transcript_chunk(text: &str, now_ms: u64) -> Result<JsValue, JsValue>`, `tick_cue_clock(elapsed_sec: u32, now_ms: u64) -> Result<JsValue, JsValue>`, `reset_cue_engine()`
  - TS types in `engine-types.ts` (re-exported from `spatial-client.ts`): `CueEngineRuleInput`, `CueMatchResult`, `CueTriggerType`
  - TS RPCs on `SpatialWorkerClient`: `loadCueRules(rules: CueEngineRuleInput[]): Promise<number>`, `matchTranscriptChunk(text: string, nowMs: number): Promise<CueMatchResult[]>`, `tickCueClock(elapsedSec: number, nowMs: number): Promise<CueMatchResult[]>`, `resetCueEngine(): Promise<void>`

- [ ] **Step 1: Write failing Rust unit & performance tests in `crates/canvas-core/src/cue_engine.rs`**

Include tests covering:
- `cue_engine_ignores_substrings_and_enforces_cooldown_across_revised_chunks`: rule phrase `"soc 2"` with synonym `"security audit"`, phrase `"pricing"`. Feed `"associate"` (0 matches), `"enterprise-pricing."` (matches `"pricing"`), revised `"enterprise pricing details"` 200 ms later with `cooldown_ms: 5000` (0 matches), same phrase 6000 ms later (matches again).
- `cue_engine_ranks_multi_match_by_priority_then_phrase_length`: two enabled rules match `"enterprise security audit"` — higher `priority` wins; tie breaks by longer matched phrase length.
- `cue_engine_timer_wheel_fires_once_and_supports_scrub_reset`: rule with `trigger_at_sec: Some(120)` fires on `tick(120, now)` and `tick(125, now)` returns empty; after `reset()`, `tick(120, now2)` fires again.
- `cue_engine_200_rules_under_100us_per_chunk`: build 200 rules × 4 phrases, assert mean time per `match_transcript_chunk` over 1,000 iterations is `< 100` microseconds (`0.1 ms`) in release (skip strict wall-clock assertion under debug if `cfg!(debug_assertions)` — assert correctness in debug and `< 0.1 ms` in release / Vitest bench).

- [ ] **Step 2: Run Cargo test to verify failure**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml cue_engine`
Expected: FAIL — `cue_engine` module does not exist.

- [ ] **Step 3: Implement `crates/canvas-core/src/cue_engine.rs`**

Design constraints:
- Normalize text via lowercase ASCII/Unicode alphanumeric tokenization into word slices separated by non-alphanumeric chars (keeping apostrophes/hyphens as separators so `"enterprise-pricing."` yields `["enterprise", "pricing"]`).
- Pre-tokenize each rule's `phrases` and `synonyms` at `load_rules()` time; build an inverted index `HashMap<String, Vec<PhraseRef>>` keyed on the first token of each phrase for sub-linear candidate lookup across 200+ rules.
- Match multi-word phrases strictly on contiguous token slices (guarantees word boundaries with zero regex overhead).
- Maintain `last_fired_ms: HashMap<String, u64>` for cooldown checks and `fired_timers: HashSet<String>` for the elapsed-call timer wheel (sorted `(trigger_at_sec, rule_index)` vector + cursor for O(k) tick).
- Expose `CueEngine` field on `CanvasCoreEngine` in `lib.rs` with the 4 `#[wasm_bindgen]` methods.

- [ ] **Step 4: Run Cargo tests & WASM build**

Run:
```bash
cargo test --manifest-path crates/canvas-core/Cargo.toml cue_engine
cargo test --manifest-path crates/canvas-core/Cargo.toml --release cue_engine
pnpm build:wasm
```
Expected: All Cargo tests PASS and `apps/web/public/wasm/canvas_core.js` exports `load_cue_rules`, `match_transcript_chunk`, `tick_cue_clock`, `reset_cue_engine`.

- [ ] **Step 5: Wire `engine-types.ts`, `spatial.worker.ts`, `spatial-client.ts`, and `tests/benchmarks/cue-engine-200.bench.ts`**

Add `CueEngineRuleInput`, `CueMatchResult`, and `CueTriggerType` to `apps/web/src/workers/engine-types.ts` (re-exported via `spatial-client.ts`), and wire the 4 cue RPCs in `spatial.worker.ts` and `spatial-client.ts` (consuming Part A's existing `computeGamificationState` RPC and `engine-types.ts` exports).

Run: `pnpm --filter @velocanvas/web typecheck`
Expected: PASS (zero TS errors in worker/client files).

- [ ] **Step 6: Commit**

```bash
git add crates/canvas-core/src/cue_engine.rs crates/canvas-core/src/lib.rs apps/web/src/workers/engine-types.ts apps/web/src/workers/spatial.worker.ts apps/web/src/workers/spatial-client.ts tests/benchmarks/cue-engine-200.bench.ts
git commit -m "feat(rust): add deterministic cue_engine and expose WASM cue RPCs"
```

---

### Task 2: `CallCueRule` Dual-Scope Schema, Private IndexedDB Store & `IntegrationCardAdapter`

**Files:**
- Create: `packages/sync/src/cue-schema.ts`
- Create: `packages/sync/src/cue-private-store.ts`
- Create: `packages/sync/src/integrations.ts`
- Modify: `packages/sync/src/crdt-doc.ts`
- Modify: `packages/sync/src/index.ts`
- Test: `tests/unit/cue-schema-and-privacy.test.ts`

**Interfaces:**
- Consumes: `VeloCanvasDoc` (`packages/sync/src/crdt-doc.ts`), `idb` (already installed in `packages/sync`).
- Produces:
  - `CallCueRule`: `{ id: string; label: string; targetNodeId: string; visibility: "team" | "private"; triggerType: "keyword" | "time" | "both"; phrases: string[]; synonyms: string[]; triggerAtSec: number | null; priority: number; cooldownMs: number; autoSwitch: boolean; enabled: boolean; privateNotes?: string; createdBy: string; updatedAt: number }`
  - `CueRuleStoreAdapter`: `{ list(roomId: string, userId: string): Promise<CallCueRule[]>; upsert(roomId: string, userId: string, rule: CallCueRule): Promise<void>; remove(roomId: string, userId: string, ruleId: string): Promise<void>; clear(roomId: string, userId: string): Promise<void> }`
  - `IndexedDBCuePrivateStore` implementing `CueRuleStoreAdapter` (DB `velocanvas-private-cues`, key `[roomId, userId, ruleId]`).
  - `VeloCanvasDoc` additions: `cueRulesArray: Y.Array<Y.Map<unknown>>`, `getTeamCueRules(): CallCueRule[]`, `upsertTeamCueRule(rule: CallCueRule, origin?: string): void`, `deleteTeamCueRule(ruleId: string, origin?: string): void`, `subscribeCueRules(cb: (rules: CallCueRule[]) => void): () => void`.
  - `validateCueRule(raw: unknown): CallCueRule | null` (clamps `priority` to `[-100, 100]`, `cooldownMs >= 500`, strips empty phrases, enforces `triggerAtSec === null || triggerAtSec >= 0`).
  - `IntegrationCardAdapter` & `ExternalCardSnapshot` in `packages/sync/src/integrations.ts`.

- [ ] **Step 1: Write failing unit tests in `tests/unit/cue-schema-and-privacy.test.ts`**

Assertions:
- `private_rules_never_enter_yjs_doc_and_visibility_toggle_moves_cleanly`: calling `upsertTeamCueRule` with a `visibility: "private"` rule throws `Error("Private cue rules must not be stored in shared Yjs doc")`; moving a rule from `team` → `private` removes it from `doc.getTeamCueRules()` and stores it in `CueRuleStoreAdapter` (in-memory mock + IDB wrapper); encoded Yjs update contains zero occurrences of `privateNotes`.
- `validateCueRule` rejects missing `targetNodeId`, clamps negative `triggerAtSec`, trims/deduplicates phrases, and sets safe defaults.
- Two concurrent `VeloCanvasDoc` peers calling `upsertTeamCueRule` merge cleanly via `applyUpdate`.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/cue-schema-and-privacy.test.ts`
Expected: FAIL — module `cue-schema` not found.

- [ ] **Step 3: Implement `cue-schema.ts`, `cue-private-store.ts`, `integrations.ts`, and `VeloCanvasDoc` cue helpers**

Store each team rule as a `Y.Map<unknown>` inside `this.doc.getArray("cueRules")` (matching spec §6.2). Reject `rule.visibility === "private"` explicitly in `upsertTeamCueRule`. Re-export from `packages/sync/src/index.ts`.

- [ ] **Step 4: Run tests & sync package build**

Run: `pnpm --filter @velocanvas/sync build && pnpm test tests/unit/cue-schema-and-privacy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/cue-schema.ts packages/sync/src/cue-private-store.ts packages/sync/src/integrations.ts packages/sync/src/crdt-doc.ts packages/sync/src/index.ts tests/unit/cue-schema-and-privacy.test.ts
git commit -m "feat(sync): add dual-scope CallCueRule schema, private store, and IntegrationCardAdapter"
```

---

### Task 3: Workspace Mode Toggles (`corporate` / `focus` / `meeting` + `lowPower`), Real Hyperfocus & Opt-In WASM XP

**Files:**
- Modify: `apps/web/src/stores/useModeStore.ts` (extending Part A shell)
- Modify: `apps/web/src/components/TopBar.tsx`
- Modify: `apps/web/src/components/HyperfocusOverlay.tsx`
- Modify: `apps/web/src/components/QuestHudModal.tsx`
- Modify: `apps/web/src/nodes/NodeOverlayLayer.tsx`
- Modify: `apps/web/src/hooks/useKeyboardShortcuts.ts`
- Test: `tests/unit/mode-store.test.ts`, `tests/e2e/modes-and-focus.spec.ts`

**Interfaces:**
- Consumes: Part A `useModeStore` shell (`mode`, `lowPower`, `companySegment`, `setMode`, `setLowPower`, `setCompanySegment`), `CanvasEngineController.flyTo(target, durationMs?)` & `setDimmedPredicate`, `useSelectionStore`, `SpatialWorkerClient.computeGamificationState`.
- Produces:
  - Extended `useModeStore`: `{ mode: "corporate" | "focus" | "meeting"; lowPower: boolean; companySegment: CompanySegment; focusTargetNodeId: string | null; xpHudEnabled: boolean; soundEnabled: boolean; setMode; setLowPower; setCompanySegment; setFocusTargetNodeId; setXpHudEnabled; setSoundEnabled; cycleMode(): void }`.
  - Default on fresh load: `mode: "corporate"`, `xpHudEnabled: false`, `soundEnabled: false` (persisted in `localStorage` under `velocanvas_prefs`).

- [ ] **Step 1: Write failing unit tests in `tests/unit/mode-store.test.ts`**

Assertions:
- Default mode is `"corporate"` with `xpHudEnabled: false` and `soundEnabled: false`.
- `cycleMode()` rotates `"corporate" -> "focus" -> "meeting" -> "corporate"` while preserving `lowPower` orthogonally.
- `setMode("focus")` with a selected node ID sets `focusTargetNodeId` and returns `isNodeDimmed(id) === true` for all other nodes (rendered at `opacity: 0.12`).
- `TopBar` in `"corporate"` mode does NOT render XP badge, Quests button, SFX toggle, or Stress-Test action; enabling `xpHudEnabled` inside `"focus"` mode renders the WASM XP badge.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/mode-store.test.ts`
Expected: FAIL — extended store actions not defined.

- [ ] **Step 3: Implement `useModeStore` extensions, `TopBar.tsx`, `HyperfocusOverlay.tsx`, `QuestHudModal.tsx`, `NodeOverlayLayer.tsx`, and `Cmd+Shift+M`**

Key details:
- **`TopBar.tsx`:** Ensure brand text is `VeloCanvas` (Part A Task 1 removes `ADHDboardV1`). Add compact 3-mode segmented toggle (`Corporate` / `Focus` / `Meeting`) + independent `Low-Power` pill (`data-testid="toggle-low-power"`). Gate `onOpenQuests` XP badge (pre-Part-A baseline: line 339), `onToggleSound` (line 469), and `Spawn 10k Stress Test` (line 729) so they are hidden in `corporate` mode; XP badge renders only when `mode === "focus" && xpHudEnabled`. Ensure zero E2EE badge appears.
- **`NodeOverlayLayer.tsx`:** Replace task-only `opacity: 0.24` (pre-Part-A baseline: line 153) with `opacity: mode === "focus" && focusTargetNodeId && node.id !== focusTargetNodeId ? 0.12 : 1` (and still support `taskFocusMode` at `0.24` when not in single-card focus). Propagate `setDimmedPredicate` to `CanvasEngineController` so Canvas2D LOD rectangles dim consistently.
- **`HyperfocusOverlay.tsx`:** Center and lock the camera onto `focusTargetNodeId` on entry via `CanvasEngineController.flyTo(target, lowPower ? 0 : 420)`; add `Lock/Unlock Target` button, `XP HUD (Opt-In)` toggle (calling `spatialClient.computeGamificationState`), and Pomodoro completion chime (`playOsSound("levelup", true)` when user interacted) + Web `Notification` API (guarded by `Notification.permission === "granted"`).
- **`QuestHudModal.tsx`:** Rename subtitle from `"Rust Dopamine Engine"` to `"Optional Focus XP Engine (Rust/WASM)"` (Part A Task 8 already repointed the `GamificationState` import to `engine-types.ts` / `spatial-client.ts`).
- **`useKeyboardShortcuts.ts`:** Handle `mod && e.shiftKey && e.key.toLowerCase() === "m"` BEFORE the bare-key `switch` (so it does not collide with `m` = markdown tool) and call `onCycleMode()`.

- [ ] **Step 4: Run unit tests & typecheck**

Run: `pnpm test tests/unit/mode-store.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/stores/useModeStore.ts apps/web/src/components/TopBar.tsx apps/web/src/components/HyperfocusOverlay.tsx apps/web/src/components/QuestHudModal.tsx apps/web/src/nodes/NodeOverlayLayer.tsx apps/web/src/hooks/useKeyboardShortcuts.ts tests/unit/mode-store.test.ts
git commit -m "feat(ui): implement corporate/focus/meeting/lowPower modes and opt-in WASM XP"
```

---

### Task 4: 5 Company-Type Tabs, Curated Templates & Starter AI Cue Packs

**Files:**
- Create: `apps/web/src/canvas/company-profiles.ts`
- Modify: `apps/web/src/canvas/templates.ts`
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/components/TopBar.tsx` (template switcher tabs)
- Test: `tests/unit/company-profiles.test.ts`

**Interfaces:**
- Consumes: `CallCueRule` (`@velocanvas/sync`), `TemplateId` (`apps/web/src/canvas/templates.ts`), `ToolMode` (`apps/web/src/components/Toolbar.tsx`), `useModeStore.setCompanySegment`.
- Produces:
  - `CompanySegment = "sales" | "engineering" | "product_ops" | "agencies" | "regulated_enterprise"`
  - `CompanyProfile`: `{ id: CompanySegment; label: string; shortLabel: string; tagline: string; recommendedMode: WorkspaceMode; primaryTools: ToolMode[]; templateIds: TemplateId[]; starterCuePack: Omit<CallCueRule, "id" | "createdBy" | "updatedAt">[]; policyNotice?: string }`
  - `COMPANY_PROFILES: CompanyProfile[]` (exact 5 tabs matching spec §6.4)
  - `getCompanyProfile(segment: CompanySegment): CompanyProfile`

- [ ] **Step 1: Write failing unit tests in `tests/unit/company-profiles.test.ts`**

Assertions:
- `COMPANY_PROFILES` contains exactly 5 entries with IDs `["sales", "engineering", "product_ops", "agencies", "regulated_enterprise"]`.
- Every `templateId` in every profile exists in `BOARD_TEMPLATES`, and `buildTemplatePayload(id, 0, 0, 1, 0)` returns valid nodes with zero dangling edge IDs and zero references to `verify-core.mjs` or `ADHDboardV1`.
- No profile description, `tagline`, or `policyNotice` contains `"E2EE"`, `"end-to-end encrypted"`, or `"zero-knowledge encryption"`.
- Every `starterCuePack` entry passes `validateCueRule` (using dummy target ID mapping when seeded onto a board).

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/company-profiles.test.ts`
Expected: FAIL — `company-profiles.ts` not found.

- [ ] **Step 3: Implement `company-profiles.ts`, expand `templates.ts`, and update `/` Hub + `layout.tsx`**

Curated templates per segment (keeping existing 5 templates refactored cleanly + adding segment templates):
- `sales`: Discovery Battlecards (`sales-discovery`), Objection Cue Deck + Pricing Calculator (`sales-objection-calc`), Mutual Action Plan (`sales-map`).
- `engineering`: System Architecture + DAG (`eng-arch-dag`), RFC Review (`eng-rfc`), Incident War Room (`eng-war-room`), Sprint Hub (`sprint-hub`).
- `product_ops`: Quarterly Roadmap (`ops-roadmap`), Time-Boxed Ops Review (`ops-review`), Weekly Planner (`weekly-planner`).
- `agencies`: Client Workshop Frames (`agency-workshop`), Branded Feedback Board (`agency-feedback`), Brainstorm & Flow (`brainstorm-flow`).
- `regulated_enterprise`: Air-Gapped Deployment Checklist (`reg-airgap`), Compliance/Audit Review (`reg-compliance`), Research Map (`study-map`), with `policyNotice: "Local-only AI/STT ready · Self-hosted assets · TLS & RBAC (E2EE on roadmap)"`.

On `apps/web/src/app/page.tsx`: rebrand hero/slug defaults (`adhd-focus` → `team-workspace`, `ADHDboardV1` → `VeloCanvas`), render an accessible `role="tablist"` for the 5 Company-Type Tabs, pass `?segment=<id>&template=<tplId>` when launching a template, and allow seeding the segment's starter cue pack on room creation. Update `TopBar.tsx` Templates popover with compact tab pills matching the 5 segments.

- [ ] **Step 4: Run tests & typecheck**

Run: `pnpm test tests/unit/company-profiles.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/canvas/company-profiles.ts apps/web/src/canvas/templates.ts apps/web/src/app/page.tsx apps/web/src/app/layout.tsx apps/web/src/components/TopBar.tsx tests/unit/company-profiles.test.ts
git commit -m "feat(hub): add 5 B2B company-type tabs, curated templates, and starter cue packs"
```

---

### Task 5: `useMeetingStore`, `CallTransport` (P2P WebRTC), `TranscriptSource` Adapters & Deterministic Call Clock

**Files:**
- Modify: `packages/sync/src/protocol.ts`
- Modify: `apps/sync-server/src/room-manager.ts`
- Create: `apps/web/src/meeting/types.ts`
- Create: `apps/web/src/meeting/call-clock.ts`
- Create: `apps/web/src/meeting/webrtc-transport.ts`
- Create: `apps/web/src/meeting/transcript-sources.ts`
- Create: `apps/web/src/stores/useMeetingStore.ts`
- Test: `tests/unit/meeting-engine.test.ts`

**Interfaces:**
- Consumes: `CallCueRule`, `CueRuleStoreAdapter`, `SpatialWorkerClient` cue RPCs, `MessageType` (`packages/sync/src/protocol.ts`), `VeloCanvasWsProvider`.
- Produces:
  - `MessageType.Signal = 8` + `encodeSignal(msg: SignalEnvelope): Uint8Array` / `decodeSignal(payload: Uint8Array): SignalEnvelope` where `SignalEnvelope = { fromId: string; toId: string | "*"; kind: "join" | "leave" | "offer" | "answer" | "ice"; data?: unknown }`.
  - `CallTransport`, `TranscriptSource`, `TranscriptChunk`, `MeetingParticipant` (`apps/web/src/meeting/types.ts`).
  - `CallClock`: `start()`, `pause()`, `reset()`, `scrubTo(sec: number)`, `getElapsedSec(): number`, `subscribe(cb: (sec: number) => void): () => void`.
  - `WebRtcP2pTransport` (Milestone 1 P2P signaling over `sync-server` with STUN configurable via `NEXT_PUBLIC_ICE_SERVERS`).
  - `WebSpeechMicSource` (browser `SpeechRecognition`, mic-only, explicitly reports unsupported error cleanly), `StreamingSttSource` (pluggable WebSocket BYOK Deepgram / OpenAI Realtime / self-hosted Whisper endpoint via `AudioWorklet` 16 kHz PCM frames), `DryRunSimulatorSource`.
  - `useMeetingStore`: `{ inCall: boolean; elapsedSec: number; clockRunning: boolean; activeRuleId: string | null; activeNodeId: string | null; pinned: boolean; autoSwitch: boolean; snoozedUntilMs: Record<string, number>; upNextQueue: CueQueueItem[]; rules: CallCueRule[]; transcripts: TranscriptChunk[]; transcriptSourceKind: TranscriptSource["kind"] | null; ingestTranscript(chunk: TranscriptChunk): Promise<void>; scrubClock(sec: number): Promise<void>; pinCurrent(pinned: boolean): void; snoozeRule(ruleId: string, ms?: number): void; acceptUpNext(ruleId?: string): void; dismissUpNext(ruleId: string): void; jumpToIndex(idx: number): void; stepCue(delta: -1 | 1): void; spawnActionCards: ... }`.

- [ ] **Step 1: Write failing unit tests in `tests/unit/meeting-engine.test.ts`**

Assertions:
- `CallClock` advances deterministically with injected `nowFn` / `setInterval` fake timers, pauses cleanly, and `scrubTo(185)` emits `185` and triggers timer-wheel reset when scrubbing backwards.
- `encodeSignal` / `decodeSignal` round-trips SDP offers and ICE candidates without data loss; `room-manager.ts` rejects `Signal` frames from unauthenticated sockets or malformed JSON payloads > 64 KiB.
- `useMeetingStore.ingestTranscript` queues a triggered cue in `upNextQueue` when `pinned === true` or `autoSwitch === false` without changing `activeNodeId`, and replaces `activeNodeId` immediately when unpinned & `autoSwitch === true`.
- `snoozeRule(id, 60_000)` suppresses queued/immediate triggers for that rule until `nowMs >= snoozedUntilMs[id]`.
- `WebSpeechMicSource` surfaces a typed `"speech-recognition-unsupported"` error when `window.SpeechRecognition` / `webkitSpeechRecognition` is absent instead of throwing.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/meeting-engine.test.ts`
Expected: FAIL — meeting modules not defined.

- [ ] **Step 3: Implement signaling, `CallClock`, `CallTransport`, `TranscriptSource` adapters, and `useMeetingStore`**

In `apps/sync-server/src/room-manager.ts`, relay `MessageType.Signal` only to sockets in the same room (targeted by `toId` or broadcast when `"*"`) and drop frames exceeding `64 KiB`. In `StreamingSttSource`, support user-supplied `wsUrl`, `apiKey` (sent via subprotocol or `Authorization` header where supported, never logged), and `provider: "deepgram" | "openai-realtime" | "whisper-server"`.

- [ ] **Step 4: Run tests & package builds**

Run: `pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/sync-server typecheck && pnpm test tests/unit/meeting-engine.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/protocol.ts apps/sync-server/src/room-manager.ts apps/web/src/meeting/ apps/web/src/stores/useMeetingStore.ts tests/unit/meeting-engine.test.ts
git commit -m "feat(meeting): add CallTransport P2P WebRTC signaling, TranscriptSources, CallClock, and useMeetingStore"
```

---

### Task 6: Animated Cue Stage, Quick Switcher, Anti-Interruption `"⚡ Up Next"` Chip & Private Pop-Out Cue HUD

**Files:**
- Create: `apps/web/src/components/meeting/CallBar.tsx`
- Create: `apps/web/src/components/meeting/CueStage.tsx`
- Create: `apps/web/src/components/meeting/PrivatePopOutHud.tsx`
- Modify: `apps/web/src/hooks/useKeyboardShortcuts.ts`
- Modify: `apps/web/src/components/CommandPalette.tsx`
- Test: `tests/unit/cue-stage.test.tsx`, `tests/e2e/meeting-copilot.spec.ts`

**Interfaces:**
- Consumes: `useMeetingStore`, `useModeStore` (`mode === "meeting"`, `lowPower`), `CanvasEngineController.flyTo`, `CallTransport`, `TranscriptSource`.
- Produces: Docked Meeting Co-Pilot UI components rendered whenever `mode === "meeting"`; `openPrivateCueHud(containerWindow?: Window): Promise<"pip" | "popup" | "blocked">`.

- [ ] **Step 1: Write failing tests in `tests/unit/cue-stage.test.tsx`**

Assertions:
- `CueStage` renders numbered quick-switch buttons `1..9`, switches active card on keys `1–9` and `ArrowLeft`/`ArrowRight` (ignored while typing inside `<input>`/`<textarea>`), and supports horizontal touch swipe delta `> 50px`.
- When `pinned === true` and a new cue matches, active card remains unchanged and chip renders `"⚡ Up Next: Security"`; clicking the chip switches to the queued card.
- In `lowPower === true` or `prefers-reduced-motion: reduce`, `CueStage` omits CSS slide transition classes (`data-animations="off"`).
- `popout_hud_fallback_masks_private_content_when_popup_blocked`: when `documentPictureInPicture` is undefined and `window.open` returns `null`, `PrivatePopOutHud` returns `"blocked"` and displays `"Private cue hidden while screen-sharing — allow pop-ups to open Private HUD"` with **zero** `privateNotes` text rendered into the main DOM.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/cue-stage.test.tsx`
Expected: FAIL — meeting components not found.

- [ ] **Step 3: Implement `CallBar.tsx`, `CueStage.tsx`, `PrivatePopOutHud.tsx`, and wire hotkeys + `CommandPalette.tsx`**

Implementation constraints:
- `CueStage` animations use GPU-composited `transform` and `opacity` only (zero `top`/`left`/`width`/`filter` animations).
- `PrivatePopOutHud` tries `window.documentPictureInPicture.requestWindow({ width: 380, height: 520 })` first, copies app stylesheets via CSSOM rules / `<link>` clone, and mounts a React portal; falls back to `window.open("", "velocanvas-private-hud", "popup,width=380,height=520,noopener=no")` (same-origin portal). Never dumps `privateNotes` onto the shared canvas stage if blocked.
- Wire `1–9` & `←/→` cue switching in `useKeyboardShortcuts.ts` strictly when `mode === "meeting"` and `!isTyping`.
- Add enabled cue cards as jumpable actions in `CommandPalette.tsx` (`Cmd+K`).

- [ ] **Step 4: Run tests & typecheck**

Run: `pnpm test tests/unit/cue-stage.test.tsx && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/meeting/CallBar.tsx apps/web/src/components/meeting/CueStage.tsx apps/web/src/components/meeting/PrivatePopOutHud.tsx apps/web/src/hooks/useKeyboardShortcuts.ts apps/web/src/components/CommandPalette.tsx tests/unit/cue-stage.test.tsx
git commit -m "feat(meeting): add Animated Cue Stage, Quick Switcher, Up Next chip, and Private Pop-Out HUD"
```

---

### Task 7: Manual Rule Editor, AI Cue Deck Builder Proxy, Dry-Run Simulator & Post-Call "Spawn Action Cards"

**Files:**
- Create: `apps/web/src/app/api/ai/cue-deck/route.ts`
- Create: `apps/web/src/components/meeting/CueRuleEditorModal.tsx`
- Create: `apps/web/src/meeting/action-cards.ts`
- Test: `tests/unit/ai-cue-deck.test.ts`

**Interfaces:**
- Consumes: `CallCueRule`, `validateCueRule`, `useMeetingStore`, `VeloCanvasDoc.upsertNodesBatch`.
- Produces:
  - `POST /api/ai/cue-deck`: Request `{ provider: "openai" | "anthropic" | "gemini" | "ollama"; apiKey?: string; baseUrl?: string; model?: string; brief: string; existingNodeTitles: string[] }`, Response `{ cards: { title: string; type: "sticky" | "markdown" | "checklist"; body: string }[]; rules: CallCueRule[] }`.
  - `buildPostCallActionCards(transcripts: TranscriptChunk[], firedRules: CallCueRule[], originX: number, originY: number, baseZ: number): CanvasNode[]`.

- [ ] **Step 1: Write failing tests in `tests/unit/ai-cue-deck.test.ts`**

Assertions:
- `ai_cue_builder_blocks_metadata_ssrf_and_validates_cue_json`:
  - `POST` with `baseUrl: "http://169.254.169.254/latest/meta-data"` returns HTTP `400` (`"Blocked baseUrl host"`).
  - `POST` with `baseUrl: "file:///etc/passwd"` returns HTTP `400`.
  - Mocked LLM response wrapped in ```` ```json ... ``` ```` with one invalid rule (empty `targetNodeId`) and one valid rule returns HTTP `200` containing only the sanitized valid rule.
  - Cloud provider request missing `apiKey` returns HTTP `400` without making outbound fetch.
- `buildPostCallActionCards` extracts transcript lines containing action cues (`"action item"`, `"follow up"`, `"we'll send"`, `"next step"`) into a `checklist` card plus a `markdown` call summary card with elapsed timestamps.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/ai-cue-deck.test.ts`
Expected: FAIL — route and helper not found.

- [ ] **Step 3: Implement `/api/ai/cue-deck/route.ts`, `action-cards.ts`, and `CueRuleEditorModal.tsx`**

Proxy rules:
- Reject `169.254.*`, `0.0.0.0`, `metadata.google.internal`, and non-`http:`/`https:` URLs. Allow `localhost`/`127.0.0.1` strictly when `provider === "ollama"`.
- Enforce 30 s `AbortSignal.timeout(30_000)` and max `brief.length <= 16_000`.
- Never log or persist `apiKey` server-side; pass straight through to the provider call.
- `CueRuleEditorModal` includes 4 tabs: **Rules** (manual CRUD, phrases, synonyms, timer seconds, cooldown, priority, `team`/`private` toggle), **AI Deck Builder** (BYOK/Ollama form, previews generated cards + rules before inserting), **Dry-Run Simulator** (type mock spoken phrase + scrub call clock slider `0..3600 s` to preview cue trigger + animation live), and **Post-Call** ("Spawn Action Cards" button).

- [ ] **Step 4: Run tests & typecheck**

Run: `pnpm test tests/unit/ai-cue-deck.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/ai/cue-deck/route.ts apps/web/src/meeting/action-cards.ts apps/web/src/components/meeting/CueRuleEditorModal.tsx tests/unit/ai-cue-deck.test.ts
git commit -m "feat(meeting): add AI Cue Deck Builder proxy, manual editor, dry-run simulator, and action cards"
```

---

### Task 8: Audit Fix — Remove Fake `WorkflowRunnerApp` & Wire Real Rust Expression Evaluator

**Files:**
- Modify: `apps/web/src/nodes/MiniAppNode.tsx` (pre-Part-A baseline: lines 1–340)
- Modify: `apps/web/src/components/Toolbar.tsx` (update Mini-App label from `"Workflow & Mini-App"` to `"Mini-App"`)
- Modify: `packages/sync/src/schema.ts` (pre-Part-A baseline: line 20 — deprecate `"workflow"` gracefully or map legacy nodes to `"calculator"` / `"counter"` notice without crashing)
- Test: `tests/unit/miniapp-node.test.tsx`

**Interfaces:**
- Consumes: `SpatialWorkerClient.evaluateExpression(expr: string): Promise<ExprEvalResult>` (from Part A).
- Produces: Clean `MiniAppNode` with 4 real tools (`calculator`, `timer`, `converter`, `counter`) and zero `setTimeout` workflow simulation.

- [ ] **Step 1: Write failing tests in `tests/unit/miniapp-node.test.tsx`**

Assertions:
- Rendering `MiniAppNode` with `appKind: "workflow"` does **not** render a `"Run Flow"` button or trigger `setTimeout`; instead it displays an honest read-only checklist/migration notice (`"Legacy workflow steps preserved — connect cards with Data-Flow arrows or convert to a Cross-List."`) with a 1-click `"Convert to Cross-List"` action.
- `CalculatorApp` invokes the injected `onEvaluateExpression` (backed by Rust WASM `SpatialWorkerClient.evaluateExpression`) and displays `"Error"` on invalid syntax.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/miniapp-node.test.tsx`
Expected: FAIL — `"Run Flow"` fake runner still exists.

- [ ] **Step 3: Edit `MiniAppNode.tsx` and `Toolbar.tsx`**

Delete `WorkflowRunnerApp` (pre-Part-A baseline: `MiniAppNode.tsx:194-340`), remove `"workflow"` from `APP_TABS`, and route `CalculatorApp` evaluation through `spatialClient.evaluateExpression(expr)` (Part A Task 8 already deleted `rust-parity.ts` and repointed `BoardInsightsModal.tsx` and `QuestHudModal.tsx` imports to `engine-types.ts` / `spatial-client.ts`).

- [ ] **Step 4: Run tests & grep check**

Run:
```bash
pnpm test tests/unit/miniapp-node.test.tsx
rg "rust-parity|fallback-engine|WorkflowRunnerApp" apps/web/src/nodes/MiniAppNode.tsx apps/web/src/components/QuestHudModal.tsx apps/web/src/components/BoardInsightsModal.tsx
```
Expected: Tests PASS; `rg` returns zero matches.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/nodes/MiniAppNode.tsx apps/web/src/components/Toolbar.tsx packages/sync/src/schema.ts tests/unit/miniapp-node.test.tsx
git commit -m "fix(miniapp): remove fake WorkflowRunnerApp and wire Rust evaluateExpression RPC"
```

---

### Task 9: Audit Fix — Real GFM Markdown Renderer (`marked` + `DOMPurify`)

**Files:**
- Modify: `apps/web/package.json` (add `marked` and `dompurify` + `@types/dompurify` pinned exact versions)
- Modify: `apps/web/src/nodes/MarkdownNode.tsx`
- Test: `tests/unit/markdown-node.test.tsx`

**Interfaces:**
- Consumes: `MarkdownNodeData` (`@velocanvas/sync`).
- Produces: Safe CommonMark/GFM rendering (bold, italic, inline code, fenced code blocks, tables, blockquotes, safe links, interactive task checkboxes synced back to `node.markdown`).

- [ ] **Step 1: Write failing tests in `tests/unit/markdown-node.test.tsx`**

Assertions:
- `markdown_node_strips_xss_and_unsafe_links_while_preserving_gfm_checkboxes`:
  - Input with `<img src=x onerror=alert(1)>`, `<script>alert(1)</script>`, `[click](javascript:alert(1))`, and `[data](data:text/html,<script>)` produces zero `<script>`, zero `onerror` attributes, and zero `javascript:`/`data:` `href` values.
  - Input with `**bold**`, `*italic*`, `` `code` ``, a GFM table (`| A | B |`), fenced code block, and `[docs](https://example.com)` renders proper `<strong>`, `<em>`, `<code>`, `<table>`, `<pre>`, and `<a href="https://example.com" rel="noopener noreferrer nofollow" target="_blank">`.
  - Clicking the 2nd GFM task checkbox (`- [ ] Item two`) calls `onPatch` flipping only that line to `- [x] Item two`.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/markdown-node.test.tsx`
Expected: FAIL — toy line renderer renders raw `**bold**` and no `<table>`.

- [ ] **Step 3: Install `marked` + `dompurify` and update `MarkdownNode.tsx`**

Configure `marked` with `gfm: true, breaks: true`. Configure `DOMPurify.sanitize` with explicit `ALLOWED_URI_REGEXP` allowing only `http:`, `https:`, `mailto:`, and `#` anchors; hook `afterSanitizeAttributes` to force `target="_blank"` and `rel="noopener noreferrer nofollow"` on links and add `data-task-index` attributes to enabled interactive `<input type="checkbox">` elements (delegated click handler toggles the Nth task-list line in `node.markdown` safely without replacing inside fenced code blocks).

- [ ] **Step 4: Run tests & typecheck**

Run: `pnpm test tests/unit/markdown-node.test.tsx && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/nodes/MarkdownNode.tsx tests/unit/markdown-node.test.tsx
git commit -m "fix(markdown): replace toy renderer with GFM marked + DOMPurify sanitization"
```

---

### Task 10: Audit Fix — Exact Binary Yjs Time-Travel Checkpoints in IndexedDB

**Files:**
- Create: `packages/sync/src/checkpoint-store.ts`
- Modify: `packages/sync/src/index.ts`
- Modify: `apps/web/src/components/TimeTravelModal.tsx`
- Modify: `apps/web/src/canvas/CanvasViewport.tsx` (pre-Part-A baseline: lines 206, 1206–1256; Part A Task 10 decomposes this file)
- Test: `tests/unit/time-travel-checkpoints.test.ts`

**Interfaces:**
- Consumes: `VeloCanvasDoc` (including Part A's `replaceFromYjsSnapshot(snapshot: Uint8Array, origin?: string): void`), `idb`.
- Produces:
  - `CheckpointMeta`: `{ id: string; roomId: string; label: string; createdAt: number; nodeCount: number; edgeCount: number; strokeCount: number; byteLength: number }`
  - `IndexedDBCheckpointStore`: `list(roomId: string): Promise<CheckpointMeta[]>`, `save(roomId: string, label: string, update: Uint8Array, counts: { nodes: number; edges: number; strokes: number }): Promise<CheckpointMeta>`, `loadBinary(id: string): Promise<Uint8Array | null>`, `remove(id: string): Promise<void>` (caps at 25 checkpoints per room, oldest evicted).

- [ ] **Step 1: Write failing tests in `tests/unit/time-travel-checkpoints.test.ts`**

Assertions:
- `restore_checkpoint_deletes_newer_entities_atomically_and_handles_corrupt_snapshot`:
  - Save snapshot A with 2 nodes, 1 edge, 1 stroke using `IndexedDBCheckpointStore.save(...)`.
  - Add node C, edge E2, stroke S2; modify node A title.
  - Load snapshot A binary and call `doc.replaceFromYjsSnapshot(snapshotA, "restore")` → `nodes` has exact 2 IDs (C deleted, A title restored), `edges` has exact 1 ID (E2 deleted), `strokes` has exact 1 ID (S2 deleted).
  - Calling `doc.undo()` reverses the restore (node C returns).
  - Calling `doc.replaceFromYjsSnapshot(new Uint8Array([0xff, 0x00, 0x99]), "restore")` throws a typed error and leaves current doc completely unchanged.
- `IndexedDBCheckpointStore` never writes to `window.localStorage` and enforces 25-checkpoint eviction per room.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/time-travel-checkpoints.test.ts`
Expected: FAIL — `checkpoint-store.ts` not found.

- [ ] **Step 3: Implement `checkpoint-store.ts` and update `TimeTravelModal.tsx` + `CanvasViewport.tsx`**

Remove all `adhdboard_checkpoints_` `localStorage` calls (pre-Part-A baseline: `CanvasViewport.tsx:206,1219,1248`). Wire checkpoint restore through Part A's `doc.replaceFromYjsSnapshot(bytes, "restore")`. Display `byteLength` (formatted KB/MB) and `strokeCount` in `TimeTravelModal.tsx`. Surface read-only error toast cleanly when attempting restore in read-only mode.

- [ ] **Step 4: Run tests & sync build**

Run: `pnpm --filter @velocanvas/sync build && pnpm test tests/unit/time-travel-checkpoints.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/checkpoint-store.ts packages/sync/src/index.ts apps/web/src/components/TimeTravelModal.tsx apps/web/src/canvas/CanvasViewport.tsx tests/unit/time-travel-checkpoints.test.ts
git commit -m "fix(time-travel): store binary Yjs checkpoints in IndexedDB with exact atomic restore"
```

---

### Task 11: Audit Fix — Debounced (150 ms) Automatic Rust `propagate_data_flow` with Cycle Guard

**Files:**
- Create: `apps/web/src/hooks/useAutoDataFlow.ts`
- Modify: `apps/web/src/canvas/CanvasViewport.tsx` (pre-Part-A baseline: lines 1258–1302; delegate manual trigger & mount `useAutoDataFlow`)
- Test: `tests/unit/auto-data-flow.test.ts`

**Interfaces:**
- Consumes: `VeloCanvasDoc.subscribeDelta`, `SpatialWorkerClient.topologicalSortBoard`, `SpatialWorkerClient.propagateDataFlow`.
- Produces: `useAutoDataFlow(doc: VeloCanvasDoc | null, worker: SpatialWorkerClient | null, enabled: boolean, onCycleDetected?: (cycleNodeIds: string[]) => void): { runNow: () => Promise<number>; cycleNodeIds: string[] }`.

- [ ] **Step 1: Write failing tests in `tests/unit/auto-data-flow.test.ts`**

Assertions:
- `auto_dataflow_ignores_dataflow_origin_and_guards_cycles`:
  - Editing 3 checklist items rapidly within 100 ms invokes `propagateDataFlow` **once** after 150 ms debounce.
  - Updates written back use origin `"dataflow"`; subsequent delta events with `origin === "dataflow"` do **not** schedule another run.
  - When `topologicalSortBoard` returns `{ has_cycle: true, cycle_node_ids: ["a", "b"] }`, `propagateDataFlow` skips cycle nodes, invokes `onCycleDetected(["a", "b"])` once, and does not loop.
  - Disabled when `readOnly === true` (`enabled = false`).

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/auto-data-flow.test.ts`
Expected: FAIL — `useAutoDataFlow` not found.

- [ ] **Step 3: Implement `useAutoDataFlow.ts` and wire into `CanvasViewport.tsx`**

Only trigger debounce on deltas whose origin is neither `"dataflow"` nor `"remote-readonly"` and where at least one changed node is a `checklist`, `miniapp` (`counter`/`calculator`), or an edge changed. Compare computed value against current node state before patching so unchanged outputs produce zero CRDT writes.

- [ ] **Step 4: Run tests & typecheck**

Run: `pnpm test tests/unit/auto-data-flow.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/hooks/useAutoDataFlow.ts apps/web/src/canvas/CanvasViewport.tsx tests/unit/auto-data-flow.test.ts
git commit -m "feat(dataflow): add 150ms debounced automatic Rust propagate_data_flow with cycle guard"
```

---

### Task 12: Audit Fix — PWA `manifest.json` Icons & Versioned/Bounded `sw.js`

**Files:**
- Create: `apps/web/public/icons/icon-192.png`
- Create: `apps/web/public/icons/icon-512.png`
- Modify: `apps/web/public/manifest.json`
- Modify: `apps/web/public/sw.js`
- Test: `tests/unit/pwa-assets.test.ts`

**Interfaces:**
- Consumes: `apps/web/src/components/SwRegistrar.tsx` (no API change required).
- Produces: Valid installable PWA manifest with VeloCanvas icons (`192x192`, `512x512`) and bounded privacy-safe service worker (`CACHE_NAME = "velocanvas-v2-static"`, `MAX_STATIC_ENTRIES = 80`).

- [ ] **Step 1: Write failing test in `tests/unit/pwa-assets.test.ts`**

Assertions:
- `manifest.json` `name` and `short_name` equal `"VeloCanvas"`, and `icons` contains entries for `192x192` and `512x512` (`image/png`) pointing to existing files whose PNG IHDR headers match exact width/height `192` and `512`.
- `sw.js` exports/uses `CACHE_NAME = "velocanvas-v2-static"`, never contains `"adhdboard"`, strips query parameters from cache keys (`url.origin + url.pathname`), bypasses `/api/` and `/ws` and requests containing query params `token`, `share`, `ticket`, `pass`, `code`, and trims cache size to `MAX_STATIC_ENTRIES = 80`.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `pnpm test tests/unit/pwa-assets.test.ts`
Expected: FAIL — missing icons, legacy `adhdboard` cache name, unstripped query params.

- [ ] **Step 3: Generate crisp PNG icons (`192x192`, `512x512`), update `manifest.json`, and rewrite `sw.js`**

Generate clean minimal geometric VeloCanvas brand PNG icons (sky `#38bdf8` + violet `#8b5cf6` on `#0b0f19`) via a small Node/Python script during the task (do not commit the script). Update `manifest.json` `icons` (both `any` and `maskable` purpose). Update `sw.js` with cache eviction helper deleting oldest keys when `keys.length > MAX_STATIC_ENTRIES` and bypassing sensitive/API routes.

- [ ] **Step 4: Run test**

Run: `pnpm test tests/unit/pwa-assets.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/public/manifest.json apps/web/public/sw.js apps/web/public/icons/icon-192.png apps/web/public/icons/icon-512.png tests/unit/pwa-assets.test.ts
git commit -m "fix(pwa): add 192/512 VeloCanvas icons and versioned bounded query-safe service worker"
```

---

### Task 13: WCAG 2.1 AA Baseline (Focus Traps, Keyboard Navigation, ARIA Landmarks & Reduced Motion)

**Files:**
- Create: `apps/web/src/hooks/useFocusTrap.ts`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/components/TopBar.tsx`
- Modify: `apps/web/src/components/Toolbar.tsx`
- Modify: `apps/web/src/components/CommentsDrawer.tsx`
- Modify: `apps/web/src/components/TimeTravelModal.tsx`
- Modify: `apps/web/src/components/QuestHudModal.tsx`
- Modify: `apps/web/src/components/TaskDetailModal.tsx`
- Modify: `apps/web/src/components/BoardInsightsModal.tsx`
- Modify: `apps/web/src/components/CommandPalette.tsx`
- Modify: `apps/web/src/components/meeting/CueStage.tsx`
- Modify: `apps/web/src/components/meeting/CueRuleEditorModal.tsx`
- Modify: `apps/web/src/nodes/NodeFrame.tsx`
- Test: `tests/e2e/accessibility-wcag.spec.ts`

**Interfaces:**
- Consumes: All modal/drawer/bar components created or updated in Tasks 3–10.
- Produces: `useFocusTrap(active: boolean, containerRef: RefObject<HTMLElement | null>, onClose: () => void): void` (moves focus to first focusable element on open, wraps `Tab`/`Shift+Tab`, calls `onClose` on `Escape`, restores focus to prior active element on close).

- [ ] **Step 1: Write failing Playwright E2E test in `tests/e2e/accessibility-wcag.spec.ts`**

Assertions:
- Landmarks present on `/room/test-a11y`: `header[role="banner"]` (or `<header>` with `aria-label="Workspace Controls"`), `nav[aria-label="Canvas Tools"]`, `main[aria-label="Workspace Canvas"]`.
- All icon-only buttons in `TopBar` and `Toolbar` expose non-empty accessible names (`aria-label` or visible text); active tool button has `aria-pressed="true"`.
- Opening `CommandPalette`, `TimeTravelModal`, and `CueRuleEditorModal` traps `Tab` focus inside `[role="dialog"][aria-modal="true"]`; pressing `Escape` closes the dialog and restores focus to the opener button.
- With `page.emulateMedia({ reducedMotion: "reduce" })`, animated cue/popover classes compute `animationDuration === "0s"` (or `"0.001s"` / `"none"`).

- [ ] **Step 2: Run Playwright test to verify failure**

Run: `pnpm test:e2e tests/e2e/accessibility-wcag.spec.ts`
Expected: FAIL — missing dialog roles, focus traps, `aria-pressed`, and reduced-motion rules.

- [ ] **Step 3: Implement `useFocusTrap.ts`, ARIA landmarks/labels, and `prefers-reduced-motion` / `html.low-power` CSS**

In `apps/web/src/app/globals.css`:
- Add `:focus-visible { outline: 2px solid #38bdf8; outline-offset: 2px; }` for keyboard clarity.
- Add `@media (prefers-reduced-motion: reduce)` and `html.low-power` rules disabling `animation-duration` / `transition-duration` and stripping `backdrop-filter: none` under `html.low-power` (aligned with Part A's `useModeStore` class toggle).
- Wrap `CueStage` announcements in an `aria-live="polite"` visually-hidden region (`sr-only`).
- Attach `useFocusTrap`, `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` to every modal (`CommandPalette`, `TimeTravelModal`, `QuestHudModal`, `TaskDetailModal`, `BoardInsightsModal`, `CueRuleEditorModal`). Add `role="region"` + `aria-label` to `NodeFrame.tsx` cards and `aria-label="Comments drawer"` to `CommentsDrawer.tsx`.

- [ ] **Step 4: Run full verification suite**

Run:
```bash
pnpm --filter @velocanvas/web typecheck
pnpm test
pnpm test:rust
pnpm test:e2e tests/e2e/accessibility-wcag.spec.ts
```
Expected: All typechecks, unit tests, Rust tests, and WCAG E2E tests PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/hooks/useFocusTrap.ts apps/web/src/app/globals.css apps/web/src/components/ apps/web/src/nodes/NodeFrame.tsx tests/e2e/accessibility-wcag.spec.ts
git commit -m "feat(a11y): implement WCAG 2.1 AA focus traps, ARIA landmarks, and reduced-motion support"
```

---

## Self-Review Summary

1. **Spec coverage:** Covers §6.2 (`cueRules` Y.Array + private battlecards), §6.3 (`cue_engine.rs`, `gamify.rs` WASM wiring, `lowPower` CSS), §6.4 (4 workspace modes + 5 company-type tabs + zero fake E2EE badges), §6.5 (CallTransport P2P WebRTC, TranscriptSource mic/STT/simulator, Animated Cue Stage, 1–9/`←/→`/swipe/`Cmd+K`, Pin/Snooze/`"⚡ Up Next"`, Private Pop-Out Cue HUD, manual editor, AI Cue Deck Builder proxy, Dry-Run Simulator, post-call action cards), and all remaining audit fixes (GFM Markdown + DOMPurify, IndexedDB binary Yjs Time-Travel checkpoints, 150 ms debounced auto Data-Flow, fake `WorkflowRunnerApp` removal, PWA 192/512 icons + bounded `sw.js`, WCAG 2.1 AA baseline).
2. **Step scan:** Every step specifies exact file paths, signatures, test names, assertions, commands, and expected outputs; zero `TBD`s, zero vague "handle edge cases" lines, and no bloated full-file code transcripts.
3. **Type consistency:** `CallCueRule`, `CueRuleStoreAdapter`, `CallTransport`, `TranscriptSource`, `IntegrationCardAdapter`, `CompanySegment`, `WorkspaceMode`, `useModeStore`, `useMeetingStore`, `CanvasEngineController`, `VeloCanvasDoc.replaceFromYjsSnapshot`, and `SpatialWorkerClient` cue RPCs match across Tasks 1–13 and align with Part A (`plan-core`) and Milestones 2–3 (`plan-enterprise`).
4. **Review Focus:** All 5 uncovered failure modes (STT chunk revisions/word boundaries, private battlecard leakage + blocked pop-out, Time-Travel atomic restore + corrupt blob, auto Data-Flow feedback loop + cycles, AI proxy SSRF/JSON + Markdown XSS) are explicitly listed and pinned to named tests in Tasks 1, 2, 6, 7, 9, 10, and 11.
5. **Proportion:** Concise architectural decisions, contracts, and test assertions (~777 lines across 13 independently testable TDD tasks covering Rust, sync, UI, API proxy, PWA, and WCAG vs. 178-line spec), suitable for direct execution without over-prescribing implementation bodies.
