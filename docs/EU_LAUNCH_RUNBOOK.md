# VeloCanvas — EU Production Go-Live Runbook

Operational checklist for launching **VeloCanvas** (`apps/web` on Vercel EU `fra1` + `apps/sync-server` on Railway EU `ams`) with 100% EU data residency, GDPR/EU AI Act/EAA compliance, Stripe EU billing, and the installable `/m/*` Mobile Web App.

---

## 1. EU Compute & Environment Variables

### Vercel (`apps/web` — Frankfurt `fra1`)
Verify `apps/web/vercel.json` contains `"regions": ["fra1"]` and configure Production env vars:

- `DATABASE_URL` — Railway EU Postgres 16 (`sslmode=require`)
- `REDIS_URL` — Railway EU Redis (rate limiter + `vc:control` live revocation Pub/Sub)
- `NEXT_PUBLIC_APP_URL` — `https://app.velocanvas.eu` (or `https://adhdboardv1.vercel.app`)
- `NEXT_PUBLIC_SYNC_WS_URL` — `wss://sync-server-production-b9a0c251.up.railway.app`
- `NEXT_PUBLIC_SYNC_HTTP_URL` — `https://sync-server-production-b9a0c251.up.railway.app`
- `NEXT_PUBLIC_EU_S3_ORIGIN` — EU S3/R2 bucket origin (`fr-par` / `WEUR`)
- `JWT_PRIVATE_KEY` & `JWT_PUBLIC_KEY` — Ed25519 PKCS#8 / SPKI PEM pair
- `TICKET_SECRET` / `SYNC_SERVER_SECRET` — shared 32-byte random hex secret (matching Railway)
- `APPROVAL_SIGNING_SECRET` — 32-byte random secret for `board_approvals` HMAC-SHA256 stamps
- `INTEGRATION_ENCRYPTION_KEY` — 32-byte AES-256-GCM key (64 hex chars or 32-byte base64)
- `BREVO_API_KEY` & `EMAIL_FROM` — Brevo EU transactional relay (`VeloCanvas <no-reply@velocanvas.eu>`)
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_TEAM_MONTHLY`, `STRIPE_PRICE_TEAM_ANNUAL`, `STRIPE_PRICE_BUSINESS_MONTHLY`, `STRIPE_PRICE_BUSINESS_ANNUAL`
- `SENTRY_DSN` — EU-region ingest DSN (`https://...@...ingest.de.sentry.io/...`)
- `GOOGLE_CLIENT_ID`/`SECRET`, `ENTRA_TENANT_ID`/`CLIENT_ID`/`SECRET`, `GITHUB_CLIENT_ID`/`SECRET` (optional OIDC)
- `AI_ALLOWED_BASE_URLS` — optional comma-separated explicit origins (Mistral EU `https://api.mistral.ai` is built in)

### Railway (`apps/sync-server` — Amsterdam `ams`)
- `STORAGE_BACKEND=postgres`
- `BLOB_BACKEND=s3`
- `DATABASE_URL` — same Railway EU Postgres 16 instance
- `REDIS_URL` — same Railway EU Redis instance
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` — EU S3/R2 bucket
- `TICKET_SECRET` / `SYNC_SERVER_SECRET` — identical to Vercel
- `JWT_PUBLIC_KEY` — identical Ed25519 public key to Vercel
- `ALLOWED_ORIGINS=https://adhdboardv1.vercel.app,https://app.velocanvas.eu`
- `ALLOW_EMPTY_ORIGIN=false`
- `SYNC_REGION=eu-ams`
- `ALLOW_ANONYMOUS_ROOMS=false` *(flip immediately after smoke-testing authenticated `ws-ticket` login!)*

---

## 2. EU Postgres 16, Redis, S3 & PITR Restore Drill

1. Provision EU Postgres 16 + EU Redis inside Railway project (`ams`) and an EU S3/R2 bucket (`fr-par` / `WEUR`) with Block Public Access enabled.
2. Run versioned migrations under advisory lock (`88421001`):
   ```bash
   DATABASE_URL="postgres://..." node --experimental-strip-types packages/db/src/migrate.ts
   ```
   Confirm `0001_init.sql` and `0002_eu_prod_auth_billing_companion.sql` appear in `schema_migrations`.
3. Re-run the migration command once and confirm `applied=0 skipped=2` (idempotent).
4. **PITR Restore Drill**: Restore the latest automated Postgres backup into a temporary staging database, verify row counts in `users`, `organizations`, `boards`, `board_snapshots`, and `audit_logs`, then destroy the temporary database.
5. Verify `/ready` on Railway returns HTTP `200` with `postgres: "ok"`, `redis: "ok"`, and `region: "eu-ams"`.

---

## 3. Stripe EU Billing, VAT OSS / VIES & 3-Click Cancel Drill

1. Enable **Stripe Tax** (EU VAT OSS registration), **SEPA Direct Debit**, **Bancontact**, **iDEAL**, **3DS2 / SCA**, and sequential invoice numbering in Stripe EU Dashboard.
2. Register webhook endpoint `https://app.velocanvas.eu/api/billing/webhook` for:
   - `checkout.session.completed`
   - `customer.subscription.created` / `updated` / `deleted`
   - `invoice.paid` / `invoice.payment_failed`
3. Test checkout matrix:
   - **B2C buyer**: Checkout without `withdrawalWaiverAccepted=true` returns `400`; with `true` writes `consent_records(purpose='withdrawal_waiver')`.
   - **Invalid EU VAT ID**: Returns clear error (never silently applies `0%` VAT).
   - **Valid cross-border EU B2B VAT ID**: Applies reverse charge (`0%` VAT) on invoice PDF.
   - **Domestic buyer**: Charges domestic VAT rate.
4. **3-Click Cancel Drill** (FR *Loi Pouvoir d'Achat* & DE § 312k BGB):
   - Open `/settings/billing` → click **Cancel Subscription** → confirm (≤ 3 clicks).
   - Verify `org_subscriptions.cancel_at_period_end = true`, paid access continues until `current_period_end`, and an `audit_logs` entry is written.

---

## 4. Brevo EU Email Auth (SPF / DKIM / DMARC)

1. Verify sending domain in Brevo EU (`api.brevo.com`).
2. Publish DNS records:
   - SPF TXT (`include:spf.brevo.com ~all`)
   - DKIM TXT (`mail._domainkey`)
   - DMARC TXT (`_dmarc`: `v=DMARC1; p=quarantine; rua=mailto:dmarc@velocanvas.eu`)
3. Send a test magic link and guest OTP email; confirm delivery and score ≥ 9/10 on `mail-tester.com`.

---

## 5. GDPR Art. 15/17/20 & EU AI Act Art. 50 Drills

1. **Data Export (Art. 15/20)**: Log in as test user → `/settings/privacy` → click **Export My Data** (`GET /api/privacy/export`) → confirm JSON download includes profile, authorized boards (excluding teammates' private boards), cues, and `dsar_jobs` audit row.
2. **Sole-Owner Guard (Art. 17)**: Attempt deletion on a sole `owner` of a 2-member org → confirm HTTP `409 ownership_transfer_required` and zero data loss.
3. **Eligible Erasure (Art. 17)**: Delete a standalone test account → confirm all `sessions`, `ws_tickets`, and `board_share_tokens` are revoked, PII is scrubbed, and anonymized receipt is recorded in `dsar_jobs` & `audit_logs`.
4. **EU AI Act Art. 50**: Open **AI Cue Deck Builder** → confirm `"AI-generated — review before presenting"` banner is visible, Mistral EU is default, and cloud generation is blocked until consent checkbox is enabled.

---

## 6. Mobile PWA (`/m/*`) Real-Device Install & Pairing Drill

1. **Android Chrome**: Visit `https://app.velocanvas.eu/` → confirm automatic `307` redirect to `/m` → install via banner/prompt → enable Airplane Mode → reopen `/m` from home screen → confirm offline WASM boot & `/m/offline` fallback.
2. **iOS Safari**: Visit `/` → confirm auto-redirect to `/m` → tap Share → Add to Home Screen → launch standalone → confirm safe-area notch/home-indicator insets and `>= 44×44 px` bottom nav targets.
3. **Desktop Override**: Tap **Desktop View** → confirm `vc_device_pref=desktop` cookie keeps phone on `/`.
4. **QR Companion Pairing**: Open board on PC → click **Pair Phone** → scan QR on phone (`/m/pair?code=...`) → confirm pairing succeeds once, re-scanning returns `403`, and **Next Slide** moves PC camera cleanly.

---

## 7. Automated Pre-Launch Verification Gate

Run against staging/production:

```bash
node scripts/audit-mobile-pwa.mjs --base-url=https://adhdboardv1.vercel.app
node scripts/load-test-sync.mjs --url=wss://sync-server-production-b9a0c251.up.railway.app --clients=200 --rooms=20 --ticket="<valid-ticket>"
EXPECT_STRICT_SYNC_AUTH=true PLAYWRIGHT_BASE_URL=https://adhdboardv1.vercel.app pnpm test:e2e tests/e2e/eu-launch-gate.spec.ts tests/e2e/mobile-pwa-accessibility.spec.ts tests/e2e/interactive-demo.spec.ts
```

Confirm:
- `0` unauthenticated WS upgrades succeed (`ALLOW_ANONYMOUS_ROOMS=false`).
- `0` `'unsafe-inline'` in `script-src` CSP headers.
- `p95` broadcast latency `< 50 ms` under 200 concurrent clients with `< 5%` (target `0%`) errors.
- `0` uncaught `pageerror`s across desktop & mobile `/m/*` and `/demo` routes.
