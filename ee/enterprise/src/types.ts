/**
 * Core-compatible enterprise interfaces.
 * Mirrors `@velocanvas/sync` (`EnterpriseFeature`, `AuditEventInput`,
 * `EnterpriseProvider`) structurally so `ee/enterprise/` compiles completely
 * standalone without coupling the core workspace to `ee/`.
 */

export type EnterpriseFeature = "saml" | "scim" | "audit_siem";

export type RawEnterpriseFeature = EnterpriseFeature | "audit";

export interface AuditEventInput {
  orgId: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  occurredAt?: number;
}

export interface EnterpriseProvider {
  isFeatureEnabled(feature: EnterpriseFeature): boolean;
  recordAuditEvent(event: AuditEventInput): Promise<void>;
  handleApiRequest(req: Request, slug: string[]): Promise<Response>;
}

export interface ControlRevocationEvent {
  type: "revoke_user" | "revoke_share";
  userId?: string;
  shareId?: string;
}

export type EnterpriseRole = "owner" | "admin" | "editor" | "commenter" | "viewer";
