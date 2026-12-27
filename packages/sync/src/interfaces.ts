/**
 * Shared core contracts for auth, RBAC, storage, and open-core enterprise hooks.
 * Kept strictly browser-safe with zero Node.js crypto or `ee/` imports.
 */

export type BoardRole = "owner" | "admin" | "editor" | "commenter" | "viewer";

const VALID_BOARD_ROLES: ReadonlySet<string> = new Set<BoardRole>([
  "owner",
  "admin",
  "editor",
  "commenter",
  "viewer",
]);

export function isBoardRole(value: unknown): value is BoardRole {
  return typeof value === "string" && VALID_BOARD_ROLES.has(value);
}

export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  orgId: string | null;
  role: BoardRole;
  token: string;
  expiresAt: number;
  mode: "local" | "ticket" | "saas";
}

export interface WsTicketPayload {
  jti: string;
  sub: string;
  roomId: string;
  role: BoardRole;
  iat: number;
  exp: number;
}

export interface CheckpointMetadata {
  id: string;
  label: string;
  createdAt: number;
  size: number;
}

export interface StorageAdapter {
  loadRoom(roomId: string): Promise<Uint8Array | null>;
  saveRoom(roomId: string, state: Uint8Array): Promise<void>;
  appendUpdate?(roomId: string, update: Uint8Array): Promise<void>;
  saveCheckpoint(
    roomId: string,
    state: Uint8Array,
    label?: string
  ): Promise<{ id: string; createdAt: number } | void>;
  listCheckpoints?(roomId: string): Promise<CheckpointMetadata[]>;
  loadCheckpoint?(roomId: string, checkpointId: string): Promise<Uint8Array | null>;
  healthCheck?(): Promise<boolean>;
}

function decodeBase64Url(segment: string): string | null {
  try {
    if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
      return null;
    }
    const padded = segment + "=".repeat((4 - (segment.length % 4)) % 4);
    const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
    if (typeof globalThis.atob === "function") {
      const binary = globalThis.atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    }
    const bufferCtor = (
      globalThis as unknown as {
        Buffer?: { from(input: string, enc: string): { toString(enc: string): string } };
      }
    ).Buffer;
    if (bufferCtor) {
      return bufferCtor.from(base64, "base64").toString("utf8");
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Decodes the payload segment of a `v1.<payload>.<sig>` ticket for display only.
 * NEVER trust the returned claims for authorization without server-side HMAC verification.
 */
export function parseTicketClaimsUnsafe(token: string): WsTicketPayload | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }
  const decoded = decodeBase64Url(parts[1]);
  if (!decoded) return null;
  try {
    const parsed: unknown = JSON.parse(decoded);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.jti !== "string" ||
      typeof obj.sub !== "string" ||
      typeof obj.roomId !== "string" ||
      !isBoardRole(obj.role) ||
      typeof obj.iat !== "number" ||
      !Number.isFinite(obj.iat) ||
      typeof obj.exp !== "number" ||
      !Number.isFinite(obj.exp)
    ) {
      return null;
    }
    return {
      jti: obj.jti,
      sub: obj.sub,
      roomId: obj.roomId,
      role: obj.role,
      iat: obj.iat,
      exp: obj.exp,
    };
  } catch {
    return null;
  }
}

export type EnterpriseFeature = "saml" | "scim" | "audit_siem";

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

/**
 * MIT core no-op implementation used whenever `ee/` is absent or disabled.
 */
export const noopEnterpriseProvider: EnterpriseProvider = {
  isFeatureEnabled(_feature: EnterpriseFeature): boolean {
    return false;
  },
  async recordAuditEvent(_event: AuditEventInput): Promise<void> {
    // No-op in community core without enterprise module
  },
  async handleApiRequest(_req: Request, _slug: string[]): Promise<Response> {
    return new Response(
      JSON.stringify({
        error: "enterprise_feature_unavailable",
        message: "This enterprise feature requires the VeloCanvas Enterprise module.",
      }),
      {
        status: 501,
        headers: { "Content-Type": "application/json" },
      }
    );
  },
};
