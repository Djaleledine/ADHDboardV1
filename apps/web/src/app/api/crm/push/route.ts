import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClientOrNull } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { assertSafeExternalUrl, SsrfBlockedError } from "@/lib/security/ssrf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CrmPushSchema = z.object({
  provider: z.enum(["hubspot", "salesforce", "pipedrive", "linear", "jira"]),
  apiToken: z.string().trim().min(1).max(4096),
  baseUrl: z.string().trim().max(512).optional(),
  boardId: z.string().trim().max(128).optional(),
  orgId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(8_000),
  dealAmountEur: z.number().finite().min(0).max(100_000_000).optional(),
  externalTeamOrProjectKey: z.string().trim().max(128).optional(),
  actionItems: z.array(z.string().trim().min(1).max(300)).max(25).default([]),
});

const DEFAULT_ENDPOINTS: Record<
  z.infer<typeof CrmPushSchema>["provider"],
  string
> = {
  hubspot: "https://api.hubapi.com/crm/v3/objects/notes",
  salesforce: "https://login.salesforce.com/services/data/v60.0/sobjects/Task",
  pipedrive: "https://api.pipedrive.com/v1/notes",
  linear: "https://api.linear.app/graphql",
  jira: "https://api.atlassian.com/rest/api/3/issue",
};

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
}

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const rl = await checkRateLimit(`crm:${session.userId}`, 20, 60_000);
    if (!rl.allowed) {
      return Response.json(
        { error: "rate_limited", message: "Too many CRM push requests. Please retry shortly." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))),
          },
        }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json(
        { error: "invalid_json", message: "Invalid JSON body" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsed = CrmPushSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid CRM push payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const db = getDbClientOrNull();
    let verifiedOrgId: string | null = session.orgId ?? null;
    if (data.orgId) {
      if (!db) {
        return Response.json(
          { error: "db_unavailable", message: "Database is required to validate organization membership" },
          { status: 503, headers: { "Cache-Control": "no-store" } }
        );
      }
      const memberCheck = await db.pool.query<{ role: string }>(
        `SELECT role FROM org_memberships WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
        [data.orgId, session.userId]
      );
      if (!memberCheck.rows[0]) {
        return Response.json(
          { error: "org_access_denied", message: "Not a member of the requested organization" },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }
      verifiedOrgId = data.orgId;
    }

    const targetUrlRaw = data.baseUrl || DEFAULT_ENDPOINTS[data.provider];
    let safeUrl: URL;
    try {
      safeUrl = await assertSafeExternalUrl(targetUrlRaw);
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        return Response.json(
          { error: "blocked_url", message: err.message },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      throw err;
    }

    const bodyText = [
      data.title,
      "",
      data.summary,
      data.dealAmountEur !== undefined ? `\nDeal Amount (EUR): €${data.dealAmountEur}` : "",
      data.actionItems.length > 0
        ? `\nAction Items:\n${data.actionItems.map((i) => `- ${i}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    let requestBody: Record<string, unknown>;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (data.provider === "hubspot") {
      headers.Authorization = `Bearer ${data.apiToken}`;
      requestBody = {
        properties: {
          hs_note_body: bodyText,
          hs_timestamp: new Date().toISOString(),
        },
      };
    } else if (data.provider === "salesforce") {
      headers.Authorization = `Bearer ${data.apiToken}`;
      requestBody = {
        Subject: data.title,
        Description: bodyText,
        Status: "Completed",
      };
    } else if (data.provider === "pipedrive") {
      headers.Authorization = `Bearer ${data.apiToken}`;
      requestBody = {
        content: bodyText,
      };
    } else if (data.provider === "linear") {
      headers.Authorization = data.apiToken;
      requestBody = {
        query:
          "mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }",
        variables: {
          input: {
            title: data.title,
            description: bodyText,
            ...(data.externalTeamOrProjectKey
              ? { teamId: data.externalTeamOrProjectKey }
              : {}),
          },
        },
      };
    } else {
      headers.Authorization = `Bearer ${data.apiToken}`;
      requestBody = {
        fields: {
          project: { key: data.externalTeamOrProjectKey || "VC" },
          summary: data.title,
          description: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: bodyText }],
              },
            ],
          },
          issuetype: { name: "Task" },
        },
      };
    }

    let ok = false;
    let upstreamStatus = 0;
    let externalId: string | null = null;
    try {
      const upstream = await fetch(safeUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(requestBody),
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      });
      upstreamStatus = upstream.status;
      ok = upstream.ok;
      if (ok) {
        const resJson = (await upstream.json().catch(() => null)) as {
          id?: string | number;
          data?: { issueCreate?: { issue?: { identifier?: string; id?: string } } };
          key?: string;
        } | null;
        externalId =
          resJson?.key ??
          resJson?.data?.issueCreate?.issue?.identifier ??
          resJson?.data?.issueCreate?.issue?.id ??
          (resJson?.id !== undefined ? String(resJson.id) : null);
      }
    } catch {
      ok = false;
      upstreamStatus = 502;
    }

    if (db) {
      await db.pool
        .query(
          `INSERT INTO audit_logs (org_id, actor_user_id, actor_email, action, target_type, target_id, outcome, severity, ip_address, user_agent, metadata)
           VALUES ($1, $2, $3, 'crm.push', 'board', $4, $5, 3, $6, $7, $8::jsonb)`,
          [
            verifiedOrgId,
            session.userId,
            session.email,
            data.boardId ?? null,
            ok ? "success" : "failure",
            getClientIp(req),
            req.headers.get("user-agent"),
            JSON.stringify({
              provider: data.provider,
              targetOrigin: safeUrl.origin,
              upstreamStatus,
              externalId,
            }),
          ]
        )
        .catch(() => undefined);
    }

    if (!ok) {
      return Response.json(
        {
          error: "crm_push_failed",
          provider: data.provider,
          upstreamStatus,
          message: `Failed to push note/issue to ${data.provider} (HTTP ${upstreamStatus})`,
        },
        { status: upstreamStatus >= 400 && upstreamStatus < 500 ? upstreamStatus : 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        pushed: true,
        provider: data.provider,
        externalId,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
