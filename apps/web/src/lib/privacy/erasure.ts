import crypto from "node:crypto";
import type { PgQueryRunner } from "../auth/magic-link.js";

export interface TxPoolLike extends PgQueryRunner {
  connect?: () => Promise<PgQueryRunner & { release: () => void }>;
}

export class ErasureError extends Error {
  public readonly status: 400 | 404 | 409;
  public readonly code: string;
  public readonly blockingOrgs?: Array<{ orgId: string; orgName: string; memberCount: number }>;

  constructor(params: {
    status: 400 | 404 | 409;
    code: string;
    message: string;
    blockingOrgs?: Array<{ orgId: string; orgName: string; memberCount: number }>;
  }) {
    super(params.message);
    this.name = "ErasureError";
    this.status = params.status;
    this.code = params.code;
    if (params.blockingOrgs) this.blockingOrgs = params.blockingOrgs;
  }
}

export interface ErasureReceipt {
  dsarJobId: string | null;
  erasedAt: string;
  userEmailHash: string;
  sessionsRevoked: number;
  wsTicketsRevoked: number;
  shareTokensRevoked: number;
  status: "completed";
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * GDPR Article 17 Right to Erasure.
 *
 * 1. Blocks with HTTP 409 `ownership_transfer_required` if the user is the sole `owner`
 *    of any organization with more than 1 member (preventing orphaned team boards).
 * 2. Inside a Postgres transaction, revokes all active desktop/mobile `sessions`,
 *    unconsumed `ws_tickets`, and user-created `board_share_tokens`, deletes auth
 *    credentials/passkeys, scrubs PII from `users`, and writes an anonymized receipt
 *    in `dsar_jobs` and `audit_logs`.
 */
export async function eraseUserAccount(
  pool: TxPoolLike,
  userId: string,
  confirmEmail: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {}
): Promise<ErasureReceipt> {
  const userRes = await pool.query<{ id: string; email: string; deleted_at: string | Date | null }>(
    `SELECT id, email, deleted_at FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );

  const user = userRes.rows[0];
  if (!user) {
    throw new ErasureError({
      status: 404,
      code: "user_not_found",
      message: "User account not found",
    });
  }

  if (user.email.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
    throw new ErasureError({
      status: 400,
      code: "email_confirmation_mismatch",
      message: "Confirmation email does not match the signed-in account",
    });
  }

  // Check sole-owner multi-member organization safeguard
  const soleOwnerRes = await pool.query<{
    org_id: string;
    org_name: string;
    member_count: string | number;
  }>(
    `SELECT o.id AS org_id,
            o.name AS org_name,
            (SELECT COUNT(*)::int FROM org_memberships m_all WHERE m_all.org_id = o.id) AS member_count
     FROM organizations o
     JOIN org_memberships m_self ON m_self.org_id = o.id AND m_self.user_id = $1 AND m_self.role = 'owner'
     WHERE (SELECT COUNT(*)::int FROM org_memberships m_own WHERE m_own.org_id = o.id AND m_own.role = 'owner') = 1
       AND (SELECT COUNT(*)::int FROM org_memberships m_all WHERE m_all.org_id = o.id) > 1`,
    [userId]
  );

  if (soleOwnerRes.rows.length > 0) {
    const blockingOrgs = soleOwnerRes.rows.map((r) => ({
      orgId: r.org_id,
      orgName: r.org_name,
      memberCount: Number(r.member_count),
    }));
    const emailHash = sha256Hex(user.email.toLowerCase());
    await pool.query(
      `INSERT INTO dsar_jobs (user_id, user_email_hash, job_type, status, error_message, receipt_json)
       VALUES ($1, $2, 'erasure', 'blocked', $3, $4::jsonb)`,
      [
        userId,
        emailHash,
        "ownership_transfer_required",
        JSON.stringify({ blockingOrgs }),
      ]
    ).catch(() => undefined);

    throw new ErasureError({
      status: 409,
      code: "ownership_transfer_required",
      message:
        "You are the sole owner of one or more shared organizations. Transfer ownership to another member before deleting your account.",
      blockingOrgs,
    });
  }

  const emailHash = sha256Hex(user.email.toLowerCase());
  const anonymizedEmail = `deleted-${userId}@erased.velocanvas.invalid`;
  const erasedAt = new Date().toISOString();

  const client = pool.connect ? await pool.connect() : null;
  const runner: PgQueryRunner = client ?? pool;

  try {
    await runner.query("BEGIN");

    const sessionsRes = await runner.query(
      `UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
    const ticketsRes = await runner.query(
      `UPDATE ws_tickets SET consumed_at = NOW() WHERE user_id = $1 AND consumed_at IS NULL`,
      [userId]
    );
    const shareRes = await runner.query(
      `UPDATE board_share_tokens SET revoked_at = NOW() WHERE created_by = $1 AND revoked_at IS NULL`,
      [userId]
    );

    await runner.query(`DELETE FROM user_credentials WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM webauthn_credentials WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM companion_pairings WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM calendar_connections WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM private_cue_rules WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM org_memberships WHERE user_id = $1`, [userId]);
    await runner.query(`DELETE FROM board_memberships WHERE user_id = $1`, [userId]);

    await runner.query(
      `UPDATE users
       SET email = $2,
           name = 'Deleted User',
           avatar_url = NULL,
           external_id = NULL,
           disabled_at = NOW(),
           deleted_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [userId, anonymizedEmail]
    );

    const sessionsRevoked = sessionsRes.rowCount ?? 0;
    const wsTicketsRevoked = ticketsRes.rowCount ?? 0;
    const shareTokensRevoked = shareRes.rowCount ?? 0;

    const receiptPayload = {
      erasedAt,
      userEmailHash: emailHash,
      sessionsRevoked,
      wsTicketsRevoked,
      shareTokensRevoked,
      gdprArticle: "Art. 17",
    };

    const jobRes = await runner.query<{ id: string }>(
      `INSERT INTO dsar_jobs (user_id, user_email_hash, job_type, status, receipt_json, completed_at)
       VALUES (NULL, $1, 'erasure', 'completed', $2::jsonb, NOW())
       RETURNING id`,
      [emailHash, JSON.stringify(receiptPayload)]
    );

    await runner.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, target_type, target_id, outcome, severity, ip_address, user_agent, metadata)
       VALUES (NULL, NULL, 'gdpr.account_erased', 'user', $1, 'success', 5, $2, $3, $4::jsonb)`,
      [
        emailHash,
        meta.ipAddress ?? null,
        meta.userAgent ?? null,
        JSON.stringify({
          sessionsRevoked,
          wsTicketsRevoked,
          shareTokensRevoked,
        }),
      ]
    );

    await runner.query("COMMIT");

    return {
      dsarJobId: jobRes.rows[0]?.id ?? null,
      erasedAt,
      userEmailHash: emailHash,
      sessionsRevoked,
      wsTicketsRevoked,
      shareTokensRevoked,
      status: "completed",
    };
  } catch (err) {
    await runner.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client?.release();
  }
}
