# VeloCanvas Milestones 2–3 — Multi-Tenant SaaS, Self-Hosted Appliance, Deep Meeting Bridges & Enterprise Scale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Master Plan Index (Execution Order):**
1. [2026-12-27-milestone-1-core-rust-security.md](2026-12-27-milestone-1-core-rust-security.md) — **Milestone 1 Part A:** Critical Security Remediation, Nested Yjs CRDT v2, Hardened Single-Node Sync Server, Mandatory Rust/WASM Engine & Low-Power Mode, Real CI.
2. [2026-12-27-milestone-1-modes-meeting-copilot.md](2026-12-27-milestone-1-modes-meeting-copilot.md) — **Milestone 1 Part B:** Workspace Modes, 5 Company-Type Tabs, Rust Cue Engine, Tier-1 Meeting Co-Pilot, Remaining Audit Bug Fixes & WCAG 2.1 AA Baseline.
3. **[2026-12-27-milestones-2-3-enterprise-scale.md](2026-12-27-milestones-2-3-enterprise-scale.md)** — **Milestones 2–3 (This Plan):** Multi-Tenant SaaS Control Plane, Postgres/S3/Redis Storage, Docker Compose Self-Hosted Appliance, Threaded Comments & Webhooks, Chrome Caption Extension, Zoom/LiveKit Call Transports, Open-Core `ee/`, Kubernetes Helm Chart, Observability & 2-Way Ecosystem Card Adapters.

**Goal:** Evolve the hardened Milestone 1 VeloCanvas core into a paid multi-tenant Team SaaS & self-hosted Docker appliance (Milestone 2) and an enterprise-ready platform with bot-free Meet/Teams captions, Zoom/LiveKit embeds, isolated `ee/` SAML/SCIM/SIEM governance, HA Helm deployment, and 2-way Jira/Linear/GitHub/Slack adapters (Milestone 3).

**Architecture:** Control-plane Auth, RBAC, REST APIs, webhooks, and integration sync run in Next.js Route Handlers (`apps/web/src/app/api/**`) sharing a PostgreSQL 16 database (`@velocanvas/db`) and Ed25519 JWT keys with `apps/sync-server`. Real-time CRDT sync scales horizontally via `PostgresStorageAdapter`, `S3BlobStore` (S3/R2/MinIO), and optional `RedisPubSubAdapter`. Enterprise-only governance (`SAML 2.0`, `SCIM 2.0`, `SIEM Audit Logs`, license gate) lives in standalone `ee/enterprise/` loaded dynamically behind a core MIT no-op interface so core builds and passes CI with `ee/` deleted.

**Tech Stack:** TypeScript 5.7, Next.js (patched latest from M1 Part A), Node.js 22, pnpm 9.12, PostgreSQL 16, Drizzle ORM + `pg`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `ioredis`, `jose` (Ed25519 JWT), `nodemailer`, `zod`, Caddy 2 / Nginx, Docker Compose, Chrome Extensions MV3, `@zoom/meetingsdk`, `livekit-client` + `livekit-server-sdk`, OpenTelemetry + `prom-client`, Kubernetes Helm v2, Vitest 2.1, Playwright 1.49.

**Spec:** [docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md](../specs/2026-12-27-enterprise-rust-meeting-os-design.md)

## Global Constraints

- **Product Brand:** **VeloCanvas** (`@velocanvas/*` packages; no consumer ADHDboardV1 branding in APIs, headers, Compose names, or Render service names).
- **Open-Core Boundary:** `apps/web`, `apps/sync-server`, `packages/sync`, `packages/db`, and `crates/canvas-core` must compile, pass tests, and run cleanly without `ee/` present. Root `pnpm-workspace.yaml` and `pnpm-lock.yaml` must NOT reference `ee/`.
- **Air-Gapped / EU Sovereign Deployability:** All core runtime assets (WASM, `pdf.worker.min.mjs`, fonts, icons) remain self-hosted with zero runtime CDN calls. AI, cloud STT, Zoom SDK, LiveKit, and external integrations are strictly opt-in.
- **No Fake Security Claims:** Cryptographic client-side E2EE remains deferred; no E2EE badge appears in share dialogs, enterprise docs, or integration payloads.
- **No Meeting Bots & Low-End Memory Budget:** Remote Meet/Teams transcription uses a lightweight MV3 Chrome Extension caption reader (`< 15 MB` extension footprint) and/or opt-in streaming STT endpoint — never virtual bots and never 150–300 MB in-browser Whisper WASM (and never `COOP`/`COEP` headers that break Zoom embeds).
- **Blob Security:** Magic-byte MIME verification against strict allowlist (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`, `video/webm`, `audio/webm`); streaming SHA-256 and streaming upload/download (zero full-file RAM buffer spikes); serve with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment; filename="..."`.
- **WebSocket & Auth Security:** Validate `Origin` against `ALLOWED_ORIGINS`; never pass `?pass=` in URLs; never bypass auth on `?mode=view`; server checks role on every frame; abuse closes with `1008`.
- **Frozen-Lockfile Docker Builds:** Replace `pnpm install --no-frozen-lockfile` in `apps/sync-server/Dockerfile` with `--frozen-lockfile` and copy `pnpm-lock.yaml`.
- **Greenfield v2 Backend Schema:** No legacy server DB migration is required; only client-side v1→v2 IndexedDB boards (handled in M1 Part A) are migrated.
- **Dependencies from Milestone 1:** Consumes `VeloCanvasDoc` v2 delta API, `VeloCanvasWsProvider`, `AuthSession`, `StorageAdapter` (from M1 Part A) and `CallTransport`, `TranscriptSource`, `CallCueRule`, `IntegrationCardAdapter` (from M1 Part B).

## Review Focus

1. **Revoked share token or SCIM-deactivated user retaining an open WebSocket:** Revoking a `?share=` token or deactivating a user via SCIM must both reject new upgrades and publish a revocation event that force-closes live sockets with code `4403` — pinned by tests in Task 3 and Task 11.
2. **Offline local edits colliding with an expired short-lived session token mid-flight:** Going offline while a JWT/WS ticket expires must keep the board editable locally, queue binary Yjs deltas in IndexedDB without 401 reconnect storms, and flush cleanly once re-authenticated — pinned by tests in Task 4.
3. **Concurrent Yjs compaction across two `sync-server` replicas dropping incremental updates:** Compaction must serialize via `pg_advisory_xact_lock` and delete only `board_updates` rows with `id <= maxCompactedId` read before snapshotting — pinned by tests in Task 5.
4. **SAML XML Signature Wrapping (XSW), webhook SSRF, and Slack replay attacks:** Unsigned or multi-assertion SAML payloads must be rejected; webhook URLs targeting loopback/RFC 1918/link-local/cloud metadata (`169.254.169.254`) must be blocked by default; Slack webhooks older than 300 s must return `401` — pinned by tests in Tasks 8, 11, and 13.
5. **2-way integration echo loops & unauthorized Slack link unfurls:** Inbound Jira/Linear/GitHub webhooks must tag mutations with `origin: "integration:<provider>"` so they never echo back outbound writes; Slack unfurls for private boards must return a generic sign-in stub without leaking board title or card contents — pinned by tests in Task 13.

## File Structure

| Path | Responsibility |
| :--- | :--- |
| `packages/db/` | Shared `@velocanvas/db` package: Drizzle schema, `0001_init.sql`, RBAC matrix, `pg` pool factory |
| `apps/web/src/server/auth/` | Ed25519 JWT signer/verifier, OIDC PKCE client (Google/Entra/GitHub), Magic-Link mailer, session guards |
| `apps/web/src/server/webhooks.ts` | HMAC-SHA256 webhook dispatcher with SSRF IP guard and retry backoff |
| `apps/web/src/server/ee-loader.ts` | Guarded optional runtime loader for `@velocanvas/ee` with MIT no-op default |
| `apps/web/src/server/integrations/` | `jira-adapter.ts`, `linear-adapter.ts`, `github-adapter.ts`, `slack-adapter.ts` implementing `IntegrationCardAdapter` |
| `apps/web/src/app/api/**` | Next.js Route Handlers (auth, orgs/workspaces/boards, ws-ticket, share-tokens, comments, meetings, integrations, SCIM/SAML/audit forwarders) |
| `apps/web/src/components/CommentsDrawer.tsx` | Upgrade existing drawer with nested replies, `@mention` autocomplete, REST persistence |
| `apps/web/src/components/ShareDialog.tsx` | Revocable expiring `?share=` token manager & RBAC member list |
| `apps/web/src/components/SandboxBanner.tsx` | First-visit local-only sandbox banner & offline expired-session re-auth prompt |
| `apps/web/src/meeting/` | `extension-caption-source.ts`, `zoom-transport.ts`, `livekit-transport.ts`, `transport-factory.ts` |
| `packages/sync/src/offline-session-queue.ts` | IDB-backed offline delta queue handling mid-flight session expiry |
| `packages/sync/src/enterprise-hooks.ts` | Core MIT `EnterpriseProvider` interface & no-op implementation |
| `apps/sync-server/src/storage/` | `postgres-adapter.ts` (`StorageAdapter`), `s3-blob-store.ts` (S3/R2/MinIO + streaming magic-byte check) |
| `apps/sync-server/src/cluster/redis-adapter.ts` | Redis Pub/Sub horizontal sync fanout & revocation channel |
| `apps/sync-server/src/metrics.ts` | OpenTelemetry + Prometheus `/metrics` collector |
| `apps/sync-server/Dockerfile`, `apps/web/Dockerfile` | Frozen-lockfile multi-stage production container images |
| `docker-compose.yml`, `deploy/Caddyfile`, `deploy/nginx/velocanvas.conf`, `scripts/backup-appliance.sh`, `.env.selfhost.example` | Single-node self-hosted Docker appliance & verified backup script |
| `apps/caption-extension/` | Standalone MV3 Chrome Extension reading Google Meet & MS Teams live captions |
| `ee/enterprise/` | Standalone proprietary `@velocanvas/ee` package (own lockfile): license gate, SAML 2.0, SCIM 2.0, SIEM Audit Logs |
| `deploy/helm/velocanvas/` | Kubernetes Helm v2 chart for HA multi-replica deployment |
| `.github/workflows/ci.yml` | Add Core-without-`ee/` check, Docker build smoke, `helm lint`/`template`, and M2/M3 test suites |
| `render.yaml` | Add `STORAGE_BACKEND` & `ALLOWED_ORIGINS` env vars (already rebranded to `velocanvas-sync-server` in M1 Part A) |

---

## Milestone 2 — Multi-Tenant SaaS Control Plane, Storage & Self-Hosted Appliance

### Task 1: PostgreSQL Schema, Migrations & RBAC Matrix (`@velocanvas/db`)

**Files:**
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/src/index.ts`
- Create: `packages/db/src/schema.ts`
- Create: `packages/db/src/rbac.ts`
- Create: `packages/db/src/pool.ts`
- Create: `packages/db/migrations/0001_init.sql`
- Modify: `tests/vitest.config.ts` (add `@velocanvas/db` alias)
- Test: `tests/unit/rbac.test.ts`

**Interfaces:**
- Consumes: `AuthSession` and `BoardRole` from Milestone 1 Part A (`packages/sync/src/interfaces.ts` / `@velocanvas/sync`).
- Produces:
  - `export type OrgRole = BoardRole` (re-exported alias for `"owner" | "admin" | "editor" | "commenter" | "viewer"`, single source of truth from `@velocanvas/sync`)
  - `export type PermissionAction = "board:read" | "board:write" | "board:comment" | "board:share" | "board:delete" | "workspace:manage" | "org:manage_members" | "org:manage_sso" | "org:manage_billing"`
  - `export function hasPermission(role: OrgRole, action: PermissionAction): boolean`
  - `export function effectiveBoardRole(orgRole: OrgRole | null, boardRole: OrgRole | null): OrgRole | null`
  - `export function createDbPool(databaseUrl: string): { db: DrizzleDb; pool: Pool; healthCheck(): Promise<boolean>; close(): Promise<void> }`
  - Tables in `schema.ts` & `0001_init.sql`: `organizations`, `users` (incl. `disabled_at`), `sessions`, `magic_link_tokens`, `org_memberships`, `workspaces`, `boards` (incl. `company_tab` holding `CompanySegment`, `visibility: "private"|"workspace"|"org"`), `board_memberships`, `board_snapshots`, `board_updates` (`bigserial id`, `board_id`, `update_bytes bytea`, `created_at`), `board_share_tokens` (`token_hash`, `role='viewer'`, `expires_at`, `revoked_at`), `ws_tickets` (`jti`, `user_id`, `board_id`, `role`, `expires_at`, `consumed_at`), `blob_objects` (`board_id`, `sha256`, `mime_type`, `byte_size`, `storage_key`, `verified`), `comments` (`parent_id`, `node_id`, `resolved`), `comment_mentions`, `webhooks`, `webhook_deliveries`, `private_cue_rules` (backs `CueRuleStoreAdapter` from M1 Part B), `integration_connections` (`encrypted_creds bytea`), `integration_links`, `audit_logs`, `scim_tokens`.

- [ ] **Step 1: Write failing RBAC & role-precedence unit test in `tests/unit/rbac.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { effectiveBoardRole, hasPermission } from "@velocanvas/db";

describe("RBAC matrix", () => {
  it("enforces strict role permission boundaries", () => {
    expect(hasPermission("owner", "org:manage_billing")).toBe(true);
    expect(hasPermission("admin", "org:manage_billing")).toBe(false);
    expect(hasPermission("admin", "org:manage_members")).toBe(true);
    expect(hasPermission("editor", "board:write")).toBe(true);
    expect(hasPermission("editor", "board:delete")).toBe(false);
    expect(hasPermission("commenter", "board:comment")).toBe(true);
    expect(hasPermission("commenter", "board:write")).toBe(false);
    expect(hasPermission("viewer", "board:read")).toBe(true);
    expect(hasPermission("viewer", "board:comment")).toBe(false);
  });

  it("picks the highest effective role between org and board membership", () => {
    expect(effectiveBoardRole("viewer", "editor")).toBe("editor");
    expect(effectiveBoardRole("admin", "viewer")).toBe("admin");
    expect(effectiveBoardRole(null, "commenter")).toBe("commenter");
    expect(effectiveBoardRole(null, null)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/rbac.test.ts`
Expected: FAIL with cannot resolve `@velocanvas/db`.

- [ ] **Step 3: Create `packages/db` package, Drizzle schema, `0001_init.sql`, `rbac.ts`, and `pool.ts`**

Add `pg` and `drizzle-orm` dependencies, mirror `packages/sync/tsconfig.json` style (`outDir: ./dist`, `rootDir: ./src`, extends `../../tsconfig.base.json`), and add index constraints (`UNIQUE(org_id, user_id)`, `UNIQUE(board_id, sha256)`, index on `board_updates(board_id, id)`). Register `@velocanvas/db` alias in `tests/vitest.config.ts`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/rbac.test.ts && pnpm --filter @velocanvas/db build && pnpm --filter @velocanvas/db typecheck`
Expected: PASS (2 tests green, clean build & tsc).

- [ ] **Step 5: Commit**

```bash
git add packages/db tests/vitest.config.ts tests/unit/rbac.test.ts
git commit -m "feat(db): add @velocanvas/db Postgres schema, migrations, and RBAC matrix"
```

---

### Task 2: Control-Plane Auth (OIDC + Email Magic-Link) & Shared Ed25519 JWT Keys

**Files:**
- Create: `apps/web/src/server/auth/jwt.ts`
- Create: `apps/web/src/server/auth/oidc.ts`
- Create: `apps/web/src/server/auth/magic-link.ts`
- Create: `apps/web/src/server/auth/guards.ts`
- Create: `apps/web/src/app/api/auth/oidc/[provider]/route.ts`
- Create: `apps/web/src/app/api/auth/oidc/[provider]/callback/route.ts`
- Create: `apps/web/src/app/api/auth/magic-link/request/route.ts`
- Create: `apps/web/src/app/api/auth/magic-link/verify/route.ts`
- Create: `apps/web/src/app/api/auth/session/route.ts`
- Create: `apps/web/src/app/api/auth/logout/route.ts`
- Test: `tests/unit/auth-jwt-magic-link.test.ts`

**Interfaces:**
- Consumes: `createDbPool`, `hasPermission`, `effectiveBoardRole` from `@velocanvas/db`; `AuthSession` from `@velocanvas/sync`.
- Produces:
  - `export async function signAccessJwt(claims: { sub: string; email: string; orgId?: string; jti: string }, ttlSec: number): Promise<string>` (EdDSA `Ed25519` using `JWT_PRIVATE_KEY` PEM)
  - `export async function verifyAccessJwt(token: string): Promise<VerifiedClaims>` (verifies with `JWT_PUBLIC_KEY` PEM; rejects `alg !== "EdDSA"`)
  - `export async function signShareJwt(claims: { shareId: string; boardId: string; exp: number }): Promise<string>`
  - `export function createMagicLinkToken(): { rawToken: string; tokenHash: string; expiresAt: Date }` (32 random bytes, SHA-256 hex stored in DB, 15 min TTL)
  - `export function verifyMagicLinkHash(rawToken: string, storedHashHex: string): boolean` (constant-time `crypto.timingSafeEqual`)
  - `export function buildOidcAuthUrl(provider: "google" | "entra" | "github", state: string, codeVerifier: string, redirectUri: string): URL` (PKCE S256)
  - `export async function requireSession(req: Request): Promise<AuthSession>` (reads `HttpOnly; SameSite=Lax; Secure` cookie `vc_session`, checks `users.disabled_at IS NULL` and `sessions.revoked_at IS NULL`)
  - `export async function requireBoardPermission(req: Request, boardId: string, action: PermissionAction): Promise<{ session: AuthSession; role: OrgRole }>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/auth-jwt-magic-link.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { signAccessJwt, verifyAccessJwt } from "../../apps/web/src/server/auth/jwt";
import { createMagicLinkToken, verifyMagicLinkHash } from "../../apps/web/src/server/auth/magic-link";
import { buildOidcAuthUrl } from "../../apps/web/src/server/auth/oidc";
```

Tests must assert: (a) Ed25519 JWT round-trips and rejects tampered payload or expired token; (b) `verifyAccessJwt` rejects `none`/HS256 algorithm confusion; (c) `createMagicLinkToken` never stores raw token and `verifyMagicLinkHash` uses `timingSafeEqual`; (d) `buildOidcAuthUrl` includes `code_challenge_method=S256`, `state`, and exact provider authorization endpoints for `google`, `entra`, and `github`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/auth-jwt-magic-link.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement JWT, OIDC PKCE, Magic-Link, guards, and Route Handlers**

Use `jose` for Ed25519 signing/verification and `nodemailer` (env: `SMTP_URL`, `SMTP_FROM`; console log fallback only when `NODE_ENV !== "production"`). Auto-provision a personal Organization + default Workspace on first login. Validate `state` and `code_verifier` from signed `HttpOnly` cookie on OIDC callback. Always consume `magic_link_tokens` with atomic `UPDATE ... WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() RETURNING *`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/auth-jwt-magic-link.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/auth apps/web/src/app/api/auth tests/unit/auth-jwt-magic-link.test.ts
git commit -m "feat(auth): add OIDC PKCE, email magic-link, Ed25519 JWTs, and RBAC guards"
```

---

### Task 3: Org/Workspace/Board REST API, One-Time WS Tickets & Revocable Share Tokens

**Files:**
- Create: `apps/web/src/app/api/orgs/route.ts`
- Create: `apps/web/src/app/api/orgs/[orgId]/members/route.ts`
- Create: `apps/web/src/app/api/orgs/[orgId]/workspaces/route.ts`
- Create: `apps/web/src/app/api/workspaces/[workspaceId]/boards/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/ws-ticket/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/share-tokens/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/share-tokens/[tokenId]/route.ts`
- Create: `apps/web/src/components/ShareDialog.tsx`
- Modify: `apps/sync-server/src/auth.ts` (extend M1 Part A's HMAC community ticket check with M2 Postgres `consumeWsTicket` + Ed25519 share JWT verification while preserving community single-node mode)
- Modify: `apps/sync-server/src/index.ts` (validate one-time `ws-ticket` or revocable `?share=<token>` on WS `upgrade`; enforce `viewer`/`commenter` frame drop)
- Modify: `apps/sync-server/src/room-manager.ts` (track `connectionMeta: { userId?, shareId?, role }` per socket + `disconnectByShareId(shareId)` and `disconnectByUserId(userId)` closing with `4403`)
- Test: `tests/unit/ws-ticket-and-share-tokens.test.ts`

**Interfaces:**
- Consumes: `requireSession`, `requireBoardPermission`, `signShareJwt`, `verifyAccessJwt` (Task 2); `createDbPool`, `hasPermission` (Task 1); `RoomManager` (M1 Part A).
- Produces:
  - `POST /api/boards/:boardId/ws-ticket` → `{ ticket: string; role: OrgRole; expiresAt: string; wsUrl: string }` (60 s TTL, single-use `jti` in `ws_tickets`).
  - `export async function consumeWsTicket(pool: Pool, jti: string, boardId: string): Promise<{ userId: string; role: OrgRole } | null>` (atomic `UPDATE ws_tickets SET consumed_at = NOW() WHERE jti = $1 AND board_id = $2 AND consumed_at IS NULL AND expires_at > NOW() RETURNING user_id, role` in `apps/sync-server/src/auth.ts`).
  - `POST /api/boards/:boardId/share-tokens` body `{ label: string; expiresInHours: number }` → `{ id: string; token: string; shareUrl: string; role: "viewer"; expiresAt: string }` (strictly `viewer`, max 365 days).
  - `DELETE /api/boards/:boardId/share-tokens/:tokenId` → revokes row in `board_share_tokens` AND publishes `{ type: "revoke_share", shareId }` on Redis/local bus.
  - `RoomManager.disconnectByShareId(shareId: string): number` and `RoomManager.disconnectByUserId(userId: string): number` (close code `4403`, reason `"access_revoked"`).

- [ ] **Step 1: Write failing tests in `tests/unit/ws-ticket-and-share-tokens.test.ts`**

Pin Review Focus #1:
- Test 1: One-time `ws-ticket` succeeds once on consumption and returns `null` / `401` on replay.
- Test 2: Share token JWT strictly carries `role: "viewer"` and `boardId`; attempting to use it for another `boardId` fails with `403`.
- Test 3: `commenter` and `viewer` WS sockets drop `SyncUpdate`/`SyncStep2` frames (server Yjs doc unchanged); `editor` applies updates.
- Test 4: Calling `RoomManager.disconnectByShareId("shr-1")` immediately closes all live WebSockets holding `shareId: "shr-1"` with code `4403`, leaving sockets with other share IDs or user sessions connected.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/ws-ticket-and-share-tokens.test.ts`
Expected: FAIL with missing `consumeWsTicket` / `disconnectByShareId`.

- [ ] **Step 3: Implement REST routes, `ShareDialog.tsx`, and `sync-server` ticket/share verification**

Use `zod` for request body validation. In `sync-server`, parse ticket from `Authorization: Bearer` or `?ticket=` (never `?pass=`), share token from `?share=`. When `board_share_tokens.revoked_at` is set or `expires_at <= NOW()`, reject upgrade with `403 Forbidden`. On `DELETE /share-tokens/:tokenId`, emit `revoke_share` via Redis pub/sub (or direct call when single-node). Update `ShareDialog.tsx` to list active links, copy `?share=` URL, revoke links, and explicitly omit any E2EE badge.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/ws-ticket-and-share-tokens.test.ts && pnpm --filter @velocanvas/sync-server typecheck && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/orgs apps/web/src/app/api/workspaces apps/web/src/app/api/boards apps/web/src/components/ShareDialog.tsx apps/sync-server/src/auth.ts apps/sync-server/src/index.ts apps/sync-server/src/room-manager.ts tests/unit/ws-ticket-and-share-tokens.test.ts
git commit -m "feat(api): add multi-tenant CRUD, one-time WS tickets, and revocable share tokens"
```

---

### Task 4: Unauthenticated Local-Only Sandbox & Offline-Tolerant Expired-Session Queue

**Files:**
- Create: `packages/sync/src/offline-session-queue.ts`
- Modify: `packages/sync/src/index.ts` (export `OfflineSessionQueue`)
- Modify: `packages/sync/src/ws-provider.ts` (reuse M1 Part A's `getTicket?: () => Promise<string | null>` and `onAuthError`; handle close code `4401` by pausing retries & invoking `onAuthExpired`, integrate `OfflineSessionQueue`)
- Create: `apps/web/src/app/api/boards/import-local/route.ts`
- Create: `apps/web/src/components/SandboxBanner.tsx`
- Modify: `apps/web/src/hooks/useWorkspace.ts` (default unauthenticated visits to local-only IndexedDB mode without calling WS; surface re-auth banner on `4401`)
- Test: `tests/unit/offline-session-queue.test.ts`

**Interfaces:**
- Consumes: `VeloCanvasWsProvider` (incl. `getTicket?: () => Promise<string | null>` and `onAuthError`), `VeloCanvasDoc`, `IndexedDBPersistence` (M1 Part A); `POST /api/boards/:id/ws-ticket` (Task 3).
- Produces:
  - `export class OfflineSessionQueue`: `enqueue(roomId: string, update: Uint8Array): Promise<void>`, `getPending(roomId: string): Promise<Uint8Array[]>`, `flushAndClear(roomId: string, applyFn: (merged: Uint8Array) => Promise<void>): Promise<number>`, `count(roomId: string): Promise<number>` (stored in IndexedDB store `pending_sync_updates`, falling back to in-memory map for Node tests).
  - `WebSocketProviderOptions` additions (on top of M1 Part A's `getTicket`/`onAuthError`): `mode?: "local-sandbox" | "authenticated" | "share"`, `onAuthExpired?: () => void`.
  - `VeloCanvasWsProvider.resumeWithTicket(ticket: string): Promise<void>` (reconnects using fresh ticket, flushes `OfflineSessionQueue` merged delta via `SyncStep1`/`SyncStep2`, clears queue only after ACK).
  - `POST /api/boards/import-local` body `{ title: string; companyTab: string; snapshotBase64: string }` → `{ boardId: string; workspaceId: string }` (validates binary Yjs snapshot decode before saving).

- [ ] **Step 1: Write failing test in `tests/unit/offline-session-queue.test.ts`**

Pin Review Focus #2:
- Test 1: When provider receives close code `4401` (`auth_expired`), reconnect backoff loop halts (no 401 storm), status becomes `"auth-expired"`, and `onAuthExpired` fires exactly once.
- Test 2: Subsequent local Yjs edits during `auth-expired` state are appended to `OfflineSessionQueue` and survive simulated reload.
- Test 3: Calling `resumeWithTicket()` merges queued binary updates via `Y.mergeUpdates`, reconciles with server doc via `SyncStep1`/`SyncStep2` without losing concurrent server edits, and clears the queue only after server ACK.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/offline-session-queue.test.ts`
Expected: FAIL with `OfflineSessionQueue` not found.

- [ ] **Step 3: Implement `OfflineSessionQueue`, `ws-provider.ts` auth-expiry handling, `import-local` route, and `SandboxBanner.tsx`**

Never block first visit behind a login modal: `/` and `/sandbox` open immediately in `local-sandbox` mode. When signed in and `4401` fires mid-session, `SandboxBanner` displays a non-destructive inline prompt ("Session expired — local edits safely queued (N). Re-authenticate to sync.") keeping the canvas 100% editable.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/offline-session-queue.test.ts && pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/offline-session-queue.ts packages/sync/src/index.ts packages/sync/src/ws-provider.ts apps/web/src/app/api/boards/import-local apps/web/src/components/SandboxBanner.tsx apps/web/src/hooks/useWorkspace.ts tests/unit/offline-session-queue.test.ts
git commit -m "feat(sync): add local-only sandbox mode and offline expired-session delta queue"
```

---

### Task 5: Production `StorageAdapter` (Postgres Yjs Persistence + S3/R2/MinIO Presigned Blob Store)

**Files:**
- Create: `apps/sync-server/src/storage/postgres-adapter.ts`
- Create: `apps/sync-server/src/storage/s3-blob-store.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/blobs/presign/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/blobs/[sha256]/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/blobs/[sha256]/complete/route.ts`
- Modify: `apps/sync-server/src/index.ts` (select `STORAGE_BACKEND=disk|postgres` and `BLOB_BACKEND=disk|s3`; keep disk mode default for zero-DB community self-hosting)
- Modify: `apps/sync-server/package.json` (add `@velocanvas/db`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- Test: `tests/unit/postgres-storage-compaction.test.ts`
- Test: `tests/unit/s3-blob-store.test.ts`

**Interfaces:**
- Consumes: `StorageAdapter` from Milestone 1 Part A; `createDbPool`, `boardSnapshots`, `boardUpdates`, `blobObjects` from `@velocanvas/db` (Task 1); streaming magic-byte sniffer from Milestone 1 Part A (`apps/sync-server/src/blob-store.ts`).
- Produces:
  - `export class PostgresStorageAdapter implements StorageAdapter`:
    - `loadRoom(boardId: string): Promise<Uint8Array | null>` (merges latest `board_snapshots` + ordered `board_updates`)
    - `appendUpdate(boardId: string, update: Uint8Array): Promise<void>`
    - `saveRoom(boardId: string, state: Uint8Array): Promise<void>`
    - `saveCheckpoint(roomId: string, state: Uint8Array, label?: string): Promise<{ id: string; createdAt: number } | void>` (aligned to Part A's unified `StorageAdapter`; writes immutable snapshot row in `board_snapshots`)
    - `compactRoom(boardId: string, threshold?: number): Promise<{ compacted: boolean; deletedRows: number }>` (uses `pg_advisory_xact_lock(hashtext(boardId))`)
    - `healthCheck(): Promise<boolean>`
  - `export class S3BlobStore`:
    - `presignUpload(boardId: string, sha256: string, mimeType: string, byteSize: number): Promise<{ uploadUrl: string; storageKey: string; expiresInSec: 300 }>`
    - `verifyAndFinalize(boardId: string, sha256: string): Promise<BlobMeta>` (streams object from S3 through SHA-256 + magic-byte MIME check; deletes object and throws `415`/`400` on mismatch)
    - `presignDownload(boardId: string, sha256: string, fileName: string): Promise<string>` (sets `ResponseContentDisposition: attachment; filename="..."` and checks `blob_objects` scoping for `boardId`)

- [ ] **Step 1: Write failing tests for compaction concurrency & S3 MIME/scoping**

In `tests/unit/postgres-storage-compaction.test.ts` (pinning Review Focus #3): use an injectable mock/in-memory query runner verifying (a) `pg_advisory_xact_lock` serializes two concurrent `compactRoom` calls, and (b) an update inserted *after* the snapshot query (`id > maxCompactedId`) is NOT deleted by the compaction transaction and survives on subsequent `loadRoom`.
In `tests/unit/s3-blob-store.test.ts`: assert (a) magic-byte mismatch (e.g. HTML bytes declared as `image/png`) deletes the S3 object and rejects; (b) `presignDownload` for a `sha256` belonging only to `board-A` returns `null`/`403` when requested for `board-B`; (c) streaming verification never buffers the whole file in a single `Buffer.concat`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test -- tests/unit/postgres-storage-compaction.test.ts tests/unit/s3-blob-store.test.ts`
Expected: FAIL with missing modules.

- [ ] **Step 3: Implement `PostgresStorageAdapter`, `S3BlobStore`, and blob presign/complete/get Route Handlers**

Configure S3 client with `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` (required for MinIO). Default `COMPACTION_THRESHOLD = 100` updates or `2 MiB` cumulative delta size. Enforce `MAX_BLOB_BYTES` (default 50 MiB).

- [ ] **Step 4: Run tests and build**

Run: `pnpm test -- tests/unit/postgres-storage-compaction.test.ts tests/unit/s3-blob-store.test.ts && pnpm --filter @velocanvas/sync-server build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/sync-server/src/storage apps/sync-server/src/index.ts apps/sync-server/package.json apps/web/src/app/api/boards/\[boardId\]/blobs tests/unit/postgres-storage-compaction.test.ts tests/unit/s3-blob-store.test.ts
git commit -m "feat(storage): add Postgres Yjs adapter with locked compaction and S3/R2/MinIO blob store"
```

---

### Task 6: Redis Pub/Sub Horizontal Sync Adapter & Readiness Probes

**Files:**
- Create: `apps/sync-server/src/cluster/redis-adapter.ts`
- Modify: `apps/sync-server/src/room-manager.ts` (accept optional `clusterBus?: ClusterSyncBus`; broadcast remote Yjs updates/awareness & process `revoke_share`/`revoke_user` control events)
- Modify: `apps/sync-server/src/index.ts` (wire `REDIS_URL` if present; add `GET /ready` checking Postgres + Redis; keep `GET /health` fast liveness)
- Modify: `apps/sync-server/package.json` (add `ioredis`)
- Test: `tests/unit/redis-cluster-adapter.test.ts`

**Interfaces:**
- Consumes: `RoomManager` (Task 3), `PostgresStorageAdapter.healthCheck()` (Task 5).
- Produces:
  - `export interface ClusterSyncBus`: `publishUpdate(roomId: string, payload: Uint8Array): Promise<void>`, `publishAwareness(roomId: string, payload: Uint8Array): Promise<void>`, `publishControl(event: ControlEvent): Promise<void>`, `subscribeRoom(roomId: string): Promise<void>`, `unsubscribeRoom(roomId: string): Promise<void>`, `healthCheck(): Promise<boolean>`, `close(): Promise<void>`
  - `export type ControlEvent = { type: "revoke_share"; shareId: string } | { type: "revoke_user"; userId: string }`
  - `export class RedisPubSubAdapter implements ClusterSyncBus` (channels: `vc:room:<roomId>:u`, `vc:room:<roomId>:a`, `vc:control`; base64/binary envelope prefixed with 16-byte `instanceId` to prevent echo loops).

- [ ] **Step 1: Write failing test in `tests/unit/redis-cluster-adapter.test.ts`**

Using an in-memory fake pub/sub broker implementing `ioredis`'s `publish`/`subscribe`/`on("messageBuffer")`:
- Assert messages published by `replicaA` reach `replicaB` and are ignored by `replicaA` (echo suppression via `instanceId`).
- Assert `unsubscribeRoom` stops forwarding updates after idle eviction.
- Assert `publishControl({ type: "revoke_share", shareId: "shr-9" })` triggers `RoomManager.disconnectByShareId("shr-9")` on BOTH replicas.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/redis-cluster-adapter.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `RedisPubSubAdapter`, wire into `RoomManager`, and add `/ready`**

Use two `ioredis` connections (`pub` and `sub`). Ensure remote-origin updates applied to a room's `Y.Doc` use origin `"cluster"` so they are broadcast to local WS clients but NOT re-published to Redis and NOT re-persisted to Postgres by receiving replicas.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/redis-cluster-adapter.test.ts && pnpm --filter @velocanvas/sync-server typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/sync-server/src/cluster apps/sync-server/src/room-manager.ts apps/sync-server/src/index.ts apps/sync-server/package.json tests/unit/redis-cluster-adapter.test.ts
git commit -m "feat(sync-server): add Redis Pub/Sub horizontal sync fanout and /ready probe"
```

---

### Task 7: Production Single-Node Docker Compose Self-Hosted Appliance

**Files:**
- Modify: `apps/sync-server/Dockerfile` (replace `--no-frozen-lockfile` with `--frozen-lockfile`, copy `pnpm-lock.yaml` & `packages/db`, non-root `node` user)
- Create: `apps/web/Dockerfile` (multi-stage Next.js `standalone`, frozen lockfile, copies `public/wasm` & `public/pdfjs`, non-root `node` user, healthcheck)
- Modify: `apps/web/next.config.ts` (enable `output: "standalone"`)
- Create: `docker-compose.yml` (repo root: `caddy`, `web`, `sync-server`, `postgres:16-alpine`, `minio/minio`, `minio-init`, optional `--profile ha` `redis:7-alpine`)
- Create: `deploy/Caddyfile`
- Create: `deploy/nginx/velocanvas.conf`
- Create: `.env.selfhost.example`
- Create: `scripts/backup-appliance.sh`
- Modify: `render.yaml` (add `ALLOWED_ORIGINS` & `STORAGE_BACKEND`; service already renamed to `velocanvas-sync-server` in M1 Part A)
- Test: `tests/unit/appliance-config.test.ts`

**Interfaces:**
- Consumes: `apps/sync-server` env vars (Tasks 5–6), `apps/web` env vars (Tasks 2–5).
- Produces:
  - `docker compose up -d` starts full TLS-ready self-hosted appliance; `docker compose --profile ha up -d` enables Redis.
  - `scripts/backup-appliance.sh [--output <dir>] [--verify]` writes `postgres.dump` (`pg_dump -Fc`), `minio/` snapshot, and `manifest.sha256`; `--verify` validates checksums and `pg_restore --list`.

- [ ] **Step 1: Write failing config assertion test in `tests/unit/appliance-config.test.ts`**

Parse `apps/sync-server/Dockerfile`, `apps/web/Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`, and `render.yaml` to assert:
- Neither Dockerfile contains `--no-frozen-lockfile` or runs as `root` in final stage.
- Every service in `docker-compose.yml` defines a `healthcheck` and `restart: unless-stopped`.
- `render.yaml` contains `velocanvas-sync-server`, defines `STORAGE_BACKEND` & `ALLOWED_ORIGINS`, and has zero `adhdboard` occurrences.
- `deploy/Caddyfile` sets `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and proxies `/rooms/*` WebSocket upgrades to `sync-server:4444`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/appliance-config.test.ts`
Expected: FAIL (existing `apps/sync-server/Dockerfile` uses `--no-frozen-lockfile`, `docker-compose.yml` missing at root, and `render.yaml` is missing `STORAGE_BACKEND`/`ALLOWED_ORIGINS`).

- [ ] **Step 3: Update Dockerfiles, `next.config.ts`, `render.yaml`, and add Compose/Caddy/Nginx/backup files**

Use pinned major/minor image tags (`node:22-alpine`, `postgres:16-alpine`, `minio/minio:RELEASE.2025-02-18T16-25-55Z`, `redis:7-alpine`, `caddy:2-alpine`). Ensure `minio-init` creates the bucket idempotently with private policy. Write `scripts/backup-appliance.sh` with `set -euo pipefail`, `chmod +x`.

- [ ] **Step 4: Run test + Docker Compose syntax validation**

Run: `pnpm test -- tests/unit/appliance-config.test.ts && docker compose config --quiet && bash -n scripts/backup-appliance.sh`
Expected: PASS (exit 0).

- [ ] **Step 5: Commit**

```bash
git add apps/sync-server/Dockerfile apps/web/Dockerfile apps/web/next.config.ts docker-compose.yml deploy/Caddyfile deploy/nginx/velocanvas.conf .env.selfhost.example scripts/backup-appliance.sh render.yaml tests/unit/appliance-config.test.ts
git commit -m "feat(deploy): add production Docker Compose self-hosted appliance and backup script"
```

---

### Task 8: Threaded Comments, `@mention` Autocomplete & Webhook Dispatcher

**Files:**
- Modify: `packages/sync/src/schema.ts` (extend `NodeComment` with optional `parentId?: string`, `authorUserId?: string`, `mentions?: string[]`, `updatedAt?: number`)
- Create: `apps/web/src/server/webhooks.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/comments/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/comments/[commentId]/route.ts`
- Create: `apps/web/src/app/api/workspaces/[workspaceId]/members/route.ts` (supports `?q=` prefix autocomplete)
- Create: `apps/web/src/app/api/orgs/[orgId]/webhooks/route.ts`
- Modify: `apps/web/src/components/CommentsDrawer.tsx` (render nested replies grouped by `parentId`, `@mention` autocomplete dropdown backed by `/members?q=`, call REST API in authenticated mode while keeping local CRDT fallback in sandbox mode)
- Test: `tests/unit/webhooks-and-comments.test.ts`

**Interfaces:**
- Consumes: `NodeComment` (M1 Part A/B), `requireBoardPermission` (Task 2), `comments`/`commentMentions`/`webhooks`/`webhookDeliveries` tables (Task 1).
- Produces:
  - `export function isAllowedWebhookUrl(rawUrl: string, allowPrivate?: boolean): Promise<{ ok: boolean; reason?: string }>` (blocks non-HTTP(S), resolves DNS, rejects loopback `127.0.0.0/8`/`::1`, RFC 1918, link-local `169.254.0.0/16` including cloud metadata, and multicast unless `ALLOW_PRIVATE_WEBHOOKS=true`).
  - `export function signWebhookPayload(secret: string, timestampSec: number, body: string): string` (`t=<ts>,v1=<hmac-sha256 hex>` header `X-VeloCanvas-Signature-256`).
  - `export function extractMentions(text: string): string[]` and `export function groupCommentThreads(comments: NodeComment[]): Array<{ root: NodeComment; replies: NodeComment[] }>` (in `packages/sync/src/schema.ts`).
  - `export class WebhookDispatcher`: `dispatch(orgId: string, event: WebhookEvent, payload: Record<string, unknown>): Promise<number>` (exponential backoff retry up to 5 attempts recorded in `webhook_deliveries`).

- [ ] **Step 1: Write failing tests in `tests/unit/webhooks-and-comments.test.ts`**

Pin Review Focus #4 (SSRF part):
- Reject `http://127.0.0.1:8080/hook`, `http://169.254.169.254/latest/meta-data/`, `http://10.0.0.5/internal`, `http://[::1]/hook`, and `file:///etc/passwd` when `allowPrivate=false`.
- Allow `https://hooks.example.com/vc` and verify `X-VeloCanvas-Signature-256` matches expected HMAC-SHA256.
- Verify comment threading helper groups flat `comments[]` into parent threads + sorted replies, and `extractMentions("Hi @alice and @bob-smith")` returns `["alice", "bob-smith"]`.
- Verify `commenter` role passes `POST /comments` guard and `viewer` gets `403`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/webhooks-and-comments.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `webhooks.ts`, comment/member/webhook API routes, and upgrade `CommentsDrawer.tsx`**

Use `dns.promises.lookup(..., { all: true })` in `isAllowedWebhookUrl` to guard against DNS rebinding to private ranges. Keep `CommentsDrawer.tsx` keyboard-accessible (ArrowUp/ArrowDown/Enter/Escape for `@mention` popup, WCAG roles `listbox`/`option`).

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/webhooks-and-comments.test.ts && pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/schema.ts apps/web/src/server/webhooks.ts apps/web/src/app/api/boards/\[boardId\]/comments apps/web/src/app/api/workspaces/\[workspaceId\]/members apps/web/src/app/api/orgs/\[orgId\]/webhooks apps/web/src/components/CommentsDrawer.tsx tests/unit/webhooks-and-comments.test.ts
git commit -m "feat(collab): add threaded comments, @mention autocomplete, and SSRF-safe webhook dispatch"
```

---

## Milestone 3 — Deep Meeting Bridges, Open-Core `ee/`, Helm & Ecosystem Adapters

### Task 9: Manifest V3 Chrome Extension (`apps/caption-extension/`) for Google Meet & MS Teams

**Files:**
- Create: `apps/caption-extension/manifest.json`
- Create: `apps/caption-extension/package.json`, `apps/caption-extension/tsconfig.json`
- Create: `apps/caption-extension/src/caption-normalizer.ts`
- Create: `apps/caption-extension/src/content-meet.ts`
- Create: `apps/caption-extension/src/content-teams.ts`
- Create: `apps/caption-extension/src/content-bridge.ts`
- Create: `apps/caption-extension/src/background.ts`
- Create: `apps/caption-extension/src/popup.html`, `apps/caption-extension/src/popup.ts`
- Create: `apps/web/src/meeting/extension-caption-source.ts`
- Test: `tests/unit/caption-extension.test.ts`

**Interfaces:**
- Consumes: `TranscriptSource` and `TranscriptChunk` from Milestone 1 Part B.
- Produces:
  - `export class CaptionDeduplicator` in `caption-normalizer.ts`: `ingest(speaker: string, text: string, tsMs: number): TranscriptChunk | null` (suppresses identical rolling caption updates, emits delta/finalized chunks when text grows or speaker changes, strips control chars).
  - `export class ExtensionCaptionSource implements TranscriptSource` in `apps/web/src/meeting/extension-caption-source.ts`: `kind = "extension-caption"`, implements `start(onChunk)`, `stop()`, `onError`, listening on `BroadcastChannel("velocanvas-captions")` + `window.postMessage` (origin-verified + session nonce handshake so random extensions/pages cannot spoof cues).

- [ ] **Step 1: Write failing test in `tests/unit/caption-extension.test.ts`**

Assert:
- `manifest.json` uses `"manifest_version": 3`, has NO `<all_urls>`, NO `webRequestBlocking`, NO `tabCapture`/`desktopCapture` audio permissions, and restricts host permissions to `meet.google.com`, `teams.microsoft.com`, `teams.live.com` (+ optional user-granted VeloCanvas origin via `optional_host_permissions`).
- `CaptionDeduplicator` collapses duplicate rolling DOM mutations from Meet/Teams captions into monotonic `TranscriptChunk` updates without duplicate cue triggers.
- `ExtensionCaptionSource` drops messages with mismatched session nonce or untrusted `origin`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/caption-extension.test.ts`
Expected: FAIL with missing files.

- [ ] **Step 3: Build `apps/caption-extension` and `ExtensionCaptionSource`**

Keep DOM selectors isolated in configurable constant arrays at the top of `content-meet.ts` and `content-teams.ts` with `MutationObserver` debounced at `120 ms` (near-zero CPU & `< 15 MB` RAM). Forward chunks via `chrome.runtime.sendMessage` → `background.ts` → `content-bridge.ts` (running only on the user's open VeloCanvas tab) → `window.postMessage` → `BroadcastChannel("velocanvas-captions")`.

- [ ] **Step 4: Run tests and build**

Run: `pnpm test -- tests/unit/caption-extension.test.ts && pnpm --filter @velocanvas/caption-extension build && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/caption-extension apps/web/src/meeting/extension-caption-source.ts tests/unit/caption-extension.test.ts
git commit -m "feat(meeting): add zero-RAM MV3 Chrome extension for Google Meet and Teams live captions"
```

---

### Task 10: Zoom Meeting SDK (Component View) & LiveKit SFU `CallTransport` Implementations

**Files:**
- Create: `apps/web/src/app/api/meetings/zoom/signature/route.ts`
- Create: `apps/web/src/app/api/meetings/livekit/token/route.ts`
- Create: `apps/web/src/meeting/zoom-transport.ts`
- Create: `apps/web/src/meeting/livekit-transport.ts`
- Create: `apps/web/src/meeting/transport-factory.ts`
- Modify: `apps/web/next.config.ts` (document optional CSP additions for Zoom SDK / LiveKit origins gated on `NEXT_PUBLIC_ENABLE_ZOOM_SDK` / `NEXT_PUBLIC_LIVEKIT_URL` — zero `COOP`/`COEP` headers)
- Test: `tests/unit/meeting-transports.test.ts`

**Interfaces:**
- Consumes: `CallTransport` from Milestone 1 Part B; `requireBoardPermission` (Task 2).
- Produces:
  - `POST /api/meetings/zoom/signature` body `{ boardId: string; meetingNumber: string; role: 0 | 1 }` → `{ signature: string; sdkKey: string }` (HS256 signed server-side; enforces `role === 1` only for `editor`/`admin`/`owner`).
  - `POST /api/meetings/livekit/token` body `{ boardId: string }` → `{ token: string; serverUrl: string; roomName: string }` (uses `livekit-server-sdk` `AccessToken`, scoped to `boardId`).
  - `export class ZoomCallTransport implements CallTransport` (implements `connect(roomId, token)`, `disconnect()`, `publishAudio(stream)`, `setMuted(muted)`, `onParticipantJoin`, `onParticipantLeave`, `onRemoteStream`, `getParticipants()`, `getState()`; lazy-loads `@zoom/meetingsdk/embedded` Component View inside Call Dock container ref).
  - `export class LiveKitCallTransport implements CallTransport` (implements the same `CallTransport` contract wrapping `livekit-client` `Room`, supporting audio/video/screen-share mute toggles and participant events).
  - `export function createCallTransport(kind: "p2p" | "livekit" | "zoom", opts: TransportFactoryOptions): CallTransport`
  - `export function shouldUpgradeToSfu(peerCount: number, maxP2pPeers?: number): boolean` (defaults `maxP2pPeers = 6`)

- [ ] **Step 1: Write failing tests in `tests/unit/meeting-transports.test.ts`**

- Assert `createCallTransport` returns the matching implementation for `"p2p"`, `"livekit"`, and `"zoom"`.
- Assert Zoom signature generation verifies cleanly with `ZOOM_SDK_SECRET`, sets `role` properly, and never returns `ZOOM_SDK_SECRET` in the response payload.
- Assert LiveKit token generator rejects unauthenticated callers and restricts room grant strictly to `vc-board-<boardId>`.
- Assert `shouldUpgradeToSfu(peerCount, maxP2pPeers = 6)` returns `true` at `7` peers and `false` at `6`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/meeting-transports.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement Zoom/LiveKit API routes, transports, factory, and conditional CSP entries**

Keep `@zoom/meetingsdk` and `livekit-client` behind dynamic `import()` inside `.connect()` so users who don't use Zoom/LiveKit pay `0 KB` initial bundle cost on low-end laptops.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/meeting-transports.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/meetings apps/web/src/meeting/zoom-transport.ts apps/web/src/meeting/livekit-transport.ts apps/web/src/meeting/transport-factory.ts apps/web/next.config.ts tests/unit/meeting-transports.test.ts
git commit -m "feat(meeting): add Zoom Meeting SDK and LiveKit SFU CallTransport adapters"
```

---

### Task 11: Open-Core `ee/` Boundary (`ee/enterprise/`), SAML 2.0, SCIM 2.0, SIEM Audit Logs & Core-Without-`ee/` CI

**Files:**
- Create: `packages/sync/src/enterprise-hooks.ts`
- Modify: `packages/sync/src/index.ts` (export `EnterpriseProvider`, `noopEnterpriseProvider`)
- Create: `apps/web/src/server/ee-loader.ts`
- Create: `apps/web/src/app/api/ee/[...slug]/route.ts` (returns `402 Payment Required` / `501` cleanly when `ee/` is absent; delegates to `EnterpriseProvider.handleRequest` when loaded)
- Create: `ee/enterprise/package.json`, `ee/enterprise/tsconfig.json`, `ee/enterprise/LICENSE` (commercial license), `ee/enterprise/vitest.config.ts`
- Create: `ee/enterprise/src/index.ts`
- Create: `ee/enterprise/src/license.ts`
- Create: `ee/enterprise/src/saml.ts`
- Create: `ee/enterprise/src/scim.ts`
- Create: `ee/enterprise/src/audit.ts`
- Modify: `.github/workflows/ci.yml` (add `core-without-ee` job running `rm -rf ee && pnpm install --frozen-lockfile && pnpm build && pnpm test && cargo test`)
- Test: `tests/unit/ee-boundary-core.test.ts`
- Test: `ee/enterprise/tests/ee.test.ts`

**Interfaces:**
- Consumes: `createDbPool`, `auditLogs`, `scimTokens`, `users`, `sessions` from `@velocanvas/db` (Task 1); `signAccessJwt` (Task 2); `ClusterSyncBus.publishControl` (Task 6).
- Produces:
  - `export type EnterpriseFeature = "saml" | "scim" | "audit_siem"`
  - `export interface EnterpriseProvider`:
    - `isFeatureEnabled(feature: EnterpriseFeature): boolean`
    - `recordAuditEvent(event: AuditEventInput): Promise<void>`
    - `handleApiRequest(req: Request, slug: string[]): Promise<Response>` (routes `saml/metadata`, `saml/login`, `saml/acs`, `scim/v2/Users`, `scim/v2/Groups`, `audit-logs`, `audit-logs/export`)
  - `export function getEnterpriseProvider(): Promise<EnterpriseProvider>` (in `ee-loader.ts`: checks `process.env.EE_ENABLED === "true"`, loads `process.env.EE_MODULE_PATH` via non-statically-analyzable dynamic `import()`, otherwise returns `noopEnterpriseProvider`).
  - SIEM export formats in `audit.ts`: `"jsonl"`, `"cef"` (`export function formatCefEvent(event: AuditEventInput): string` producing RFC-5424 `CEF:0|VeloCanvas|Enterprise|...`), and signed HTTP webhook streaming.

- [ ] **Step 1: Write failing tests in `tests/unit/ee-boundary-core.test.ts` and `ee/enterprise/tests/ee.test.ts`**

In `ee-boundary-core.test.ts`: assert core `getEnterpriseProvider()` returns `noopEnterpriseProvider` when `EE_ENABLED` is unset or `EE_MODULE_PATH` points to a missing module, and `isFeatureEnabled("saml")` is `false`.
In `ee/enterprise/tests/ee.test.ts` (pinning Review Focus #1 & #4):
- License gate verifies valid Ed25519 key, rejects tampered/expired feature flag, and emits 30-day renewal warning without blocking board reads.
- SAML validator rejects unsigned `<Response>`, rejects XML Signature Wrapping payloads with 2 `<Assertion>` elements, rejects mismatched `Audience`/`InResponseTo`, and rejects clock skew `> 60 s`.
- SCIM `PATCH /Users/:id` setting `active: false` sets `users.disabled_at`, revokes DB sessions, and emits `{ type: "revoke_user", userId }` to close live WebSockets with `4403`.
- Audit exporter escapes pipe/backslash/newline characters cleanly in CEF output (`formatCefEvent`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test -- tests/unit/ee-boundary-core.test.ts`
Expected: FAIL with missing `enterprise-hooks.ts` / `ee-loader.ts`.

- [ ] **Step 3: Implement core hook/loader, standalone `ee/enterprise/` package, and CI job**

Use `xml-crypto` + `@xmldom/xmldom` strictly inside `ee/enterprise/src/saml.ts` (never added to root `package.json`). Use `/* webpackIgnore: true */` on the guarded dynamic import inside `ee-loader.ts` so `next build` succeeds with zero reference to `ee/`. Add the `core-without-ee` job to `.github/workflows/ci.yml` verifying physical removal of `ee/` still builds and passes all core checks.

- [ ] **Step 4: Run core tests, core-without-ee check, and EE tests**

Run: `pnpm test -- tests/unit/ee-boundary-core.test.ts && pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/web typecheck`
Run (with EE): `pnpm --dir ee/enterprise install --frozen-lockfile && pnpm --dir ee/enterprise test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/sync/src/enterprise-hooks.ts packages/sync/src/index.ts apps/web/src/server/ee-loader.ts apps/web/src/app/api/ee ee/enterprise .github/workflows/ci.yml tests/unit/ee-boundary-core.test.ts
git commit -m "feat(ee): add open-core boundary with standalone SAML 2.0, SCIM 2.0, SIEM audit, and license gate"
```

---

### Task 12: OpenTelemetry / Prometheus `/metrics` & Kubernetes Helm Chart (`deploy/helm/velocanvas/`)

**Files:**
- Create: `apps/sync-server/src/metrics.ts`
- Modify: `apps/sync-server/src/index.ts` (expose `/metrics` on internal `METRICS_PORT=9090` protected by optional `METRICS_BEARER_TOKEN`)
- Modify: `apps/sync-server/package.json` (add `prom-client`, `@opentelemetry/sdk-node` opt-in)
- Create: `deploy/helm/velocanvas/Chart.yaml`
- Create: `deploy/helm/velocanvas/values.yaml`
- Create: `deploy/helm/velocanvas/templates/_helpers.tpl`
- Create: `deploy/helm/velocanvas/templates/web-deployment.yaml`
- Create: `deploy/helm/velocanvas/templates/web-service.yaml`
- Create: `deploy/helm/velocanvas/templates/sync-deployment.yaml`
- Create: `deploy/helm/velocanvas/templates/sync-service.yaml`
- Create: `deploy/helm/velocanvas/templates/sync-hpa.yaml`
- Create: `deploy/helm/velocanvas/templates/ingress.yaml`
- Create: `deploy/helm/velocanvas/templates/pdb.yaml`
- Create: `deploy/helm/velocanvas/templates/networkpolicy.yaml`
- Create: `deploy/helm/velocanvas/templates/servicemonitor.yaml`
- Create: `deploy/helm/velocanvas/templates/configmap.yaml`
- Modify: `.github/workflows/ci.yml` (add `helm lint` + `helm template` validation)
- Test: `tests/unit/metrics.test.ts`

**Interfaces:**
- Consumes: `RoomManager.getStats()` (Task 3), `PostgresStorageAdapter` / `RedisPubSubAdapter` (Tasks 5–6).
- Produces:
  - `export class SyncMetrics`: gauges `velocanvas_active_rooms`, `velocanvas_active_connections`; histograms `velocanvas_ws_frame_duration_ms`, `velocanvas_compaction_duration_ms`, `velocanvas_redis_fanout_lag_ms`; counters `velocanvas_auth_rejections_total{reason}`, `velocanvas_blob_bytes_total{direction}`, `velocanvas_blob_errors_total{reason}`.
  - `initTelemetryIfEnabled(): Promise<void>` (starts OTLP exporter only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set; zero overhead when unset).
  - Helm chart supporting `replicaCount`, `autoscaling.enabled`, `redis.enabled`, `ingress.tls`, `ee.enabled`, `networkPolicy.enabled`, `serviceMonitor.enabled`.

- [ ] **Step 1: Write failing test in `tests/unit/metrics.test.ts`**

Assert `SyncMetrics.renderPrometheus()` emits all required metric names, increments `velocanvas_auth_rejections_total{reason="revoked_share"}`, observes `velocanvas_ws_frame_duration_ms`, and returns `401` on `/metrics` when `METRICS_BEARER_TOKEN` is configured and header is missing.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/metrics.test.ts`
Expected: FAIL with missing `metrics.ts`.

- [ ] **Step 3: Implement `metrics.ts`, wire `/metrics` + opt-in OTel, and create Helm chart templates**

Configure `sync-deployment.yaml` with `readinessProbe` on `/ready`, `livenessProbe` on `/health`, `preStop` sleep `5s` + `terminationGracePeriodSeconds: 30` so in-flight Yjs flushes finish cleanly on rollout. Configure `ingress.yaml` with WebSocket upgrade timeout `3600s`. Add `helm lint` + `helm template` job in `.github/workflows/ci.yml`.

- [ ] **Step 4: Run tests and Helm validation**

Run: `pnpm test -- tests/unit/metrics.test.ts && helm lint deploy/helm/velocanvas && helm template velocanvas deploy/helm/velocanvas > /dev/null`
Expected: PASS (`0 chart(s) failed`, exit 0).

- [ ] **Step 5: Commit**

```bash
git add apps/sync-server/src/metrics.ts apps/sync-server/src/index.ts apps/sync-server/package.json deploy/helm/velocanvas .github/workflows/ci.yml tests/unit/metrics.test.ts
git commit -m "feat(ops): add Prometheus/OTel metrics and HA Kubernetes Helm chart"
```

---

### Task 13: 2-Way Ecosystem Card Adapters (`Jira`, `Linear`, `GitHub Issues`, `Slack`)

**Files:**
- Create: `apps/web/src/server/integrations/crypto.ts` (AES-256-GCM encryption at rest using `INTEGRATION_ENCRYPTION_KEY`)
- Create: `apps/web/src/server/integrations/jira-adapter.ts`
- Create: `apps/web/src/server/integrations/linear-adapter.ts`
- Create: `apps/web/src/server/integrations/github-adapter.ts`
- Create: `apps/web/src/server/integrations/slack-adapter.ts`
- Create: `apps/web/src/server/integrations/sync-service.ts` (loop-prevention guard + watermark reconciliation)
- Create: `apps/web/src/app/api/integrations/[provider]/connect/route.ts`
- Create: `apps/web/src/app/api/integrations/[provider]/webhook/route.ts`
- Create: `apps/web/src/app/api/boards/[boardId]/integrations/sync/route.ts`
- Test: `tests/unit/ecosystem-adapters.test.ts`

**Interfaces:**
- Consumes: `IntegrationCardAdapter` and `ExternalCardSnapshot` from Milestone 1 Part B (`packages/sync/src/integrations.ts`); `integrationConnections`, `integrationLinks`, `boards` from `@velocanvas/db` (Task 1); `requireBoardPermission` (Task 2); `VeloCanvasDoc` v2 (M1 Part A).
- Produces:
  - `export function encryptCredentials(json: Record<string, string>, keyHex: string): Buffer` / `decryptCredentials(cipher: Buffer, keyHex: string): Record<string, string>` (AES-256-GCM with 12-byte random IV + auth tag).
  - `JiraCardAdapter`, `LinearCardAdapter`, `GitHubIssuesCardAdapter`, `SlackNotificationAdapter` implementing `IntegrationCardAdapter` (`provider`, `fetchItem(externalId)`, `pushUpdate(nodeId, patch)`, `parseUrl(url)`).
  - `verifySlackRequest(signingSecret: string, timestampHeader: string, rawBody: string, signatureHeader: string, nowSec?: number): boolean` (rejects timestamp drift `> 300 s`, constant-time compare).
  - `syncInboundEvent(provider: IntegrationCardAdapter["provider"], event: ExternalCardSnapshot): Promise<{ applied: boolean; echoSuppressed: boolean }>` (applies card mutation with origin `"integration:<provider>"`, checks `externalUpdatedAt`).

- [ ] **Step 1: Write failing tests in `tests/unit/ecosystem-adapters.test.ts`**

Pin Review Focus #4 (Slack replay) & #5 (echo loops + private unfurl leak):
- Test 1: `encryptCredentials` / `decryptCredentials` round-trips and throws on tampered auth tag.
- Test 2: `verifySlackRequest` rejects valid HMAC if `timestampHeader` is `> 300 s` old (`401`).
- Test 3: Slack `link_shared` unfurl for a `visibility: "private"` board returns generic `"Private VeloCanvas Board — Sign in to view"` Block Kit stub without leaking board title, node count, or snippet.
- Test 4: `syncInboundEvent("jira", evt)` applies with `origin: "integration:jira"` and does NOT invoke `adapter.pushUpdate(...)`; stale `externalUpdatedAt <= watermark` is ignored as no-op.
- Test 5: Jira, Linear (`Linear-Signature`), and GitHub (`X-Hub-Signature-256`) webhook signature verifiers reject invalid signatures.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/ecosystem-adapters.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement credential encryption, all 4 adapters, loop-guarded `sync-service.ts`, and Route Handlers**

Never store OAuth/API tokens in plaintext Postgres columns or inside Yjs CRDT docs. Verify raw request body signatures BEFORE JSON parsing. Map Jira ADF paragraphs to plain/markdown card descriptions without HTML injection.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/unit/ecosystem-adapters.test.ts && pnpm --filter @velocanvas/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/integrations apps/web/src/app/api/integrations apps/web/src/app/api/boards/\[boardId\]/integrations tests/unit/ecosystem-adapters.test.ts
git commit -m "feat(integrations): add 2-way Jira, Linear, GitHub Issues, and Slack adapters with loop guards"
```

---

## Self-Review

| Check | Status | Notes |
| :--- | :--- | :--- |
| **1. Spec coverage** | PASS | Covers every Milestone 2 item (OIDC Google/Entra/GitHub, Magic-Link, `Org -> Workspace -> Board`, RBAC 5 roles, one-time WS tickets, revocable `?share=` viewer tokens, local-only sandbox, offline expired-session IDB queue, Postgres Yjs + compaction, S3/R2/MinIO presigned streaming magic-byte blobs, Redis Pub/Sub, production Docker Compose + Caddy/Nginx + frozen lockfiles + backup script, threaded comments + `@mention` + webhooks) and every Milestone 3 item (MV3 Meet/Teams Chrome caption extension, Zoom Component View SDK, LiveKit SFU `CallTransport`, `ee/` SAML 2.0 + SCIM 2.0 + SIEM Audit Logs + license gate + Core-without-`ee/` CI, Helm chart + OTel/Prometheus `/metrics`, 2-way Jira/Linear/GitHub/Slack adapters). |
| **2. Step scan** | PASS | Zero TBDs, zero "handle edge cases", zero full-file code transcripts; every step specifies exact files, signatures, commands, and assertions. |
| **3. Type consistency** | PASS | Consistent symbols across tasks: `BoardRole`/`OrgRole`, `PermissionAction`, `hasPermission`, `RoomManager.disconnectByShareId`, `OfflineSessionQueue`, `PostgresStorageAdapter`, `S3BlobStore`, `ClusterSyncBus`, `ControlEvent`, `EnterpriseProvider`, `SyncMetrics`, `IntegrationCardAdapter`. Consumes M1 Part A (`VeloCanvasDoc`, `BoardRole`, `AuthSession`, `StorageAdapter`, `VeloCanvasWsProvider`) and M1 Part B (`CallTransport`, `TranscriptSource`, `CueRuleStoreAdapter`, `CompanySegment`, `IntegrationCardAdapter`, `ExternalCardSnapshot`). |
| **4. Review Focus** | PASS | 5 concrete uncovered failure modes explicitly listed and pinned to unit/integration tests in Tasks 3, 4, 5, 8, 11, and 13. |
| **5. Proportion** | PASS | 795 lines (~61 lines/task) covering 13 independently shippable tasks across both Milestones 2 and 3 — structured as decisions, interfaces, commands, and assertions, not program transcripts. |
