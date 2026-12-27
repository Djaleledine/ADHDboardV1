# VeloCanvas Milestone 1 Part A — Core Security, Nested CRDT v2, Hardened Sync & Rust-First Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remediate every critical/high security vulnerability, upgrade `VeloCanvasDoc` to nested Yjs CRDT v2 with incremental deltas, harden `apps/sync-server` and its blob store, delete the 1,637 LOC TypeScript fallbacks in favor of mandatory compiled Rust/WASM (`crates/canvas-core`), replace the infinite React render loops with a React-free `CanvasEngineController` + Low-Power Mode + modular Zustand stores, and replace theater CI with real Rust/WASM/Vitest/Playwright/Benchmark checks.

**Architecture:** Compiled Rust/WASM (`crates/canvas-core`) runs inside a dedicated Web Worker (`spatial.worker.ts`) as the single source of truth for R-Tree indexing, incremental spatial diffs, stride-8 transferable render buffers, camera/Follow-Me math, routing, layout, search, analytics, data-flow, and opt-in gamification. `packages/sync` defines nested v2 CRDT structures, incremental `BoardDelta` events, client-side v1→v2 IndexedDB migration, serialized compaction, and shared `AuthSession`/`StorageAdapter` contracts consumed by Milestones 2–3. `apps/sync-server` enforces signed short-lived WebSocket tickets, `ALLOWED_ORIGINS`, server-side role checks, streaming magic-byte blob validation, atomic SHA-256 disk persistence, room loading deduplication, heartbeats, and idle eviction.

**Tech Stack:** Rust (`rstar 0.12`, `serde`, `wasm-bindgen 0.2`, `wasm-pack`), TypeScript 5.7, Next.js (`>=15.2.3`, patched past CVE-2025-29927), React 19, Zustand 5, Yjs `13.6.20`, `ws 8.18`, `idb 8.0`, Tailwind CSS 3.4, ESLint 9, Vitest 2.1, Playwright 1.49.

**Spec:** [docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md](file:///home/antigravity/Djaleledine/ADHDboardV1/docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md)

## Global Constraints

- **Product brand:** **VeloCanvas** (unifies `@velocanvas/*` packages, headers, docs, starter board, logs, and UI; retains Focus / ADHD Mode as a workspace mode toggle).
- **License & Open-Core boundary:** MIT `LICENSE` at repo root; `apps/web`, `apps/sync-server`, `packages/sync`, and `crates/canvas-core` must compile, pass tests, and run cleanly without `ee/` present.
- **Self-hosted / air-gapped runtime:** Zero runtime CDN calls (WASM, `pdf.worker.min.mjs`, fonts, and icons self-hosted under `apps/web/public/`).
- **Security floors:** `next >= 15.2.3` (patched past CVE-2025-29927); zero `new Function` / `eval` in `CodeCellNode.tsx`; zero `?pass=` query param or `?mode=view` passcode bypass; no E2EE badge anywhere in UI; `MAX_PAYLOAD = 2 * 1024 * 1024` bytes (2 MiB); blob allowlist strictly `application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`, `video/webm`, `audio/webm`.
- **Performance budgets:** Mandatory `wasm-pack build crates/canvas-core --target web --release --out-dir ../../apps/web/public/wasm`; steady 60 FPS (or 30 FPS in Low-Power mode) on 4 GB RAM Chromebooks; `< 150 MB` JS+WASM heap; `< 1%` idle CPU (`0` idle `rAF` calls); Low-Power caps DPR at `1.0` and `MAX_MOUNTED_DOM_NODES` at `40` (vs. `120` default).
- **Non-goal / deferral:** True cryptographic E2EE is deferred; no legacy server DB migration (only client-side v1→v2 IndexedDB reader).

## Review Focus

1. **WASM linear memory detachment on transferable `postMessage`:** Calling `postMessage(..., [view.buffer])` directly on a view of WASM memory detaches the entire WASM heap and breaks every subsequent worker call; `spatial.worker.ts` must copy the `Vec<f32>` output into an owned `Float32Array` before transferring `[owned.buffer]`. *(Pinned in Task 8: `tests/unit/spatial-worker-client.test.ts`.)*
2. **Stale/replayed WS ticket & mid-stream blob disconnect cleanup:** Reconnecting with an expired or reused single-use ticket must return `403` and trigger `onAuthError` instead of infinite tight reconnect loops; an aborted, oversize, or hash-mismatched streaming blob `PUT` must unlink its `.tmp.<uuid>` file so attackers cannot exhaust disk. *(Pinned in Task 4: `tests/unit/sync-server-hardening.test.ts` & Task 5: `tests/unit/blob-store-security.test.ts`.)*
3. **Concurrent CRDT v1→v2 IndexedDB migration + rapid burst compaction:** Firing rapid local edits while `IndexedDBPersistence.compact()` runs must not lose updates written mid-compaction, and migrating a flat v1 board must convert plain string/array fields into nested `Y.Text`/`Y.Array<Y.Map>` without dropping any of the 9 node types. *(Pinned in Task 6: `tests/unit/crdt-v2-delta.test.ts`.)*
4. **Camera math edge cases (`zoom <= 0`, `peer.cursor === null`, tab resume `dt_s > 0.1`):** Returning from a backgrounded tab delivers a huge `dt_s` that would explode spring velocity to `NaN`/`Infinity`; `followPeerCamera` with `peer.cursor === null` or invalid zoom must clamp zoom to `[0.05, 4.0]` and never emit non-finite coordinates. *(Pinned in Task 7: `crates/canvas-core/tests/spatial_tests.rs` & Task 10: `tests/unit/engine-controller.test.ts`.)*
5. **`CodeCellNode` infinite loop timeout & spoofed `postMessage`:** A snippet executing `while (true) {}` or an unrelated frame posting a fake result message must neither hang the main thread nor overwrite `lastOutput`; the sandboxed iframe must be terminated at `1000 ms` and messages ignored unless `event.source === iframe.contentWindow && event.origin === "null"`. *(Pinned in Task 2: `tests/unit/code-cell-sandbox.test.ts`.)*

---

## File Structure Map

| Action | File | Responsibility |
| :--- | :--- | :--- |
| Create | `LICENSE` | Root MIT license for open-core client, engine, CRDT, and community sync server |
| Create | `scripts/copy-pdf-worker.mjs` | Copies `pdfjs-dist/build/pdf.worker.min.mjs` to `apps/web/public/pdfjs/pdf.worker.min.mjs` |
| Create | `apps/web/eslint.config.mjs` | Flat ESLint 9 config using `eslint-config-next` for real CI linting |
| Create | `packages/sync/src/interfaces.ts` | Shared `BoardRole`, `AuthSession`, `WsTicketPayload`, `StorageAdapter`, `parseTicketClaimsUnsafe` |
| Create | `apps/sync-server/src/auth.ts` | HMAC-SHA256 WS ticket signing/verification, bounded `TicketReplayCache`, `isOriginAllowed`, `timingSafeEqualStr` |
| Create | `crates/canvas-core/src/camera.rs` | Pure-Rust affine transforms, zoom clamping, fit camera, spring fly-to, fixed Follow-Me math |
| Create | `apps/web/src/workers/engine-types.ts` | Type-only RPC & geometry types replacing imports from deleted `fallback-engine.ts` / `rust-parity.ts` |
| Create | `apps/web/src/stores/useCameraStore.ts` | Zustand store for camera state, viewport dimensions, and `followingPeerId` |
| Create | `apps/web/src/stores/useSelectionStore.ts` | Zustand store for `selectedIds`, `selectedEdgeId`, and `activeTool` |
| Create | `apps/web/src/stores/useModeStore.ts` | Zustand store for `mode`, `companySegment`, `lowPower` auto-detect/toggle, `focusTargetNodeId`, `xpHudEnabled`, `theme`, `soundEnabled` |
| Create | `apps/web/src/canvas/engine-controller.ts` | Imperative React-free `rAF` + `ResizeObserver` controller owning `<canvas>` draws, Focus dimming predicate, and Low-Power frame throttling |
| Modify | `package.json`, `apps/web/package.json`, `apps/web/next.config.ts` | Upgrade `next`, add `zustand` & `eslint`, mandatory `build:wasm`, security headers (CSP/HSTS/XFO/nosniff) |
| Modify | `apps/web/src/nodes/PdfNode.tsx` | Point `workerSrc` to `/pdfjs/pdf.worker.min.mjs` (remove `cdnjs.cloudflare.com`) |
| Modify | `apps/web/src/nodes/CodeCellNode.tsx` | Replace `new Function` with static snippet default + gated `<iframe sandbox="allow-scripts">` runner |
| Modify | `packages/sync/src/schema.ts`, `crdt-doc.ts`, `idb-store.ts`, `ws-provider.ts`, `blob-store.ts`, `index.ts` | Nested CRDT v2, `BoardDelta`, v1→v2 reader, serialized compaction, ticketed WS without full-doc upload, blob auth header |
| Modify | `apps/sync-server/src/index.ts`, `room-manager.ts`, `persistence.ts`, `blob-store.ts` | `POST /tickets`, `ALLOWED_ORIGINS`, `maxPayload: 2 MiB`, `loadingRooms`, 60s eviction, 25s ping/pong, close `1008`, SHA-256 disk keys + `.tmp.<uuid>`, streaming magic-byte blob store |
| Modify | `crates/canvas-core/src/lib.rs`, `render_buf.rs`, `rtree.rs`, `tests/spatial_tests.rs` | Export `camera.rs` RPCs; upgrade `build_render_buffer` to stride-8 `[x,y,w,h,z,lod,type_id,color_packed]` |
| Modify | `apps/web/src/workers/spatial.worker.ts`, `spatial-client.ts` | Mandatory WASM init, transferable owned `Float32Array`, `worker.onerror` reject + auto-restart, zero fallback imports |
| Modify | `apps/web/src/canvas/CanvasViewport.tsx`, `renderer.ts`, `organize.ts`, `apps/web/src/nodes/NodeOverlayLayer.tsx`, `apps/web/src/hooks/useWorkspace.ts`, `apps/web/src/app/globals.css` | Kill infinite/60 FPS React loops, wire `CanvasEngineController` + Zustand stores + `applySpatialDiff` + `readOnly` + `html.low-power` |
| Modify | `apps/web/src/components/{CommandPalette,BoardInsightsModal,QuestHudModal,MobileWorkspace,TopBar,ErrorBoundary}.tsx`, `apps/web/src/nodes/MiniAppNode.tsx`, `apps/web/src/app/{layout,page}.tsx`, `apps/web/src/app/room/[roomId]/RoomClientLoader.tsx`, `apps/web/src/export/exporter.ts`, `apps/web/src/canvas/sfx.ts`, `tests/unit/spatial-engine.test.ts`, docs & `render.yaml` | Repoint type imports to `engine-types.ts`, route sync parity calls through `SpatialWorkerClient`, repoint spatial unit test to compiled WASM, unify **VeloCanvas** branding |
| Modify | `.github/workflows/ci.yml`, `tests/benchmarks/spatial-10k.bench.ts`, `tests/e2e/multiplayer-sync.spec.ts`, `tests/unit/exporter.test.ts` | Real CI pipeline, real Rust/WASM 10k-node + drag benchmarks, E2E checks for WASM/zero-CDN/security |
| Delete | `apps/web/src/workers/fallback-engine.ts` | 846 LOC duplicated TS spatial fallback |
| Delete | `apps/web/src/canvas/rust-parity.ts` | 791 LOC duplicated TS parity fallback |
| Delete | `scripts/verify-core.mjs` | String-matching theater verification script |

---

## Exported Cross-Plan Interfaces (`Produces`)

Exact contracts relied upon by Milestone 1 Part B (`plan-features`) and Milestones 2–3 (`plan-enterprise`):

- **`packages/sync/src/interfaces.ts`** (re-exported from `@velocanvas/sync`):
  - `type BoardRole = "owner" | "admin" | "editor" | "commenter" | "viewer"`
  - `interface AuthSession { userId: string; email: string; name: string; orgId: string | null; role: BoardRole; token: string; expiresAt: number; mode: "local" | "ticket" | "saas" }`
  - `interface WsTicketPayload { jti: string; sub: string; roomId: string; role: BoardRole; iat: number; exp: number }`
  - `interface StorageAdapter { loadRoom(roomId: string): Promise<Uint8Array | null>; saveRoom(roomId: string, state: Uint8Array): Promise<void>; appendUpdate?(roomId: string, update: Uint8Array): Promise<void>; saveCheckpoint(roomId: string, state: Uint8Array, label?: string): Promise<{ id: string; createdAt: number } | void>; listCheckpoints?(roomId: string): Promise<{ id: string; label: string; createdAt: number; size: number }[]>; loadCheckpoint?(roomId: string, checkpointId: string): Promise<Uint8Array | null>; healthCheck?(): Promise<boolean>; }`
  - `function parseTicketClaimsUnsafe(token: string): WsTicketPayload | null`
- **`packages/sync/src/crdt-doc.ts`**:
  - `CRDT_SCHEMA_VERSION = 2`
  - `interface BoardDelta { upsertedIds: string[]; removedIds: string[]; geometryChangedIds: string[]; edgesChanged: boolean; strokesChanged: boolean; cueRulesChanged: boolean; origin: unknown }`
  - `type DeltaListener = (delta: BoardDelta) => void`
  - `VeloCanvasDoc`: `nodesMap: Y.Map<Y.Map<unknown>>`, `edgesMap: Y.Map<CanvasEdge>`, `strokesMap: Y.Map<CanvasStroke>`, `cueRulesArray: Y.Array<Y.Map<unknown>>`, `subscribeDelta(listener: DeltaListener): () => void`, `subscribe(listener: ChangeListener): () => void`, `getNode(id: string): CanvasNode | undefined`, `getSnapshot(): BoardSnapshot`, `mutateNodeText(nodeId: string, field: "title" | "text" | "markdown" | "code", nextValue: string, origin?: string): void`, `upsertNode(node: CanvasNode, origin?: string): void`, `upsertNodesBatch(nodes: CanvasNode[], origin?: string): void`, `patchNode(id: string, patch: Partial<CanvasNode>, origin?: string): void`, `deleteNodes(ids: string[], origin?: string): void`, `replaceFromYjsSnapshot(snapshot: Uint8Array, origin?: string): void` (decodes before transacting so corrupt bytes throw cleanly; `"restore"` is tracked by `undoManager`)
  - `function isV1FlatDoc(doc: Y.Doc): boolean`, `function migrateV1DocToV2(v1Doc: Y.Doc): Y.Doc`
- **`apps/web/src/workers/spatial-client.ts`** (re-exports `export * from "./engine-types";`):
  - `SpatialWorkerClient` (`backend: "rust-wasm"` only; `onRestart?: () => void`): `init(): Promise<"rust-wasm">`, `bulkLoad(rects: SpatialRect[]): Promise<void>`, `applySpatialDiff(batch: SpatialDiffBatch): Promise<SpatialDiffSummary>`, `buildRenderBuffer(minX, minY, maxX, maxY, zoom): Promise<Float32Array>` (stride 8, transferred zero-copy), `followPeerCamera(peerX, peerY, viewportW, viewportH, zoom): Promise<CameraState>`, `springStepCamera(curr, target, vel, dtS, stiffness?, damping?): Promise<CameraSpringResult>`, `computeFitCamera(bounds, viewportW, viewportH, paddingPx?): Promise<CameraState>`, `zoomAtPoint(cam, screenPt, factor): Promise<CameraState>`, `solvePinchZoom(...)`, `computeGamificationState(input: GamificationInput): Promise<GamificationState>`, plus existing `viewportCull`, `hitTest`, `worldBounds`, `routeConnector`, `routeEdgesBatch`, `autoOrganizeDag`, `processInk`, `indexDocument`, `removeDocument`, `search`, `recognizeShape`, `analyzeBoard`, `resolveOverlaps`, `evaluateExpression`, `topologicalSortBoard`, `propagateDataFlow`.
- **`apps/web/src/stores/useModeStore.ts`**:
  - `type WorkspaceMode = "corporate" | "focus" | "meeting"`
  - `type CompanySegment = "sales" | "engineering" | "product_ops" | "agencies" | "regulated_enterprise"`
  - `useModeStore`: state `{ mode, companySegment, lowPower, autoDetectedLowPower, lowPowerDismissed, focusTargetNodeId, xpHudEnabled, theme, soundEnabled }` + actions `{ setMode, cycleMode, setCompanySegment, setLowPower, dismissLowPowerBanner, reportRollingFrameTime, setFocusTargetNodeId, setXpHudEnabled, setTheme, setSoundEnabled, getDprCap, getMaxMountedDomNodes }`
- **`apps/web/src/stores/useCameraStore.ts`**:
  - `useCameraStore`: state `{ camera, viewportSize, followingPeerId }` + actions `{ setCamera, setViewportSize, setFollowingPeerId, resetCamera }`
- **`apps/web/src/stores/useSelectionStore.ts`**:
  - `useSelectionStore`: state `{ selectedIds, selectedEdgeId, activeTool }` + actions `{ selectNode, selectMultiple, clearSelection, setSelectedEdgeId, setActiveTool }`
- **`apps/web/src/canvas/engine-controller.ts`**:
  - `CanvasEngineController`: `attach(container: HTMLElement, canvas: HTMLCanvasElement): void`, `detach(): void`, `markDirty(): void`, `updateRenderInputs(partial: Partial<ControllerRenderInputs>): void`, `setActiveAnimations(active: boolean): void`, `setDimmedPredicate(fn: ((nodeId: string) => boolean) | null): void`, `flyTo(target: CameraState, durationMs?: number): void` (`durationMs === 0` snaps instantaneously), `getLastFrameTimeMs(): number`

---

### Task 1: Security Foundation — Dependencies, Security Headers, Local PDF Worker, MIT License & Brand Unification

**Files:**
- Create: `LICENSE`, `scripts/copy-pdf-worker.mjs`, `apps/web/eslint.config.mjs`
- Modify: `package.json`, `apps/web/package.json`, `apps/web/next.config.ts`, `apps/web/src/nodes/PdfNode.tsx:30-31`, `apps/sync-server/src/index.ts:116-120`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/page.tsx:66-77`, `apps/web/src/app/room/[roomId]/RoomClientLoader.tsx`, `apps/web/src/export/exporter.ts:15`, `apps/web/src/components/ErrorBoundary.tsx:30`, `apps/web/src/components/BoardInsightsModal.tsx:52`, `apps/web/src/components/TopBar.tsx:343`, `apps/web/src/components/MobileWorkspace.tsx:265-266,350`, `apps/web/src/canvas/sfx.ts:2`, `apps/web/src/hooks/useWorkspace.ts:46-270`, `README.md`, `ARCHITECTURE.md`, `PRODUCTION_PLAN.md`, `PRODUCT_PITCH.md`, `render.yaml`, `tests/unit/exporter.test.ts:60`
- Test: `tests/unit/security-headers.test.ts`

**Interfaces:**
- Consumes: none
- Produces: Patched `next` (`>=15.2.3`), `zustand` (`^5.0.2`), local `/pdfjs/pdf.worker.min.mjs`, HTTP security headers in `next.config.ts`, root MIT `LICENSE`, ESLint config, unified **VeloCanvas** branding.

- [ ] **Step 1: Write the failing test in `tests/unit/security-headers.test.ts`**

```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

describe("Security headers, assets, license & branding", () => {
  it("pins next >= 15.2.3 and includes zustand", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "apps/web/package.json"), "utf8"));
    const match = String(pkg.dependencies.next).match(/(\d+)\.(\d+)\.(\d+)/);
    expect(match).not.toBeNull();
    const [, maj, min, pat] = match!.map(Number);
    expect(maj > 15 || (maj === 15 && (min > 2 || (min === 2 && pat >= 3)))).toBe(true);
    expect(pkg.dependencies.zustand).toBeTruthy();
  });

  it("configures CSP, HSTS, X-Frame-Options, and nosniff without cdnjs", () => {
    const cfg = fs.readFileSync(path.join(root, "apps/web/next.config.ts"), "utf8");
    expect(cfg).toContain("Content-Security-Policy");
    expect(cfg).toContain("wasm-unsafe-eval");
    expect(cfg).toContain("Strict-Transport-Security");
    expect(cfg).toContain("X-Frame-Options");
    expect(cfg).toContain("DENY");
    expect(cfg).toContain("X-Content-Type-Options");
    expect(cfg).toContain("nosniff");
    expect(cfg).not.toContain("cdnjs.cloudflare.com");
  });

  it("bundles PDF worker locally and removes cdnjs from PdfNode.tsx", () => {
    const pdfSrc = fs.readFileSync(path.join(root, "apps/web/src/nodes/PdfNode.tsx"), "utf8");
    expect(pdfSrc).not.toContain("cdnjs.cloudflare.com");
    expect(pdfSrc).toContain("/pdfjs/pdf.worker.min.mjs");
    expect(fs.existsSync(path.join(root, "scripts/copy-pdf-worker.mjs"))).toBe(true);
  });

  it("ships root MIT LICENSE and removes legacy ADHDboardV1 brand from runtime code", () => {
    expect(fs.readFileSync(path.join(root, "LICENSE"), "utf8")).toContain("MIT License");
    for (const rel of [
      "apps/web/src/app/layout.tsx",
      "apps/web/src/app/page.tsx",
      "apps/web/src/app/room/[roomId]/RoomClientLoader.tsx",
      "apps/web/src/export/exporter.ts",
      "apps/sync-server/src/index.ts",
    ]) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      expect(src).not.toMatch(/ADHDboardV1|adhdboard-sync/i);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/security-headers.test.ts`
Expected: FAIL on `next` version (`^15.1.3`), missing `zustand`, missing headers, `cdnjs.cloudflare.com` in `PdfNode.tsx`, missing `LICENSE`, and `ADHDboardV1` strings.

- [ ] **Step 3: Upgrade packages & add `scripts/copy-pdf-worker.mjs`, `apps/web/eslint.config.mjs`, and `LICENSE`**

- In `apps/web/package.json`: upgrade `next` to latest patched 15.x (`>=15.2.3`, e.g. `^15.5.0`), add `"zustand": "^5.0.2"`, add devDependencies `"eslint": "^9.18.0"` and `"eslint-config-next": "^15.5.0"`, and add `"lint": "eslint src"`.
- In root `package.json`: add `"copy-pdf-worker": "node scripts/copy-pdf-worker.mjs"`, `"lint": "pnpm --filter @velocanvas/web lint"`, wire `copy-pdf-worker` into `prebuild` and `predev`, and remove `"verify:core"` once Task 11 deletes `scripts/verify-core.mjs`.
- Create `scripts/copy-pdf-worker.mjs`: resolves `pdfjs-dist/build/pdf.worker.min.mjs` via `createRequire` from `apps/web/package.json`, ensures `apps/web/public/pdfjs/` exists, copies file with `fs.copyFileSync`.
- Create root `LICENSE` with standard MIT License text for VeloCanvas (`Copyright (c) 2026 VeloCanvas Contributors`).
- Create `apps/web/eslint.config.mjs` using Next.js core-web-vitals flat config compat (`@eslint/eslintrc` `FlatCompat` or `eslint-config-next/core-web-vitals`) ignoring `.next/` and `public/wasm/`.

- [ ] **Step 4: Add security headers in `apps/web/next.config.ts`, switch `PdfNode.tsx` to local worker, and unify VeloCanvas branding**

- In `apps/web/next.config.ts`: add `async headers()` returning for `/(.*)`:
  - `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss: http: https:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'` (tighten `connect-src` in Milestone 2 production env).
  - `Strict-Transport-Security`: `max-age=63072000; includeSubDomains; preload`
  - `X-Frame-Options`: `DENY`
  - `X-Content-Type-Options`: `nosniff`
  - `Referrer-Policy`: `strict-origin-when-cross-origin`
- In `apps/web/src/nodes/PdfNode.tsx:31`: set `pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";`.
- Replace `ADHDboardV1` / `adhdboard-sync` / `adhdboard_theme` / `adhdboard_sfx` (keeping a one-time fallback read of legacy `localStorage` keys if desired, writing only `velocanvas_*`) across listed runtime files, docs, `render.yaml` (`velocanvas-sync-server`), `useWorkspace.ts` starter board copy, and update `tests/unit/exporter.test.ts:60` to expect `"# VeloCanvas Export — demo-room"`.

- [ ] **Step 5: Install deps, copy PDF worker, and run verification**

Run: `pnpm install && pnpm run copy-pdf-worker && pnpm test tests/unit/security-headers.test.ts tests/unit/exporter.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add LICENSE scripts/copy-pdf-worker.mjs apps/web/eslint.config.mjs package.json pnpm-lock.yaml apps/web/package.json apps/web/next.config.ts apps/web/src/ apps/sync-server/src/index.ts README.md ARCHITECTURE.md PRODUCTION_PLAN.md PRODUCT_PITCH.md render.yaml tests/unit/security-headers.test.ts tests/unit/exporter.test.ts
git commit -m "chore(security): patch Next.js, add CSP/HSTS headers, local pdf worker, MIT license, and VeloCanvas branding"
```

---

### Task 2: Sandbox `CodeCellNode.tsx` & Eliminate Unsandboxed `new Function`

**Files:**
- Modify: `apps/web/src/nodes/CodeCellNode.tsx`
- Test: `tests/unit/code-cell-sandbox.test.ts`

**Interfaces:**
- Consumes: `CodeCellNodeData` from `@velocanvas/sync`
- Produces: `CodeCellNode({ node, onPatch, allowCodeExecution = false, readOnly = false }: CodeCellNodeProps)` and helper `runCodeInSandboxedIframe(code: string, timeoutMs?: number): Promise<string>`

- [ ] **Step 1: Write the failing test in `tests/unit/code-cell-sandbox.test.ts`**

```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSandboxSrcDoc } from "../../apps/web/src/nodes/CodeCellNode";

const filePath = path.resolve(__dirname, "../../apps/web/src/nodes/CodeCellNode.tsx");

describe("CodeCellNode sandbox security", () => {
  it("contains zero new Function or eval calls", () => {
    const src = fs.readFileSync(filePath, "utf8");
    expect(src).not.toMatch(/new\s+Function\s*\(/);
    expect(src).not.toMatch(/\beval\s*\(/);
    expect(src).toContain('sandbox="allow-scripts"');
    expect(src).not.toContain("allow-same-origin");
  });

  it("embeds strict CSP default-src 'none' and origin-checked postMessage in srcDoc", () => {
    const doc = buildSandboxSrcDoc("console.log('hi')", "req-1");
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("req-1");
    expect(doc).toContain("parent.postMessage");
  });

  it("validates event.source, event.origin === 'null', and enforces 1000ms timeout", () => {
    const src = fs.readFileSync(filePath, "utf8");
    expect(src).toContain('event.origin !== "null"');
    expect(src).toContain("event.source !== iframe.contentWindow");
    expect(src).toContain("1000");
    expect(src).toContain("allowCodeExecution = false");
    expect(src).toContain("readOnly = false");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/code-cell-sandbox.test.ts`
Expected: FAIL — `new Function` present and `buildSandboxSrcDoc` not exported.

- [ ] **Step 3: Refactor `apps/web/src/nodes/CodeCellNode.tsx`**

- Remove `new Function(...)` completely.
- Add props `allowCodeExecution?: boolean` (default `false`) and `readOnly?: boolean` (default `false`).
- Render default syntax-highlighted read/edit/copy snippet view (zero execution button when `!allowCodeExecution || readOnly`; disable `<textarea>` and language `<select>` when `readOnly`).
- Export `buildSandboxSrcDoc(code: string, runId: string): string` returning an HTML document with `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">` that captures `console.log`/`console.error`, executes user code inside `try/catch` (safely escaping `</script>` inside serialized code via JSON escaping), and posts `{ runId, output }` to `parent.postMessage(..., "*")`.
- Export `runCodeInSandboxedIframe(code: string, timeoutMs = 1000): Promise<string>` that creates a hidden `<iframe sandbox="allow-scripts">` (never `allow-same-origin`), sets `srcdoc`, listens for `message` checking strictly `event.source === iframe.contentWindow && event.origin === "null" && event.data?.runId === runId`, cleans up the listener + removes the iframe on completion OR after `timeoutMs` resolving `"Error: Execution timed out (1000ms limit)"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test tests/unit/code-cell-sandbox.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/nodes/CodeCellNode.tsx tests/unit/code-cell-sandbox.test.ts
git commit -m "fix(security): replace unsandboxed new Function in CodeCellNode with opaque-origin iframe sandbox"
```

---

### Task 3: Shared Core Contracts (`AuthSession`, `StorageAdapter`, `BoardRole`) & Hardened `ws-provider.ts`

**Files:**
- Create: `packages/sync/src/interfaces.ts`
- Modify: `packages/sync/src/index.ts`, `packages/sync/src/ws-provider.ts`
- Test: `tests/unit/ws-provider-protocol.test.ts`

**Interfaces:**
- Consumes: `MessageType`, `encodeFrame`, `decodeFrame` from `packages/sync/src/protocol.ts`
- Produces: `BoardRole`, `AuthSession`, `WsTicketPayload`, `StorageAdapter`, `parseTicketClaimsUnsafe`, updated `WebSocketProviderOptions` (`ticket?`, `getTicket?: () => Promise<string | null>`, `onAuthError?`)

- [ ] **Step 1: Write the failing test in `tests/unit/ws-provider-protocol.test.ts`**

```ts
import * as Y from "yjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MessageType,
  VeloCanvasWsProvider,
  decodeFrame,
  parseTicketClaimsUnsafe,
} from "@velocanvas/sync";

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  binaryType = "arraybuffer";
  sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: Uint8Array) { this.sent.push(data); }
  close(code = 1000, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

describe("VeloCanvasWsProvider ticket auth & lean handshake", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends ?ticket= (never ?pass= or ?mode=view) and omits redundant full-doc upload on open", async () => {
    const doc = new Y.Doc();
    doc.getMap("nodes").set("n1", "hello");
    const provider = new VeloCanvasWsProvider({
      wsUrl: "ws://localhost:4444",
      roomId: "room-1",
      doc,
      user: { id: "u1", name: "Ada", color: "#38bdf8" },
      ticket: "hdr.payload.sig",
    });

    const ws = FakeWebSocket.instances[0]!;
    expect(ws.url).toContain("ticket=hdr.payload.sig");
    expect(ws.url).not.toContain("pass=");
    expect(ws.url).not.toContain("mode=view");

    ws.readyState = FakeWebSocket.OPEN;
    ws.onopen?.();
    const types = ws.sent.map((f) => decodeFrame(f).type);
    expect(types).toContain(MessageType.SyncStep1);
    expect(types).toContain(MessageType.Awareness);
    expect(types).not.toContain(MessageType.SyncUpdate);
    provider.destroy();
  });

  it("stops tight reconnect loop and invokes onAuthError on close code 1008/4401/4403", () => {
    const onAuthError = vi.fn();
    const doc = new Y.Doc();
    const provider = new VeloCanvasWsProvider({
      wsUrl: "ws://localhost:4444",
      roomId: "room-1",
      doc,
      user: { id: "u1", name: "Ada", color: "#38bdf8" },
      ticket: "expired.tok.sig",
      onAuthError,
    });
    const ws = FakeWebSocket.instances[0]!;
    ws.close(1008, "Invalid or expired ticket");
    expect(onAuthError).toHaveBeenCalledWith(1008, "Invalid or expired ticket");
    expect(FakeWebSocket.instances.length).toBe(1);
    provider.destroy();
  });

  it("parseTicketClaimsUnsafe decodes base64url payload safely for display only", () => {
    const payload = Buffer.from(JSON.stringify({ jti: "1", sub: "u1", roomId: "r1", role: "viewer", iat: 1, exp: 99 })).toString("base64url");
    expect(parseTicketClaimsUnsafe(`v1.${payload}.sig`)?.role).toBe("viewer");
    expect(parseTicketClaimsUnsafe("not-a-ticket")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @velocanvas/sync build && pnpm test tests/unit/ws-provider-protocol.test.ts`
Expected: FAIL — `parseTicketClaimsUnsafe` missing and `ws-provider.ts` still sends `SyncUpdate` on `onopen`.

- [ ] **Step 3: Create `packages/sync/src/interfaces.ts` and export from `packages/sync/src/index.ts`**

Define and export exact interfaces listed in **Exported Cross-Plan Interfaces**: `BoardRole`, `AuthSession`, `WsTicketPayload`, `StorageAdapter`, and pure browser-safe `parseTicketClaimsUnsafe(token: string): WsTicketPayload | null` (zero Node `crypto` imports).

- [ ] **Step 4: Update `packages/sync/src/ws-provider.ts`**

- Extend `WebSocketProviderOptions` with `ticket?: string`, `getTicket?: () => Promise<string | null>`, `onAuthError?: (code: number, reason: string) => void`.
- In `connect()`: obtain ticket via `this.ticket` or `await this.getTicket()` (serializing async connect with a generation guard so `destroy()` cancels pending opens); if `getTicket()` returns `null`, stay `"offline"` without opening a socket (used by M2 local-sandbox / expired-session flows); append `?ticket=${encodeURIComponent(tok)}` when present. Never append `?pass=` or `?mode=view`.
- Remove lines 156–158 (redundant `Y.encodeStateAsUpdate(this.doc)` full upload in `onopen`). Rely strictly on the `SyncStep1` ↔ `SyncStep2` state-vector diff handshake.
- In `ws.onclose`: when `event.code === 1008 || event.code === 4401 || event.code === 4403`, call `this.onAuthError?.(event.code, event.reason || "Unauthorized")` and do NOT auto-reconnect in a loop.

- [ ] **Step 5: Build `@velocanvas/sync` and run test**

Run: `pnpm --filter @velocanvas/sync build && pnpm test tests/unit/ws-provider-protocol.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/sync/src/interfaces.ts packages/sync/src/index.ts packages/sync/src/ws-provider.ts tests/unit/ws-provider-protocol.test.ts
git commit -m "feat(sync): add AuthSession/StorageAdapter contracts, ticketed WS auth, and remove redundant full-doc upload"
```

---

### Task 4: Harden Sync Server — Auth Tickets, Origin Check, Role Enforcement, `RoomManager` Races, Eviction, Heartbeat & Persistence

**Files:**
- Create: `apps/sync-server/src/auth.ts`
- Modify: `apps/sync-server/src/persistence.ts`, `apps/sync-server/src/room-manager.ts`, `apps/sync-server/src/index.ts`
- Test: `tests/unit/sync-server-hardening.test.ts`

**Interfaces:**
- Consumes: `BoardRole`, `WsTicketPayload` from `@velocanvas/sync`
- Produces:
  - `apps/sync-server/src/auth.ts`: `signWsTicket(payload: Omit<WsTicketPayload, "iat" | "exp" | "jti">, secret: string, ttlSec?: number): string`, `verifyWsTicket(token: string, secret: string): WsTicketPayload | null`, `TicketReplayCache` (`consume(jti: string, expUnixSec: number): boolean`), `isOriginAllowed(origin: string | undefined, allowlist: string[], allowEmpty: boolean): boolean`, `timingSafeEqualStr(a: string, b: string): boolean`
  - `POST /tickets` JSON endpoint returning `{ ticket: string, expiresAt: number, role: BoardRole, roomId: string }`
  - `RoomManager` constructor `(persistence: RoomPersistence, options?: { idleEvictMs?: number; heartbeatIntervalMs?: number; maxMsgsPerSec?: number })`

- [ ] **Step 1: Write the failing test in `tests/unit/sync-server-hardening.test.ts`**

Write an integration test spinning up an ephemeral `createSyncServer` (exported helper or `startServer`) on port `0` with a temp `DATA_DIR`, `ROOM_PASSCODE = "s3cr3t"`, `TICKET_SECRET = "test-secret"`, `ALLOWED_ORIGINS = "https://app.velocanvas.io"`:
1. `/?mode=view` without ticket → HTTP `403` upgrade rejected.
2. `/?pass=s3cr3t` query param without ticket → HTTP `403` upgrade rejected.
3. Valid ticket with disallowed `Origin: https://evil.example` → HTTP `403`.
4. Valid ticket reused a second time → HTTP `403` (single-use `jti` replay rejected).
5. `viewer` role sends `MessageType.SyncUpdate` and `MessageType.SyncStep2` → dropped; `editor` peer never receives mutation, while `editor` `SyncUpdate` converges to `viewer`.
6. Two simultaneous `handleConnection` calls to a cold room share the exact same `Y.Doc` instance (no async split-brain).
7. Client exceeding `maxMsgsPerSec` is closed with WebSocket close code `1008`.
8. Frame larger than `2 * 1024 * 1024` bytes is rejected by `maxPayload` (`1009`).
9. `RoomPersistence` stores `"a/b"` and `"a_b"` at distinct SHA-256 hex `.yjs` paths and leaves zero `.tmp.*` files after save.
10. Idle room eviction removes room from `getStats().activeRooms` after `idleEvictMs` (test with `idleEvictMs: 80`).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/sync-server-hardening.test.ts`
Expected: FAIL — `auth.ts` missing, `?mode=view` bypasses passcode, `loadingRooms` race unfixed, rate-limit doesn't close with `1008`.

- [ ] **Step 3: Implement `apps/sync-server/src/auth.ts`**

Implement `timingSafeEqualStr`, HMAC-SHA256 base64url ticket format `v1.<payload>.<sig>` with `signWsTicket` (default `ttlSec = 120`, random UUID `jti`) and `verifyWsTicket` (checks version, signature via `timingSafeEqual`, valid JSON, `exp > nowSec`), bounded `TicketReplayCache` (Map with lazy expiry pruning, cap `50_000` entries), and `isOriginAllowed` (exact origin match against normalized allowlist; rejects wildcard `"*"`).

- [ ] **Step 4: Harden `apps/sync-server/src/persistence.ts` (`implements StorageAdapter`)**

- Declare `export class RoomPersistence implements StorageAdapter` (importing `StorageAdapter` from `@velocanvas/sync`).
- Replace `roomId.replace(/[^a-zA-Z0-9_-]/g, "_")` with `crypto.createHash("sha256").update(roomId).digest("hex")` for both `rooms/<sha256>.yjs` and `checkpoints/<sha256>_<stamp>.yjs`.
- In `saveRoom`: write to `${target}.tmp.${crypto.randomUUID()}`, `rename` atomically into `target`, and unlink the temp file in a `catch` block if write/rename fails.
- Update `saveCheckpoint(roomId: string, state: Uint8Array, label?: string)` signature to match `StorageAdapter`.

- [ ] **Step 5: Harden `apps/sync-server/src/room-manager.ts`**

- Add `private loadingRooms = new Map<string, Promise<RoomInstance>>()` so concurrent `getOrCreateRoom(roomId)` calls await the same Promise (zero split-brain `Y.Doc`s).
- Track `clients: Map<WebSocket, { awarenessIds: Set<number>; role: BoardRole; alive: boolean }>` and `lastEmptyAt: number | null`.
- Run a `25_000 ms` heartbeat interval (`heartbeatIntervalMs`): terminate any socket with `alive === false`, otherwise set `alive = false` and call `ws.ping()`. Mark `alive = true` on `ws.on("pong")`.
- Run idle room eviction timer (`idleEvictMs = 60_000`): when `room.clients.size === 0 && Date.now() - room.lastEmptyAt >= idleEvictMs`, flush pending save, call `room.awareness.destroy()` + `room.doc.destroy()`, and delete from `this.rooms`.
- Enforce `role` on every frame: if `role === "viewer" || role === "commenter"`, drop `SyncUpdate` and `SyncStep2` (closing with `1008` if repeated `> 10` times per second).
- On `msgCountInWindow > maxMsgsPerSec` (default `180`): call `ws.close(1008, "Rate limit exceeded")` instead of silently returning.
- Add `public shutdown(): Promise<void>` clearing intervals and flushing all rooms.

- [ ] **Step 6: Refactor `apps/sync-server/src/index.ts` (export `createSyncServer` for tests)**

- Remove `?pass=` and `?mode=view` query handling entirely.
- Parse `ALLOWED_ORIGINS` (comma-separated; default `http://localhost:3000` in dev), `TICKET_SECRET` (required in production; random ephemeral secret + warning in dev), `ALLOW_ANONYMOUS_ROOMS` (explicit `"true"` opt-in for local dev), `ALLOW_EMPTY_ORIGIN` (explicit `"true"` opt-in for CLI/tests).
- Replace `Access-Control-Allow-Origin: *` with echoed matching origin from `ALLOWED_ORIGINS` + `Vary: Origin`.
- Add `POST /tickets` accepting `{ roomId, role }` JSON: when `ROOM_PASSCODE` is set, require `Authorization: Bearer <passcode>` verified via `timingSafeEqualStr` (else `401`); when unset and `ALLOW_ANONYMOUS_ROOMS !== "true"`, return `403`. Reject non-allowlisted `role` values.
- On WS `upgrade`: verify `isOriginAllowed`, require `?ticket=` query param, verify signature + expiry + `claims.roomId === roomId` + `replayCache.consume(claims.jti, claims.exp)` (else `HTTP/1.1 403 Forbidden`). Pass `{ role: claims.role }` into `roomManager.handleConnection`.
- Instantiate `new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 })`.
- Rename log prefix to `[velocanvas-sync]`. Only auto-call `main()` when invoked as entry script.

- [ ] **Step 7: Build & run hardening tests**

Run: `pnpm --filter @velocanvas/sync-server build && pnpm test tests/unit/sync-server-hardening.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add apps/sync-server/src/ tests/unit/sync-server-hardening.test.ts
git commit -m "fix(sync-server): enforce signed tickets, ALLOWED_ORIGINS, roles, room dedupe, heartbeats, eviction, and SHA-256 atomic writes"
```

---

### Task 5: Harden Blob Store — Auth, Magic-Byte MIME Allowlist, Streaming SHA-256 & Safe Headers

**Files:**
- Modify: `apps/sync-server/src/blob-store.ts`, `apps/sync-server/src/index.ts`, `packages/sync/src/blob-store.ts`
- Test: `tests/unit/blob-store-security.test.ts`

**Interfaces:**
- Consumes: `verifyWsTicket`, `timingSafeEqualStr` from `apps/sync-server/src/auth.ts`
- Produces:
  - `ALLOWED_BLOB_MIME_TYPES: ReadonlySet<string>` (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`, `video/webm`, `audio/webm`)
  - `detectMimeFromMagicBytes(header: Buffer, declaredMime?: string): string | null`
  - `DiskBlobStore.putStream(expectedHash, stream, declaredMime, fileName, maxBytes): Promise<DiskBlobMeta>` & `getStream(hash): Promise<{ meta: DiskBlobMeta; stream: ReadStream } | null>`
  - `ContentAddressedBlobStore(syncServerHttpUrl?: string, authTokenProvider?: () => string | null | Promise<string | null>)`

- [ ] **Step 1: Write the failing test in `tests/unit/blob-store-security.test.ts`**

Test against `DiskBlobStore` + ephemeral sync server:
1. Unauthenticated `GET` and `PUT /blobs/:hash` → HTTP `401`.
2. `viewer`-scoped bearer ticket can `GET` (`200`) but `PUT` returns `403`.
3. `text/html` (`<script>alert(1)</script>`) uploaded with `Content-Type: image/png` → rejected `415` by magic-byte check; zero `.bin` or `.tmp.*` left in `blobsDir`.
4. Valid PNG bytes uploaded with wrong SHA-256 hash → rejected `400`; `.tmp.*` deleted.
5. Stream exceeding `MAX_BLOB_BYTES` (test with `maxBlobBytes: 1024`) → rejected `413`; `.tmp.*` deleted.
6. Valid PDF (`%PDF-1.7...`) uploaded with matching SHA-256 → `201`; `GET` returns `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment; filename="report.pdf"` (verifying `"a\"b\r\n.pdf"` is sanitized safely), and exact bytes.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/blob-store-security.test.ts`
Expected: FAIL — `detectMimeFromMagicBytes` / `putStream` missing, unauthenticated uploads return `201`, `nosniff` and `Content-Disposition` missing.

- [ ] **Step 3: Implement streaming magic-byte `apps/sync-server/src/blob-store.ts`**

- Export `ALLOWED_BLOB_MIME_TYPES`, `BlobValidationError` (with HTTP `status: 400 | 413 | 415`), `sanitizeFileName(raw: string): string` (strips CR/LF, path separators, quotes, control chars, truncates to 180 chars), and `detectMimeFromMagicBytes(header: Buffer, declaredMime?: string): string | null`:
  - `%PDF-` → `application/pdf`
  - `89 50 4E 47 0D 0A 1A 0A` → `image/png`
  - `FF D8 FF` → `image/jpeg`
  - `RIFF` at 0..4 + `WEBP` at 8..12 → `image/webp`
  - `ftyp` at 4..8 → `video/mp4`
  - `1A 45 DF A3` → `declaredMime === "audio/webm" ? "audio/webm" : "video/webm"`
  - Otherwise `null`.
- Implement `putStream`: write chunks directly via `fs.createWriteStream(tmpPath)` where `tmpPath = path.join(blobsDir, "${lower}.tmp.${crypto.randomUUID()}")`, update streaming `crypto.createHash("sha256")`, buffer only the first `64` bytes to check `detectMimeFromMagicBytes`, enforce `total <= maxBytes` mid-stream, compare computed SHA-256 with `expectedHash`, atomically `rename` `.tmp.*` → `.bin` and write `.json` metadata. On any error or stream abort, destroy write stream and `unlink(tmpPath)` in `finally`.
- Implement `getStream` returning `{ meta, stream: createReadStream(binPath) }`.

- [ ] **Step 4: Wire blob auth & streaming routes in `apps/sync-server/src/index.ts` and auth header in `packages/sync/src/blob-store.ts`**

- In `apps/sync-server/src/index.ts`: extract `Authorization: Bearer <token>`; allow valid `ROOM_PASSCODE` or unexpired signed ticket (`verifyWsTicket`) **without** consuming the WS-upgrade single-use `jti` replay cache (so one short-lived ticket can serve concurrent HTTP blob fetches without breaking the WS handshake). Require auth for both `GET` and `PUT` (`401` if missing/invalid; `403` on `PUT` if ticket `role` is `viewer` or `commenter`). On `GET`, pipe `record.stream.pipe(res)` with `Content-Type: record.meta.mimeType`, `Content-Length: String(record.meta.size)`, `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment; filename="${safeName}"`, `Cache-Control: private, max-age=3600`. On `PUT`, pass `req` directly to `blobStore.putStream` (delete `Buffer.concat(chunks)`).
- In `packages/sync/src/blob-store.ts`: add optional `authTokenProvider?: () => string | null | Promise<string | null>` constructor param, `await` it in `uploadToServer` and `downloadFromServer`, and attach `Authorization: Bearer <token>` when non-null.

- [ ] **Step 5: Build & run tests**

Run: `pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/sync-server build && pnpm test tests/unit/blob-store-security.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/sync-server/src/blob-store.ts apps/sync-server/src/index.ts packages/sync/src/blob-store.ts tests/unit/blob-store-security.test.ts
git commit -m "fix(security): harden blob store with auth, magic-byte MIME allowlist, streaming SHA-256, and nosniff headers"
```

---

### Task 6: Nested Yjs CRDT v2, Incremental Deltas, Client v1→v2 Migration & Serialized Compaction

**Files:**
- Modify: `packages/sync/src/schema.ts`, `packages/sync/src/crdt-doc.ts`, `packages/sync/src/idb-store.ts`, `tests/unit/crdt-sync.test.ts`
- Test: `tests/unit/crdt-v2-delta.test.ts`

**Interfaces:**
- Consumes: `CanvasNode`, `CanvasEdge`, `CanvasStroke`, `BoardSnapshot`, `normalizeNode` from `packages/sync/src/schema.ts`
- Produces: `CRDT_SCHEMA_VERSION = 2`, `BoardDelta`, `DeltaListener`, nested `VeloCanvasDoc` (`nodesMap`, `edgesMap`, `strokesMap`, `cueRulesArray`, `subscribeDelta`, `getNode`, `mutateNodeText`, `replaceFromYjsSnapshot`), `isV1FlatDoc`, `migrateV1DocToV2`, serialized `IndexedDBPersistence`.

- [ ] **Step 1: Write the failing test in `tests/unit/crdt-v2-delta.test.ts`**

Test:
1. Concurrent `mutateNodeText` edits on the same sticky note's `text` `Y.Text` from two disconnected peers merge both character insertions cleanly after state-vector exchange.
2. Concurrent geometry update (`patchNode("n1", { x: 500 })`) on Peer A and text edit (`mutateNodeText("n1", "text", "Updated")`) on Peer B preserve BOTH `x === 500` and `text === "Updated"`.
3. `subscribeDelta` receives `{ upsertedIds: ["n1"], removedIds: [], geometryChangedIds: ["n1"], edgesChanged: false, strokesChanged: false, cueRulesChanged: false }` when only `n1.x` changes, and does NOT include untouched `n2`.
4. `isV1FlatDoc` detects a legacy flat `Y.Map<CanvasNode>` doc and `migrateV1DocToV2` converts all 9 node types (`sticky`, `markdown`, `checklist`, `miniapp`, `pdf`, `video`, `code`, `kanban`, `frame`) into nested `Y.Map` + `Y.Text` + `Y.Array<Y.Map>` without losing data.
5. `replaceFromYjsSnapshot` atomically restores an earlier snapshot, **deleting** nodes, edges, and strokes created after that snapshot; passing corrupt bytes throws without mutating the live doc; and calling `doc.undo()` immediately after a valid restore reverts it (because `"restore"` is in `undoManager.trackedOrigins`).
6. Serialized `IndexedDBPersistence` (tested with an in-memory mock IDB or `fake-indexeddb`/adapter injection) never loses updates when `120` rapid mutations trigger multiple compactions concurrently.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/crdt-v2-delta.test.ts`
Expected: FAIL — `subscribeDelta`, `mutateNodeText`, `replaceFromYjsSnapshot`, `isV1FlatDoc`, `migrateV1DocToV2` not defined.

- [ ] **Step 3: Implement nested v2 `VeloCanvasDoc` & delta observer in `packages/sync/src/crdt-doc.ts`**

- Export `CRDT_SCHEMA_VERSION = 2` in `packages/sync/src/schema.ts` (keeping existing TS types intact).
- Store each node in `doc.getMap<Y.Map<unknown>>("nodes")` as a nested `Y.Map` with:
  - Scalar keys (`id`, `type`, `x`, `y`, `width`, `height`, `zIndex`, `color`, `locked`, `collapsed`, `tags`, `createdAt`, `updatedAt`, plus type-specific scalars).
  - Nested `Y.Text` keys for `title`, `text` (sticky), `markdown` (markdown), `code` (code).
  - Nested `Y.Array<Y.Map<unknown>>` for `items` (checklist), `columns` (kanban), `comments` (all nodes), `bookmarks` (video).
- Expose `public readonly cueRulesArray: Y.Array<Y.Map<unknown>> = this.doc.getArray("cueRules")` and `metaMap = this.doc.getMap("meta")` (setting `schemaVersion: 2` on new empty docs).
- Configure `this.undoManager` with `trackedOrigins: new Set(["local", "restore"])` so Time-Travel restores are undoable via `doc.undo()`.
- Implement `computeMinimalTextDiff(prev, next)` inside `mutateNodeText` so only the changed span calls `yText.delete` + `yText.insert`.
- Implement `observeDeep` handlers that accumulate `{ upsertedIds, removedIds, geometryChangedIds, edgesChanged, strokesChanged, cueRulesChanged, origin }` **without calling `getSnapshot()`**, emitting one `BoardDelta` per transaction to `subscribeDelta` listeners (and only calling `getSnapshot()` if legacy `subscribe` listeners are attached).
- Implement `getNode(id)` reconstructing one `CanvasNode` via `yMapToNode(yMap)` + `normalizeNode`.
- Implement `replaceFromYjsSnapshot(snapshot: Uint8Array, origin = "restore")`: decode `snapshot` into a temporary `Y.Doc` **before** opening `this.doc.transact` (so corrupt/truncated bytes throw cleanly without touching the live doc), then inside one `this.doc.transact(..., origin)` clear `nodesMap`, `edgesMap`, `strokesMap`, `cueRulesArray` and copy every entry cleanly from the temp doc so newer entities are removed atomically.
- Implement `isV1FlatDoc(doc)` (true when `nodes` map has any non-`Y.Map` value) and `migrateV1DocToV2(v1Doc)` copying plain node objects into nested v2 `Y.Map`/`Y.Text`/`Y.Array<Y.Map>`, plus edges and strokes.

- [ ] **Step 4: Serialize `IndexedDBPersistence` compaction queue in `packages/sync/src/idb-store.ts`**

- Add `private opQueue: Promise<void> = Promise.resolve()` and `enqueue<T>(fn: () => Promise<T>): Promise<T>` wrapping every `persistUpdate` and `compact()` call so compaction reads/deletes strictly in order with zero dropped updates.
- On `load()`, apply saved snapshot + pending updates into a temporary `Y.Doc`; if `isV1FlatDoc(tempDoc)`, migrate via `migrateV1DocToV2(tempDoc)`, apply result to `this.doc`, and immediately enqueue `compact()` to persist v2 format.
- Track `lastCompactedUpdateId` (delete only records `id <= maxSeenId` inside the readwrite transaction!) so updates appended before compaction starts cannot be lost.

- [ ] **Step 5: Build & run CRDT tests**

Run: `pnpm --filter @velocanvas/sync build && pnpm test tests/unit/crdt-sync.test.ts tests/unit/crdt-v2-delta.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/sync/src/ tests/unit/crdt-sync.test.ts tests/unit/crdt-v2-delta.test.ts
git commit -m "feat(crdt): migrate VeloCanvasDoc to nested Yjs v2 schema with incremental deltas, v1->v2 reader, and serialized IDB compaction"
```

---

### Task 7: Rust Core — New `camera.rs` (Fixed Follow-Me Math) & Stride-8 `render_buf.rs`

**Files:**
- Create: `crates/canvas-core/src/camera.rs`
- Modify: `crates/canvas-core/src/rtree.rs:5-29`, `crates/canvas-core/src/render_buf.rs`, `crates/canvas-core/src/lib.rs`, `crates/canvas-core/tests/spatial_tests.rs`
- Test: `crates/canvas-core/tests/spatial_tests.rs`

**Interfaces:**
- Consumes: `crate::geometry::Point2D`, `crate::rtree::{SpatialIndex, SpatialRect}`
- Produces:
  - `camera.rs`: `CameraState`, `CameraSpringResult`, `world_to_screen`, `screen_to_world`, `clamp_zoom`, `zoom_at_point`, `pan_by_screen_delta`, `compute_fit_camera`, `spring_step_camera`, `follow_peer_camera`
  - `render_buf.rs`: `RENDER_BUF_STRIDE: usize = 8`, stride-8 layout `[x, y, width, height, z_index, lod_level, node_type_id, color_packed]`
  - `CanvasCoreEngine` WASM exports in `lib.rs`: `follow_peer_camera`, `spring_step_camera`, `compute_fit_camera`, `zoom_at_point`, `world_to_screen`, `screen_to_world`

- [ ] **Step 1: Write failing Rust tests in `crates/canvas-core/tests/spatial_tests.rs`**

- Update existing `test_rust_render_buffer_diff_and_data_flow` assertions (lines 270–272) for stride 8 (`buf.len() == 16`, `buf[5] == 0.0`, `buf[6]` = `node_type_id`, `buf[7]` = `color_packed`).
- Add `test_camera_follow_peer_centers_viewport`: verify for zooms `0.5`, `1.0`, `2.5` that `world_to_screen(peer_pos, follow_peer_camera(peer_x, peer_y, 1280.0, 800.0, zoom))` equals `(640.0, 400.0)` within `1e-6`, and that `zoom <= 0.0` clamps safely to `0.05` with finite output.
- Add `test_camera_spring_step_clamps_huge_dt`: verify `dt_s = 5.0` (tab resume) clamps to `0.05` max step and produces finite coordinates converging monotonically without NaN/overshoot explosion.
- Add `test_apply_spatial_diff_10k_incremental`: bulk-load 10,000 rects, apply diff of 50 upserts + 10 removes, assert `total_indexed == 9990` and elapsed `< 5.0 ms` in release (or `< 20.0 ms` debug).

- [ ] **Step 2: Run Rust tests to verify they fail**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml`
Expected: FAIL — `camera` module missing and `build_render_buffer` returns length `12` (stride 6).

- [ ] **Step 3: Implement `crates/canvas-core/src/camera.rs`, update `rtree.rs`, `render_buf.rs`, and `lib.rs`**

- In `camera.rs`:
  - `MIN_ZOOM = 0.05`, `MAX_ZOOM = 4.0`.
  - `clamp_zoom(z: f64) -> f64`: if `!z.is_finite()` return `1.0`; else `z.clamp(MIN_ZOOM, MAX_ZOOM)`.
  - `follow_peer_camera(peer_world_x: f64, peer_world_y: f64, viewport_w: f64, viewport_h: f64, zoom: f64) -> CameraState`:
    `let z = clamp_zoom(zoom); CameraState { x: peer_world_x - viewport_w / (2.0 * z), y: peer_world_y - viewport_h / (2.0 * z), zoom: z }`.
  - `spring_step_camera(curr: CameraState, target: CameraState, vel: CameraState, dt_s: f64, stiffness: f64, damping: f64) -> CameraSpringResult`: clamp `dt = dt_s.clamp(0.0, 0.05)`, integrate damped harmonic oscillator independently on `x`, `y`, `zoom`, snap & set `settled = true` when position delta `< 0.05` px and zoom delta `< 0.001` and velocity `< 0.05`.
- In `rtree.rs`: add `#[serde(default)] pub node_type_id: u32` and `#[serde(default)] pub color_packed: u32` to `SpatialRect` (plus keep `SpatialRect::new(...)` defaulting both to `0` and add `with_meta(node_type_id, color_packed)` builder).
- In `render_buf.rs`: export `pub const RENDER_BUF_STRIDE: usize = 8;` and push `[min_x, min_y, width, height, z_index, lod, node_type_id as f32, color_packed as f32]` (note: pack `0xRRGGBB` as `f32` or bitwise; 24-bit RGB integers are exact in IEEE-754 `f32`).
- In `lib.rs`: declare `pub mod camera;` and expose `follow_peer_camera`, `spring_step_camera`, `compute_fit_camera`, `zoom_at_point`, `world_to_screen`, `screen_to_world` on `CanvasCoreEngine`.

- [ ] **Step 4: Run Rust tests & build WASM release bundle**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml && pnpm run build:wasm`
Expected: PASS and `apps/web/public/wasm/canvas_core.js` + `canvas_core_bg.wasm` generated cleanly.

- [ ] **Step 5: Commit**

```bash
git add crates/canvas-core/
git commit -m "feat(rust): add camera.rs with fixed Follow-Me math and upgrade build_render_buffer to stride-8"
```

---

### Task 8: Mandatory WASM Build, Delete 1,637 LOC Duplicates & Harden `spatial.worker.ts` / `spatial-client.ts`

**Files:**
- Create: `apps/web/src/workers/engine-types.ts`
- Delete: `apps/web/src/workers/fallback-engine.ts` (846 LOC), `apps/web/src/canvas/rust-parity.ts` (791 LOC)
- Modify: `apps/web/src/workers/spatial.worker.ts`, `apps/web/src/workers/spatial-client.ts`, `apps/web/src/canvas/organize.ts`, `apps/web/src/canvas/renderer.ts`, `apps/web/src/canvas/CanvasViewport.tsx`, `apps/web/src/components/CommandPalette.tsx`, `apps/web/src/components/BoardInsightsModal.tsx`, `apps/web/src/components/QuestHudModal.tsx`, `apps/web/src/components/MobileWorkspace.tsx`, `apps/web/src/nodes/MiniAppNode.tsx`, `tests/unit/spatial-engine.test.ts`
- Test: `tests/unit/spatial-worker-client.test.ts`

**Interfaces:**
- Consumes: `apps/web/public/wasm/canvas_core.js` (`CanvasCoreEngine`)
- Produces: Type-only `engine-types.ts` (`RENDER_BUF_STRIDE = 8`, all RPC/layout/search/analytics/gamify/camera types), WASM-only `SpatialWorkerClient` with `worker.onerror` rejection + auto-restart (`MAX_RESTARTS = 3`) + `onRestart` callback.

- [ ] **Step 1: Write the failing test in `tests/unit/spatial-worker-client.test.ts`**

Test:
1. `apps/web/src/workers/fallback-engine.ts` and `apps/web/src/canvas/rust-parity.ts` do NOT exist on disk.
2. `spatial-client.ts` and `spatial.worker.ts` contain zero references to `FallbackSpatialEngine` or `ts-fallback`.
3. `spatial.worker.ts` copies `build_render_buffer` output into an owned `Float32Array` and transfers `[owned.buffer]` in `postMessage`.
4. With a stubbed global `Worker`, triggering `worker.onerror` rejects all in-flight RPC promises immediately, instantiates a replacement `Worker` (up to `MAX_RESTARTS = 3`), and invokes `onRestart`.
5. Direct Node check loading `crates/canvas-core` WASM (or checking `wasm-bindgen` pkg output if built for nodejs, or static contract assertion on `canvas_core.d.ts`) confirms exported `apply_spatial_diff`, `build_render_buffer`, `follow_peer_camera`, `spring_step_camera`, and `compute_gamification_state`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/spatial-worker-client.test.ts`
Expected: FAIL — `fallback-engine.ts` and `rust-parity.ts` still exist; `worker.onerror` not handled.

- [ ] **Step 3: Create `apps/web/src/workers/engine-types.ts` and delete duplicate fallbacks**

- Extract every shared TS interface (`SpatialRect`, `Point2D`, `InkPoint`, `RoutedConnector`, `SearchDocument`, `SearchHit`, `InkProcessResult`, `LayoutNodeInput`, `LayoutEdgeInput`, `LayoutPosition`, `BatchEdgeRequest`, `BatchEdgeResult`, `ExprEvalResult`, `RecognizedShape`, `PinchCameraResult`, `SwipeGesture`, `TaskSummaryInput`, `BoardAnalytics`, `BoardTopoResult`, `SpatialDiffBatch`, `SpatialDiffSummary`, `DataFlowNode`, `DataFlowUpdate`, `GamificationInput`, `AchievementBadge`, `GamificationState`, `CameraState`, `CameraSpringResult`) plus `export const RENDER_BUF_STRIDE = 8;` and `export const NODE_TYPE_IDS` / `packHexColorRgb(hex: string): number` helper into `engine-types.ts` (zero algorithm/fallback code).
- Delete `apps/web/src/workers/fallback-engine.ts` and `apps/web/src/canvas/rust-parity.ts`.

- [ ] **Step 4: Rewrite `apps/web/src/workers/spatial.worker.ts` & `apps/web/src/workers/spatial-client.ts`**

- In `spatial.worker.ts`:
  - Remove all fallback imports. On `init`, load `/wasm/canvas_core.js` and construct `new wasmMod.CanvasCoreEngine()`; if loading fails, reply `{ id, ok: false, error: "Rust/WASM engine failed to initialize" }` (no silent JS fallback!).
  - On `buildRenderBuffer`: `const raw = engine.build_render_buffer(req.minX, req.minY, req.maxX, req.maxY, req.zoom); const owned = raw.slice(); self.postMessage({ id: req.id, ok: true, result: owned, backend: "rust-wasm" }, [owned.buffer]);` — copying out of WASM linear memory before transfer prevents heap detachment!
  - Wire new request types: `followPeerCamera`, `springStepCamera`, `computeFitCamera`, `zoomAtPoint`, `solvePinchZoom`, `computeGamificationState`.
- In `spatial-client.ts`:
  - Re-export `export * from "./engine-types";` so consumers (including Milestone 1 Part B) import RPC types from a single module.
  - Remove all fallback code; `public readonly backend = "rust-wasm" as const;`.
  - Add `private spawnWorker()` attaching `onmessage`, `onerror`, and `onmessageerror`. On error, reject every pending promise with `new Error("Spatial worker crashed")`, terminate the broken worker, increment `restartCount` (if `<= MAX_RESTARTS = 3`), respawn, re-run `init()`, and invoke `this.onRestart?.()` so `useWorkspace` re-syncs the R-Tree.
  - Expose typed methods for every new RPC (`followPeerCamera`, `springStepCamera`, `computeFitCamera`, `zoomAtPoint`, `solvePinchZoom`, `computeGamificationState`).

- [ ] **Step 5: Repoint all web & test imports to `engine-types.ts` and `SpatialWorkerClient`**

Update type imports in `organize.ts`, `renderer.ts`, `CanvasViewport.tsx`, `CommandPalette.tsx`, `BoardInsightsModal.tsx`, `QuestHudModal.tsx`, `MobileWorkspace.tsx`, and `MiniAppNode.tsx`. Replace direct sync calls (`evaluateExpressionLocal`, `classifySwipeLocal`, `recognizeShapeLocal`, `solvePinchZoomLocal`, `computeGamificationLocal`) with `SpatialWorkerClient` calls (or prop callbacks passed down from `CanvasViewport`/`useWorkspace` — e.g. `onEvaluateExpression` on `MiniAppNode`, `onRecognizeShape`/`onClassifySwipe` on `MobileWorkspace`). Repoint `tests/unit/spatial-engine.test.ts` to test compiled Rust/WASM (`target/wasm-node`) instead of `FallbackSpatialEngine`.

- [ ] **Step 6: Verify build, typecheck & tests**

Run: `pnpm run build:wasm && wasm-pack build crates/canvas-core --target nodejs --release --out-dir ../../target/wasm-node && pnpm --filter @velocanvas/web typecheck && pnpm test tests/unit/spatial-worker-client.test.ts tests/unit/spatial-engine.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add -A apps/web/src/ tests/unit/spatial-worker-client.test.ts tests/unit/spatial-engine.test.ts
git commit -m "refactor(wasm): make Rust/WASM mandatory, delete 1637 LOC fallbacks, add zero-copy transferable buffer and worker crash recovery"
```

---

### Task 9: Modular Zustand Stores & Low-Power Mode Auto-Detection

**Files:**
- Create: `apps/web/src/stores/useCameraStore.ts`, `apps/web/src/stores/useSelectionStore.ts`, `apps/web/src/stores/useModeStore.ts`
- Modify: `apps/web/src/app/globals.css`
- Test: `tests/unit/stores.test.ts`

**Interfaces:**
- Consumes: `CameraState` from `apps/web/src/workers/engine-types.ts`, `ToolMode` from `apps/web/src/components/Toolbar.tsx`
- Produces: `useCameraStore`, `useSelectionStore`, `useModeStore` (`WorkspaceMode`, `CompanySegment`, `detectLowPowerHardware`), `html.low-power` CSS rules stripping `backdrop-filter` and transitions.

- [ ] **Step 1: Write the failing test in `tests/unit/stores.test.ts`**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { useCameraStore } from "../../apps/web/src/stores/useCameraStore";
import { useSelectionStore } from "../../apps/web/src/stores/useSelectionStore";
import { detectLowPowerHardware, useModeStore } from "../../apps/web/src/stores/useModeStore";

describe("Modular Zustand stores & Low-Power Mode", () => {
  beforeEach(() => {
    useModeStore.setState({
      mode: "corporate",
      companySegment: "sales",
      lowPower: false,
      autoDetectedLowPower: false,
      lowPowerDismissed: false,
      xpHudEnabled: false,
      focusTargetNodeId: null,
    });
    useCameraStore.getState().resetCamera();
    useSelectionStore.getState().clearSelection();
  });

  it("defaults to corporate mode with XP HUD disabled", () => {
    const s = useModeStore.getState();
    expect(s.mode).toBe("corporate");
    expect(s.xpHudEnabled).toBe(false);
    expect(s.getMaxMountedDomNodes()).toBe(120);
  });

  it("detects weak CPU/RAM and applies DPR 1.0 + DOM cap 40 in low-power mode", () => {
    expect(detectLowPowerHardware({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(true);
    expect(detectLowPowerHardware({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(true);
    expect(detectLowPowerHardware({ hardwareConcurrency: 8, deviceMemory: 16 })).toBe(false);
    useModeStore.getState().setLowPower(true);
    expect(useModeStore.getState().getDprCap()).toBe(1.0);
    expect(useModeStore.getState().getMaxMountedDomNodes()).toBe(40);
  });

  it("auto-enables low-power after >20ms rolling frame time for 3000ms", () => {
    const s = useModeStore.getState();
    s.reportRollingFrameTime(25, 1000);
    expect(useModeStore.getState().lowPower).toBe(false);
    s.reportRollingFrameTime(24, 3500);
    expect(useModeStore.getState().lowPower).toBe(false);
    s.reportRollingFrameTime(26, 4001);
    expect(useModeStore.getState().lowPower).toBe(true);
    expect(useModeStore.getState().autoDetectedLowPower).toBe(true);
  });

  it("manages camera and selection independently", () => {
    useCameraStore.getState().setCamera({ x: 50, y: -20, zoom: 1.5 });
    useSelectionStore.getState().selectNode("n1", false);
    useSelectionStore.getState().selectNode("n2", true);
    expect(useCameraStore.getState().camera.zoom).toBe(1.5);
    expect(Array.from(useSelectionStore.getState().selectedIds)).toEqual(["n1", "n2"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/stores.test.ts`
Expected: FAIL — store modules not found.

- [ ] **Step 3: Implement `useCameraStore.ts`, `useSelectionStore.ts`, `useModeStore.ts` and `html.low-power` CSS**

- `useCameraStore.ts`: holds `camera: { x: -120, y: -120, zoom: 1 }`, `viewportSize: { width: 1280, height: 800 }`, `followingPeerId: number | null`, plus actions (`setCamera`, `setViewportSize`, `setFollowingPeerId`, `resetCamera`).
- `useSelectionStore.ts`: holds `selectedIds: Set<string>`, `selectedEdgeId: string | null`, `activeTool: ToolMode` (default `"select"`), plus actions (`selectNode`, `selectMultiple`, `clearSelection`, `setSelectedEdgeId`, `setActiveTool`).
- `useModeStore.ts`:
  - `detectLowPowerHardware(nav: { hardwareConcurrency?: number; deviceMemory?: number }): boolean`: returns `(hardwareConcurrency !== undefined && hardwareConcurrency <= 4) || (deviceMemory !== undefined && deviceMemory <= 4)`.
  - `reportRollingFrameTime(ms: number, nowMs = performance.now())`: tracks `slowSinceMs: number | null`; resets to `null` when `ms <= 20`; when `nowMs - slowSinceMs >= 3000` and `!lowPowerDismissed`, sets `{ lowPower: true, autoDetectedLowPower: true }`.
  - `getDprCap()` → `lowPower ? 1.0 : Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2)`.
  - `getMaxMountedDomNodes()` → `lowPower ? 40 : 120`.
  - Persist `theme`, `soundEnabled`, `companySegment`, and manual `lowPower` choice under `velocanvas_prefs` in `localStorage` (default `mode: "corporate"`, `xpHudEnabled: false`, `soundEnabled: false`).
- In `apps/web/src/app/globals.css`: add `html.low-power * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }` and `html.low-power .vc-animate-pop, html.low-power .vc-animate-slide-left, html.low-power .vc-animate-slide-right, html.low-power .vc-animate-slide-up { animation: none !important; }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test tests/unit/stores.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/stores/ apps/web/src/app/globals.css tests/unit/stores.test.ts
git commit -m "feat(state): add modular Zustand stores (camera, selection, mode) with Low-Power auto-detection"
```

---

### Task 10: React-Free `CanvasEngineController`, Incremental Spatial Diff Wiring & Decomposing `CanvasViewport.tsx`

**Files:**
- Create: `apps/web/src/canvas/engine-controller.ts`
- Modify: `apps/web/src/canvas/renderer.ts`, `apps/web/src/nodes/NodeOverlayLayer.tsx`, `apps/web/src/hooks/useWorkspace.ts`, `apps/web/src/canvas/CanvasViewport.tsx`
- Test: `tests/unit/engine-controller.test.ts`

**Interfaces:**
- Consumes: `useCameraStore`, `useSelectionStore`, `useModeStore`, `SpatialWorkerClient`, `VeloCanvasDoc.subscribeDelta`, `RENDER_BUF_STRIDE = 8`, `renderCanvasFrame`
- Produces: `CanvasEngineController` (`attach`, `detach`, `markDirty`, `updateRenderInputs`, `setActiveAnimations`, `setDimmedPredicate`, `flyTo`, `getLastFrameTimeMs`), updated `useWorkspace(roomId, initialTemplate?, options?)` exposing `crdtDoc` ref and `readOnly` flag, decomposed `CanvasViewport.tsx` with zero infinite or 60 FPS React loops.

- [ ] **Step 1: Write the failing test in `tests/unit/engine-controller.test.ts`**

With mocked `requestAnimationFrame`, `cancelAnimationFrame`, `ResizeObserver`, and minimal fake `<canvas>` 2D context:
1. Attaching and remaining idle triggers **0** additional `rAF` calls after the initial paint (`idle rAF === 0`).
2. Calling `markDirty()` three times before the next tick schedules exactly **1** `rAF` call.
3. `canvas.width` and `canvas.height` are assigned **only** inside the `ResizeObserver` callback — never inside `renderFrame()` — and respect `lowPower` DPR cap (`1.0` vs `2.0`).
4. When `lowPower === true` and `hasAnimatedEdges === true`, animated edge frames are skipped/static (no continuous 60 FPS loop).
5. `reportFrameTime` callback is throttled to `>= 500 ms` intervals (never fired on every frame).
6. Camera spring `flyTo` handles tab-resume large `dt` gracefully without producing `NaN`, and `flyTo(target, 0)` snaps instantaneously to `target` without scheduling a spring loop.
7. `setDimmedPredicate(fn)` forwards the predicate into `renderCanvasFrame` and marks the controller dirty (so Focus mode dims non-focused Canvas2D LOD cards to `0.12`).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/engine-controller.test.ts`
Expected: FAIL — `engine-controller.ts` does not exist.

- [ ] **Step 3: Implement `apps/web/src/canvas/engine-controller.ts`**

- Own `ResizeObserver` (only place `canvas.width = Math.floor(w * dpr)` and `canvas.height = Math.floor(h * dpr)` execute; re-applies when `lowPower` changes via store subscription).
- Maintain `dirty = false`, `rafId: number | null = null`, `animActive = false`, `dimmedPredicate: ((nodeId: string) => boolean) | null = null`, `flyTarget: { target: CameraState; velocity: CameraState } | null = null`, and `lastTelemetryAt = 0`.
- Implement `setDimmedPredicate(fn: ((nodeId: string) => boolean) | null): void` storing the predicate and calling `markDirty()`.
- Implement `flyTo(target: CameraState, durationMs = 420): void`: if `durationMs === 0` (used by `lowPower` / `prefers-reduced-motion`), clear `flyTarget`, set `camera` immediately via `useCameraStore.getState().setCamera(target)`, and call `markDirty()`; otherwise initialize `flyTarget` and schedule frames.
- `scheduleFrame()`: no-op if `rafId !== null`; calls `requestAnimationFrame(tick)`.
- `tick(now)`: clears `rafId`, steps active `flyTarget` (using clamped `dt <= 0.05` spring math), draws `renderCanvasFrame(...)` with `renderBuffer` (stride-8 `Float32Array`), `lowPower`, `dimmedPredicate`, and `animTimeSec = lowPower ? 0 : (now - startTime) / 1000`, tracks exponential moving average frame time, invokes `onTelemetry` + `useModeStore.getState().reportRollingFrameTime` at most once every `500 ms`, and re-schedules **only** if `dirty || flyTarget !== null || (animActive && !lowPower)`. (When `lowPower` is true and `edgeStepFps = 0`, idle CPU is strictly `0%`.)

- [ ] **Step 4: Update `renderer.ts`, `NodeOverlayLayer.tsx`, and `useWorkspace.ts`**

- In `renderer.ts`: accept optional `renderBuffer?: Float32Array` (stride-8), `lowPower?: boolean`, and `dimmedPredicate?: ((nodeId: string) => boolean) | null`; when `useLodCards && renderBuffer && renderBuffer.length >= 8`, draw LOD rectangles directly from the transferred buffer loop (`i += 8`) without map lookups; when `lowPower`, skip `lineDashOffset` animation and `shadowBlur`.
- In `NodeOverlayLayer.tsx`: accept `maxMountedDomNodes?: number` (default `120`) and `readOnly?: boolean`. Suppress drag/resize/connect/delete controls when `readOnly` is true.
- In `useWorkspace.ts`:
  - Accept optional `{ ticket?: string; readOnly?: boolean; onAuthError?: (code: number, reason: string) => void }`.
  - Subscribe to `crdtDoc.subscribeDelta(delta)`: build `SpatialDiffBatch` (`upserts` only for `delta.upsertedIds` / `delta.geometryChangedIds`, `removes` only for `delta.removedIds`), call `spatial.applySpatialDiff(batch)` instead of `bulkLoad`, and only re-index search documents for changed IDs (falling back to full `bulkLoad` only on initial boot and `spatial.onRestart`).
  - Expose `crdtDoc: docRef` so Milestone 1 Part B can access `cueRulesArray` and `replaceFromYjsSnapshot`.

- [ ] **Step 5: Refactor `apps/web/src/canvas/CanvasViewport.tsx`**

- Delete the infinite `setFrameTimeMs` `useEffect` (lines 470–515) and the 60 FPS `setAnimTimeSec` `useEffect` (lines 392–403).
- Replace camera/selection/mode/lowPower/theme/sound `useState` hooks with `useCameraStore`, `useSelectionStore`, and `useModeStore`.
- Sync `document.documentElement.classList.toggle("low-power", lowPower)` and run `detectLowPowerHardware(navigator)` once on mount.
- Instantiate `CanvasEngineController` once in a `useEffect`, forwarding snapshot/edges/selection/peers/renderBuffer updates via `controller.updateRenderInputs(...)` (without triggering React state updates during pan/zoom/animation!).
- Fix Follow-Me math (lines 217–226) to delegate to `spatialWorker.current.followPeerCamera(peer.cursor.x, peer.cursor.y, w, h, zoom)` (or exact `cam.x = peer.cursor.x - w / (2 * zoom)`).
- Remove client-only `?mode=view` shortcut bypass (line 204); derive `readOnly` solely from verified session/ticket role (`role === "viewer"`) or explicit read-only prop. Pass `readOnly` to `NodeOverlayLayer`, `CodeCellNode`, `ContextMenu`, `TopBar`, and guard all mutation callbacks (`createNode`, `patchNode`, `deleteNodes`, `upsertEdge`, `deleteEdge`, `addStroke`, `undo`, `redo`).
- Add a dismissible Low-Power Auto-Detect banner (`autoDetectedLowPower && lowPower && !lowPowerDismissed`).
- Update telemetry HUD (`frameTimeMs`) via a `500 ms` throttled ref/callback from `CanvasEngineController` (never inside a render effect).

- [ ] **Step 6: Build, typecheck, lint & run tests**

Run: `pnpm run typecheck && pnpm run lint && pnpm test tests/unit/engine-controller.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/canvas/engine-controller.ts apps/web/src/canvas/renderer.ts apps/web/src/canvas/CanvasViewport.tsx apps/web/src/nodes/NodeOverlayLayer.tsx apps/web/src/hooks/useWorkspace.ts tests/unit/engine-controller.test.ts
git commit -m "perf(canvas): replace React render loops with imperative CanvasEngineController, wire applySpatialDiff, and enforce readOnly"
```

---

### Task 11: Real CI Pipeline & 10k-Node / Drag Frame-Time Benchmarks

**Files:**
- Delete: `scripts/verify-core.mjs`
- Modify: `.github/workflows/ci.yml`, `package.json`, `tests/benchmarks/spatial-10k.bench.ts`, `tests/e2e/multiplayer-sync.spec.ts`
- Create: `tests/e2e/security-and-readonly.spec.ts`

**Interfaces:**
- Consumes: Real `crates/canvas-core` WASM build, hardened `apps/sync-server`, `apps/web` Next.js build, `tests/playwright.config.ts`
- Produces: Failing-on-regression CI workflow (zero `|| pnpm install`, zero string-match script), real Rust/WASM benchmarks, real E2E multiplayer + security specs.

- [ ] **Step 1: Delete `scripts/verify-core.mjs` and remove `verify:core` from `package.json`**

Ensure `.github/workflows/ci.yml` runs NO string-matching checks and NO `|| pnpm install` fallback.

- [ ] **Step 2: Rewrite `tests/benchmarks/spatial-10k.bench.ts` against real compiled Rust/WASM**

Benchmark `CanvasCoreEngine` against the compiled Node WASM bundle built to `target/wasm-node` (`wasm-pack build crates/canvas-core --target nodejs --release --out-dir ../../target/wasm-node`, matching Task 8 Step 6 and Step 4 CI):
- `bulk_load` 10,000 nodes
- `apply_spatial_diff` dragging 1 node (`O(log n)`)
- `apply_spatial_diff` dragging 50 nodes (`O(k log n)`)
- `viewport_cull` across 10,000 nodes (`< 16.6 ms`)
- Stride-8 `build_render_buffer` across 10,000 nodes

- [ ] **Step 3: Update `tests/e2e/multiplayer-sync.spec.ts` and create `tests/e2e/security-and-readonly.spec.ts`**

- In `multiplayer-sync.spec.ts`: assert `[data-engine-backend="rust-wasm"]` is visible (proving real Rust/WASM loaded, zero silent JS fallback), attach `page.on("request")` asserting zero requests to `cdnjs.cloudflare.com`, attach `page.on("pageerror")` asserting zero uncaught exceptions, and verify two tabs converge offline→online using tickets from `POST /tickets` (test server launched with `ALLOW_ANONYMOUS_ROOMS=true ALLOWED_ORIGINS=http://localhost:3000`).
- In `security-and-readonly.spec.ts`: verify `?mode=view` does NOT bypass `ROOM_PASSCODE` on WS upgrade (`403`), verify `CodeCellNode` has no Run button by default (`allowCodeExecution=false`), and verify response headers on `/` include `content-security-policy`, `x-frame-options: DENY`, and `x-content-type-options: nosniff`.

- [ ] **Step 4: Rewrite `.github/workflows/ci.yml`**

Configure exact sequential/parallel CI steps (all strict, zero `|| true`):
1. `actions/checkout@v4`
2. `dtolnay/rust-toolchain@stable` (`targets: wasm32-unknown-unknown`) + `jetli/wasm-pack-action@v0.4.0`
3. `cargo test --all-targets` (`crates/canvas-core`)
4. `wasm-pack build crates/canvas-core --target web --release --out-dir ../../apps/web/public/wasm`
5. `wasm-pack build crates/canvas-core --target nodejs --release --out-dir ../../target/wasm-node`
6. `actions/setup-node@v4` (`node-version: 22`) + `pnpm/action-setup@v4` (`version: 9.12.0`)
7. `pnpm install --frozen-lockfile`
8. `pnpm run copy-pdf-worker`
9. `pnpm run lint`
10. `pnpm run typecheck`
11. `pnpm test`
12. `pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/sync-server build && pnpm --filter @velocanvas/web build`
13. `pnpm run test:bench`
14. `pnpm exec playwright install --with-deps chromium && pnpm run test:e2e`

- [ ] **Step 5: Run full local verification suite**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml && pnpm run build && pnpm run lint && pnpm run typecheck && pnpm test && pnpm run test:bench`
Expected: Every command exits `0` with zero failures.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/ci.yml package.json tests/benchmarks/spatial-10k.bench.ts tests/e2e/
git rm scripts/verify-core.mjs
git commit -m "ci: replace verify-core theater with real Rust/WASM, lint, typecheck, Vitest, benchmark, and Playwright E2E pipeline"
```

---

## Self-Review Check (Inline)

1. **Spec coverage:** Every Milestone 1 Part A requirement in the approved spec is mapped to a task: `CodeCellNode` sandbox (Task 2), `?pass=`/`?mode=view` removal + `ALLOWED_ORIGINS` + signed tickets + `viewer` role enforcement (Tasks 3–4), hardened streaming magic-byte blob store with `nosniff`/`attachment` (Task 5), `next` CVE-2025-29927 upgrade + CSP/HSTS/XFO/nosniff + local `pdf.worker.min.mjs` + MIT `LICENSE` + VeloCanvas branding (Task 1), nested Yjs CRDT v2 + `BoardDelta` + v1→v2 IDB reader + serialized compaction (Task 6), `RoomManager` `loadingRooms` + 60s eviction + 2 MiB `maxPayload` + 25s ping/pong + `1008` rate limit + SHA-256 atomic writes + redundant full-doc upload removed (Tasks 3–4), mandatory WASM + delete 1,637 LOC duplicates + `worker.onerror` restart (Task 8), `apply_spatial_diff` + stride-8 transferable `build_render_buffer` + `camera.rs` fixed Follow-Me math (Tasks 7, 8, 10), React-free `CanvasEngineController` + kill infinite/60 FPS loops + modular Zustand stores + Low-Power Mode (Tasks 9–10), real CI + 10k-node/drag benchmarks (Task 11).
2. **Step scan:** Every step specifies exact file paths, signatures, commands, and assertions without TBDs or full-file code transcripts.
3. **Type consistency:** `BoardRole`, `AuthSession`, `WsTicketPayload`, `StorageAdapter`, `BoardDelta`, `VeloCanvasDoc`, `SpatialWorkerClient`, `useModeStore`, `useCameraStore`, `useSelectionStore`, `CanvasEngineController`, and `RENDER_BUF_STRIDE = 8` match verbatim across Tasks 3–11 and the `Exported Cross-Plan Interfaces` table.
4. **Review Focus:** All 5 failure modes are listed at the top and pinned to explicit tests in Tasks 2, 4, 5, 6, 7, 8, and 10.
5. **Proportion:** Concise signatures + targeted test assertions only; significantly tighter than implementation code.
