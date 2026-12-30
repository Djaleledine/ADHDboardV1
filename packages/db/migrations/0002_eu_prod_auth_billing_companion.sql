-- VeloCanvas PostgreSQL 16 Migration (0002_eu_prod_auth_billing_companion.sql)
-- Idempotent migration adding:
--   - schema_migrations version & checksum tracking table
--   - User locale, email verification, and GDPR soft-deletion columns
--   - Organization EU billing, VAT, AI residency, limits, and white-label columns
--   - Guest share link OTP / DLP watermark / export-control columns
--   - Auth (Argon2id credentials, WebAuthn passkeys)
--   - Mobile companion QR pairings & client approval sign-off stamps
--   - Guest email OTP challenges & calendar connections
--   - Stripe EU subscriptions & sequential VAT invoices
--   - GDPR/EU AI Act consent records & DSAR export/erasure jobs

-- ---------------------------------------------------------------------------
-- Migration Tracking
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Existing Table Extensions (Idempotent)
-- ---------------------------------------------------------------------------

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'en'
    CHECK (locale IN ('en', 'fr', 'de', 'es', 'nl'));

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_auth_provider_check;

ALTER TABLE users
  ADD CONSTRAINT users_auth_provider_check
    CHECK (auth_provider IN ('magic_link', 'password', 'passkey', 'google', 'entra', 'github', 'saml', 'scim'));

ALTER TABLE organizations
  DROP CONSTRAINT IF EXISTS organizations_plan_check;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_plan_check
    CHECK (plan IN ('free', 'team', 'business', 'self_hosted', 'enterprise'));

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS stripe_customer_id text UNIQUE;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS vat_id text;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS vat_verified boolean NOT NULL DEFAULT false;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS billing_country text;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS eu_ai_only boolean NOT NULL DEFAULT true;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS seat_limit integer NOT NULL DEFAULT 3;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS storage_limit_bytes bigint NOT NULL DEFAULT 536870912;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS brand_domain text;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS brand_logo_url text;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS brand_accent_hex text;

ALTER TABLE board_share_tokens
  ADD COLUMN IF NOT EXISTS require_email_otp boolean NOT NULL DEFAULT false;

ALTER TABLE board_share_tokens
  ADD COLUMN IF NOT EXISTS watermark_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE board_share_tokens
  ADD COLUMN IF NOT EXISTS allow_export boolean NOT NULL DEFAULT true;

-- ---------------------------------------------------------------------------
-- Auth Extensions: Argon2id Passwords & WebAuthn Passkeys
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  algorithm text NOT NULL DEFAULT 'argon2id',
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  password_updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  public_key bytea NOT NULL,
  counter bigint NOT NULL DEFAULT 0 CHECK (counter >= 0),
  device_type text,
  backed_up boolean NOT NULL DEFAULT false,
  transports text[] NOT NULL DEFAULT '{}',
  friendly_name text NOT NULL DEFAULT 'Passkey',
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_user
  ON webauthn_credentials (user_id);

-- ---------------------------------------------------------------------------
-- Mobile Companion QR Pairing, Client Sign-Offs, Guest OTP & Calendar
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS companion_pairings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  room_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  pair_code text,
  device_label text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_companion_pairings_board_expiry
  ON companion_pairings (board_id, expires_at)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_companion_pairings_user
  ON companion_pairings (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS board_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  frame_id text,
  approver_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  approver_email text NOT NULL,
  approver_name text NOT NULL,
  status text NOT NULL DEFAULT 'approved'
    CHECK (status IN ('approved', 'rejected', 'revoked')),
  note text NOT NULL DEFAULT '',
  snapshot_sha256 text NOT NULL,
  signature_hmac text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_approvals_board_created
  ON board_approvals (board_id, created_at DESC);

CREATE TABLE IF NOT EXISTS guest_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_token_id uuid NOT NULL REFERENCES board_share_tokens(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guest_otp_share_email
  ON guest_otp_challenges (share_token_id, email, expires_at DESC);

CREATE TABLE IF NOT EXISTS calendar_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL
    CHECK (provider IN ('google_calendar', 'outlook_365', 'cal_com')),
  account_email text,
  encrypted_tokens bytea NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'disconnected')),
  auto_prep_enabled boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider, account_email)
);

CREATE INDEX IF NOT EXISTS idx_calendar_connections_org_user
  ON calendar_connections (org_id, user_id);

-- ---------------------------------------------------------------------------
-- EU Billing: Stripe Subscriptions & Sequential VAT Invoices
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS org_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  stripe_subscription_id text UNIQUE,
  stripe_customer_id text,
  stripe_price_id text,
  plan text NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'team', 'business', 'self_hosted', 'enterprise')),
  billing_interval text NOT NULL DEFAULT 'month'
    CHECK (billing_interval IN ('month', 'year')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete', 'paused')),
  seat_count integer NOT NULL DEFAULT 1 CHECK (seat_count >= 1),
  currency text NOT NULL DEFAULT 'eur',
  unit_amount_cents integer NOT NULL DEFAULT 0 CHECK (unit_amount_cents >= 0),
  vat_rate_bp integer NOT NULL DEFAULT 0 CHECK (vat_rate_bp >= 0),
  reverse_charge boolean NOT NULL DEFAULT false,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  canceled_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_subscriptions_status
  ON org_subscriptions (status, current_period_end);

CREATE TABLE IF NOT EXISTS billing_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES org_subscriptions(id) ON DELETE SET NULL,
  stripe_invoice_id text UNIQUE,
  invoice_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'paid', 'void', 'uncollectible')),
  currency text NOT NULL DEFAULT 'eur',
  subtotal_cents integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  tax_cents integer NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  vat_id text,
  reverse_charge boolean NOT NULL DEFAULT false,
  billing_country text,
  hosted_invoice_url text,
  invoice_pdf_url text,
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_billing_invoices_org_created
  ON billing_invoices (org_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- GDPR Compliance: Consent Records & DSAR Export/Erasure Jobs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  org_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  purpose text NOT NULL
    CHECK (purpose IN ('tos', 'privacy_policy', 'ai_processing', 'withdrawal_waiver', 'marketing', 'analytics', 'dpa')),
  granted boolean NOT NULL,
  policy_version text NOT NULL DEFAULT '1.0',
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_consent_records_user_purpose
  ON consent_records (user_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_consent_records_org_purpose
  ON consent_records (org_id, purpose, created_at DESC)
  WHERE org_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS dsar_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  org_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  user_email_hash text,
  job_type text NOT NULL
    CHECK (job_type IN ('export', 'erasure')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'blocked')),
  artifact_storage_key text,
  artifact_expires_at timestamptz,
  receipt_json jsonb,
  error_message text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_dsar_jobs_user_status
  ON dsar_jobs (user_id, status, requested_at DESC);
