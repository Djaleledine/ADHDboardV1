import type { BoardRole } from "@velocanvas/sync";

/**
 * Single source of truth for organization and board RBAC roles,
 * re-exported directly from `@velocanvas/sync`.
 */
export type OrgRole = BoardRole;

export type PermissionAction =
  | "board:read"
  | "board:write"
  | "board:comment"
  | "board:share"
  | "board:delete"
  | "workspace:manage"
  | "org:manage_members"
  | "org:manage_sso"
  | "org:manage_billing";

export const ALL_ROLES: readonly OrgRole[] = [
  "viewer",
  "commenter",
  "editor",
  "admin",
  "owner",
] as const;

const ROLE_RANK: Readonly<Record<OrgRole, number>> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  admin: 4,
  owner: 5,
};

const ROLE_PERMISSIONS: Readonly<Record<OrgRole, ReadonlySet<PermissionAction>>> = {
  owner: new Set<PermissionAction>([
    "board:read",
    "board:write",
    "board:comment",
    "board:share",
    "board:delete",
    "workspace:manage",
    "org:manage_members",
    "org:manage_sso",
    "org:manage_billing",
  ]),
  admin: new Set<PermissionAction>([
    "board:read",
    "board:write",
    "board:comment",
    "board:share",
    "board:delete",
    "workspace:manage",
    "org:manage_members",
    "org:manage_sso",
  ]),
  editor: new Set<PermissionAction>([
    "board:read",
    "board:write",
    "board:comment",
    "board:share",
  ]),
  commenter: new Set<PermissionAction>(["board:read", "board:comment"]),
  viewer: new Set<PermissionAction>(["board:read"]),
};

export function hasPermission(role: OrgRole, action: PermissionAction): boolean {
  const allowed = ROLE_PERMISSIONS[role];
  return allowed ? allowed.has(action) : false;
}

/**
 * Computes the highest effective role between a user's organization-level
 * membership and board-level membership.
 */
export function effectiveBoardRole(
  orgRole: OrgRole | null,
  boardRole: OrgRole | null
): OrgRole | null {
  if (!orgRole && !boardRole) return null;
  if (!orgRole) return boardRole;
  if (!boardRole) return orgRole;
  return ROLE_RANK[orgRole] >= ROLE_RANK[boardRole] ? orgRole : boardRole;
}

export function isRoleAtLeast(role: OrgRole, minimum: OrgRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export function isValidRole(value: string): value is OrgRole {
  return Object.prototype.hasOwnProperty.call(ROLE_RANK, value);
}

export function getPermissionsForRole(role: OrgRole): readonly PermissionAction[] {
  return Array.from(ROLE_PERMISSIONS[role]);
}
