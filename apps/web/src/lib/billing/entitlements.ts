import type { PgQueryRunner } from "../auth/magic-link.js";
import { PLANS_EUR, isPlanId, type PlanId } from "./stripe.js";

export type EntitlementAction =
  | "board:create"
  | "member:invite"
  | "storage:upload"
  | "feature:sso"
  | "feature:white_label"
  | "feature:dlp_watermark";

export class EntitlementError extends Error {
  public readonly status: 402 | 403 | 404;
  public readonly code: string;
  public readonly plan: PlanId;
  public readonly limit?: number;
  public readonly current?: number;

  constructor(params: {
    status: 402 | 403 | 404;
    code: string;
    message: string;
    plan: PlanId;
    limit?: number;
    current?: number;
  }) {
    super(params.message);
    this.name = "EntitlementError";
    this.status = params.status;
    this.code = params.code;
    this.plan = params.plan;
    if (params.limit !== undefined) this.limit = params.limit;
    if (params.current !== undefined) this.current = params.current;
  }
}

export interface OrgEntitlementState {
  orgId: string;
  plan: PlanId;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  seatLimit: number;
  boardLimit: number | null;
  storageLimitBytes: number;
  currentSeats: number;
  currentBoards: number;
  currentStorageBytes: number;
}

/**
 * Loads the active plan and resource usage for an organization.
 * Honors paid subscriptions through `current_period_end` even when `cancel_at_period_end = true`.
 */
export async function getOrgEntitlementState(
  pool: PgQueryRunner,
  orgId: string
): Promise<OrgEntitlementState> {
  const orgRes = await pool.query<{
    id: string;
    plan: string;
    seat_limit: number | null;
    storage_limit_bytes: string | number | null;
    sub_plan: string | null;
    sub_status: string | null;
    cancel_at_period_end: boolean | null;
    current_period_end: string | Date | null;
  }>(
    `SELECT o.id,
            o.plan,
            o.seat_limit,
            o.storage_limit_bytes,
            s.plan AS sub_plan,
            s.status AS sub_status,
            s.cancel_at_period_end,
            s.current_period_end
     FROM organizations o
     LEFT JOIN org_subscriptions s ON s.org_id = o.id
     WHERE o.id = $1
     LIMIT 1`,
    [orgId]
  );

  const row = orgRes.rows[0];
  if (!row) {
    throw new EntitlementError({
      status: 404,
      code: "org_not_found",
      message: "Organization not found",
      plan: "free",
    });
  }

  const periodEndMs = row.current_period_end ? new Date(row.current_period_end).getTime() : null;
  const subStillActive =
    row.sub_status === "active" ||
    row.sub_status === "trialing" ||
    (row.sub_status === "past_due" && periodEndMs !== null && periodEndMs > Date.now());
  const subExpired =
    row.sub_status === "canceled" ||
    (periodEndMs !== null && row.cancel_at_period_end === true && periodEndMs <= Date.now());

  const candidatePlan =
    subStillActive && !subExpired && row.sub_plan
      ? row.sub_plan
      : row.sub_plan && subExpired && row.plan !== "self_hosted" && row.plan !== "enterprise"
        ? "free"
        : row.plan;
  const resolvedPlan: PlanId = isPlanId(candidatePlan)
    ? candidatePlan
    : candidatePlan === "self_hosted"
      ? "enterprise"
      : "free";
  const planDef = PLANS_EUR[resolvedPlan];

  const [seatRes, boardRes, storageRes] = await Promise.all([
    pool.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt FROM org_memberships WHERE org_id = $1`,
      [orgId]
    ),
    pool.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt FROM boards WHERE org_id = $1 AND archived_at IS NULL`,
      [orgId]
    ),
    pool.query<{ total: string | number | null }>(
      `SELECT COALESCE(SUM(bo.byte_size), 0)::bigint AS total
       FROM blob_objects bo
       JOIN boards b ON b.id = bo.board_id
       WHERE b.org_id = $1`,
      [orgId]
    ),
  ]);

  return {
    orgId,
    plan: resolvedPlan,
    status: row.sub_status ?? "active",
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    currentPeriodEnd: row.current_period_end ? new Date(row.current_period_end).toISOString() : null,
    seatLimit: Math.max(planDef.seatLimit, Number(row.seat_limit ?? planDef.seatLimit)),
    boardLimit: planDef.boardLimit,
    storageLimitBytes: Math.max(
      planDef.storageLimitBytes,
      Number(row.storage_limit_bytes ?? planDef.storageLimitBytes)
    ),
    currentSeats: Number(seatRes.rows[0]?.cnt ?? 0),
    currentBoards: Number(boardRes.rows[0]?.cnt ?? 0),
    currentStorageBytes: Number(storageRes.rows[0]?.total ?? 0),
  };
}

/**
 * Enforces plan quotas (boards, seats, storage) and paid feature flags.
 * Throws `EntitlementError` with HTTP `402 payment_required` when limits are exceeded.
 */
export async function assertOrgEntitlement(
  pool: PgQueryRunner,
  orgId: string,
  action: EntitlementAction,
  deltaBytes = 0
): Promise<OrgEntitlementState> {
  const state = await getOrgEntitlementState(pool, orgId);
  const planDef = PLANS_EUR[state.plan];

  if (action === "board:create") {
    if (state.boardLimit !== null && state.currentBoards >= state.boardLimit) {
      throw new EntitlementError({
        status: 402,
        code: "payment_required",
        message: `Your ${planDef.name} plan allows up to ${state.boardLimit} active boards. Upgrade to Team for unlimited boards.`,
        plan: state.plan,
        limit: state.boardLimit,
        current: state.currentBoards,
      });
    }
  } else if (action === "member:invite") {
    if (state.currentSeats >= state.seatLimit) {
      throw new EntitlementError({
        status: 402,
        code: "payment_required",
        message: `Your ${planDef.name} plan allows up to ${state.seatLimit} seats. Upgrade your plan to invite more teammates.`,
        plan: state.plan,
        limit: state.seatLimit,
        current: state.currentSeats,
      });
    }
  } else if (action === "storage:upload") {
    const safeDelta = Math.max(0, Math.floor(deltaBytes));
    if (state.currentStorageBytes + safeDelta > state.storageLimitBytes) {
      throw new EntitlementError({
        status: 402,
        code: "payment_required",
        message: `Storage quota exceeded for your ${planDef.name} plan. Upgrade for additional EU storage.`,
        plan: state.plan,
        limit: state.storageLimitBytes,
        current: state.currentStorageBytes + safeDelta,
      });
    }
  } else if (action === "feature:sso" && !planDef.ssoEnabled) {
    throw new EntitlementError({
      status: 402,
      code: "payment_required",
      message: "SSO/SAML requires the Business or Enterprise plan.",
      plan: state.plan,
    });
  } else if (action === "feature:white_label" && !planDef.whiteLabelEnabled) {
    throw new EntitlementError({
      status: 402,
      code: "payment_required",
      message: "Agency White-Label branding requires the Business or Enterprise plan.",
      plan: state.plan,
    });
  } else if (action === "feature:dlp_watermark" && !planDef.dlpWatermarksEnabled) {
    throw new EntitlementError({
      status: 402,
      code: "payment_required",
      message: "DLP guest watermarks require the Business or Enterprise plan.",
      plan: state.plan,
    });
  }

  return state;
}
