# VeloCanvas (ex-ADHDboardV1) — Strict V2 Audit, Scorecard & Commercial Roadmap

**Audit Date:** 2026-12-27
**Audited Branch:** `feat/velocanvas-v2` (post-overhaul commit `deef38b`, 46,562 LOC across `apps/`, `packages/`, `crates/`, `ee/`, `deploy/`)
**Methodology:** Direct line-by-line inspection of the rebuilt codebase, security controls, build/lockfile state, browser runtime contracts, deployment manifests, and B2B buyer readiness — with zero rubber-stamping of newly written code.

---

## 1. Executive Scorecard (Before vs. After Overhaul)

| Dimension | V1 Audit | V2 Score | V2 Grade | Honest Verdict |
| :--- | :---: | :---: | :---: | :--- |
| **1. Security & Authentication** | F (18/100) | **72 / 100** | **C+** | Massive leap (eliminated `new Function` RCE, `?mode=view` passcode bypass, unauthenticated XSS blob store, `cdnjs` CDN). **Held back** by unauthenticated `/api/ai/cue-deck` (Ollama loopback abuse), unsigned OIDC state cookie + unchecked `nonce`, `'unsafe-inline'` CSP, and main-thread freeze risk in `CodeCellNode` `srcdoc`. |
| **2. Rust/WASM & Low-End Performance** | D (38/100) | **81 / 100** | **B** | Deleted 1,637 LOC duplicate TS fallbacks, fixed infinite `setFrameTimeMs` & 60 FPS `setAnimTimeSec` React storms, built `< 100 µs` Rust `cue_engine.rs`, stride-8 transferable `render_buf.rs`, `apply_spatial_diff`, `CanvasEngineController`, and Low-Power auto-detect. **Held back** by uncompiled WASM in offline VM, duplicated spring physics in `engine-controller.ts`, and 2,506-line `CanvasViewport.tsx`. |
| **3. CRDT & Sync Infrastructure** | D+ (45/100) | **82 / 100** | **B** | Nested Yjs CRDT v2 (`Y.Map`/`Y.Text`/`Y.Array`), `BoardDelta`, v1→v2 reader, `loadingRooms` split-brain fix, 60s idle eviction, `2 MiB` cap, 25s heartbeat, Postgres/S3/Redis adapters, and Prometheus `/metrics`. **Held back** by zero live load/chaos testing against real Postgres/Redis yet. |
| **4. Live Meeting Co-Pilot & AI** | N/A | **70 / 100** | **C+** | Strong architecture (Rust `< 0.1 ms` cues, Animated Cue Stage, `1–9` quick switch, Pin/`"⚡ Up Next"`, Private Pop-Out HUD, AI Deck Builder, Dry-Run Simulator, MV3 Chrome caption extension). **Held back** by broken browser bare-specifier `webpackIgnore` imports in `zoom-transport.ts` & `livekit-transport.ts` and missing live semantic intent matching. |
| **5. UX, Modes & Accessibility (WCAG)** | D- (25/100) | **74 / 100** | **C+** | ARIA/role coverage jumped **3 → 575**, real focus traps, 4 clean workspace modes, 5 company-type tabs, real GFM Markdown + DOMPurify, valid PWA icons. **Held back** by missing `/login`, `/dashboard`, and `/settings` frontend pages for the 23 newly built B2B API routes. |
| **6. Code Quality & Maintainability** | D+ (42/100) | **61 / 100** | **C-** | Clean open-core `ee/` separation and strict module boundaries, **but** codebase doubled to 46.5k LOC and God files actually *grew* (`CanvasViewport.tsx`: 2,092 → **2,506 LOC**; `TopBar.tsx`: 749 → **1,003 LOC**; `crdt-doc.ts`: 164 → **1,171 LOC**). |
| **7. Build, Lockfile & Test Verification** | D (35/100) | **48 / 100** | **D+** | Real CI workflow, ESLint 9 (`jsx-a11y`, `no-new-func`), and thorough Vitest/Playwright/Rust test files are written — **HOWEVER `pnpm-lock.yaml` is stale (0 diff!)**, which guarantees `--frozen-lockfile` CI & Docker failure on first run, and zero full `tsc`/`next build`/`vitest`/`wasm-pack` run has executed yet. |
| **8. Enterprise & Deployment Readiness** | F (15/100) | **76 / 100** | **C+** | Real Postgres 16 DDL (`docker-entrypoint-initdb.d` wired!), 5-role RBAC, Docker Compose appliance + Caddy/Nginx + backup script, Helm chart, isolated `ee/` SAML/SCIM/SIEM. **Held back** by stale lockfile in Dockerfiles, no billing/seat metering, and no admin UI. |
| **9. B2B Product & Commercial Viability** | C- (50/100) | **83 / 100** | **B+** | Rebranded cleanly to **VeloCanvas**, zero fake E2EE/workflow theater, sharp category-creating wedge (Bot-free Live Call Cue Deck + Rust low-end speed + EU/sovereign self-hosting), honest `GAME_CHANGERS.md` across 5 company segments. |

### **Weighted Overall Score: `71 / 100` (Grade: `C+` — Strong Pre-Alpha / Design-Partner Candidate, NOT Yet Production-Verified)**
*(Up from `33 / 100 (F)` in V1. The architecture is now legitimately enterprise-shaped — the remaining gap is **compilation/lockfile verification**, **5 specific security/runtime bugs**, **missing B2B frontend pages**, and **decomposing the giant UI files**.)*

---

## 2. What Improved Dramatically (Verified Wins)

- **Zero critical RCE / auth-bypass theater left in core paths:** `new Function` is gone (`CodeCellNode.tsx`), `?pass=` / `?mode=view` bypass is gone (`apps/sync-server/src/index.ts`), `cdnjs.cloudflare.com` is gone (`PdfNode.tsx`), fake `WorkflowRunnerApp` is gone (`MiniAppNode.tsx`), `scripts/verify-core.mjs` theater is gone, and fake E2EE badges are zero.
- **True Rust-first single source of truth:** Deleted 1,637 LOC of duplicated TS engines (`fallback-engine.ts` & `rust-parity.ts`), wired incremental `apply_spatial_diff` + zero-copy stride-8 `build_render_buffer`, and proved `< 100 µs` execution for 200 programmed call cue rules in standalone `rustc -O3` tests.
- **Accessibility jump:** ARIA/role instrumentation jumped from **3** occurrences in V1 to **575** occurrences across `apps/web/src/`, plus reusable modal focus traps (`useFocusTrap.ts`) and `prefers-reduced-motion` / `html.low-power` styling.
- **Real enterprise backbone:** Postgres 16 DDL + Drizzle schema (`packages/db`), 5-role RBAC, 23 App Router API routes, isolated `ee/enterprise/` (with `core-without-ee` CI job), MV3 Chrome Extension for Meet/Teams captions (`apps/caption-extension/`), root `docker-compose.yml` (passing `docker compose config --quiet`), and Kubernetes Helm chart.

---

## 3. Brutally Honest Remaining Defects (Must Fix Before Any Customer Pilot)

### P0 — Build & Runtime Blockers (Will Fail Immediately on First Run)

1. **Stale `pnpm-lock.yaml` Breaks CI & Both Dockerfiles Immediately**
   - **Evidence:** `git diff 4e78ac6..HEAD -- pnpm-lock.yaml` is **0 lines**, while ~18 new packages (`zustand`, `marked`, `dompurify`, `jose`, `zod`, `pg`, `ioredis`, `@aws-sdk/client-s3`, `drizzle-orm`, `eslint`, `eslint-plugin-jsx-a11y`, `@velocanvas/db`, `@velocanvas/caption-extension`) were added to `package.json` files offline.
   - **Impact:** `.github/workflows/ci.yml`, `apps/web/Dockerfile`, and `apps/sync-server/Dockerfile` all execute `pnpm install --frozen-lockfile`, which will **fail 100% of the time** until `pnpm install` regenerates `pnpm-lock.yaml` on a connected machine.
   - **Fix:** Run `pnpm install` online, commit `pnpm-lock.yaml` (and `ee/enterprise/pnpm-lock.yaml`), then run the full `pnpm build:wasm && pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass to squash first-compile TypeScript/Next.js/Drizzle friction.

2. **Broken Browser Dynamic Imports in `zoom-transport.ts` & `livekit-transport.ts`**
   - **Evidence:**
     - [`apps/web/src/meeting/zoom-transport.ts#L114-L116`](apps/web/src/meeting/zoom-transport.ts#L114-L116): `const modId = "@zoom/meetingsdk/embedded"; await import(/* webpackIgnore: true */ modId)`
     - [`apps/web/src/meeting/livekit-transport.ts#L115-L117`](apps/web/src/meeting/livekit-transport.ts#L115-L117): `const modId = "livekit-client"; await import(/* webpackIgnore: true */ modId)`
   - **Impact:** In real browsers (without a browser Import Map), `/* webpackIgnore: true */` leaves bare npm package specifiers untouched, so clicking **Join Zoom** or **Join LiveKit** will **always throw `TypeError: Failed to resolve module specifier`**! Neither SDK is even listed in `apps/web/package.json`.
   - **Fix:** Add `@zoom/meetingsdk` and `livekit-client` to `apps/web/package.json` and use standard static-string dynamic `import("@zoom/meetingsdk/embedded")` / `import("livekit-client")` (without `webpackIgnore: true`) so Webpack creates lazy-loaded async chunks (still 0 KB on initial page load!).

3. **Zero Full-Stack Compilation Verification Yet (Offline VM Risk)**
   - **Evidence:** Standalone `rustc` and Node 22 `--experimental-strip-types` syntax checks passed, **but** full `tsc --noEmit`, `next build`, `wasm-pack build`, `vitest`, and `playwright` could not run offline.
   - **Likely first-compile friction points:** `marked` v15 sync/async return typing (`marked.parse(..., { async: false })`), `DOMPurify` SSR import in Next.js App Router (`isomorphic-dompurify` or dynamic browser guard), Drizzle `customType` binary typing, and `apps/web/public/wasm` / `public/pdfjs` asset availability.

### P1 — High Security Findings (Will Fail Enterprise Pen-Test)

4. **Unauthenticated `/api/ai/cue-deck` Open Proxy & Internal Ollama GPU Abuse**
   - **Evidence:** [`apps/web/src/app/api/ai/cue-deck/route.ts#L59-L111`](apps/web/src/app/api/ai/cue-deck/route.ts#L59-L111) never calls `requireSession(req)` and has zero rate limiting.
   - **Impact:** Any anonymous caller can (a) send `provider: "ollama"` with **no API key** and burn a self-hosted company's private Ollama GPU server (`http://127.0.0.1:11434` / `OLLAMA_BASE_URL`), or (b) abuse the Next.js server as an unauthenticated outbound HTTPS relay to arbitrary public `baseUrl` hosts.
   - **Fix:** Require `requireSession(req)` (unless explicit `ALLOW_ANONYMOUS_AI_PROXY=true` dev flag), restrict `baseUrl` to known provider hosts or admin-configured `AI_ALLOWED_BASE_URLS`, and enforce per-user sliding-window rate limits (e.g., 10 req/min).

5. **Unsigned OIDC State Cookie & Unverified OIDC `nonce`**
   - **Evidence:** [`apps/web/src/app/api/auth/oidc/[provider]/callback/route.ts#L78-L95`](apps/web/src/app/api/auth/oidc/%5Bprovider%5D/callback/route.ts#L78-L95) parses `OIDC_COOKIE_NAME` from raw `base64url(JSON)` without HMAC/AEAD integrity verification, and `tx.nonce` (line 20) is never validated against the IdP `id_token` claim.
   - **Impact:** Vulnerable to subdomain cookie-tossing (an attacker controlling a sibling subdomain can plant a forged `tx` cookie with controlled `state`, `codeVerifier`, and `redirectTo`) and OIDC token replay.
   - **Fix:** Sign/encrypt the OIDC transaction cookie using `encryptSecret`/`signSessionToken` (already built in `lib/security/crypto.ts`!) and verify `id_token` signature (via IdP JWKS) + `nonce` claim.

6. **Permissive CSP (`script-src 'unsafe-inline'` & `connect-src http: https:`)**
   - **Evidence:** [`apps/web/next.config.ts#L6-L18`](apps/web/next.config.ts#L6-L18).
   - **Impact:** `'unsafe-inline'` weakens XSS mitigation in strict enterprise security scans, and `connect-src http: https:` permits silent data exfiltration to arbitrary domains.
   - **Fix:** Move CSP generation into Next.js `middleware.ts` with per-request cryptographic `nonce` + `'strict-dynamic'`, and scope `connect-src` via `NEXT_PUBLIC_SYNC_WS_URL`, `NEXT_PUBLIC_SYNC_HTTP_URL`, S3/R2 origin, and optional LiveKit/Zoom domains.

7. **`CodeCellNode` Synchronous Infinite Loop Still Freezes the Tab**
   - **Evidence:** [`apps/web/src/nodes/CodeCellNode.tsx#L98-L147`](apps/web/src/nodes/CodeCellNode.tsx#L98-L147).
   - **Impact:** An opaque-origin `iframe srcdoc` isolates origin/cookies/DOM cleanly, **but** shares the parent tab's main UI thread in browsers. A malicious or accidental `while (true) {}` freezes the entire board and prevents the `1000 ms` `setTimeout` from firing.
   - **Fix:** Execute user JS inside a dedicated Web Worker spun up inside the opaque-origin iframe (or a `null`-origin sandboxed Worker) and call `worker.terminate()` on timeout.

### P2 — Architectural & Product Gaps

8. **God Components Grew Instead of Shrinking**
   - **Evidence:**
     - [`apps/web/src/canvas/CanvasViewport.tsx`](apps/web/src/canvas/CanvasViewport.tsx): **2,506 LOC** (was 2,092 LOC)
     - [`packages/sync/src/crdt-doc.ts`](packages/sync/src/crdt-doc.ts): **1,171 LOC** (was 164 LOC)
     - [`apps/web/src/components/TopBar.tsx`](apps/web/src/components/TopBar.tsx): **1,003 LOC** (was 749 LOC)
     - [`apps/web/src/components/MobileWorkspace.tsx`](apps/web/src/components/MobileWorkspace.tsx): **998 LOC** (was 846 LOC)
   - **Impact:** High cognitive load, brittle merge conflicts, slower onboarding for new engineers, and risk of subtle React re-render cascades inside `CanvasViewport.tsx`.

9. **Backend B2B Control Plane Has Zero Frontend UI Pages Yet**
   - **Evidence:** All 23 backend routes exist (`/api/auth/*`, `/api/orgs`, `/api/workspaces`, `/api/boards`, `/api/webhooks`, `/api/integrations/*`, `/api/scim/*`), **but** `apps/web/src/app/` only has `/` (`page.tsx`) and `/room/[roomId]` (`page.tsx`) — there is **no `/login`, `/dashboard` (Org/Workspace/Member/RBAC manager), `/settings/integrations`, or `/settings/webhooks` UI**!

10. **Duplicate Spring Physics & Incomplete Live Semantic Intent Matching**
    - [`apps/web/src/canvas/engine-controller.ts#L43-L64`](apps/web/src/canvas/engine-controller.ts#L43-L64) duplicates `stepAxis()` in TS rather than using `camera.rs` (good for zero-latency sync `rAF`, so either remove unused `spring_step_camera` from Rust or batch-run WASM synchronously on the main thread for tiny camera math).
    - `CallCueRule` supports `intentPrompt`, **but** during a live call only exact/synonym Rust keyword matching (`cue_engine.rs`) runs — live throttled semantic intent classification (triggering `pricing` when a prospect says *"this feels out of our Q3 budget"* without saying *"pricing"*) is not wired yet.

---

## 4. What to Improve (Prioritized Action Plan)

### Immediate (Week 1 — Unblock First Green Build & Security Pass)
1. **Regenerate `pnpm-lock.yaml`** (`pnpm install`), build WASM (`pnpm build:wasm && pnpm build:wasm:node`), and make `core-ci` + `core-without-ee` pass 100% green on GitHub Actions.
2. **Fix the 4 P1 security items:**
   - Gate `POST /api/ai/cue-deck` with `requireSession` + rate limit + admin-only `OLLAMA_BASE_URL` allowlist.
   - Sign/encrypt `OIDC_COOKIE_NAME` and verify OIDC `id_token` `nonce` + JWKS.
   - Move `CodeCellNode` optional runner to a terminable Worker inside the opaque iframe.
   - Upgrade CSP to `middleware.ts` nonce-based `script-src` and scoped `connect-src`.
3. **Fix Zoom & LiveKit browser lazy-loading:** Add `@zoom/meetingsdk` and `livekit-client` to `apps/web/package.json` and remove `webpackIgnore: true` so Webpack emits real lazy chunks.
4. **Add Database Migration Runner:** Don't rely solely on Postgres first-boot `/docker-entrypoint-initdb.d/0001_init.sql` (which never runs on upgrades!). Add `pnpm db:migrate` (Drizzle Kit / versioned SQL runner) executed automatically in an init container / startup hook.

### Short-Term (Weeks 2–3 — Code Health & Missing B2B UI)
5. **Decompose the 4 God Files:**
   - Split `CanvasViewport.tsx` (2,506 LOC) into: `usePointerGestures.ts`, `useCanvasActions.ts`, `CanvasModalsHost.tsx`, and a `< 350 LOC` `CanvasViewport.tsx` shell.
   - Split `crdt-doc.ts` (1,171 LOC) into `crdt-v2-codec.ts`, `crdt-v1-migrator.ts`, and `crdt-doc.ts` (`< 350 LOC`).
   - Split `TopBar.tsx` (1,003 LOC) into `ModeSwitcherBar.tsx`, `ExportMenu.tsx`, `PeerPresenceMenu.tsx`, and `TopBar.tsx`.
6. **Build the Missing B2B App Pages:**
   - `/login` (Google/Microsoft/GitHub OIDC buttons + Email Magic-Link form).
   - `/dashboard` (Org selector, Workspace/Folder tree, Board cards with thumbnails, Member & RBAC role table, Share Link audit list).
   - `/settings` (BYOK AI/Ollama settings, Webhook manager with delivery logs, Jira/Linear/GitHub/Slack OAuth connect cards, `ee/` SAML/SCIM/Audit log viewer).
7. **Real Load & Low-End Device Benchmarking:** Run automated Lighthouse + Playwright CPU-throttled (`4x` / `6x` slowdown) benchmarks on real 1,000- and 10,000-node boards and publish real measured numbers into `GAME_CHANGERS.md` (replacing "engineered design budget" targets with verified telemetry!).

---

## 5. What to Change (Strategic & Architectural Refinements)

1. **Change `apps/web` Rendering Strategy for Large Boards (Optional WebGL/Canvas2D Hybrid Split):**
   - Right now, above `DOM_LOD_THRESHOLD`, up to 120 React DOM nodes mount simultaneously. Moving static Sticky Notes, Frames, and Shapes to **pure Canvas2D rendering (with a single overlaid `<textarea>` only on the 1 actively edited card!)** cuts DOM node count by **90%+**, making 4 GB Chromebooks feel native-app fast even at 100% zoom.
2. **Change the Repo Name & GitHub Identity:**
   - The GitHub repo is still `Djaleledine/ADHDboardV1` (`master` branch) while the product is now **VeloCanvas**. Rename the repo (or create a clean `velocanvas` org/repo) before sending links to enterprise security reviewers.
3. **Change Sync Server Scale Path — Consider Rust `yrs` Sync Server Long-Term:**
   - Right now `apps/sync-server` runs Node.js (`yjs`). It's solid up to thousands of concurrent users per replica with Redis Pub/Sub, **but** if you want to lean even harder into the "Rust-First Sovereign Appliance" moat (single 15 MB binary, 10× lower RAM per room), a future Milestone 4 migration of `apps/sync-server` to Rust (`axum` + `yrs`) would be an incredible technical differentiator.
4. **Change `ee/enterprise` SAML Verification Before Selling Enterprise Deals:**
   - Hand-rolled SAML XML validation (`ee/enterprise/src/saml.ts`) is notoriously high-risk against subtle XML canonicalization / comment-injection CVEs. Before signing a paid SAML contract, battle-test it with the official **SAML Raider** / **saml-test-suite** vectors or back it with a heavily audited SAML library (`@node-saml/node-saml` or Jackson/BoxyHQ).

---

## 6. High-ROI New Features to Add (To Close $15k–$100k B2B Contracts)

### Tier 1 — Revenue & Deal-Closing Multipliers
1. **Live Hybrid Semantic Intent Cue Trigger (Rust + Throttled LLM):**
   - Today: Rust matches exact words/synonyms (`"pricing"`, `"security"`).
   - Upgrade: Every 5–8 seconds of rolling transcript (opt-in, async, non-blocking), send a tiny 100-token sliding window to a fast model (Haiku / Gemini Flash / local Ollama 3B) to match `CallCueRule.intentPrompt` (e.g., *"prospect expresses timeline hesitation"* → surfaces the Implementation Timeline Battlecard automatically even if the word *"timeline"* was never spoken!).
2. **1-Click Importers (Miro `.rtb`/API, Excalidraw `.excalidraw`, Mermaid, Markdown Folders):**
   - The #1 objection in B2B whiteboard switching is *"we have 400 boards in Miro."* A lossless Excalidraw + Mermaid + Miro board importer turns a 6-month migration into a 5-minute pilot.
3. **Stripe Self-Serve Billing, Seat Metering & Plan Entitlements:**
   - Wire Stripe Checkout + Customer Portal + webhook sync (`orgs.plan`, `seat_limit`, board/storage quotas) so Team SaaS (`$14/seat/mo`) can collect revenue automatically on Day 1.
4. **Post-Call CRM & Issue Tracker Push (HubSpot, Salesforce, Linear, Jira):**
   - Right after a Sales call ends in Meeting Co-Pilot, 1-click **"Push Call Notes, Triggered Objections & Action Items → HubSpot Deal / Linear Cycle"** turns VeloCanvas from a nice-to-have whiteboard into a daily revenue system of record.

### Tier 2 — Viral Team Adoption & Workshop Polish
5. **Interactive Workshop Toolkit (Built for Agencies & Product Teams):**
   - Anonymous **Dot Voting** (3–5 votes per participant, reveal timer), **Shared Facilitation Timer**, **Laser Pointer** (ephemeral fading trail over Awareness), **Emoji Reactions**, and **Bring Everyone to Me** (broadcast viewport jump).
6. **Connector & Diagram Ergonomics (Lucidchart/FigJam Parity):**
   - Shape library (Diamond decision nodes, Cylinder DBs, Cloud/Service icons, Swimlanes), auto-growing sticky notes, multi-select group/ungroup, copy/paste screenshots & clipboard images directly onto the canvas (uploading straight into the authenticated Blob Store), and **PDF/Slide Deck Export** from Presentation Frames.
7. **In-Canvas Visual Diffs for Time-Travel Checkpoints:**
   - Highlight added (green), moved (blue), and deleted (red) cards between two binary Yjs checkpoints so engineering/legal teams can review *what changed* before restoring.

### Tier 3 — Enterprise Moats (Phase 4)
8. **True Per-Room End-to-End Encryption (E2EE) with Customer-Managed Keys (CMK/KMS):**
   - Zero-knowledge client-side AES-GCM encryption of Yjs updates and blobs (with wrapped per-room keys rotated on member revocation) — a genuine kill-shot against Miro/FigJam for defense, healthcare, and banking.
9. **SOC 2 Type I / ISO 27001 Trust Pack & Automated Evidence Export:**
   - Built-in compliance dashboard exporting access reviews, RBAC snapshots, and SIEM audit log checksums directly for enterprise vendor security questionnaires.

---

## 7. Exact Day-1 Unblock Runbook (Run on a Connected Machine)

```bash
# 1. Regenerate pnpm-lock.yaml with all newly added dependencies
pnpm install

# 2. Install real browser SDKs for Zoom & LiveKit (after removing webpackIgnore)
pnpm --filter @velocanvas/web add @zoom/meetingsdk livekit-client

# 3. Compile Rust/WASM for browser & Node benchmarks/tests
rustup target add wasm32-unknown-unknown
pnpm build:wasm && pnpm build:wasm:node

# 4. Run full verification suite
pnpm test:rust
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e

# 5. Commit updated lockfile & verified fixes, then push to trigger GitHub Actions
git add pnpm-lock.yaml
git commit -m "chore: update pnpm-lock.yaml and verify full CI build"
```
