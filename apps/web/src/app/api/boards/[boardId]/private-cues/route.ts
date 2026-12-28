import { z } from "zod";
import { validateCueRule, type CallCueRule } from "@velocanvas/sync";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DeleteCueSchema = z.object({
  ruleId: z.string().trim().min(1).max(128).optional(),
  clearAll: z.boolean().optional(),
});

interface PrivateCueRow {
  rule_key: string;
  label: string;
  trigger_type: "keyword" | "time" | "both";
  keywords: string[];
  synonyms: string[];
  trigger_at_sec: number | null;
  cooldown_sec: number;
  priority: number;
  target_node_id: string | null;
  private_note: string;
  enabled: boolean;
  user_id: string;
  updated_at: string | Date;
}

function rowToCueRule(row: PrivateCueRow): CallCueRule {
  return {
    id: row.rule_key,
    label: row.label,
    targetNodeId: row.target_node_id ?? "",
    visibility: "private",
    triggerType: row.trigger_type,
    phrases: Array.isArray(row.keywords) ? row.keywords : [],
    synonyms: Array.isArray(row.synonyms) ? row.synonyms : [],
    triggerAtSec: row.trigger_at_sec,
    priority: row.priority,
    cooldownMs: Math.max(500, row.cooldown_sec * 1000),
    autoSwitch: true,
    enabled: row.enabled,
    privateNotes: row.private_note || undefined,
    createdBy: row.user_id,
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { session, board } = await requireBoardPermission(req, boardId, "board:read");
    const { pool } = getDbClient();

    // Strictly scoped to authenticated user_id — collaborators can never read private cues.
    const res = await pool.query<PrivateCueRow>(
      `SELECT rule_key, label, trigger_type, keywords, synonyms, trigger_at_sec,
              cooldown_sec, priority, target_node_id, private_note, enabled, user_id, updated_at
       FROM private_cue_rules
       WHERE board_id = $1 AND user_id = $2
       ORDER BY priority DESC, updated_at DESC`,
      [board.id, session.userId]
    );

    return Response.json(
      { rules: res.rows.map(rowToCueRule) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

async function upsertPrivateCue(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { session, board } = await requireBoardPermission(req, boardId, "board:read");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const bodyRecord =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : null;
    const candidate = bodyRecord?.rule ?? rawBody;

    const validated = validateCueRule(candidate);
    if (!validated) {
      return Response.json(
        { error: "invalid_cue_rule", message: "Cue rule must include a valid targetNodeId" },
        { status: 400 }
      );
    }

    const cooldownSec = Math.max(1, Math.round(validated.cooldownMs / 1000));
    const { pool } = getDbClient();

    const res = await pool.query<PrivateCueRow>(
      `INSERT INTO private_cue_rules (
         board_id, user_id, rule_key, label, trigger_type, keywords, synonyms,
         trigger_at_sec, cooldown_sec, priority, target_node_id, private_note, enabled, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
       ON CONFLICT (board_id, user_id, rule_key) DO UPDATE SET
         label = EXCLUDED.label,
         trigger_type = EXCLUDED.trigger_type,
         keywords = EXCLUDED.keywords,
         synonyms = EXCLUDED.synonyms,
         trigger_at_sec = EXCLUDED.trigger_at_sec,
         cooldown_sec = EXCLUDED.cooldown_sec,
         priority = EXCLUDED.priority,
         target_node_id = EXCLUDED.target_node_id,
         private_note = EXCLUDED.private_note,
         enabled = EXCLUDED.enabled,
         updated_at = NOW()
       RETURNING rule_key, label, trigger_type, keywords, synonyms, trigger_at_sec,
                 cooldown_sec, priority, target_node_id, private_note, enabled, user_id, updated_at`,
      [
        board.id,
        session.userId,
        validated.id,
        validated.label,
        validated.triggerType,
        validated.phrases,
        validated.synonyms,
        validated.triggerAtSec,
        cooldownSec,
        validated.priority,
        validated.targetNodeId,
        validated.privateNotes ?? "",
        validated.enabled,
      ]
    );

    return Response.json(
      { rule: rowToCueRule(res.rows[0]!) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  return upsertPrivateCue(req, context);
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  return upsertPrivateCue(req, context);
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { session, board } = await requireBoardPermission(req, boardId, "board:read");

    const reqUrl = new URL(req.url);
    let ruleId = reqUrl.searchParams.get("ruleId")?.trim() || undefined;
    let clearAll = reqUrl.searchParams.get("clearAll") === "true";

    if (!ruleId && !clearAll) {
      try {
        const parsed = DeleteCueSchema.safeParse(await req.json());
        if (parsed.success) {
          ruleId = parsed.data.ruleId;
          clearAll = parsed.data.clearAll === true;
        }
      } catch {
        // Ignore empty body
      }
    }

    const { pool } = getDbClient();
    if (clearAll) {
      const res = await pool.query(
        `DELETE FROM private_cue_rules WHERE board_id = $1 AND user_id = $2`,
        [board.id, session.userId]
      );
      return Response.json({ ok: true, deleted: res.rowCount ?? 0 });
    }

    if (!ruleId) {
      return Response.json(
        { error: "missing_rule_id", message: "Provide ruleId or clearAll=true" },
        { status: 400 }
      );
    }

    const res = await pool.query(
      `DELETE FROM private_cue_rules WHERE board_id = $1 AND user_id = $2 AND rule_key = $3`,
      [board.id, session.userId, ruleId]
    );

    return Response.json({ ok: true, deleted: res.rowCount ?? 0 });
  } catch (err) {
    return authErrorResponse(err);
  }
}
