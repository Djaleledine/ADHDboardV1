import type {
  BoardRole,
  CompanySegment,
  CueTriggerType,
  IntegrationProvider,
} from "@velocanvas/sync";
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export type { CompanySegment, CueTriggerType, IntegrationProvider };

export type BoardVisibility = "private" | "workspace" | "org";
export type WorkspaceModeValue = "corporate" | "focus" | "meeting";
export type OrgPlan = "free" | "team" | "business" | "self_hosted" | "enterprise";
export type SubscriptionPlan = OrgPlan;
export type BillingInterval = "month" | "year";
export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete"
  | "paused";
export type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";
export type UserLocale = "en" | "fr" | "de" | "es" | "nl";
export type BoardApprovalStatus = "approved" | "rejected" | "revoked";
export type CalendarProvider = "google_calendar" | "outlook_365" | "cal_com";
export type CalendarConnectionStatus = "active" | "expired" | "disconnected";
export type ConsentPurpose =
  | "tos"
  | "privacy_policy"
  | "ai_processing"
  | "withdrawal_waiver"
  | "marketing"
  | "analytics"
  | "dpa";
export type DsarJobType = "export" | "erasure";
export type DsarJobStatus = "pending" | "processing" | "completed" | "failed" | "blocked";
export type AuthProvider =
  | "magic_link"
  | "password"
  | "passkey"
  | "google"
  | "entra"
  | "github"
  | "saml"
  | "scim";
export type WebhookDeliveryStatus = "pending" | "delivered" | "failed";
export type IntegrationStatus = "active" | "error" | "disconnected";
export type AuditOutcome = "success" | "denied" | "failure";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    avatarUrl: text("avatar_url"),
    authProvider: text("auth_provider").$type<AuthProvider>().notNull().default("magic_link"),
    externalId: text("external_id"),
    locale: text("locale").$type<UserLocale>().notNull().default("en"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_users_external_id").on(table.externalId)]
);

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  plan: text("plan").$type<OrgPlan>().notNull().default("free"),
  ssoEnforced: boolean("sso_enforced").notNull().default(false),
  allowedEmailDomains: text("allowed_email_domains").array().notNull().default([]),
  stripeCustomerId: text("stripe_customer_id").unique(),
  vatId: text("vat_id"),
  vatVerified: boolean("vat_verified").notNull().default(false),
  billingCountry: text("billing_country"),
  euAiOnly: boolean("eu_ai_only").notNull().default(true),
  seatLimit: integer("seat_limit").notNull().default(3),
  storageLimitBytes: bigint("storage_limit_bytes", { mode: "bigint" })
    .notNull()
    .default(536870912n),
  brandDomain: text("brand_domain"),
  brandLogoUrl: text("brand_logo_url"),
  brandAccentHex: text("brand_accent_hex"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orgMemberships = pgTable(
  "org_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<BoardRole>().notNull().default("viewer"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("org_memberships_org_user_uidx").on(table.orgId, table.userId),
    index("idx_org_memberships_user").on(table.userId),
  ]
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jti: text("jti").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_sessions_user_active").on(table.userId, table.expiresAt)]
);

export const magicLinkTokens = pgTable(
  "magic_link_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    redirectTo: text("redirect_to"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_magic_link_email").on(table.email, table.expiresAt)]
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    defaultCompanyTab: text("default_company_tab")
      .$type<CompanySegment>()
      .notNull()
      .default("engineering"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspaces_org_slug_uidx").on(table.orgId, table.slug),
    index("idx_workspaces_org").on(table.orgId),
  ]
);

export const boards = pgTable(
  "boards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull().unique(),
    title: text("title").notNull(),
    companyTab: text("company_tab")
      .$type<CompanySegment>()
      .notNull()
      .default("engineering"),
    visibility: text("visibility").$type<BoardVisibility>().notNull().default("workspace"),
    defaultMode: text("default_mode")
      .$type<WorkspaceModeValue>()
      .notNull()
      .default("corporate"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_boards_workspace").on(table.workspaceId),
    index("idx_boards_org").on(table.orgId),
  ]
);

export const boardMemberships = pgTable(
  "board_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<BoardRole>().notNull().default("viewer"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("board_memberships_board_user_uidx").on(table.boardId, table.userId),
    index("idx_board_memberships_user").on(table.userId),
  ]
);

export const boardShareTokens = pgTable(
  "board_share_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    role: text("role").$type<"viewer">().notNull().default("viewer"),
    requireEmailOtp: boolean("require_email_otp").notNull().default(false),
    watermarkEnabled: boolean("watermark_enabled").notNull().default(false),
    allowExport: boolean("allow_export").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_board_share_tokens_board").on(table.boardId)]
);

export const boardShareLinks = boardShareTokens;

export const wsTickets = pgTable(
  "ws_tickets",
  {
    jti: text("jti").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull(),
    role: text("role").$type<BoardRole>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_ws_tickets_board_expiry").on(table.boardId, table.expiresAt)]
);

export const boardSnapshots = pgTable(
  "board_snapshots",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    roomId: text("room_id"),
    label: text("label").notNull().default("auto"),
    stateBytes: bytea("state_bytes").notNull(),
    maxCompactedUpdateId: bigint("max_compacted_update_id", { mode: "bigint" })
      .notNull()
      .default(0n),
    schemaVersion: integer("schema_version").notNull().default(2),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_board_snapshots_board_latest").on(table.boardId, table.id),
    index("idx_board_snapshots_room_latest").on(table.roomId, table.id),
  ]
);

export const boardUpdates = pgTable(
  "board_updates",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    roomId: text("room_id"),
    updateBytes: bytea("update_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_board_updates_board_id").on(table.boardId, table.id),
    index("idx_board_updates_room_id").on(table.roomId, table.id),
  ]
);

export const roomCheckpoints = pgTable(
  "room_checkpoints",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull(),
    label: text("label").notNull(),
    stateBytes: bytea("state_bytes").notNull(),
    byteSize: integer("byte_size").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_room_checkpoints_board_created").on(table.boardId, table.createdAt)]
);

export const blobObjects = pgTable(
  "blob_objects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    mimeType: text("mime_type").notNull(),
    fileName: text("file_name").notNull(),
    byteSize: bigint("byte_size", { mode: "bigint" }).notNull(),
    storageKey: text("storage_key").notNull(),
    verified: boolean("verified").notNull().default(false),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blob_objects_board_sha256_uidx").on(table.boardId, table.sha256),
    index("idx_blob_objects_storage_key").on(table.storageKey),
  ]
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, {
      onDelete: "cascade",
    }),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_comments_board_node").on(table.boardId, table.nodeId, table.createdAt),
    index("idx_comments_parent").on(table.parentId),
  ]
);

export const commentMentions = pgTable(
  "comment_mentions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    mentionedUserId: uuid("mentioned_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("comment_mentions_comment_user_uidx").on(
      table.commentId,
      table.mentionedUserId
    ),
  ]
);

export const privateCueRules = pgTable(
  "private_cue_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ruleKey: text("rule_key").notNull(),
    label: text("label").notNull(),
    triggerType: text("trigger_type").$type<CueTriggerType>().notNull(),
    keywords: text("keywords").array().notNull().default([]),
    synonyms: text("synonyms").array().notNull().default([]),
    triggerAtSec: integer("trigger_at_sec"),
    cooldownSec: integer("cooldown_sec").notNull().default(30),
    priority: integer("priority").notNull().default(0),
    targetNodeId: text("target_node_id"),
    privateNote: text("private_note").notNull().default(""),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("private_cue_rules_board_user_key_uidx").on(
      table.boardId,
      table.userId,
      table.ruleKey
    ),
    index("idx_private_cue_rules_board_user").on(table.boardId, table.userId),
  ]
);

export const webhooks = pgTable(
  "webhooks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    signingSecretEncrypted: bytea("signing_secret_encrypted").notNull(),
    events: text("events").array().notNull().default([]),
    active: boolean("active").notNull().default(true),
    description: text("description"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_webhooks_org_active").on(table.orgId, table.active)]
);

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    webhookId: uuid("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    attempt: integer("attempt").notNull().default(1),
    status: text("status").$type<WebhookDeliveryStatus>().notNull().default("pending"),
    responseStatus: integer("response_status"),
    errorMessage: text("error_message"),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_webhook_deliveries_retry").on(table.status, table.nextRetryAt)]
);

export const integrationConnections = pgTable(
  "integration_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").$type<IntegrationProvider>().notNull(),
    displayName: text("display_name").notNull(),
    baseUrl: text("base_url"),
    encryptedCreds: bytea("encrypted_creds").notNull(),
    webhookSecretEncrypted: bytea("webhook_secret_encrypted"),
    status: text("status").$type<IntegrationStatus>().notNull().default("active"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("integration_connections_org_provider_name_uidx").on(
      table.orgId,
      table.provider,
      table.displayName
    ),
    index("idx_integration_connections_org").on(table.orgId, table.provider),
  ]
);

export const integrationLinks = pgTable(
  "integration_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => integrationConnections.id, { onDelete: "cascade" }),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    provider: text("provider").$type<IntegrationProvider>().notNull(),
    externalId: text("external_id").notNull(),
    externalUrl: text("external_url"),
    externalUpdatedAt: timestamp("external_updated_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("integration_links_board_node_provider_uidx").on(
      table.boardId,
      table.nodeId,
      table.provider
    ),
    uniqueIndex("integration_links_conn_external_uidx").on(
      table.connectionId,
      table.externalId
    ),
  ]
);

export const scimTokens = pgTable(
  "scim_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_scim_tokens_org").on(table.orgId)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    outcome: text("outcome").$type<AuditOutcome>().notNull().default("success"),
    severity: integer("severity").notNull().default(3),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_audit_logs_org_created").on(table.orgId, table.createdAt),
    index("idx_audit_logs_action").on(table.action, table.createdAt),
  ]
);

export const schemaMigrations = pgTable("schema_migrations", {
  filename: text("filename").primaryKey(),
  checksum: text("checksum").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userCredentials = pgTable("user_credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  algorithm: text("algorithm").notNull().default("argon2id"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  passwordUpdatedAt: timestamp("password_updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const webauthnCredentials = pgTable(
  "webauthn_credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull().unique(),
    publicKey: bytea("public_key").notNull(),
    counter: bigint("counter", { mode: "bigint" }).notNull().default(0n),
    deviceType: text("device_type"),
    backedUp: boolean("backed_up").notNull().default(false),
    transports: text("transports").array().notNull().default([]),
    friendlyName: text("friendly_name").notNull().default("Passkey"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_webauthn_credentials_user").on(table.userId)]
);

export const companionPairings = pgTable(
  "companion_pairings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    pairCode: text("pair_code"),
    deviceLabel: text("device_label"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_companion_pairings_board_expiry").on(table.boardId, table.expiresAt),
    index("idx_companion_pairings_user").on(table.userId, table.createdAt),
  ]
);

export const boardApprovals = pgTable(
  "board_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    frameId: text("frame_id"),
    approverUserId: uuid("approver_user_id").references(() => users.id, { onDelete: "set null" }),
    approverEmail: text("approver_email").notNull(),
    approverName: text("approver_name").notNull(),
    status: text("status").$type<BoardApprovalStatus>().notNull().default("approved"),
    note: text("note").notNull().default(""),
    snapshotSha256: text("snapshot_sha256").notNull(),
    signatureHmac: text("signature_hmac").notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_board_approvals_board_created").on(table.boardId, table.createdAt)]
);

export const guestOtpChallenges = pgTable(
  "guest_otp_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shareTokenId: uuid("share_token_id")
      .notNull()
      .references(() => boardShareTokens.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_guest_otp_share_email").on(table.shareTokenId, table.email, table.expiresAt),
  ]
);

export const calendarConnections = pgTable(
  "calendar_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<CalendarProvider>().notNull(),
    accountEmail: text("account_email"),
    encryptedTokens: bytea("encrypted_tokens").notNull(),
    status: text("status").$type<CalendarConnectionStatus>().notNull().default("active"),
    autoPrepEnabled: boolean("auto_prep_enabled").notNull().default(true),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("calendar_connections_user_provider_email_uidx").on(
      table.userId,
      table.provider,
      table.accountEmail
    ),
    index("idx_calendar_connections_org_user").on(table.orgId, table.userId),
  ]
);

export const orgSubscriptions = pgTable(
  "org_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    stripeSubscriptionId: text("stripe_subscription_id").unique(),
    stripeCustomerId: text("stripe_customer_id"),
    stripePriceId: text("stripe_price_id"),
    plan: text("plan").$type<SubscriptionPlan>().notNull().default("free"),
    billingInterval: text("billing_interval").$type<BillingInterval>().notNull().default("month"),
    status: text("status").$type<SubscriptionStatus>().notNull().default("active"),
    seatCount: integer("seat_count").notNull().default(1),
    currency: text("currency").notNull().default("eur"),
    unitAmountCents: integer("unit_amount_cents").notNull().default(0),
    vatRateBp: integer("vat_rate_bp").notNull().default(0),
    reverseCharge: boolean("reverse_charge").notNull().default(false),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    trialEnd: timestamp("trial_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_org_subscriptions_status").on(table.status, table.currentPeriodEnd)]
);

export const billingInvoices = pgTable(
  "billing_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => orgSubscriptions.id, {
      onDelete: "set null",
    }),
    stripeInvoiceId: text("stripe_invoice_id").unique(),
    invoiceNumber: text("invoice_number").notNull().unique(),
    status: text("status").$type<InvoiceStatus>().notNull().default("draft"),
    currency: text("currency").notNull().default("eur"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    vatId: text("vat_id"),
    reverseCharge: boolean("reverse_charge").notNull().default(false),
    billingCountry: text("billing_country"),
    hostedInvoiceUrl: text("hosted_invoice_url"),
    invoicePdfUrl: text("invoice_pdf_url"),
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_billing_invoices_org_created").on(table.orgId, table.createdAt)]
);

export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    purpose: text("purpose").$type<ConsentPurpose>().notNull(),
    granted: boolean("granted").notNull(),
    policyVersion: text("policy_version").notNull().default("1.0"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_consent_records_user_purpose").on(table.userId, table.purpose, table.createdAt),
    index("idx_consent_records_org_purpose").on(table.orgId, table.purpose, table.createdAt),
  ]
);

export const dsarJobs = pgTable(
  "dsar_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    userEmailHash: text("user_email_hash"),
    jobType: text("job_type").$type<DsarJobType>().notNull(),
    status: text("status").$type<DsarJobStatus>().notNull().default("pending"),
    artifactStorageKey: text("artifact_storage_key"),
    artifactExpiresAt: timestamp("artifact_expires_at", { withTimezone: true }),
    receiptJson: jsonb("receipt_json").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("idx_dsar_jobs_user_status").on(table.userId, table.status, table.requestedAt)]
);
