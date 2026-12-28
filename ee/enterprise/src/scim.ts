import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { ControlRevocationEvent, EnterpriseRole } from "./types.js";

const SCIM_USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
const SCIM_GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
const SCIM_LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
const SCIM_PATCH_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:PatchOp";
const SCIM_ERROR_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error";

export interface ScimUserRecord {
  id: string;
  orgId: string;
  email: string;
  name: string;
  externalId: string | null;
  active: boolean;
  role: EnterpriseRole;
  createdAt: string;
  updatedAt: string;
}

export interface ScimGroupRecord {
  id: string;
  orgId: string;
  displayName: string;
  externalId: string | null;
  memberIds: string[];
  mappedRole: EnterpriseRole;
  createdAt: string;
  updatedAt: string;
}

export interface ScimStore {
  createUser(
    orgId: string,
    input: { email: string; name: string; externalId: string | null; active: boolean; role: EnterpriseRole }
  ): Promise<ScimUserRecord>;
  getUser(orgId: string, userId: string): Promise<ScimUserRecord | null>;
  listUsers(orgId: string): Promise<ScimUserRecord[]>;
  updateUser(
    orgId: string,
    userId: string,
    patch: Partial<Pick<ScimUserRecord, "email" | "name" | "externalId" | "active" | "role">>
  ): Promise<ScimUserRecord | null>;
  disableUserAndRevokeSessions(orgId: string, userId: string): Promise<ScimUserRecord | null>;
  createGroup(
    orgId: string,
    input: { displayName: string; externalId: string | null; memberIds: string[]; mappedRole: EnterpriseRole }
  ): Promise<ScimGroupRecord>;
  getGroup(orgId: string, groupId: string): Promise<ScimGroupRecord | null>;
  listGroups(orgId: string): Promise<ScimGroupRecord[]>;
  updateGroup(
    orgId: string,
    groupId: string,
    patch: Partial<Pick<ScimGroupRecord, "displayName" | "memberIds" | "mappedRole">>
  ): Promise<ScimGroupRecord | null>;
  verifyScimTokenHash(tokenHashHex: string): Promise<{ orgId: string } | null>;
}

const ScimCreateUserSchema = z.object({
  schemas: z.array(z.string()).optional(),
  userName: z.string().min(3),
  externalId: z.string().optional(),
  displayName: z.string().optional(),
  active: z.boolean().optional().default(true),
  name: z
    .object({
      formatted: z.string().optional(),
      givenName: z.string().optional(),
      familyName: z.string().optional(),
    })
    .optional(),
  emails: z
    .array(
      z.object({
        value: z.string().email(),
        primary: z.boolean().optional(),
        type: z.string().optional(),
      })
    )
    .optional(),
});

const ScimPatchSchema = z.object({
  schemas: z.array(z.string()).optional(),
  Operations: z.array(
    z.object({
      op: z.string(),
      path: z.string().optional(),
      value: z.unknown().optional(),
    })
  ),
});

const ScimCreateGroupSchema = z.object({
  schemas: z.array(z.string()).optional(),
  displayName: z.string().min(1),
  externalId: z.string().optional(),
  members: z
    .array(
      z.object({
        value: z.string().min(1),
        display: z.string().optional(),
      })
    )
    .optional()
    .default([]),
});

export interface ScimHandlerOptions {
  store: ScimStore;
  onRevokeUser?: (event: ControlRevocationEvent & { type: "revoke_user"; userId: string }) => Promise<void>;
  defaultRole?: EnterpriseRole;
}

function hashToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

function scimResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/scim+json; charset=utf-8" },
  });
}

function scimError(status: number, detail: string, scimType?: string): Response {
  return scimResponse(
    {
      schemas: [SCIM_ERROR_SCHEMA],
      status: String(status),
      scimType,
      detail,
    },
    status
  );
}

function toScimUserResource(user: ScimUserRecord): Record<string, unknown> {
  return {
    schemas: [SCIM_USER_SCHEMA],
    id: user.id,
    externalId: user.externalId ?? undefined,
    userName: user.email,
    displayName: user.name,
    name: { formatted: user.name },
    emails: [{ value: user.email, primary: true, type: "work" }],
    active: user.active,
    meta: {
      resourceType: "User",
      created: user.createdAt,
      lastModified: user.updatedAt,
    },
  };
}

function toScimGroupResource(group: ScimGroupRecord): Record<string, unknown> {
  return {
    schemas: [SCIM_GROUP_SCHEMA],
    id: group.id,
    externalId: group.externalId ?? undefined,
    displayName: group.displayName,
    members: group.memberIds.map((id) => ({ value: id })),
    meta: {
      resourceType: "Group",
      created: group.createdAt,
      lastModified: group.updatedAt,
    },
  };
}

export function verifyStaticScimBearer(rawBearer: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashToken(rawBearer), "hex");
  const expected = Buffer.from(expectedHashHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export class ScimHandler {
  private readonly store: ScimStore;
  private readonly onRevokeUser?: (
    event: ControlRevocationEvent & { type: "revoke_user"; userId: string }
  ) => Promise<void>;
  private readonly defaultRole: EnterpriseRole;

  constructor(options: ScimHandlerOptions) {
    this.store = options.store;
    this.onRevokeUser = options.onRevokeUser;
    this.defaultRole = options.defaultRole ?? "viewer";
  }

  async createUser(orgId: string, rawBody: unknown): Promise<ScimUserRecord> {
    const parsed = ScimCreateUserSchema.parse(rawBody);
    const primaryEmail =
      parsed.emails?.find((e) => e.primary)?.value ?? parsed.emails?.[0]?.value ?? parsed.userName;
    const displayName =
      parsed.displayName ||
      parsed.name?.formatted ||
      [parsed.name?.givenName, parsed.name?.familyName].filter(Boolean).join(" ").trim() ||
      primaryEmail.split("@")[0] ||
      primaryEmail;

    return this.store.createUser(orgId, {
      email: primaryEmail.toLowerCase(),
      name: displayName,
      externalId: parsed.externalId ?? null,
      active: parsed.active,
      role: this.defaultRole,
    });
  }

  async patchUser(orgId: string, userId: string, rawBody: unknown): Promise<ScimUserRecord | null> {
    const parsed = ScimPatchSchema.parse(rawBody);
    const patch: Partial<Pick<ScimUserRecord, "email" | "name" | "externalId" | "active">> = {};

    for (const op of parsed.Operations) {
      const action = op.op.toLowerCase();
      if (action !== "replace" && action !== "add") continue;

      const path = (op.path ?? "").toLowerCase();
      if (!path && op.value && typeof op.value === "object" && !Array.isArray(op.value)) {
        const obj = op.value as Record<string, unknown>;
        if (typeof obj.active === "boolean") patch.active = obj.active;
        if (typeof obj.displayName === "string") patch.name = obj.displayName;
        if (typeof obj.userName === "string") patch.email = obj.userName.toLowerCase();
        if (typeof obj.externalId === "string") patch.externalId = obj.externalId;
        continue;
      }

      if (path === "active" && typeof op.value === "boolean") {
        patch.active = op.value;
      } else if (path === "displayname" && typeof op.value === "string") {
        patch.name = op.value;
      } else if (path === "username" && typeof op.value === "string") {
        patch.email = op.value.toLowerCase();
      } else if (path === "externalid" && typeof op.value === "string") {
        patch.externalId = op.value;
      } else if (path === "name.formatted" && typeof op.value === "string") {
        patch.name = op.value;
      }
    }

    if (patch.active === false) {
      return this.deprovisionUser(orgId, userId);
    }

    return this.store.updateUser(orgId, userId, patch);
  }

  async deprovisionUser(orgId: string, userId: string): Promise<ScimUserRecord | null> {
    const updated = await this.store.disableUserAndRevokeSessions(orgId, userId);
    if (!updated) return null;
    await this.onRevokeUser?.({ type: "revoke_user", userId: updated.id });
    return updated;
  }

  async createGroup(orgId: string, rawBody: unknown): Promise<ScimGroupRecord> {
    const parsed = ScimCreateGroupSchema.parse(rawBody);
    const memberIds = Array.from(new Set(parsed.members.map((m) => m.value)));
    return this.store.createGroup(orgId, {
      displayName: parsed.displayName,
      externalId: parsed.externalId ?? null,
      memberIds,
      mappedRole: this.defaultRole,
    });
  }

  async patchGroup(orgId: string, groupId: string, rawBody: unknown): Promise<ScimGroupRecord | null> {
    const existing = await this.store.getGroup(orgId, groupId);
    if (!existing) return null;

    const parsed = ScimPatchSchema.parse(rawBody);
    let displayName = existing.displayName;
    const members = new Set(existing.memberIds);

    for (const op of parsed.Operations) {
      const action = op.op.toLowerCase();
      const path = (op.path ?? "").toLowerCase();

      if (path === "displayname" && typeof op.value === "string" && (action === "replace" || action === "add")) {
        displayName = op.value;
      } else if (path === "members" || path.startsWith("members[")) {
        if (action === "add" && Array.isArray(op.value)) {
          for (const item of op.value) {
            if (item && typeof item === "object" && "value" in item && typeof item.value === "string") {
              members.add(item.value);
            }
          }
        } else if (action === "replace" && Array.isArray(op.value)) {
          members.clear();
          for (const item of op.value) {
            if (item && typeof item === "object" && "value" in item && typeof item.value === "string") {
              members.add(item.value);
            }
          }
        } else if (action === "remove") {
          const match = /value eq "([^"]+)"/i.exec(op.path ?? "");
          if (match?.[1]) {
            members.delete(match[1]);
          } else if (Array.isArray(op.value)) {
            for (const item of op.value) {
              if (item && typeof item === "object" && "value" in item && typeof item.value === "string") {
                members.delete(item.value);
              }
            }
          }
        }
      }
    }

    return this.store.updateGroup(orgId, groupId, {
      displayName,
      memberIds: Array.from(members),
    });
  }

  async handleRequest(req: Request, subPath: string[]): Promise<Response> {
    const authHeader = req.headers.get("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match?.[1]) {
      return scimError(401, "Missing SCIM bearer token");
    }

    const tokenInfo = await this.store.verifyScimTokenHash(hashToken(match[1].trim()));
    if (!tokenInfo) {
      return scimError(401, "Invalid or revoked SCIM bearer token");
    }
    const { orgId } = tokenInfo;
    const [resource, resourceId] = subPath;
    const method = req.method.toUpperCase();

    try {
      if (resource === "Users") {
        if (!resourceId && method === "GET") {
          const url = new URL(req.url);
          const filter = url.searchParams.get("filter") ?? "";
          const users = await this.store.listUsers(orgId);
          const filtered = filter
            ? users.filter((u) => {
                const m = /userName eq "([^"]+)"/i.exec(filter);
                return m?.[1] ? u.email.toLowerCase() === m[1].toLowerCase() : true;
              })
            : users;
          return scimResponse({
            schemas: [SCIM_LIST_SCHEMA],
            totalResults: filtered.length,
            startIndex: 1,
            itemsPerPage: filtered.length,
            Resources: filtered.map(toScimUserResource),
          });
        }

        if (!resourceId && method === "POST") {
          const body = await req.json();
          const created = await this.createUser(orgId, body);
          return scimResponse(toScimUserResource(created), 201);
        }

        if (resourceId && method === "GET") {
          const user = await this.store.getUser(orgId, resourceId);
          return user
            ? scimResponse(toScimUserResource(user))
            : scimError(404, `User ${resourceId} not found`);
        }

        if (resourceId && method === "PATCH") {
          const body = await req.json();
          const patched = await this.patchUser(orgId, resourceId, body);
          return patched
            ? scimResponse(toScimUserResource(patched))
            : scimError(404, `User ${resourceId} not found`);
        }

        if (resourceId && method === "DELETE") {
          const removed = await this.deprovisionUser(orgId, resourceId);
          if (!removed) return scimError(404, `User ${resourceId} not found`);
          return new Response(null, { status: 204 });
        }
      }

      if (resource === "Groups") {
        if (!resourceId && method === "GET") {
          const groups = await this.store.listGroups(orgId);
          return scimResponse({
            schemas: [SCIM_LIST_SCHEMA],
            totalResults: groups.length,
            startIndex: 1,
            itemsPerPage: groups.length,
            Resources: groups.map(toScimGroupResource),
          });
        }

        if (!resourceId && method === "POST") {
          const body = await req.json();
          const created = await this.createGroup(orgId, body);
          return scimResponse(toScimGroupResource(created), 201);
        }

        if (resourceId && method === "GET") {
          const group = await this.store.getGroup(orgId, resourceId);
          return group
            ? scimResponse(toScimGroupResource(group))
            : scimError(404, `Group ${resourceId} not found`);
        }

        if (resourceId && method === "PATCH") {
          const body = await req.json();
          const patched = await this.patchGroup(orgId, resourceId, body);
          return patched
            ? scimResponse(toScimGroupResource(patched))
            : scimError(404, `Group ${resourceId} not found`);
        }
      }

      return scimError(404, "SCIM resource not found");
    } catch (err) {
      if (err instanceof z.ZodError) {
        return scimError(400, err.issues.map((i) => i.message).join("; "), "invalidSyntax");
      }
      return scimError(500, err instanceof Error ? err.message : "Internal SCIM error");
    }
  }
}
