# VeloCanvas — Installable Mobile Web App, Combined V2+ Features, Animated In-App Demo & EU Production Launch Plan (`prod_version.md`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a production-ready, legally compliant European SaaS launch of **VeloCanvas** combining: (1) complete authentication, security hardening, multi-tenant control plane, EU billing/VAT, GDPR/EU AI Act/EAA compliance, and 100% EU data residency; (2) an **automatic-redirect, installable Mobile Web App (`/m/*` PWA)** engineered specifically for mobile-optimized boards and companion workflows on **both Android and iOS/iPadOS** with zero app-store friction; (3) the highest-ROI product superpowers from `new_things.md` (hybrid semantic cues, 1-click Miro/Excalidraw/Mermaid/Markdown importers, Workshop Toolkit, visual time-travel diffs, PDF/`.pptx` slide export, procedural focus soundscapes, CRM/calendar integrations, DLP guest watermarks); and (4) a live animated in-app showcase (`/demo` & `/m/demo`) demonstrating every differentiator and 6 real-world European scenarios.

**Architecture:**
1. **EU Control Plane & Unified Next.js 15 App (`apps/web` on Vercel EU `fra1`/`cdg1`)**: Serves both the Desktop Spatial OS (`/`, `/dashboard`, `/room/[roomId]`, `/demo`, `/login`, `/signup`, `/settings/*`, `/pricing`, `/legal/*`) AND the dedicated **Installable Mobile Web App (`/m`, `/m/room/[roomId]`, `/m/capture`, `/m/focus`, `/m/remote`, `/m/demo`, `/m/share-target`)** from a single codebase and shared Rust/WASM core (`crates/canvas-core`).
2. **Automatic Mobile Redirection & Installable PWA Engine (`apps/web/src/middleware.ts` + `/m/manifest.webmanifest` + `sw.js`)**: Automatically detects mobile phones via `Sec-CH-UA-Mobile` / User-Agent and seamlessly redirects `/` → `/m`, `/room/[id]` → `/m/room/[id]`, and `/demo` → `/m/demo` (with a 1-tap `vc_device_pref` cookie toggle so users can always switch between Mobile App and Desktop View). Installs cleanly to Android & iOS home screens with offline precaching of `/m/*` + `canvas_core.wasm`, OS Share Target (`share_target`), App Shortcuts, Wake Lock API, Vibration API haptics, and IndexedDB Background Sync.
3. **Unified Design System, Developer UI & Combined `new_things.md` Superpowers (`packages/ui-tokens` + `apps/web/src/`)**: Eliminates `!important` CSS hacks, decomposes `CanvasViewport.tsx` (2,506 LOC), `TopBar.tsx` (1,004 LOC), and `MobileWorkspace.tsx` (1,000 LOC), renders static stickies via Pure-Canvas2D (90%+ DOM reduction), adds Storybook 8 + `?devui=1` inspector, and integrates all high-ROI features from `new_things.md` (importers, Workshop Toolkit, Hybrid Semantic Cues, Calendar/CRM push, Visual Time-Travel Diffs, PDF/`.pptx` export, Offline Focus Soundscapes, Agency White-Label & DLP Guest Watermarks).
4. **Interactive Animated In-App Showcase (`/demo` & `/m/demo`)**: Runs 100% live inside the real VeloCanvas + Rust/WASM engine (zero pre-recorded MP4s) with a **9-Act Full Platform Tour** (opening with a 7-Tab → 1 Spatial OS Collapse) + **6 Deep-Linkable Real-World European Scenarios**, per-act `"Why Others Can't"` contrast badges, a collapsible Honest Competitor Matrix, EN/FR/DE captions, and instant **"Take Control Now"** handoff.
5. **EU Real-Time Sync & Sovereign Data Plane (`apps/sync-server` on Railway EU `ams` + EU Postgres 16 + EU S3/R2 + Redis)**: Migrates from disk + `ALLOW_ANONYMOUS_ROOMS=true` to versioned Postgres persistence (`STORAGE_BACKEND=postgres`), mandatory signed single-use WS tickets (`ALLOW_ANONYMOUS_ROOMS=false`), EU S3/R2 object storage (`BLOB_BACKEND=s3`), Redis cluster bus, and `companion-*` signals for zero-latency PC ↔ Mobile PWA pairing.

**Tech Stack:**
- **Web, Mobile PWA & UI Tooling**: Next.js 15 App Router, TypeScript, Tailwind CSS, `packages/ui-tokens` (CSS custom properties), Storybook 8, Playwright visual diffs + `@axe-core/playwright`, Zustand, `next-intl`, Workbox/Service Worker + IndexedDB + Wake Lock + Web Share Target + Web Audio API, `pptxgenjs` / `pdf-lib`, Stripe Billing/Tax, `@simplewebauthn/server` + `@simplewebauthn/browser`, `@node-rs/argon2`, Brevo EU SMTP/API, Mistral EU API / self-hosted Ollama + Faster-Whisper.
- **Shared Core**: Rust/WASM (`crates/canvas-core` compiled to `wasm32-unknown-unknown` — single source of truth shared across Desktop Web and Mobile PWA).
- **Data & Sync**: Yjs CRDT v2 (`packages/sync`), Postgres 16 (`packages/db`), Redis (`ioredis`), EU S3/R2 (`@aws-sdk/client-s3`).

**Spec & Baseline References:**
- Codebase & security audit: [`AUDIT_V2.md`](AUDIT_V2.md)
- Product roadmap & combined features catalog: [`new_things.md`](new_things.md)
- Competitive moats & company playbooks: [`GAME_CHANGERS.md`](GAME_CHANGERS.md), [`PRODUCT_PITCH.md`](PRODUCT_PITCH.md)
- Existing Postgres DDL: [`packages/db/migrations/0001_init.sql`](packages/db/migrations/0001_init.sql)
- Existing wire protocol: [`packages/sync/src/protocol.ts`](packages/sync/src/protocol.ts)
- Live Railway sync server: `https://sync-server-production-b9a0c251.up.railway.app` (`ams` EU)
- Live Vercel web app: `https://adhdboardv1.vercel.app` (`prj_Xl8l3E3C1wYhIlPM3olDhRbTvVZP`)

---

## Global Constraints

- **EU Data Residency:** All production compute, Postgres databases, Redis instances, S3/R2 media buckets, transactional email relays, and error tracking MUST reside in EU/EEA regions (`fra1`/`cdg1` for Vercel, `ams` for Railway, Frankfurt/Paris/WEUR for Postgres/S3/Sentry EU). Zero US-bound trackers or third-party runtime CDN pings.
- **Zero Anonymous Rooms in Production:** Once `/login` and authenticated `ws-ticket` minting are live, `ALLOW_ANONYMOUS_ROOMS` on Railway `sync-server` MUST be `false` and `STORAGE_BACKEND` MUST be `postgres`. (`/demo` and `/m/demo` run 100% locally in-memory + Rust/WASM with zero backend room load.)
- **Zero Native App Store Dependency (Installable Web App First):** Mobile users on Android AND iOS/iPadOS are automatically routed to the dedicated `/m/*` installable PWA — single deployment, instant updates, 0% Google Play / Apple 15–30% tax, and full offline Rust/WASM + Yjs parity with PC.
- **Single Source of Truth in Rust & Design Tokens:** Spatial indexing, BM25+vector search, live call cue matching (`cue_engine.rs`), DAG layout, workflow math, and ink recognition live exclusively in `crates/canvas-core`. All visual/motion tokens live in `packages/ui-tokens/tokens.json` with zero `!important` light/dark overrides.
- **Mobile PWA & Low-End Performance Floor:**
  - Desktop & Tablet: `< 400 LOC` per shell component, `>= 60 FPS` on 1,000-node boards via Pure-Canvas2D static stickies, `< 150 MB` JS+WASM heap.
  - Installable Mobile Web App (`/m/*`): cold offline boot `< 400 ms` from Service Worker precache, `100dvh` + `env(safe-area-inset-*)` notch/Dynamic Island/gesture-bar safe, `>= 44×44 px` touch targets, locked 30–60 FPS on €150 Android phones (auto Low-Power DPR cap + zero `backdrop-blur`), Lighthouse PWA/Accessibility/Performance `>= 95`.
- **EU Legal Compliance Floor:** GDPR (EU 2016/679 Art. 6, 7, 15, 17, 20, 28, 30), ePrivacy Directive, EU VAT OSS & B2B VIES reverse charge, PSD2/SCA, Consumer Rights Directive (14-day withdrawal + mandatory FR/DE 3-click cancel button), EU AI Act Art. 50 transparency & Art. 5(1)(f) ban on emotion recognition, and European Accessibility Act (EAA 2025 / WCAG 2.1 AA).

---

## Review Focus

The 5 highest-risk failure modes that must be explicitly verified by automated tests inside their owning tasks:

1. **Mobile auto-redirect loops, desktop override & offline PWA commute merge:** A mobile user visiting `/room/abc` must redirect cleanly once to `/m/room/abc` (never looping); tapping "Switch to Desktop" must set `vc_device_pref=desktop` and stay on `/room/abc`; capturing voice/photos/tasks offline in the installed `/m` PWA during a 12-hour TGV/flight while a colleague edits on PC must preserve the IndexedDB queue across expired session re-auth and merge conflict-free via Yjs v2. *(Pinned in Tasks 11 & 13)*
2. **EU VAT edge cases & mandatory 3-click cancellation:** A German/French B2B buyer entering an invalid VIES VAT ID must receive a clear error (never silently 0% VAT); a valid cross-border EU VAT ID must apply reverse charge; a domestic buyer must be charged domestic VAT; clicking "Cancel Subscription" must complete in ≤ 3 clicks and preserve access until `current_period_end`. *(Pinned in Task 6)*
3. **GDPR Article 17 erasure with multi-member org ownership & active mobile PWA sessions:** Deleting an account that is the sole `owner` of a shared organization must block with a clear ownership-transfer prompt (never orphan teammates' boards); deleting an eligible account must immediately revoke all desktop + mobile PWA sessions, WS tickets, and share links. *(Pinned in Task 7)*
4. **PC ↔ Mobile PWA pairing abuse, mid-call drop & interactive `/demo` interruption:** Scanning an expired (`> 120s`) or already-used QR pairing link must return `403`; if PC drops Wi-Fi mid-call, the paired phone on 5G keeps the live Cue Deck and reconnects cleanly; switching scenarios, scrubbing chapters, or clicking **"Take Control Now"** in `/demo` / `/m/demo` (including under `prefers-reduced-motion`) must cancel all timers cleanly with zero leaked cursors. *(Pinned in Tasks 13 & 15)*
5. **European diacritics, importers/DLP security & injection payloads:** Live call cues and BM25 search must fold FR/DE/ES diacritics (`sécurité` ↔ `securite`, `Überprüfung` ↔ `uberprufung`, `Straße` ↔ `strasse`); malformed `.excalidraw`/Mermaid imports must never crash or inject XSS; tampered OIDC cookies must return `400/403` and `CodeCellNode` `while(true){}` must terminate its Worker within 1,000 ms. *(Pinned in Tasks 1, 7 & 9)*

---

## System Architecture & Monorepo Map

```mermaid
flowchart LR
  subgraph EU_Clients["Clients (Single Codebase · Shared Rust/WASM Core)"]
    PC["PC / Desktop Browser\n/ · /dashboard · /room/[id] · /demo\nInfinite Canvas · Dev IDE · Meeting Co-Pilot"]
    TAB["Tablet Browser (iPadOS / Galaxy Tab)\n640–1024px Adaptive Split Shell\nApple Pencil / S-Pen Palm Rejection"]
    MOB["Installable Mobile Web App (/m/* PWA)\nAuto-Redirected on Android & iOS\nMobile Board · Pocket Capture · 2nd-Screen Cue HUD · Offline SW"]
  end

  subgraph EU_Edge["EU Control Plane (Vercel fra1/cdg1)"]
    MW["middleware.ts\nAuto Mobile Redirect + vc_device_pref\nNonce CSP + Auth Route Guards"]
    WEB["apps/web\nAuth (Argon2id + Passkeys + OIDC + Magic Link)\nStripe EU Billing/VAT · GDPR DSAR · Importers · CRM/Calendar APIs"]
  end

  subgraph EU_Sync["EU Real-Time Plane (Railway ams)"]
    SYNC["apps/sync-server\nWSS Yjs CRDT v2 · Companion Signals · Awareness (Laser/Votes)\nSingle-Use WS Tickets · Blob Proxy"]
  end

  subgraph EU_Data["EU Sovereign Data & Services"]
    PG["Postgres 16 (EU Frankfurt/Amsterdam)\nUsers · Orgs · Boards · Yjs Snapshots · Billing · Approvals · Audit"]
    REDIS["Redis (EU)\nSync Cluster Bus + Rate Limiter"]
    S3["EU S3 / R2 (fr-par / WEUR)\nMedia Blobs + GDPR Exports"]
    STRIPE["Stripe EU + Stripe Tax\nEUR · SEPA · 3DS2 · VAT OSS / VIES"]
    MAIL["Brevo EU / Scaleway TEM\nMagic Links · Guest OTP · Invites"]
    AI["Mistral AI (Paris EU) / Self-Hosted Ollama + Faster-Whisper\nOpt-in Hybrid Semantic Cues & Voice Structuring"]
  end

  PC <--> MW
  TAB <--> MW
  MOB <--> MW
  MW --> WEB
  PC <-->|"WSS (Yjs v2 + Signals)"| SYNC
  TAB <-->|"WSS (Yjs v2 + Signals)"| SYNC
  MOB <-->|"WSS (Yjs v2 + Companion Signals)"| SYNC
  WEB <--> PG
  WEB <--> REDIS
  WEB <--> STRIPE
  WEB --> MAIL
  WEB --> AI
  SYNC <--> PG
  SYNC <--> REDIS
  SYNC <--> S3
  WEB <--> S3
```

### Key New & Modified Files

| Area | Files | Responsibility |
| :--- | :--- | :--- |
| **Security & Middleware** | `apps/web/src/middleware.ts`, `apps/web/next.config.ts`, `apps/web/src/app/api/auth/oidc/[provider]/*`, `apps/web/src/app/api/ai/cue-deck/route.ts`, `apps/web/src/nodes/CodeCellNode.tsx` | Nonce CSP, auto mobile redirect (`/m/*`), AEAD OIDC cookie + JWKS `nonce`, auth/rate-limited AI proxy, terminable CodeCell worker |
| **DB Migrations & Schema** | `packages/db/migrations/0002_eu_prod_auth_billing_companion.sql`, `packages/db/src/migrate.ts`, `packages/db/src/schema.ts` | Password hashes, WebAuthn passkeys, `companion_pairings`, `board_approvals`, `guest_otp_challenges`, `calendar_connections`, Stripe `org_subscriptions`/`billing_invoices`, GDPR `consent_records`/`dsar_jobs` |
| **Auth, Billing & GDPR** | `apps/web/src/lib/auth/{password,webauthn}.ts`, `apps/web/src/lib/email/eu-mailer.ts`, `apps/web/src/lib/billing/{stripe,entitlements,vat}.ts`, `apps/web/src/lib/privacy/{export,erasure}.ts`, `apps/web/src/app/{login,signup,verify,dashboard,settings/**,pricing,legal/**,accessibility}/page.tsx` | Full SaaS auth & control plane, Stripe EU VAT OSS/VIES/SEPA + 3-click cancel, GDPR Art. 15/17/20, EU AI Act Art. 50, EAA WCAG 2.1 AA, 5-lang i18n (`en/fr/de/es/nl`) |
| **Design System & Dev UI** | `packages/ui-tokens/tokens.json`, `apps/web/.storybook/`, `apps/web/src/components/dev/UiDevInspector.tsx`, `apps/web/src/canvas/{usePointerGestures,useCanvasActions,CanvasModalsHost,FloatingSelectionToolbar,CommandPalette,canvas2d-static-layer}.ts*`, `apps/web/src/components/topbar/*` | Single semantic token system (0 `!important` hacks), Storybook 8 + visual diffs, `?devui=1` inspector, decomposed `< 350 LOC` Canvas/TopBar, Pure-Canvas2D static stickies |
| **Combined `new_things.md` Product Power** | `apps/web/src/canvas/importers/{miro,excalidraw,mermaid,markdown-folder}.ts`, `apps/web/src/canvas/{clipboard-paste,workshop-toolkit,time-travel-diff,slide-exporter,stencils/cloud-icons}.ts`, `apps/web/src/nodes/ImageNode.tsx`, `apps/web/src/lib/audio/focus-soundscapes.ts`, `apps/web/src/meeting/{semantic-intent-engine,talk-time-coach,bilingual-captions}.ts`, `apps/web/src/app/api/{calendar/*,crm/push,boards/[boardId]/approve,boards/[boardId]/share/otp}/route.ts`, `docker-compose.yml` (`--profile local-ai`) | Miro/Excalidraw/Mermaid/Markdown importers, Smart Paste + Image Node, Workshop Toolkit (Dot Voting/Timer/Laser/Bring-to-Me), Mind-Map hotkeys, Visual Time-Travel Diff, PDF/`.pptx` export, Hybrid Semantic Cues, Talk-Time Coach, Calendar Auto-Prep, HubSpot/Salesforce/Linear push, Agency White-Label & Client Sign-Off Stamps, Guest OTP + DLP Watermarks, Ollama+Whisper Compose profile |
| **Installable Mobile Web App (`/m/*` PWA)** | `apps/web/public/m/manifest.webmanifest`, `apps/web/public/sw.js`, `apps/web/src/app/m/{layout,page,room/[roomId]/page,capture/page,focus/page,remote/page,pair/page,share-target/route,demo/page}.ts*`, `apps/web/src/components/mobile/{MobileAppShell,MobileBoardCanvas,MobileBottomSheet,MobileInstallPrompt,MobileCaptureStudio,MobileFocusTasks,MobileCallTeleprompter,TabletSplitShell}.tsx`, `apps/web/src/app/api/companion/pair/**` | Automatic mobile redirect + desktop override, standalone installable Android & iOS PWA, offline Rust/WASM precaching, mobile-optimized 60–120 FPS board, OS Share Target, Voice Brain-Dump + Camera Scan → `"📱 Mobile Inbox"`, QR-paired 2nd-screen Private Call Cue HUD + Presentation Remote (Wake Lock + Haptics), Tablet split shell |
| **Animated In-App Showcase (`/demo` & `/m/demo`)** | `apps/web/src/app/demo/page.tsx`, `apps/web/src/demo/{DemoDirector,demo-script,ScenarioSelectorBar,TabChaosCollapseIntro,CompetitorCalloutPill,CompetitorMatrixDrawer,DemoPlayerDock,SimulatedPeersOverlay,EmbeddedMobileFrame}.ts*`, `apps/web/src/demo/scenarios/*.ts` | 9-act live animated platform tour + 6 deep-linkable real-world EU scenarios + 7-Tab→1-OS collapse + per-act `"Why Others Can't"` pills + Honest Competitor Matrix + instant **"Take Control Now"** on Desktop & Mobile |

---

## Phase 1 — Security Hardening, Database Migrations & EU Infrastructure

### Task 1: Fix P1 Security Findings (OIDC Cookie AEAD + JWKS, Auth-Gated AI Proxy, Nonce CSP, Worker CodeCell)

**Files:**
- Modify: `apps/web/src/app/api/auth/oidc/[provider]/route.ts:48-80`
- Modify: `apps/web/src/app/api/auth/oidc/[provider]/callback/route.ts:1-140`
- Modify: `apps/web/src/app/api/ai/cue-deck/route.ts:1-130`
- Modify: `apps/web/src/nodes/CodeCellNode.tsx:90-165`
- Modify: `apps/web/next.config.ts:6-46`
- Create: `apps/web/src/middleware.ts`
- Create: `apps/web/src/lib/security/rate-limit.ts`
- Test: `tests/unit/security-hardening.test.ts`

**Interfaces:**
- Consumes: `encryptSecret` / `decryptSecret` from `apps/web/src/lib/security/crypto.ts`, `requireSession` from `apps/web/src/lib/auth/session.ts`.
- Produces: `checkRateLimit(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; remaining: number; resetAt: number }>`; `middleware(req: NextRequest): NextResponse` injecting `x-nonce` and strict nonce CSP.

- [ ] **Step 1: Write failing security tests covering all 4 P1 defects + Review Focus item #5**

```ts
// tests/unit/security-hardening.test.ts
// 1. testTamperedOidcCookieRejected: modifying 1 byte of encrypted OIDC cookie returns 400/403
// 2. testOidcNonceMismatchRejected: id_token with wrong nonce is rejected before session creation
// 3. testAiCueDeckRequiresSessionAndRejectsLoopbackWithoutAllowlist: unauthenticated POST /api/ai/cue-deck returns 401; non-allowlisted baseUrl returns 400
// 4. testCspMiddlewareEmitsPerRequestNonceWithoutUnsafeInline: distinct script-src 'nonce-...' per request, no 'unsafe-inline' in script-src
// 5. testCodeCellInfiniteLoopTerminatesWorker: worker helper terminates while(true){} within 1000ms without blocking main thread
```

- [ ] **Step 2: Run test suite to verify failure**

Run: `pnpm test tests/unit/security-hardening.test.ts`
Expected: FAIL on all 5 assertions.

- [ ] **Step 3: Harden OIDC cookie/JWKS, gate AI proxy, add nonce CSP middleware, and isolate `CodeCellNode` in a terminable Worker**

Seal `OIDC_COOKIE_NAME` with `encryptSecret`, verify `id_token` via provider JWKS (`jose.createRemoteJWKSet`) + `nonce` claim. Gate `/api/ai/cue-deck` with `requireSession(req)` + `checkRateLimit(userId, 10, 60_000)`, default EU cloud provider to Mistral (`https://api.mistral.ai`), and block non-allowlisted `baseUrl` / private IP SSRF. Generate per-request nonce CSP in `apps/web/src/middleware.ts` scoping `connect-src` to `'self'`, `NEXT_PUBLIC_SYNC_WS_URL`, `NEXT_PUBLIC_SYNC_HTTP_URL`, and configured EU S3/LiveKit/Zoom origins. Execute optional `CodeCellNode` JS inside a dedicated Blob Web Worker inside the opaque sandboxed iframe and terminate at `1000 ms`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/security-hardening.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/middleware.ts apps/web/next.config.ts apps/web/src/lib/security/rate-limit.ts apps/web/src/app/api/auth/oidc apps/web/src/app/api/ai/cue-deck/route.ts apps/web/src/nodes/CodeCellNode.tsx tests/unit/security-hardening.test.ts
git commit -m "fix(security): harden OIDC AEAD/JWKS, gate AI proxy, add nonce CSP, and isolate CodeCell worker"
```

---

### Task 2: Versioned Postgres Migration Runner & EU Production Schema (`0002_eu_prod_auth_billing_companion.sql`)

**Files:**
- Create: `packages/db/migrations/0002_eu_prod_auth_billing_companion.sql`
- Create: `packages/db/src/migrate.ts`
- Modify: `packages/db/src/schema.ts`
- Modify: `packages/db/package.json` & `package.json` (add `"db:migrate": "pnpm --filter @velocanvas/db migrate"`)
- Test: `tests/unit/db-migrations.test.ts`

**Interfaces:**
- Consumes: `packages/db/migrations/0001_init.sql`.
- Produces: `runMigrations(pool: Pool, migrationsDir?: string): Promise<{ applied: string[]; skipped: string[] }>`; SQL tables `schema_migrations`, `user_credentials`, `webauthn_credentials`, `companion_pairings`, `board_approvals`, `guest_otp_challenges`, `calendar_connections`, `org_subscriptions`, `billing_invoices`, `consent_records`, `dsar_jobs`, plus white-label & EU billing columns on `organizations` and `locale`/`deleted_at` on `users`.

- [ ] **Step 1: Write failing migration runner & schema tests**

```ts
// tests/unit/db-migrations.test.ts
// 1. testMigrationRunnerAppliesInLexicalOrderAndIsIdempotent: running runMigrations twice applies 0001+0002 once and skips on second run
// 2. testMigration0002DefinesAllEuProdTables: checks user_credentials, webauthn_credentials, companion_pairings, board_approvals, guest_otp_challenges, calendar_connections, org_subscriptions, billing_invoices, consent_records, dsar_jobs
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/db-migrations.test.ts`
Expected: FAIL.

- [ ] **Step 3: Author `0002_eu_prod_auth_billing_companion.sql` and `packages/db/src/migrate.ts`**

Include `pg_advisory_lock(88421001)` + SHA-256 checksum tracking in `schema_migrations`. Add columns:
- `users`: `locale text DEFAULT 'en' CHECK (locale IN ('en','fr','de','es','nl'))`, `email_verified_at timestamptz`, `deleted_at timestamptz`.
- `organizations`: `stripe_customer_id text UNIQUE`, `vat_id text`, `vat_verified boolean DEFAULT false`, `billing_country text`, `eu_ai_only boolean DEFAULT true`, `seat_limit integer DEFAULT 3`, `storage_limit_bytes bigint DEFAULT 536870912`, `brand_domain text`, `brand_logo_url text`, `brand_accent_hex text`.
- `board_share_tokens`: `require_email_otp boolean DEFAULT false`, `watermark_enabled boolean DEFAULT false`, `allow_export boolean DEFAULT true`.
- Tables for `user_credentials`, `webauthn_credentials`, `companion_pairings` (single-use 120s QR pairing between PC and Mobile PWA), `board_approvals` (cryptographically timestamped client sign-off stamps), `guest_otp_challenges`, `calendar_connections`, `org_subscriptions`, `billing_invoices`, `consent_records`, and `dsar_jobs`.

- [ ] **Step 4: Run tests and build `@velocanvas/db`**

Run: `pnpm test tests/unit/db-migrations.test.ts && pnpm --filter @velocanvas/db build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/db package.json tests/unit/db-migrations.test.ts
git commit -m "feat(db): add versioned migration runner and 0002 EU prod, auth, billing, companion & enterprise schema"
```

---

### Task 3: EU Data Residency & Sync Server Production Cutover

**Files:**
- Modify: `apps/web/vercel.json` (pin Vercel Functions to EU `["fra1"]`)
- Modify: `railway.toml` (add migration pre-deploy hook)
- Modify: `apps/sync-server/src/index.ts` (verify Postgres + Redis on `/ready`, report `region` on `/health`)
- Modify: `packages/sync/src/protocol.ts` (extend `SignalKind` with `"companion-pair" | "companion-focus" | "companion-cue-fire" | "companion-slide" | "companion-laser" | "workshop-vote" | "workshop-timer" | "workshop-bring-all"`)
- Test: `tests/unit/sync-readiness.test.ts`

**Interfaces:**
- Consumes: `runMigrations` from Task 2, Railway EU Postgres + Redis + EU S3/R2 (`fr-par` / `WEUR`).
- Produces: `/ready` returning `{ status: "ready", region, storageBackend: "postgres", blobBackend: "s3", postgres: "ok", redis: "ok" }`; extended `SignalKind` union in `@velocanvas/sync`.

- [ ] **Step 1: Write failing readiness and protocol signal tests**

```ts
// tests/unit/sync-readiness.test.ts
// 1. testReadyEndpointVerifiesPostgresAndReportsRegion: GET /ready returns 200 when Postgres ok, 503 when DB fails
// 2. testExtendedCompanionAndWorkshopSignalsEncodeDecodeCleanly: encodeSignal/decodeSignal round-trips all 8 new SignalKind values
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/sync-readiness.test.ts`
Expected: FAIL.

- [ ] **Step 3: Pin Vercel EU region `fra1`, extend `SignalKind`, harden `/ready`, and cut Railway over to Postgres + Redis + EU S3**

Provision EU Postgres 16 + EU Redis in Railway `ADHDboardV1` (`ams`), run `pnpm db:migrate`, configure `DATABASE_URL`, `REDIS_URL`, `STORAGE_BACKEND=postgres`, `BLOB_BACKEND=s3`, and flip `ALLOW_ANONYMOUS_ROOMS=false` as soon as Task 5 deploys.

- [ ] **Step 4: Run tests and build**

Run: `pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/sync-server build && pnpm test tests/unit/sync-readiness.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/vercel.json railway.toml apps/sync-server/src/index.ts packages/sync/src/protocol.ts tests/unit/sync-readiness.test.ts
git commit -m "chore(eu-infra): pin Vercel fra1 EU region, add companion/workshop signals, and harden sync readiness"
```

---

## Phase 2 — Complete Auth, Multi-Tenant Control Plane & EU Commercial Readiness

### Task 4: Auth Backend Extensions (Argon2id Email/Password, WebAuthn Passkeys, Session Manager & Brevo EU Email)

**Files:**
- Create: `apps/web/src/lib/auth/password.ts`
- Create: `apps/web/src/lib/auth/webauthn.ts`
- Create: `apps/web/src/lib/email/eu-mailer.ts` (Brevo EU `https://api.brevo.com/v3/smtp/email` with localized EN/FR/DE/ES/NL templates)
- Modify: `apps/web/src/lib/auth/magic-link.ts` (wire `sendMagicLinkEmail` to `eu-mailer.ts`)
- Create: `apps/web/src/app/api/auth/{register,login,passkey/register-options,passkey/register-verify,passkey/login-options,passkey/login-verify,sessions}/route.ts`
- Test: `tests/unit/auth-extensions.test.ts`

**Interfaces:**
- Consumes: `user_credentials`, `webauthn_credentials`, `sessions`, `consent_records` from Task 2; `checkRateLimit` from Task 1; `issueSessionCookie` / `requireSession` from `apps/web/src/lib/auth/session.ts`.
- Produces: `hashPassword(plain: string)` / `verifyPassword(hash: string, plain: string)` (Argon2id, `m=65536, t=3, p=1`, min 12 chars); FIDO2 Passkey registration & passwordless login (works seamlessly across Desktop browsers, Android Chrome Passkeys, and iOS Face ID/Touch ID Passkeys!); `GET/DELETE /api/auth/sessions` for active desktop & mobile PWA session management; `sendEuEmail(...)`.

- [ ] **Step 1: Write failing tests for Argon2id registration, EU consent capture, rate limiting, and session revocation**

```ts
// tests/unit/auth-extensions.test.ts
// 1. testArgon2idRoundTripAndMinLength: 12+ char passwords pass; <12 chars return 400
// 2. testRegisterRecordsEuConsentsAndCreatesDefaultWorkspace: requires acceptTos=true, writes consent_records, creates personal Org + Workspace
// 3. testLoginRateLimitAndNoEmailEnumeration: 5 failed attempts -> 429; unknown email and wrong password return identical 401
// 4. testRevokingSessionInvalidatesCookieImmediately: DELETE /api/auth/sessions/:id marks revoked_at and requireSession rejects that token
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/auth-extensions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement password, WebAuthn passkeys, session management, and Brevo EU mailer**

Add `@node-rs/argon2`, `@simplewebauthn/server`, `@simplewebauthn/browser` to `apps/web/package.json`. Implement all auth routes with `Cache-Control: no-store`, `HttpOnly; Secure; SameSite=Lax` cookies, and localized Brevo EU emails.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/auth-extensions.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/lib/auth apps/web/src/lib/email apps/web/src/app/api/auth tests/unit/auth-extensions.test.ts
git commit -m "feat(auth): add Argon2id login, WebAuthn Passkeys, session revocation, and Brevo EU transactional email"
```

---

### Task 5: Frontend Auth Pages, Multi-Tenant Dashboard, Settings Console & Authenticated WS-Ticket Flow

**Files:**
- Create: `apps/web/src/app/{login,signup,verify,dashboard}/page.tsx`
- Create: `apps/web/src/app/settings/{layout,page,team/page,integrations/page,enterprise/page}.tsx`
- Create: `apps/web/src/components/auth/AuthCard.tsx`
- Create: `apps/web/src/components/dashboard/SandboxImportBanner.tsx` (imports local IndexedDB boards via `POST /api/boards/import-local`)
- Create: `apps/web/src/components/companion/PairMobileModal.tsx` (displays QR code for PC ↔ Mobile PWA pairing from Task 13)
- Modify: `apps/web/src/app/room/[roomId]/page.tsx` (fetch `POST /api/boards/[boardId]/ws-ticket`, auto-refresh on `onAuthExpired`, redirect unauthenticated users to `/login?redirectTo=...`)
- Modify: `apps/web/src/middleware.ts` (protect `/dashboard`, `/settings/*`, `/m/room/*`, `/m/focus`, `/m/capture`)
- Test: `tests/e2e/auth-dashboard.spec.ts`

**Interfaces:**
- Consumes: All 21+ `/api/*` backend routes (Auth, Orgs, Workspaces, Boards, WS-Ticket, Share, Webhooks, Integrations, SCIM).
- Produces: End-to-end authenticated SaaS experience on both Desktop and Mobile PWA with zero anonymous fallback.

- [ ] **Step 1: Write failing Playwright E2E test for signup → dashboard → authenticated room**

```ts
// tests/e2e/auth-dashboard.spec.ts
// 1. Unauthenticated /dashboard redirects to /login?redirectTo=%2Fdashboard
// 2. Register on /signup (with EU ToS checkbox) -> lands on /dashboard -> creates Workspace + Board -> opens /room/[id] -> mints real v1. ws-ticket -> connects to sync-server
// 3. Revoking a share link in /settings/team immediately blocks guest access
```

- [ ] **Step 2: Run E2E test to verify failure**

Run: `pnpm test:e2e tests/e2e/auth-dashboard.spec.ts`
Expected: FAIL (404 on `/login`, `/signup`, `/dashboard`).

- [ ] **Step 3: Build `/login`, `/signup`, `/verify`, `/dashboard`, and `/settings/*` pages**

Support Email/Password, Magic Link, Passkey ("Sign in with Passkey" — Face ID/Touch ID/Windows Hello/Android Biometrics), and Google / Microsoft Entra ID / GitHub OIDC. Wire `SandboxImportBanner` and `PairMobileModal` into `/dashboard` and `/room/[roomId]`.

- [ ] **Step 4: Run lint, typecheck, and E2E**

Run: `pnpm lint && pnpm --filter @velocanvas/web typecheck && pnpm test:e2e tests/e2e/auth-dashboard.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app apps/web/src/components apps/web/src/middleware.ts tests/e2e/auth-dashboard.spec.ts
git commit -m "feat(web): add /login, /signup, /dashboard, /settings UI and authenticated WS-ticket room flow"
```

---

### Task 6: EU Billing, VAT OSS / VIES Reverse Charge, SEPA/SCA & Mandatory 3-Click Cancellation

**Files:**
- Create: `apps/web/src/lib/billing/{stripe,vat,entitlements}.ts`
- Create: `apps/web/src/app/api/billing/{checkout,portal,cancel,webhook}/route.ts`
- Create: `apps/web/src/app/settings/billing/page.tsx`
- Create: `apps/web/src/app/pricing/page.tsx` (EUR TTC/HT pricing table with B2B/B2C toggle)
- Test: `tests/unit/eu-billing.test.ts`

**Interfaces:**
- Consumes: `org_subscriptions`, `billing_invoices`, `organizations`, `consent_records` from Task 2.
- Produces:
  - `PLANS_EUR`: `free` (€0, 3 seats, 3 boards, 512 MB), `team` (€12/seat/mo or €10/seat/mo annual, unlimited boards, 25 GB, Mobile PWA Companion + Live Call Cue Deck + Importers), `business` (€22/seat/mo, SSO/SAML, 100 GB, EU AI Only, White-Label & DLP Watermarks), `enterprise` (custom annual + air-gapped self-hosted `ee/`).
  - `validateEuVatId(vatId: string)` (EU VIES validation + caching) & `assertOrgEntitlement(pool, orgId, action, deltaBytes?)`.

- [ ] **Step 1: Write failing tests covering Review Focus item #2 (EU VAT + 3-click cancel + withdrawal waiver)**

```ts
// tests/unit/eu-billing.test.ts
// 1. testInvalidViesVatRejectedAndDomesticChargedVat: invalid EU VAT ID returns 400; valid FR VAT for FR seller charges domestic FR VAT; valid DE VAT for FR seller enables 0% reverse charge
// 2. testImmediateThreeClickCancelRetainsAccessUntilPeriodEnd: POST /api/billing/cancel sets cancel_at_period_end=true, keeps plan active until current_period_end, logs audit event
// 3. testCheckoutRequiresWithdrawalWaiverForB2C: B2C checkout without withdrawalWaiverAccepted=true returns 400; with true writes consent_records(purpose='withdrawal_waiver')
// 4. testStripeWebhookSignatureAndIdempotency: invalid signature returns 400; duplicate invoice.paid is idempotent
// 5. testEntitlementEnforcement: Free org blocked on 4th board/seat with 402 payment_required
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/eu-billing.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Stripe EU Checkout/Tax, VIES VAT, entitlements, `/pricing`, and `/settings/billing` with 3-click cancel**

Configure Stripe Checkout with `currency: "eur"`, `automatic_tax: { enabled: true }`, `tax_id_collection: { enabled: true }`, `payment_method_types: ["card", "sepa_debit", "bancontact", "ideal"]`, 3DS2/SCA, and `billing_address_collection: "required"`. Expose a prominent, unobstructed **"Cancel Subscription"** button in `/settings/billing` (completable in ≤ 3 clicks per FR *Loi Pouvoir d'Achat* & DE § 312k BGB) + downloadable sequential EU VAT PDF invoices.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/eu-billing.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/lib/billing apps/web/src/app/api/billing apps/web/src/app/settings/billing apps/web/src/app/pricing tests/unit/eu-billing.test.ts
git commit -m "feat(billing): add EU Stripe Billing/Tax, VIES VAT, SEPA/SCA, entitlements, and 3-click cancel"
```

---

### Task 7: GDPR DSAR Engine, EU AI Act Transparency, Legal/EAA Pages & 5-Language i18n + Rust Diacritic Folding

**Files:**
- Create: `apps/web/src/lib/privacy/{export,erasure}.ts`
- Create: `apps/web/src/app/api/privacy/{export,account,consent}/route.ts`
- Create: `apps/web/src/app/settings/privacy/page.tsx`
- Create: `apps/web/src/app/legal/{privacy,terms,dpa,mentions-legales}/page.tsx` & `apps/web/src/app/accessibility/page.tsx`
- Create: `apps/web/src/i18n/config.ts` & `apps/web/src/i18n/messages/{en,fr,de,es,nl}.json`
- Modify: `crates/canvas-core/src/cue_engine.rs` (zero-allocation Latin diacritic folding for FR/DE/ES/NL)
- Modify: `apps/web/src/components/AiCueDeckModal.tsx` (EU AI Act Art. 50 disclosure banner + Mistral EU/Ollama selector + explicit opt-in consent gate)
- Test: `tests/unit/gdpr-eu-compliance.test.ts` & Rust tests in `crates/canvas-core/src/cue_engine.rs`

**Interfaces:**
- Consumes: `consent_records`, `dsar_jobs`, `sessions`, `ws_tickets` from Task 2.
- Produces: `exportUserDataBundle(pool, userId)` (Art. 15/20 ZIP via EU S3 signed URL); `eraseUserAccount(pool, userId, confirmEmail)` (Art. 17 transactional erasure + full token revocation); Rust `normalize_european_text(input: &str) -> String`.

- [ ] **Step 1: Write failing tests covering Review Focus items #3 & #5 (GDPR erasure + European diacritic folding)**

```ts
// tests/unit/gdpr-eu-compliance.test.ts
// 1. testGdprErasureBlocksSoleOrgOwnerOrTransfersAndRevokesAllTokens: sole owner of multi-member org returns 409 ownership_transfer_required; eligible erasure revokes all desktop+mobile sessions & WS tickets, scrubs PII, and returns erasure receipt
// 2. testGdprExportIncludesProfileBoardsCommentsAndCues: exports complete user-authorized archive
// 3. testAiConsentGateRequiredBeforeCloudLlm: returns 403 ai_consent_required until consent_records(purpose='ai_processing') is granted
```

And in `crates/canvas-core/src/cue_engine.rs`:
```rust
// test_european_diacritic_folding_fr_de_es:
// "sécurité" <-> "securite", "Überprüfung" <-> "uberprufung", "Straße" <-> "strasse", "año" <-> "ano"
```

- [ ] **Step 2: Run tests to verify failure**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml && pnpm test tests/unit/gdpr-eu-compliance.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement GDPR export/erasure, EU AI Act disclosures, legal/EAA pages, 5-lang `next-intl`, and Rust diacritic folding**

Build `/settings/privacy`, `/legal/{privacy,terms,dpa,mentions-legales}` (FR LCEN / DE DDG § 5 Impressum), and `/accessibility` (EAA 2025 / WCAG 2.1 AA statement). Wire `next-intl` across `en`, `fr`, `de`, `es`, `nl`. Implement diacritic folding in `crates/canvas-core/src/cue_engine.rs` and rebuild WASM (`pnpm build:wasm`).

- [ ] **Step 4: Run Rust + TS tests**

Run: `cargo test --manifest-path crates/canvas-core/Cargo.toml && pnpm build:wasm && pnpm test tests/unit/gdpr-eu-compliance.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/privacy apps/web/src/app/api/privacy apps/web/src/app/settings/privacy apps/web/src/app/legal apps/web/src/app/accessibility apps/web/src/i18n apps/web/src/components/AiCueDeckModal.tsx crates/canvas-core/src/cue_engine.rs tests/unit/gdpr-eu-compliance.test.ts
git commit -m "feat(eu-compliance): add GDPR export/erasure, EU AI Act disclosures, legal/EAA pages, 5-lang i18n, and Rust diacritic folding"
```

---

## Phase 3 — Unified UI Overhaul, Dev Workbench & Combined `new_things.md` Product Superpowers

### Task 8: Unified Design System (`packages/ui-tokens`), UI Dev Workbench & God-File Decomposition (`CanvasViewport`, `TopBar`)

**Files:**
- Create: `packages/ui-tokens/package.json`, `packages/ui-tokens/tokens.json`, `packages/ui-tokens/scripts/build-tokens.mjs` (emits `apps/web/src/styles/tokens.css` for Desktop + Tablet + `/m/*` Mobile PWA)
- Modify: `apps/web/src/app/globals.css` (remove every `!important` override; consume semantic `--vc-*` variables)
- Create: `apps/web/.storybook/{main,preview}.ts` (Storybook 8 with Dark/Light/AMOLED toggles, Mobile/Tablet/Desktop viewports, `@storybook/addon-a11y`)
- Create: `apps/web/src/components/dev/UiDevInspector.tsx` (`?devui=1` / `Ctrl+Shift+D`: live FPS, Rust/WASM frame budget ms, DOM node counter, Yjs sync packet log, iPhone/Android/iPad safe-area simulator)
- Create: `apps/web/src/canvas/{usePointerGestures,useCanvasActions,CanvasModalsHost,FloatingSelectionToolbar,CommandPalette,canvas2d-static-layer}.ts*`
- Modify: `apps/web/src/canvas/CanvasViewport.tsx` (decompose 2,506 LOC → `< 350 LOC` shell)
- Create: `apps/web/src/components/topbar/{ModeSwitcherBar,PeerPresenceBar,ExportShareMenu}.tsx`
- Modify: `apps/web/src/components/TopBar.tsx` (decompose 1,004 LOC → `< 250 LOC` shell)
- Test: `tests/unit/design-tokens.test.ts` & `tests/e2e/ui-visual-regression.spec.ts`

**Interfaces:**
- Consumes: Rust `build_render_buffer` stride-8 array, `useModeStore`, `useWorkspace`.
- Produces: Semantic `--vc-*` design tokens, Pure-Canvas2D static stickies/shapes layer (single active `<textarea>` overlay — 90%+ DOM reduction), `CommandPalette` (`Cmd/Ctrl+K`), `FloatingSelectionToolbar`, Storybook 8 catalog, and `UiDevInspector`.

- [ ] **Step 1: Write failing design-token, zero-`!important`, and DOM-budget tests**

```ts
// tests/unit/design-tokens.test.ts
// 1. testGlobalsCssContainsZeroImportantOverrides: apps/web/src/app/globals.css has 0 "!important"
// 2. testPureCanvas2dStaticLayerMountsUnder15DomNodesFor500Stickies: 500 static stickies mount <= 15 DOM nodes
// 3. testTokensBuildGeneratesDarkLightAndAmoledMobileVariables: tokens.css exports --vc-bg, --vc-surface, --vc-accent across all themes
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/design-tokens.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `packages/ui-tokens`, Storybook 8, `UiDevInspector`, Pure-Canvas2D layer, and decompose `CanvasViewport` + `TopBar`**

Keep `CanvasViewport.tsx` `< 350 LOC` and `TopBar.tsx` `< 250 LOC`. Verify `prefers-reduced-motion` and `html.low-power` honor token motion overrides automatically.

- [ ] **Step 4: Run tests, lint, typecheck & Storybook build**

Run: `pnpm --filter @velocanvas/ui-tokens build && pnpm test tests/unit/design-tokens.test.ts && pnpm lint && pnpm typecheck && pnpm --filter @velocanvas/web build-storybook`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/ui-tokens apps/web/.storybook apps/web/src/styles apps/web/src/app/globals.css apps/web/src/canvas apps/web/src/components/topbar apps/web/src/components/dev tests/unit/design-tokens.test.ts tests/e2e/ui-visual-regression.spec.ts
git commit -m "feat(ui): unify design tokens, add Storybook + dev inspector, Pure-Canvas2D static layer, and decompose CanvasViewport/TopBar"
```

---

### Task 9: Combine `new_things.md` Canvas, Importers, Workshop & Focus Superpowers into VeloCanvas

**Files:**
- Create: `apps/web/src/nodes/ImageNode.tsx` (first-class Image Card with pinned comment markers & arrow anchors backed by authenticated Blob Store)
- Create: `apps/web/src/canvas/clipboard-paste.ts` (Smart Clipboard Paste: `Cmd/Ctrl+V` screenshot → Blob Store ImageNode; GitHub PR / Linear / Jira / Figma / Loom URL → rich card; Mermaid block → spatial graph)
- Create: `apps/web/src/canvas/importers/{miro,excalidraw,mermaid,markdown-folder}.ts` (1-click importers for Miro REST/`.rtb`, `.excalidraw`/`.tldr`, Mermaid/PlantUML/OpenAPI/Terraform → Rust `auto_organize_dag`, and Notion/Obsidian `.zip` Markdown folders with `[[wikilink]]` arrows!)
- Create: `apps/web/src/canvas/stencils/cloud-icons.ts` (bundled offline MIT SVG stencils for AWS/GCP/Azure/K8s/Docker/Postgres/Redis/Kafka/EU Boundary + Flowchart shapes Diamond/Cylinder/Pill/Swimlane + Mind-Map `Tab`/`Enter` hotkeys)
- Create: `apps/web/src/canvas/workshop-toolkit.ts` (Anonymous **Dot Voting** with reveal timer, **Shared Facilitation Timer**, fading **Laser Pointer** over Awareness, **Emoji Reactions**, and **"Bring Everyone to Me"** broadcast camera jump)
- Create: `apps/web/src/canvas/time-travel-diff.ts` (**Visual Time-Travel Diff Overlay**: green added, blue moved with ghost trail, red deleted between any two binary Yjs checkpoints)
- Create: `apps/web/src/canvas/slide-exporter.ts` (**Multi-Page PDF & `.pptx` Slide Deck Export** from Presentation Frames)
- Create: `apps/web/src/lib/audio/focus-soundscapes.ts` (**Offline Procedural Focus Soundscapes**: zero-asset Web Audio API brown noise, pink noise, soft rain, subtle pulse `< 1%` CPU + **Visual Time-Blindness Ring** + **60s Voice Brain-Dump → Auto-Structured Cluster**)
- Modify: `apps/web/src/nodes/CodeCellNode.tsx` (syntax highlighting, language selector `TS/JS/JSON/SQL/Mermaid`, split Console/Preview drawer)
- Test: `tests/unit/importers-and-workshop.test.ts`

**Interfaces:**
- Consumes: `auto_organize_dag` (Rust), `VeloCanvasDoc`, `ContentAddressedBlobStore`, extended `SignalKind` (`workshop-*`) from Task 3.
- Produces: Lossless importers (`importMiroBoard`, `importExcalidrawFile`, `importMermaidGraph`, `importMarkdownFolder`), `computeCheckpointVisualDiff(snapA, snapB)`, `exportFramesToPdf` / `exportFramesToPptx`, `FocusSoundscapeEngine`, and `WorkshopToolkitController`.

- [ ] **Step 1: Write failing tests covering Review Focus item #5 (importer safety/XSS) + workshop & diff correctness**

```ts
// tests/unit/importers-and-workshop.test.ts
// 1. testMermaidAndExcalidrawImportersCreateValidCrdtNodesAndSanitizeXss: malicious <script> labels are escaped/stripped; Mermaid edges map cleanly via Rust DAG layout
// 2. testVisualTimeTravelDiffDetectsAddedMovedAndDeletedNodes: comparing 2 Yjs binary snapshots returns exact added/moved/deleted ID sets + delta coordinates
// 3. testDotVotingRemainsAnonymousUntilRevealAndLaserUsesAwarenessOnly: dot votes hide voter IDs until revealed; laser pointer emits Awareness frames without mutating Yjs CRDT doc
// 4. testSlideExporterProducesValidPdfAndPptxBuffers: 2 Presentation Frames export non-empty PDF (%PDF-) and PPTX (PK ZIP) buffers
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/importers-and-workshop.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement all importers, ImageNode, Smart Paste, Cloud Stencils/Mind-Map hotkeys, Workshop Toolkit, Visual Time-Travel Diff, PDF/`.pptx` export, and Procedural Focus Soundscapes**

Add `pdf-lib` and `pptxgenjs` to `apps/web/package.json` (dynamic `import()` so initial bundle stays 0 KB heavier!). Ensure all SVG stencils and audio generators run 100% offline with zero external asset downloads.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/importers-and-workshop.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/nodes/ImageNode.tsx apps/web/src/nodes/CodeCellNode.tsx apps/web/src/canvas apps/web/src/lib/audio tests/unit/importers-and-workshop.test.ts
git commit -m "feat(canvas-pro): add Miro/Excalidraw/Mermaid/Markdown importers, Workshop Toolkit, Visual Diff, PDF/PPTX export, and Focus soundscapes"
```

---

### Task 10: Combine `new_things.md` Live Meeting Co-Pilot, CRM/Calendar & Enterprise/Agency Features

**Files:**
- Create: `apps/web/src/meeting/semantic-intent-engine.ts` (**Live Hybrid Semantic Intent Trigger**: keeps Rust `< 0.1 ms` exact/synonym match + throttled 6s ~100-token rolling window to opt-in Mistral EU / Ollama 3B matching `CallCueRule.intentPrompt`)
- Create: `apps/web/src/meeting/talk-time-coach.ts` (**Live Talk-Time Ratio & Agenda Pacing Coach** pill inside `CallDock` — 100% local, zero bot)
- Create: `apps/web/src/meeting/bilingual-captions.ts` (**Multilingual Real-Time Cue Translation & Bilingual Captions** EN/FR/DE/ES/NL in Private HUD)
- Create: `apps/web/src/app/api/calendar/{connect,upcoming,auto-prep}/route.ts` (**Calendar Auto-Prep** for Google Calendar, Outlook 365, Cal.com + **Pre-Call Account Enrichment** from domain/RFP PDF)
- Create: `apps/web/src/app/api/crm/push/route.ts` (**1-Click Post-Call CRM & Issue Push** → HubSpot Deal, Salesforce Opportunity, Pipedrive, Linear Cycle, Jira Sprint)
- Create: `apps/web/src/app/api/boards/[boardId]/approve/route.ts` (**Agency Client Sign-Off / Approval Stamps** cryptographically timestamped in `board_approvals` + `audit_logs`)
- Create: `apps/web/src/app/api/boards/[boardId]/share/otp/route.ts` & `apps/web/src/components/canvas/DlpWatermarkOverlay.tsx` (**Expiring Guest Share Links with Email OTP & Dynamic DLP Diagonal Watermarks** + disable copy/export)
- Modify: `apps/web/src/components/topbar/BrandHeader.tsx` (supports **Agency White-Label Custom Domain & Branding** from `organizations.brand_*`)
- Modify: `docker-compose.yml` (add optional `--profile local-ai` spinning up local **Ollama + Faster-Whisper** sidecars + Keycloak/Authentik SSO recipe in `docs/SSO_RECIPES_EU.md`)
- Test: `tests/unit/meeting-and-b2b-power.test.ts`

**Interfaces:**
- Consumes: `cue_engine.rs`, `calendar_connections`, `board_approvals`, `guest_otp_challenges` from Task 2, Brevo EU mailer from Task 4, `checkRateLimit` from Task 1.
- Produces: `HybridCueCoordinator` (Rust instant + async semantic fallback), `TalkTimeCoach`, `POST /api/crm/push`, `POST /api/boards/[boardId]/approve`, `POST /api/boards/[boardId]/share/otp`, and `docker compose --profile local-ai up -d`.

- [ ] **Step 1: Write failing tests for hybrid semantic cue cooldowns, guest OTP verification, and client approval stamps**

```ts
// tests/unit/meeting-and-b2b-power.test.ts
// 1. testHybridSemanticCueNeverBlocksRustInstantPathAndRespectsCooldown: Rust rule fires in <1ms; async semantic trigger fires on paraphrase ("doesn't fit Q3 budget" -> Pricing) and respects cooldownSec + AI consent flag
// 2. testGuestShareOtpChallengeIssuesScopedViewerSessionAndEnforcesDlpWatermark: wrong OTP returns 403; valid 6-digit OTP returns scoped viewer token with watermarkEmail claim
// 3. testClientSignOffStampWritesImmutableApprovalAndAuditRecord: POST /api/boards/:id/approve persists SHA-256 board snapshot hash + signer timestamp
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/meeting-and-b2b-power.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Hybrid Semantic Cues, Talk-Time Coach, Calendar Auto-Prep, CRM Push, Client Sign-Off, Guest OTP + DLP Watermarks, and `--profile local-ai`**

Ensure semantic intent calls are strictly opt-in (gated by `consent_records(purpose='ai_processing')`) and respect `organizations.eu_ai_only` (routing only to Mistral EU or in-VPC Ollama). Validate `docker compose --profile local-ai config --quiet`.

- [ ] **Step 4: Run tests and validate Docker Compose**

Run: `pnpm test tests/unit/meeting-and-b2b-power.test.ts && docker compose --profile local-ai config --quiet`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/meeting apps/web/src/app/api/calendar apps/web/src/app/api/crm apps/web/src/app/api/boards apps/web/src/components docker-compose.yml docs/SSO_RECIPES_EU.md tests/unit/meeting-and-b2b-power.test.ts
git commit -m "feat(b2b-copilot): add hybrid semantic cues, talk-time coach, calendar/CRM sync, client sign-off, guest OTP/DLP, and local-ai profile"
```

---

## Phase 4 — Automatic Mobile Redirection & Dedicated Installable Mobile Web App (`/m/*` PWA)

> **Why an Installable Mobile Web App (`/m/*`) instead of a separate Native Android app?**
> - **Instant reach on BOTH Android AND iPhone/iPad:** Zero Play Store/App Store review queues, zero 15–30% store fee, automatic updates in lockstep with PC, and 100% shared Rust/WASM (`canvas_core.wasm`) + Yjs CRDT v2 engine.
> - **Automatic Redirection + True App Experience:** Mobile visitors hitting any VeloCanvas URL are seamlessly routed into the dedicated `/m/*` standalone PWA (with a 1-tap Desktop View override), installable onto the home screen with offline WASM precaching, Android OS Share Sheet (`share_target`), Wake Lock, haptics, and a mobile-first spatial board engine.

### Task 11: Automatic Mobile Redirect Middleware, Dedicated `/m` PWA Manifest, Smart Install Prompt & Offline Rust/WASM Service Worker

**Files:**
- Modify: `apps/web/src/middleware.ts` (add deterministic mobile detection via `Sec-CH-UA-Mobile: ?1` + phone UA regex + `vc_device_pref` cookie override: auto-redirects `/` → `/m`, `/room/[id]` → `/m/room/[id]`, `/demo` → `/m/demo`, `/dashboard` → `/m/boards`, while preserving all query strings `?share=`, `?scenario=`, `?code=` and never redirecting `/api/*`, `/m/*`, `/legal/*`, or tablets `>= 640px`!)
- Create: `apps/web/public/m/manifest.webmanifest` (dedicated mobile standalone manifest: `start_url: "/m"`, `scope: "/m"`, `display: "standalone"`, `background_color: "#090d16"`, `theme_color: "#090d16"`, `shortcuts` for **Voice Brain-Dump**, **Snap Whiteboard**, **Quick Task**, **Pair with PC**, and `share_target` posting `title`/`text`/`url`/`files` to `/m/share-target`)
- Create: `apps/web/src/app/m/layout.tsx` (links `/m/manifest.webmanifest`, `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style="black-translucent"`, safe-area root container, and `MobileAppShell`)
- Create: `apps/web/src/components/mobile/MobileInstallPrompt.tsx` (intercepts Android Chrome `beforeinstallprompt` for 1-tap native install AND renders a clean iOS Safari `"Tap Share → Add to Home Screen"` visual guide, dismissible for 14 days, hidden when already running in `display-mode: standalone`)
- Modify: `apps/web/public/sw.js` (upgrade Service Worker to precache `/m` app shell, `/wasm/canvas_core.js`, `/wasm/canvas_core_bg.wasm`, `/pdfjs/pdf.worker.min.mjs`, and SVG stencils; implement stale-while-revalidate for static assets, network-first with offline fallback for `/m/*` routes, and Background Sync queue flushing for `/m/share-target` uploads!)
- Test: `tests/unit/mobile-redirect.test.ts` & `tests/e2e/mobile-pwa-install.spec.ts`

**Interfaces:**
- Consumes: `middleware.ts` from Task 1, `packages/ui-tokens` from Task 8.
- Produces: Deterministic zero-loop redirect logic (`shouldRedirectToMobile(req)` + `setDevicePreferenceCookie("desktop" | "mobile")`); installable `/m/manifest.webmanifest` + offline-capable `sw.js` precaching Rust/WASM.

- [ ] **Step 1: Write failing tests covering Review Focus item #1 (auto-redirect, no loops, query preservation, desktop override)**

```ts
// tests/unit/mobile-redirect.test.ts
// 1. testPhoneUserAgentRedirectsRootRoomAndDemoToMobilePreservingQuery:
//    - iPhone/Android UA on "/room/board-1?share=abc" -> 307 "/m/room/board-1?share=abc"
//    - Phone UA on "/demo?scenario=sales" -> 307 "/m/demo?scenario=sales"
//    - Phone UA on "/m/room/board-1" -> NO redirect (zero loop)
//    - Phone UA on "/api/boards" -> NO redirect
// 2. testDesktopPreferenceCookieOverridesAutoRedirect: Phone UA with cookie "vc_device_pref=desktop" on "/room/board-1" stays on "/room/board-1"
// 3. testDesktopAndIpadUserAgentsStayOnDesktopOrTabletRoutes: Desktop Chrome & iPadOS UA are NOT redirected to phone /m/*
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/mobile-redirect.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement automatic mobile redirect in `middleware.ts`, `/m/manifest.webmanifest`, `MobileInstallPrompt`, and offline WASM Service Worker**

Ensure `Vary: User-Agent, Sec-CH-UA-Mobile, Cookie` is returned on redirected routes so Vercel CDN never caches a mobile redirect for desktop visitors! Add a 1-tap **"Desktop View"** button in `/m` header and **"Mobile App"** button in Desktop `TopBar` that flip `vc_device_pref`.

- [ ] **Step 4: Run unit & Playwright E2E tests**

Run: `pnpm test tests/unit/mobile-redirect.test.ts && pnpm test:e2e tests/e2e/mobile-pwa-install.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/middleware.ts apps/web/public/m/manifest.webmanifest apps/web/public/sw.js apps/web/src/app/m/layout.tsx apps/web/src/components/mobile/MobileInstallPrompt.tsx tests/unit/mobile-redirect.test.ts tests/e2e/mobile-pwa-install.spec.ts
git commit -m "feat(mobile-pwa): add automatic mobile redirect middleware, standalone /m manifest, install prompt, and offline WASM service worker"
```

---

### Task 12: Mobile-Optimized Board Engine (`/m/room/[roomId]`) & Tablet Split Shell (`640px–1024px`)

**Files:**
- Create: `apps/web/src/components/mobile/MobileAppShell.tsx` (100dvh safe-area shell with 4-tab bottom NavigationBar: **Boards / Board**, **Capture**, **Focus & Tasks**, **PC Remote / Call HUD**, plus compact header with Online/Offline Yjs sync pill, Install button, and Desktop View switch)
- Create: `apps/web/src/components/mobile/MobileBoardCanvas.tsx` (purpose-built mobile-optimized spatial board: Pure-Canvas2D driven by Rust/WASM `canvas-core` stride-8 buffer, automatic mobile Low-Power profile `DPR <= 1.5` & zero `backdrop-blur`, 1-finger pan with fling inertia, 2-finger pinch-zoom centered on midpoint, 2-finger tap Undo, 3-finger tap Redo, long-press radial quick-add menu, tap card → `MobileBottomSheet` editor/comments/checklist toggle, floating mini-map & `Cmd+K`/Search bar via Rust BM25, 1-tap **"Auto-Organize"** Rust DAG button!)
- Create: `apps/web/src/components/mobile/MobileBottomSheet.tsx` (spring-physics drag-to-dismiss sheet with WCAG focus trap and `env(safe-area-inset-bottom)` padding for inspecting/editing Stickies, Checklists, Kanban, Markdown, Images, PDFs, Calculators, and `@mention` comments comfortably with one thumb!)
- Create: `apps/web/src/components/mobile/TabletSplitShell.tsx` (`640px–1024px` iPad/Galaxy Tab/Foldable layout: collapsible left rail, full touch + Apple Pencil / S-Pen palm rejection via `pointerType === "pen"`, side-by-side Cue Deck drawer)
- Create: `apps/web/src/app/m/page.tsx` (Mobile Home Hub: recent boards, pinned tasks, 1-tap Capture actions, **"Watch Mobile Demo"** CTA, **"Pair with PC"** CTA)
- Create: `apps/web/src/app/m/room/[roomId]/page.tsx` (Mobile-optimized board workspace wired to authenticated `ws-ticket`, IndexedDB offline persistence, and `MobileBoardCanvas`)
- Modify: `apps/web/src/components/MobileWorkspace.tsx` (replace 1,000-line monolith with thin bridge delegating to `MobileBoardCanvas` / `TabletSplitShell`)
- Test: `tests/e2e/mobile-board.spec.ts`

**Interfaces:**
- Consumes: `useWorkspace`, `SpatialWorkerClient` (Rust/WASM), `packages/ui-tokens`, `MobileAppShell` (Task 11).
- Produces: Silky 60 FPS mobile-optimized board editor + tablet split workspace supporting full offline Yjs CRDT v2 editing.

- [ ] **Step 1: Write failing Playwright mobile & tablet board tests**

```ts
// tests/e2e/mobile-board.spec.ts
// 1. testMobileRoomRendersOptimizedBoardAndOpensBottomSheetOnCardTap: on 390x844 viewport, tapping a canvas card opens MobileBottomSheet with full text editor & checklist toggles, 0 horizontal overflow, all buttons >= 44x44px
// 2. testMobileBoardWorksOfflineViaIndexedDbAndSyncsOnReconnect: toggling context.setOffline(true) allows adding sticky + toggling checklist; restoring online flushes Yjs updates cleanly
// 3. testIpad820x1180RendersTabletSplitShell: mounts collapsible rail + stylus-aware canvas
```

- [ ] **Step 2: Run E2E test to verify failure**

Run: `pnpm test:e2e tests/e2e/mobile-board.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `MobileAppShell`, `MobileBoardCanvas`, `MobileBottomSheet`, `TabletSplitShell`, `/m/page.tsx`, and `/m/room/[roomId]/page.tsx`**

Prevent accidental browser pull-to-refresh (`touch-action: none` on `<canvas>`, `overscroll-behavior: none` on root) while preserving native inertial scrolling inside `MobileBottomSheet` and task lists. Add a crisp **"List View ↔ Canvas View"** toggle right inside `/m/room/[roomId]` so mobile users can either navigate spatially OR rapidly scan/edit every card in a structured list!

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm --filter @velocanvas/web typecheck && pnpm test:e2e tests/e2e/mobile-board.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/m apps/web/src/components/mobile apps/web/src/components/MobileWorkspace.tsx tests/e2e/mobile-board.spec.ts
git commit -m "feat(mobile-board): build dedicated /m mobile-optimized Rust/WASM board engine, bottom sheets, and tablet split shell"
```

---

### Task 13: Mobile PWA Companion Superpowers (OS Share Target, Pocket Capture, Focus Studio & PC ↔ Phone QR-Paired 2nd-Screen Cue HUD)

**Files:**
- Create: `apps/web/src/app/api/companion/pair/route.ts` (`POST` mints 120s single-use QR pairing code `https://adhdboardv1.vercel.app/m/pair?code=...`)
- Create: `apps/web/src/app/api/companion/pair/claim/route.ts` (`POST` authenticated mobile browser/PWA claims code → returns `{ boardId, roomId, boardTitle, pcClientId, wsTicket }`)
- Create: `apps/web/src/app/m/pair/page.tsx` & `apps/web/src/app/m/remote/page.tsx` (**PC ↔ Phone QR-Paired 2nd-Screen Live Call Cue Teleprompter & Presentation Remote**: AMOLED high-contrast private HUD, `navigator.wakeLock.request("screen")` keep-screen-on, `navigator.vibrate([40, 30, 40])` haptic pulse on incoming objection cues on Android, 1–9 battlecard switcher, Next/Prev Presentation Slide remote, and Touchpad Laser Pointer!)
- Modify: `apps/web/src/components/companion/PairMobileModal.tsx` & `apps/web/src/hooks/useWorkspace.ts` (PC generates scannable QR, listens for `companion-slide`/`companion-focus`/`companion-laser` signals, and broadcasts `companion-cue-fire` + call timer state privately to paired phone!)
- Create: `apps/web/src/app/m/capture/page.tsx` & `apps/web/src/components/mobile/MobileCaptureStudio.tsx` (**Sub-1-Second Pocket Capture**: 60s Voice Brain-Dump → auto-clustered cards via opt-in EU AI + Rust DAG, Camera Whiteboard/Document capture with client-side WebP compression `max 1600px, q=82` → authenticated Blob Store `ImageNode`, Quick Sticky/Task landing neatly inside `"📱 Mobile Inbox"` frame!)
- Create: `apps/web/src/app/m/share-target/route.ts` (handles Android PWA OS `ACTION_SEND` Share Sheet payloads — saves shared URL/text/images/PDFs straight into `"📱 Mobile Inbox"` of the user's selected board!)
- Create: `apps/web/src/app/m/focus/page.tsx` & `apps/web/src/components/mobile/MobileFocusTasks.tsx` (cross-board Checklist/Kanban swipe triage, Pomodoro Time-Blindness ring, and offline procedural Focus Soundscapes from Task 9!)
- Test: `tests/unit/companion-pairing.test.ts` & `tests/e2e/mobile-companion-flows.spec.ts`

**Interfaces:**
- Consumes: `companion_pairings` (Task 2), `companion-*` signals (Task 3), `FocusSoundscapeEngine` (Task 9), `ImageNode` (Task 9), `MobileAppShell` (Task 12).
- Produces: Universal zero-app-store PC ↔ Phone (Android + iOS) pairing, OS Share Target capture, Pocket Voice/Camera capture, and Mobile Focus Studio.

- [ ] **Step 1: Write failing tests covering Review Focus items #1 & #4 (single-use QR expiry, mid-call resilience, offline capture & share-target)**

```ts
// tests/unit/companion-pairing.test.ts
// 1. testPairingTokenSingleUseAndExpiry: claiming a valid code succeeds once; second claim returns 403; expired (>120s) code returns 403; another user cannot claim a private board pairing
// 2. testShareTargetPersistsSharedUrlAndCompressedImageToMobileInbox: POST /m/share-target validates MIME magic bytes, uploads WebP, and inserts node in "Mobile Inbox" frame
```

```ts
// tests/e2e/mobile-companion-flows.spec.ts
// 3. testPairedMobileRemoteDrivesPcCameraAndReceivesPrivateCueFire: desktop & mobile browser contexts pair via QR claim -> mobile taps Next Slide -> desktop camera jumps to Frame 2; desktop cue fires -> mobile teleprompter displays private note while desktop shared board never leaks it
// 4. testOfflineMobileCaptureSurvivesReauthAndMergesWithConcurrentPcEdit: offline mobile capture queues in IndexedDB, refreshes session on reconnect, and merges cleanly with PC edits
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test tests/unit/companion-pairing.test.ts && pnpm test:e2e tests/e2e/mobile-companion-flows.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement QR pairing APIs, `/m/pair`, `/m/remote`, `/m/capture`, `/m/share-target`, `/m/focus`, and PC signal bridge**

Wire `navigator.wakeLock` cleanly with `visibilitychange` re-acquisition so the desk teleprompter stays awake during a 60-minute sales call, and gracefully fall back when Wake Lock or Vibration API is unavailable (e.g., older iOS Safari).

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/companion-pairing.test.ts && pnpm test:e2e tests/e2e/mobile-companion-flows.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/companion apps/web/src/app/m apps/web/src/components/mobile apps/web/src/components/companion apps/web/src/hooks/useWorkspace.ts tests/unit/companion-pairing.test.ts tests/e2e/mobile-companion-flows.spec.ts
git commit -m "feat(mobile-companion): add QR-paired 2nd-screen Call Cue HUD, OS Share Target, pocket capture, and mobile Focus studio"
```

---

### Task 14: Mobile PWA Optimization, Safe-Area Polish & Lighthouse / EAA Audit

**Files:**
- Modify: `apps/web/public/sw.js` (add precache versioning, quota eviction cap `< 50 MB` for cached media blobs, offline fallback page `/m/offline`)
- Create: `apps/web/src/app/m/offline/page.tsx` (branded offline landing showing cached IndexedDB boards ready to open immediately!)
- Create: `scripts/audit-mobile-pwa.mjs` (automated Lighthouse CI check for `/m` and `/m/room/demo` asserting PWA installability, Performance >= 90 on 4× CPU throttle, Accessibility >= 95, Best Practices >= 95)
- Test: `tests/e2e/mobile-pwa-accessibility.spec.ts` (`@axe-core/playwright` across all `/m/*` routes at `360×800`, `390×844`, and `820×1180` + 200% font scaling check)

**Interfaces:**
- Consumes: All `/m/*` routes and Service Worker from Tasks 11–13.
- Produces: Verified Lighthouse + EAA/WCAG 2.1 AA mobile PWA build ready for budget EU Android & iOS devices.

- [ ] **Step 1: Write failing mobile accessibility & PWA installability tests**

```ts
// tests/e2e/mobile-pwa-accessibility.spec.ts
// 1. testAllMobileRoutesPassAxeWcag21AaWithZeroCriticalViolations: audits /m, /m/capture, /m/focus, /m/remote, /m/demo at 360x800 and 390x844
// 2. testMobileManifestAndServiceWorkerRegisterCleanly: verifies /m/manifest.webmanifest returns 200 with valid icons/share_target and sw.js activates cleanly
```

- [ ] **Step 2: Run test to verify baseline**

Run: `pnpm test:e2e tests/e2e/mobile-pwa-accessibility.spec.ts`
Expected: FAIL on any missing ARIA labels / offline fallback / manifest assertions.

- [ ] **Step 3: Implement `/m/offline`, Service Worker blob cache quota eviction, and fix all Lighthouse/axe findings**

Ensure zero layout shift (`CLS < 0.05`) on mobile tab switches and dynamic-import heavy modules (`pptxgenjs`, `pdf-lib`, `marked`) so `/m` initial JS payload stays `< 160 KB` gzipped.

- [ ] **Step 4: Run E2E accessibility & Lighthouse mobile audit**

Run: `pnpm test:e2e tests/e2e/mobile-pwa-accessibility.spec.ts && node scripts/audit-mobile-pwa.mjs`
Expected: PASS (0 critical/serious axe violations, Lighthouse PWA pass, Performance >= 90, Accessibility >= 95).

- [ ] **Step 5: Commit**

```bash
git add apps/web/public/sw.js apps/web/src/app/m/offline scripts/audit-mobile-pwa.mjs tests/e2e/mobile-pwa-accessibility.spec.ts
git commit -m "perf(mobile-pwa): add offline board fallback, cache quotas, and Lighthouse/EAA accessibility audit"
```

---

## Phase 5 — Interactive Animated In-App Showcase Demo (`/demo` & `/m/demo`)

### Task 15: Live Animated Showcase (`/demo` & `/m/demo` — 9-Act Tour + 6 Real-World Scenarios Showing Everything Competitors Lack)

**Files:**
- Create: `apps/web/src/demo/demo-script.ts` (declarative **9-act** full-platform tour covering every core + combined `new_things.md` superpower, per-act **"Why Others Can't"** contrast pills, and EN/FR/DE captions)
- Create: `apps/web/src/demo/scenarios/{index,sales-discovery,engineering-warroom,product-pi-planning,agency-workshop,enterprise-sovereign,focus-commute}.ts` (6 self-contained European use-case scenarios with custom seeded boards, real calculators/cues/PDFs, persona transcripts, and mobile PWA companion events)
- Create: `apps/web/src/demo/ScenarioSelectorBar.tsx` (top floating picker: **Full Tour (9 Acts)** · **Sales Call** · **P1 Outage / RFC** · **PI Planning (600 cards)** · **Agency Workshop** · **EU Bank / Sovereign** · **ADHD Commute → Focus**, deep-linkable via `/demo?scenario=<id>`)
- Create: `apps/web/src/demo/DemoDirector.ts` (deterministic playback engine: `loadScenario(id)`, `play()`, `pause()`, `seekAct(index)`, `setSpeed(1 | 1.5)`, `takeControl()`, `reset()`, full timer/RAF cleanup via `AbortController`, and instant `prefers-reduced-motion` stepped-chapter mode)
- Create: `apps/web/src/demo/TabChaosCollapseIntro.tsx` (Act 1 opening animation: 7 cluttered browser tabs — *Miro Whiteboard*, *Notion Docs*, *Excel Pricing*, *PDF Viewer*, *Zoom + "AI Notetaker Bot"*, *Slide Battlecards*, *Task/Pomodoro App* — visually fold and collapse into **one single VeloCanvas Spatial OS**)
- Create: `apps/web/src/demo/CompetitorCalloutPill.tsx` (per-act badge contrasting live action vs. Miro/FigJam/Notion/Gong/Excalidraw)
- Create: `apps/web/src/demo/CompetitorMatrixDrawer.tsx` (collapsible **"Compare vs. Miro / Notion / Gong"** drawer grounded in `GAME_CHANGERS.md` — side-by-side strengths + honest transparency on where incumbents still lead)
- Create: `apps/web/src/demo/DemoPlayerDock.tsx` (floating glass player dock: Play/Pause, Prev/Next, chapter pills + progress, `1×/1.5×`, `EN/FR/DE` caption toggle, **"Compare"** drawer, **"Take Control Now"**, **"Start Free EU Workspace → /signup"**, `aria-live="polite"` subtitles)
- Create: `apps/web/src/demo/SimulatedPeersOverlay.tsx` (GPU-composited cursors for *Clara — Paris* & *Lukas — Berlin*, simulated **Offline / TGV Mode** badge, Laser Pointer & Dot Voting animations)
- Create: `apps/web/src/demo/EmbeddedMobileFrame.tsx` (animated interactive **Installable Mobile PWA** preview inside Desktop `/demo` showing auto-redirect + Home-Screen install, QR pairing, Next Slide remote, 2nd-screen private cue battlecard, and pocket Voice/Camera capture landing in `"📱 Mobile Inbox"`)
- Create: `apps/web/src/app/demo/page.tsx` & `apps/web/src/app/m/demo/page.tsx` (public zero-login routes — mobile visitors to `/demo` auto-redirect to `/m/demo` optimized for portrait phones!)
- Modify: `apps/web/src/app/page.tsx` & `apps/web/src/app/dashboard/page.tsx` (prominent **"Watch Interactive Live Demo"** CTA + 1-click **"Play Live Scenario"** on each of the 5 Company-Type tabs)
- Test: `tests/unit/demo-director.test.ts` & `tests/e2e/interactive-demo.spec.ts`

**Part A — The 9-Act Full Platform Tour (`?scenario=all`, ~85s, 100% live app — zero fake video):**
1. **Act 1 — Death of Tab Chaos: 7 Apps → 1 Spatial OS (`0:00–0:09`):** `TabChaosCollapseIntro` folds 7 fragmented tabs into one unified VeloCanvas workspace (PDFs, Markdown, Images, Kanban, Checklists, Code, Video, Call Dock). *(Contrast pill: "Zero tab-switching mid-meeting — replaces Miro + Notion + Excel + Battlecards in 1 view.")*
2. **Act 2 — Rust/WASM Speed on Modest Hardware & 1-Click Migration (`0:09–0:19`):** Bursts 500–1,000 nodes into Rust `rstar` R-Tree (`< 1 ms` frame, `< 150 MB` heap, Pure-Canvas2D static rendering, Auto Low-Power Mode for €300 laptops/4 GB Chromebooks/VDI), drops a Miro/Excalidraw/Mermaid snippet that auto-organizes via Rust `auto_organize_dag`. *(Contrast pill: "Smooth on 4 GB Chromebooks & VDI + 2-minute Miro/Excalidraw migration.")*
3. **Act 3 — True Offline-First CRDT & Zero-Conflict Multiplayer (`0:19–0:29`):** *Clara (Paris)* & *Lukas (Berlin)* edit concurrently; flips simulated **"TGV / Airplane Offline"** toggle — edits keep flowing via IndexedDB + nested Yjs v2 and merge cleanly on reconnect. *(Contrast pill: "Miro & Notion stall offline; nested Yjs v2 keeps every edit merge-safe on trains & flights.")*
4. **Act 4 — Computing Arrows, Developer IDE & Stigma-Free Focus (`0:29–0:42`):** Ticks Checklist item → Rust DAG arrow recalculates EUR `Calculator` live (zero `eval`); executes Worker-isolated `CodeCellNode`; flips **Corporate Clean ↔ Focus Mode (`Cmd+Shift+M`)** dimming peripheral cards to `0.12` + Pomodoro Time-Blindness ring + offline procedural Brown Noise. *(Contrast pill: "Arrows that compute + distraction-free Focus Mode without toy-app stigma.")*
5. **Act 5 — Zero-Bot Live Call Cue Deck, Hybrid Semantic Intent, Pin/`"⚡ Up Next"` & Private HUD (`0:42–0:56`):** Crosses out competitor `"🤖 AI Notetaker Bot joined the call"` toast; streams EN/FR/DE transcript through Rust `cue_engine.rs` (`< 0.1 ms` exact + hybrid semantic match on paraphrased budget hesitation); shows **Pin + `"⚡ Up Next"`** anti-interruption queue, local **Talk-Time Ratio Coach**, and **screen-share-safe Private HUD** (`Document PiP`). *(Contrast pill: "No creepy meeting bot, no 3s cloud delay, zero risk of leaking notes on screen-share.")*
6. **Act 6 — Automatic Installable Mobile Web App (Android & iOS) + 2nd-Screen Sync (`0:56–1:08`):** `EmbeddedMobileFrame` shows visiting the link on phone → auto-redirect to `/m` installable PWA (no App Store!) → QR scan pairs to PC → tapping **Next Slide** flies PC camera → incoming objection pulses private phone HUD → Voice Brain-Dump / Camera Whiteboard Scan pops a card straight into `"📱 Mobile Inbox"` on PC. *(Contrast pill: "Zero App Store friction on Android & iOS — phone becomes your private desk teleprompter & 1s pocket capture.")*
7. **Act 7 — Offline Search, Visual Time-Travel Diff, Workshop Toolkit & Slide Export (`1:08–1:16`):** Opens `Cmd+K` Rust BM25 offline search (including PDF text), scrubs **Visual Time-Travel Diff** (green added / blue moved / red deleted), fires Awareness Laser Pointer + anonymous Dot Voting + Bring Everyone to Me, and previews 1-click PDF/`.pptx` deck export. *(Contrast pill: "Visual binary diffs, offline PDF search, and instant slide export built in.")*
8. **Act 8 — EU Sovereignty, Guest OTP/DLP & Open-Core Trust (`1:16–1:24`):** Highlights EU residency (`fra1`/`ams`), zero CDN leaks, 1-command `docker compose --profile local-ai up -d` (Ollama + Faster-Whisper), Mistral EU AI Act Art. 50 badge, Passkeys/SSO/5-role RBAC, DLP watermarked guest links, 1-click GDPR Export, and MIT Core + `ee/`. *(Contrast pill: "Self-host air-gapped in your EU VPC — impossible on US cloud-only whiteboards.")*
9. **Act 9 — Interactive Take-Control Handoff (`1:24+`):** Releases director lock so visitors can drag cards, tick the live calculator, run code, trigger a Dry-Run cue, open the **Compare** matrix, or click **"Start Free EU Workspace → /signup"** carrying their live board over via `import-local`.

**Part B — 6 Deep-Linkable Real-World European & B2B Use-Case Scenarios (`ScenarioSelectorBar`, ~30–45s each):**
1. **Sales Discovery & Live Objection Call (`?scenario=sales`)**: *Paris AE pitching €48k/yr EU deal to Munich CISO.* Calendar Auto-Prep + live GDPR/discount cues (`< 0.1 ms`, zero bot) + `"⚡ Up Next"` + paired phone private battlecard + live Rust DAG calculator (`€48,000 → €42,400/yr`) + 1-click HubSpot/Salesforce push.
2. **P1 Production Outage War Room & Architecture RFC (`?scenario=engineering`)**: *Distributed EU SRE squad.* Mermaid paste-to-DAG + Cloud/K8s stencils + P1 countdown cues (`Min 5: Blast Radius`, `Min 15: Rollback`) + Worker `CodeCellNode` latency math + concurrent Berlin/Paris Kanban triage + Visual Time-Travel post-mortem diff + GitHub/Linear sync.
3. **Quarterly PI Planning on a €300 Corporate Laptop (`?scenario=product_ops`)**: *600+ dependency cards* at `< 1 ms` Rust frame budget + Pure-Canvas2D + Auto Low-Power Mode (`< 150 MB` heap) + live DAG Squad Capacity/Sprint Burn recalculation + timer-driven agenda cues + `< 0.5 ms` offline `Cmd+K` search.
4. **Executive Client Workshop on Flaky Hotel Wi-Fi (`?scenario=agency`)**: *Brussels/Paris consultancy presenting to 12 executives.* Branded white-label Corporate Clean frames driven from paired iPhone/Android PWA (keeping internal margin notes private) + survives simulated **Conference-Room Wi-Fi Drop** (Laser Pointer, Dot Voting, offline Yjs) + cryptographically timestamped **"Client Approved"** sign-off stamp + DLP-watermarked read-only `?share=<token>` link.
5. **Air-Gapped Sovereign Bank / EU Public-Sector Audit (`?scenario=enterprise`)**: *Frankfurt bank CISO & DPO review.* Zero-CDN EU residency (`fra1`/`ams` or `docker compose --profile local-ai up -d`), Local Ollama / Mistral EU Cue Deck (EU AI Act Art. 50 badge), instant SCIM/SAML WS revocation of a departed contractor, and 1-click GDPR Export + SIEM CEF/JSONL audit log.
6. **ADHD / Neuro-Inclusive Solo Founder Commute → Desk Day (`?scenario=focus_commute`)**: *Paris Metro offline commute to deep-work desk.* Starts inside installed `/m` Mobile PWA in **Offline Metro Mode** — 1-tap Home-Screen Shortcut → 60s **Voice Brain-Dump** + **Camera Whiteboard Scan** captured in `< 1s` → opens PC at desk — queued Yjs deltas appear cleanly in `"📱 Mobile Inbox"` → hits **`Cmd+Shift+M` Focus Mode** (dimming peripheral noise to `0.12`, Pomodoro Time-Blindness ring + offline procedural Brown Noise).

**Interfaces:**
- Consumes: Real `CanvasViewport`, `MobileBoardCanvas`, `SpatialWorkerClient` (Rust/WASM), `VeloCanvasDoc`, `useModeStore`, `useCameraStore`, `DemoDirector`.
- Produces: `DemoScenarioId = "all" | "sales" | "engineering" | "product_ops" | "agency" | "enterprise" | "focus_commute"` and `DemoDirectorState`.

- [ ] **Step 1: Write failing unit & E2E tests covering Review Focus item #4 (clean interruption, scenario switching, `/demo` → `/m/demo` auto-redirect, Compare drawer & reduced motion)**

```ts
// tests/unit/demo-director.test.ts
// 1. testSeekActSwitchScenarioAndTakeControlCancelsAllPendingTimers: switching "all" Act 3 -> "sales" -> takeControl() leaves 0 timers, resets board to scenario seed, removes simulated cursors/offline banner, unlocks pointer input
// 2. testReducedMotionModeStepsCleanlyWithoutContinuousRafAnimation: jumps cleanly per act without continuous spring loops
// 3. testAll7DemoScriptsDefineEnFrDeCaptionsAndContrastPills: "all" (9 acts) + all 6 scenarios define EN/FR/DE captions, seeded nodes, and CompetitorCalloutPill copy
```

```ts
// tests/e2e/interactive-demo.spec.ts
// 4. testDemoRendersAll9Acts6ScenariosCompareDrawerAndTakeControlOnDesktopAndMobile:
//    - Desktop (1280x800) loads /demo; Mobile (390x844) auto-redirects /demo -> /m/demo with 0 console errors
//    - Steps through acts, switches scenarios ("sales", "engineering", "focus_commute"), opens CompetitorMatrixDrawer, clicks "Take Control Now" and drags a real card
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test tests/unit/demo-director.test.ts && pnpm test:e2e tests/e2e/interactive-demo.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `DemoDirector`, `demo-script.ts`, all 6 `scenarios/*.ts`, UI dock/overlays, `/demo/page.tsx`, and `/m/demo/page.tsx`**

Register every `setTimeout`/`requestAnimationFrame` under a cancellable `AbortController` so pausing, scrubbing, switching scenarios, or clicking **"Take Control Now"** responds in `< 16 ms`. Sync `?scenario=<id>` in the URL for 1-click prospect sharing and wire each Company-Type Tab on `/` (`apps/web/src/app/page.tsx`) to its matching live scenario.

- [ ] **Step 4: Run unit & E2E tests across Desktop and Mobile viewports**

Run: `pnpm test tests/unit/demo-director.test.ts && pnpm test:e2e tests/e2e/interactive-demo.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/demo apps/web/src/app/demo apps/web/src/app/m/demo apps/web/src/app/page.tsx apps/web/src/app/dashboard/page.tsx tests/unit/demo-director.test.ts tests/e2e/interactive-demo.spec.ts
git commit -m "feat(demo): add 9-act live animated showcase and 6 real-world EU scenarios on Desktop (/demo) and Mobile (/m/demo)"
```

---

## Phase 6 — EU Trust Center, Pre-Launch Verification Gate & Post-GA Expansion Horizon

### Task 16: EU Trust Center, Automated Compliance Evidence Export & EU Observability

**Files:**
- Create: `apps/web/src/app/trust/page.tsx` (public EU Trust Center: live `/health` status, EU sub-processors, DPA download, security architecture, honest E2EE/SOC2 roadmap transparency)
- Create: `apps/web/src/app/api/enterprise/compliance-pack/route.ts` (1-click org-admin ZIP export of quarterly RBAC access review, active share links, SCIM deprovisioning events, and tamper-evident SIEM audit checksums)
- Modify: `apps/web/src/instrumentation.ts` (wire EU-region Sentry `de.sentry.io` error reporting with PII scrubbing + zero session replay by default)
- Test: `tests/unit/compliance-pack.test.ts`

**Interfaces:**
- Consumes: `org_memberships`, `board_share_tokens`, `audit_logs`, `scim_tokens`.
- Produces: Public `/trust` page and authenticated admin `GET /api/enterprise/compliance-pack` (JSON/ZIP with SHA-256 manifest).

- [ ] **Step 1: Write failing compliance export & RBAC test**

```ts
// tests/unit/compliance-pack.test.ts
// 1. testCompliancePackRequiresOrgAdminOrOwner: viewer/editor gets 403; admin/owner gets 200 with RBAC snapshot, active shares, and SHA-256 checksum
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/compliance-pack.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `/trust`, `/api/enterprise/compliance-pack`, and PII-scrubbed Sentry EU instrumentation**

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/unit/compliance-pack.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/trust apps/web/src/app/api/enterprise apps/web/src/instrumentation.ts tests/unit/compliance-pack.test.ts
git commit -m "feat(trust): add EU Trust Center, automated RBAC/audit compliance pack export, and Sentry EU instrumentation"
```

---

### Task 17: End-to-End Load, Security, Mobile Redirect, PWA Offline, `/demo` & EU Go-Live Verification Gate

**Files:**
- Create: `tests/e2e/eu-launch-gate.spec.ts` (Playwright full-stack + `@axe-core/playwright` WCAG 2.1 AA audit across Desktop & Mobile routes)
- Create: `scripts/load-test-sync.mjs` (200 concurrent WS clients across 20 rooms against EU Railway `sync-server` measuring p95/p99 latency and RAM)
- Create: `docs/EU_LAUNCH_RUNBOOK.md` (operational go-live checklist: DNS/SPF/DKIM/DMARC for Brevo EU, Stripe live EUR + VIES test, Railway EU Postgres PITR restore drill, Sentry EU alerts, Lighthouse mobile PWA audit)

**Interfaces:**
- Consumes: Live EU Vercel (`fra1`), Live EU Railway (`ams`, Postgres + Redis + S3, `ALLOW_ANONYMOUS_ROOMS=false`), `/m/*` Mobile PWA, `/demo` & `/m/demo`.
- Produces: Recorded launch-gate verification proving zero critical blockers before opening paid EU sales.

- [ ] **Step 1: Write `tests/e2e/eu-launch-gate.spec.ts` and `scripts/load-test-sync.mjs`**

Assert:
1. Unauthenticated WS upgrade to Railway `sync-server` returns `403` (`ALLOW_ANONYMOUS_ROOMS=false` verified).
2. Disallowed `Origin` returns `403`; `https://adhdboardv1.vercel.app` returns `101 Switching Protocols`.
3. Nonce CSP present with zero `'unsafe-inline'` in `script-src` and 0 console CSP violations on `/`, `/demo`, `/m`, `/m/demo`, `/login`, `/dashboard`, `/room/[id]`, `/m/room/[id]`, `/pricing`, `/settings/privacy`, `/trust`.
4. Phone UA auto-redirects `/` → `/m`, `/room/[id]` → `/m/room/[id]`, `/demo` → `/m/demo`, and respects `vc_device_pref=desktop`.
5. `@axe-core/playwright` reports `0` critical/serious WCAG 2.1 AA violations on Desktop AND Mobile (`390×844`).
6. `/demo` and `/m/demo` complete all 9 acts + scenario switching + Compare drawer + **"Take Control Now"**.
7. `scripts/load-test-sync.mjs`: 200 concurrent WS clients achieve `< 50 ms` p95 update broadcast latency and `0` crashes/OOMs.

- [ ] **Step 2: Run full verification suite**

Run:
```bash
cargo test --manifest-path crates/canvas-core/Cargo.toml
pnpm --filter @velocanvas/ui-tokens build
pnpm build:wasm && pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm --filter @velocanvas/web build-storybook
pnpm test:e2e tests/e2e/eu-launch-gate.spec.ts tests/e2e/mobile-board.spec.ts tests/e2e/mobile-companion-flows.spec.ts tests/e2e/interactive-demo.spec.ts
node scripts/audit-mobile-pwa.mjs
```
Expected: ALL commands exit `0` with `0` failures.

- [ ] **Step 3: Execute EU operational drills (from `docs/EU_LAUNCH_RUNBOOK.md`)**

1. Verify Railway EU Postgres automated backup + test restore into a staging database.
2. Verify Stripe live EUR checkout (€1 test coupon) → sequential VAT invoice PDF → 3-click cancel → webhook updates `org_subscriptions`.
3. Verify Brevo EU magic-link & guest OTP emails pass SPF + DKIM + DMARC (`mail-tester.com` ≥ 9/10).
4. Verify GDPR Export ZIP download + Account Deletion flow end-to-end on a test account.
5. Verify Android Chrome & iOS Safari real-device install of `/m` PWA, offline board reopen in Airplane Mode, and QR pairing to PC.

- [ ] **Step 4: Commit launch gate tests and runbook**

```bash
git add tests/e2e/eu-launch-gate.spec.ts scripts/load-test-sync.mjs docs/EU_LAUNCH_RUNBOOK.md
git commit -m "test(launch-gate): add EU security, WCAG/EAA, mobile PWA, /demo, load test, and go-live runbook"
```

---

### Task 18 (Post-GA Enterprise Horizon — Deferred Until After First Paying EU Customers)

Tracked cleanly so GA launch stays focused while preserving the full `new_things.md` enterprise roadmap:
- [ ] **18.1 Tauri Lightweight Desktop Wrapper (`< 15 MB`)**: Native macOS/Windows/Linux system-audio loopback (eliminating Chrome Extension captions for Zoom/Meet/Teams/Slack/Discord) + global `Cmd+Shift+Space` quick-capture hotkey.
- [ ] **18.2 True Per-Room Client-Side E2EE + Customer-Managed Keys (CMK/KMS)**: Zero-knowledge AES-256-GCM encryption of Yjs updates and blobs with wrapped per-room keys rotated on member revocation (EU HSM / AWS KMS / HashiCorp Vault) for defense/banking/healthcare RFPs.
- [ ] **18.3 Pure-Rust Sync Server (`axum` + `yrs`)**: Single `< 20 MB` static binary for ultra-dense air-gapped sovereign deployments (5–10× lower RAM per room).
- [ ] **18.4 Public Mini-App & Custom Card Plugin SDK**: Sandboxed Worker/iframe manifest SDK for customer-built internal cards (SAP lookup, internal deploy triggers, custom KPIs).
- [ ] **18.5 Optional Play Store TWA Wrapper (Only If Store Presence Requested)**: Wraps the already-live `/m` PWA via Bubblewrap Trusted Web Activity (`< 2 MB` shell) with zero separate codebase to maintain!

---

## Commercial Go-Live Summary (EU Selling Readiness Checklist)

| Category | Requirement for Selling in Europe | Covered By |
| :--- | :--- | :--- |
| **Security & Auth** | Email/Password (Argon2id), WebAuthn Passkeys (Desktop + Android/iOS biometrics), Google/Microsoft Entra/GitHub OIDC, Magic Links, RBAC UI, signed OIDC cookies, nonce CSP, zero anonymous prod rooms | Tasks 1, 3, 4, 5 |
| **EU Billing & Tax** | EUR pricing, Stripe Tax EU VAT OSS, B2B VIES VAT reverse charge, SEPA Direct Debit + Bancontact/iDEAL + 3DS2/SCA, sequential VAT invoices, 14-day withdrawal waiver, **3-click cancel button** (FR/DE law) | Task 6 |
| **GDPR & ePrivacy** | 100% EU data residency (`fra1`/`cdg1`/`ams`/EU S3), zero US trackers/CDNs, Art. 15/20 ZIP export, Art. 17 erasure + session revocation, Art. 28 DPA + sub-processors, LCEN/DDG Mentions Légales/Impressum, EU Trust Center | Tasks 2, 3, 7, 16 |
| **EU AI Act (2026)** | Art. 50 AI-generated labeling, explicit AI opt-in consent, EU Mistral AI / self-hosted Ollama+Whisper (`--profile local-ai`), zero workplace emotion recognition (Art. 5(1)(f)) | Tasks 1, 7, 10 |
| **Unified UI & Dev Workbench** | Single `packages/ui-tokens` (0 `!important` hacks), Storybook 8 + visual diffs + `?devui=1` HUD, decomposed `< 350 LOC` Canvas/TopBar, Pure-Canvas2D static stickies, upgraded syntax-highlighted `CodeCellNode` | Task 8 |
| **Combined `new_things.md` Power** | Miro/Excalidraw/Mermaid/Markdown importers, Smart Paste + `ImageNode`, Workshop Toolkit (Dot Voting/Timer/Laser/Bring-to-Me), Mind-Map hotkeys, Visual Time-Travel Diff, PDF/`.pptx` export, Offline Procedural Focus Soundscapes, Hybrid Semantic Cues, Talk-Time Coach, Calendar Auto-Prep, CRM Push, Agency White-Label & Sign-Off Stamps, Guest OTP + DLP Watermarks | Tasks 9, 10 |
| **Auto-Redirect Installable Mobile Web App (`/m/*` PWA)** | Automatic phone redirect (`/`→`/m`, `/room/[id]`→`/m/room/[id]`, `/demo`→`/m/demo`) + `vc_device_pref` desktop switch, standalone Android & iOS PWA install, offline Rust/WASM precaching, mobile-optimized 60 FPS board + bottom sheets, OS Share Target, Voice/Camera → `"📱 Mobile Inbox"`, QR-paired 2nd-screen Private Call Cue Teleprompter (Wake Lock + Haptics), Tablet Split Shell with Apple Pencil palm rejection | Tasks 11–14 |
| **Interactive Animated Showcase (`/demo` & `/m/demo`)** | Zero-login 9-act live tour + **6 deep-linkable real-world EU scenarios** (Sales, P1 Outage/RFC, 600-Card PI Planning, Agency Offline Workshop, Sovereign EU Bank, ADHD Commute→Focus), 7-Tab→1-OS collapse, per-act `"Why Others Can't"` badges, Honest Competitor Matrix + instant **"Take Control Now"** | Task 15 |
| **Accessibility (EAA 2025) & i18n** | WCAG 2.1 AA audited via `axe-core` (Desktop + Mobile `/m/*`) + Lighthouse PWA audit, public `/accessibility` conformance statement, EN/FR/DE/ES/NL localization + Rust diacritic folding | Tasks 4, 7, 14, 17 |
