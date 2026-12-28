-- VeloCanvas PostgreSQL 16 Initial Schema (0001_init.sql)
-- Covers multi-tenant control plane, RBAC, Yjs room persistence,
-- content-addressed blob metadata, threaded comments, private cue rules,
-- webhooks, integrations, SCIM tokens, and SIEM audit logs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Identity & Organizations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  avatar_url text,
  auth_provider text NOT NULL DEFAULT 'magic_link'
    CHECK (auth_provider IN ('magic_link', 'google', 'entra', 'github', 'saml', 'scim')),
  external_id text,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_external_id ON users (external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_active ON users (id) WHERE disabled_at IS NULL;

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  plan text NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'team', 'self_hosted', 'enterprise')),
  sso_enforced boolean NOT NULL DEFAULT false,
  allowed_email_domains text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS org_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('owner', 'admin', 'editor', 'commenter', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_memberships_user ON org_memberships (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jti text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  user_agent text,
  ip_address text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions (user_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  redirect_to text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_magic_link_email ON magic_link_tokens (email, expires_at);

-- ---------------------------------------------------------------------------
-- Workspaces, Boards & Access Control
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  default_company_tab text NOT NULL DEFAULT 'engineering'
    CHECK (default_company_tab IN ('sales', 'engineering', 'product_ops', 'agencies', 'regulated_enterprise')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_workspaces_org ON workspaces (org_id);

CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  room_id text NOT NULL UNIQUE,
  title text NOT NULL,
  company_tab text NOT NULL DEFAULT 'engineering'
    CHECK (company_tab IN ('sales', 'engineering', 'product_ops', 'agencies', 'regulated_enterprise')),
  visibility text NOT NULL DEFAULT 'workspace'
    CHECK (visibility IN ('private', 'workspace', 'org')),
  default_mode text NOT NULL DEFAULT 'corporate'
    CHECK (default_mode IN ('corporate', 'focus', 'meeting')),
  archived_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_boards_workspace ON boards (workspace_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_boards_org ON boards (org_id);

CREATE TABLE IF NOT EXISTS board_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('owner', 'admin', 'editor', 'commenter', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_board_memberships_user ON board_memberships (user_id);

CREATE TABLE IF NOT EXISTS board_share_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  label text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role = 'viewer'),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_share_tokens_board ON board_share_tokens (board_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS ws_tickets (
  jti text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  room_id text NOT NULL,
  role text NOT NULL
    CHECK (role IN ('owner', 'admin', 'editor', 'commenter', 'viewer')),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ws_tickets_board_expiry ON ws_tickets (board_id, expires_at) WHERE consumed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Yjs Room Persistence (Snapshots, Incremental Updates, Checkpoints)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS board_snapshots (
  id bigserial PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  room_id text,
  label text NOT NULL DEFAULT 'auto',
  state_bytes bytea NOT NULL,
  max_compacted_update_id bigint NOT NULL DEFAULT 0,
  schema_version integer NOT NULL DEFAULT 2,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_snapshots_board_latest ON board_snapshots (board_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_board_snapshots_room_latest ON board_snapshots (room_id, id DESC) WHERE room_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS board_updates (
  id bigserial PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  room_id text,
  update_bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_updates_board_id ON board_updates (board_id, id);
CREATE INDEX IF NOT EXISTS idx_board_updates_room_id ON board_updates (room_id, id) WHERE room_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS room_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  room_id text NOT NULL,
  label text NOT NULL,
  state_bytes bytea NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size >= 0),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_checkpoints_board_created ON room_checkpoints (board_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Content-Addressed Media Blobs & Collaboration Comments
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS blob_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  sha256 text NOT NULL,
  mime_type text NOT NULL
    CHECK (mime_type IN (
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'video/mp4',
      'video/webm',
      'audio/webm'
    )),
  file_name text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size >= 0),
  storage_key text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, sha256)
);

CREATE INDEX IF NOT EXISTS idx_blob_objects_storage_key ON blob_objects (storage_key);

CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comments_board_node ON comments (board_id, node_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments (parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS comment_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  mentioned_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, mentioned_user_id)
);

-- ---------------------------------------------------------------------------
-- Private Live Call Cue Rules (never synced to shared Yjs CRDT)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS private_cue_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_key text NOT NULL,
  label text NOT NULL,
  trigger_type text NOT NULL
    CHECK (trigger_type IN ('keyword', 'time', 'both')),
  keywords text[] NOT NULL DEFAULT '{}',
  synonyms text[] NOT NULL DEFAULT '{}',
  trigger_at_sec integer,
  cooldown_sec integer NOT NULL DEFAULT 30 CHECK (cooldown_sec >= 0),
  priority integer NOT NULL DEFAULT 0,
  target_node_id text,
  private_note text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, user_id, rule_key)
);

CREATE INDEX IF NOT EXISTS idx_private_cue_rules_board_user ON private_cue_rules (board_id, user_id);

-- ---------------------------------------------------------------------------
-- Outbound Webhooks & 2-Way Ecosystem Integrations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  url text NOT NULL,
  signing_secret_encrypted bytea NOT NULL,
  events text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  description text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhooks_org_active ON webhooks (org_id) WHERE active = true;

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  attempt integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'delivered', 'failed')),
  response_status integer,
  error_message text,
  next_retry_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_retry ON webhook_deliveries (status, next_retry_at)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider text NOT NULL
    CHECK (provider IN ('jira', 'linear', 'github', 'slack')),
  display_name text NOT NULL,
  base_url text,
  encrypted_creds bytea NOT NULL,
  webhook_secret_encrypted bytea,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'error', 'disconnected')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, provider, display_name)
);

CREATE INDEX IF NOT EXISTS idx_integration_connections_org ON integration_connections (org_id, provider);

CREATE TABLE IF NOT EXISTS integration_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES integration_connections(id) ON DELETE CASCADE,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  provider text NOT NULL
    CHECK (provider IN ('jira', 'linear', 'github', 'slack')),
  external_id text NOT NULL,
  external_url text,
  external_updated_at timestamptz,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, node_id, provider),
  UNIQUE (connection_id, external_id)
);

-- ---------------------------------------------------------------------------
-- Enterprise SCIM Tokens & SIEM Audit Logs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS scim_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  label text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scim_tokens_org ON scim_tokens (org_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  org_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_email text,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  outcome text NOT NULL DEFAULT 'success'
    CHECK (outcome IN ('success', 'denied', 'failure')),
  severity integer NOT NULL DEFAULT 3 CHECK (severity BETWEEN 0 AND 10),
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON audit_logs (org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);
