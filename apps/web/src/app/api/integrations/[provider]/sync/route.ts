import { z } from "zod";
import type { IntegrationCardPatch, IntegrationProvider } from "@velocanvas/sync";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import {
  GitHubIssuesCardAdapter,
  verifyGitHubWebhookSignature,
} from "@/lib/integrations/github";
import { JiraCardAdapter, verifyJiraWebhookSignature } from "@/lib/integrations/jira";
import { LinearCardAdapter, verifyLinearWebhookSignature } from "@/lib/integrations/linear";
import { SlackNotificationAdapter, verifySlackRequest } from "@/lib/integrations/slack";
import { INTEGRATION_ORIGINS, isEchoOrigin } from "@/lib/integrations/sync-service";
import { decryptCredentials, decryptSecret } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_PROVIDERS: ReadonlySet<string> = new Set<IntegrationProvider>([
  "jira",
  "linear",
  "github",
  "slack",
]);

const ManualSyncSchema = z.object({
  boardId: z.string().trim().min(1).max(128),
  connectionId: z.string().uuid(),
  direction: z.enum(["pull", "push"]).default("pull"),
  externalId: z.string().trim().min(1).max(256).optional(),
  nodeId: z.string().trim().min(1).max(256).optional(),
  origin: z.string().max(128).optional(),
  patch: z
    .object({
      title: z.string().max(255).optional(),
      body: z.string().max(16_000).optional(),
      status: z.string().max(64).optional(),
      labels: z.array(z.string().max(64)).max(50).optional(),
    })
    .optional(),
});

function buildAdapter(
  provider: IntegrationProvider,
  baseUrl: string | null,
  creds: Record<string, string>
) {
  switch (provider) {
    case "jira":
      return new JiraCardAdapter({
        baseUrl: baseUrl || creds.baseUrl || "",
        email: creds.email,
        apiToken: creds.apiToken,
        bearerToken: creds.bearerToken,
      });
    case "linear":
      return new LinearCardAdapter({
        apiKey: creds.apiKey ?? "",
        endpointUrl: baseUrl || undefined,
      });
    case "github":
      return new GitHubIssuesCardAdapter({
        token: creds.token ?? creds.apiToken ?? "",
        apiBaseUrl: baseUrl || undefined,
        defaultRepo: creds.defaultRepo,
      });
    case "slack":
      return new SlackNotificationAdapter({
        botToken: creds.botToken ?? creds.token ?? "",
        defaultChannel: creds.defaultChannel,
      });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ provider: string }> }
): Promise<Response> {
  const { provider: rawProvider } = await context.params;
  if (!VALID_PROVIDERS.has(rawProvider)) {
    return Response.json(
      { error: "unsupported_provider", message: `Unsupported integration provider: ${rawProvider}` },
      { status: 400 }
    );
  }
  const provider = rawProvider as IntegrationProvider;

  // Inbound provider webhook path (verified via raw body signature before JSON parse)
  const webhookConnectionId = new URL(req.url).searchParams.get("webhookConnectionId")?.trim();
  if (webhookConnectionId) {
    const rawBody = await req.text();
    try {
      const { pool } = getDbClient();
      const connRes = await pool.query<{
        id: string;
        org_id: string;
        webhook_secret_encrypted: Buffer | null;
      }>(
        `SELECT id, org_id, webhook_secret_encrypted
         FROM integration_connections
         WHERE id = $1 AND provider = $2 AND status = 'active'
         LIMIT 1`,
        [webhookConnectionId, provider]
      );
      const conn = connRes.rows[0];
      if (!conn || !conn.webhook_secret_encrypted) {
        return Response.json(
          { error: "webhook_not_configured", message: "Integration webhook not found" },
          { status: 404 }
        );
      }

      const secret = decryptSecret(conn.webhook_secret_encrypted);
      let verified = false;
      if (provider === "github") {
        verified = verifyGitHubWebhookSignature(
          secret,
          rawBody,
          req.headers.get("x-hub-signature-256") ?? ""
        );
      } else if (provider === "linear") {
        verified = verifyLinearWebhookSignature(
          secret,
          rawBody,
          req.headers.get("linear-signature") ?? ""
        );
      } else if (provider === "jira") {
        verified = verifyJiraWebhookSignature(
          secret,
          rawBody,
          req.headers.get("x-hub-signature") ?? ""
        );
      } else {
        verified = verifySlackRequest(
          secret,
          req.headers.get("x-slack-request-timestamp") ?? "",
          rawBody,
          req.headers.get("x-slack-signature") ?? ""
        );
      }

      if (!verified) {
        return Response.json(
          { error: "invalid_signature", message: "Webhook signature verification failed" },
          { status: 401 }
        );
      }

      // Suppress echoes that originated from VeloCanvas itself
      const echoHeader = req.headers.get("x-velocanvas-origin");
      if (isEchoOrigin(echoHeader, provider)) {
        return Response.json({ ok: true, applied: false, echoSuppressed: true });
      }

      return Response.json({
        ok: true,
        provider,
        origin: INTEGRATION_ORIGINS[provider],
        receivedBytes: rawBody.length,
      });
    } catch (err) {
      return authErrorResponse(err);
    }
  }

  // Authenticated manual pull/push sync path
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = ManualSyncSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid sync request" },
        { status: 400 }
      );
    }

    const { board } = await requireBoardPermission(
      req,
      parsed.data.boardId,
      parsed.data.direction === "push" ? "board:write" : "board:read"
    );

    if (parsed.data.direction === "push" && isEchoOrigin(parsed.data.origin, provider)) {
      return Response.json({
        ok: true,
        applied: false,
        echoSuppressed: true,
        origin: INTEGRATION_ORIGINS[provider],
      });
    }

    const { pool } = getDbClient();
    const connRes = await pool.query<{
      id: string;
      org_id: string;
      base_url: string | null;
      encrypted_creds: Buffer;
      status: string;
    }>(
      `SELECT id, org_id, base_url, encrypted_creds, status
       FROM integration_connections
       WHERE id = $1 AND org_id = $2 AND provider = $3
       LIMIT 1`,
      [parsed.data.connectionId, board.orgId, provider]
    );

    const conn = connRes.rows[0];
    if (!conn || conn.status !== "active") {
      return Response.json(
        { error: "connection_not_found", message: "Active integration connection not found" },
        { status: 404 }
      );
    }

    const creds = decryptCredentials(conn.encrypted_creds);
    const adapter = buildAdapter(provider, conn.base_url, creds);

    if (parsed.data.direction === "pull") {
      if (!parsed.data.externalId) {
        return Response.json(
          { error: "missing_external_id", message: "externalId is required for pull sync" },
          { status: 400 }
        );
      }

      const snapshot = await adapter.fetchItem(parsed.data.externalId);
      const targetNodeId = parsed.data.nodeId ?? `ext-${provider}-${snapshot.externalId}`;

      await pool.query(
        `INSERT INTO integration_links (
           connection_id, board_id, node_id, provider, external_id, external_url, external_updated_at, last_synced_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (connection_id, external_id) DO UPDATE SET
           node_id = EXCLUDED.node_id,
           external_url = EXCLUDED.external_url,
           external_updated_at = EXCLUDED.external_updated_at,
           last_synced_at = NOW()`,
        [
          conn.id,
          board.id,
          targetNodeId,
          provider,
          snapshot.externalId,
          snapshot.url,
          new Date(snapshot.externalUpdatedAt).toISOString(),
        ]
      );

      return Response.json({
        ok: true,
        direction: "pull",
        origin: INTEGRATION_ORIGINS[provider],
        snapshot,
        nodeId: targetNodeId,
      });
    }

    // Push direction
    if (!parsed.data.nodeId || !parsed.data.patch) {
      return Response.json(
        { error: "missing_push_fields", message: "nodeId and patch are required for push sync" },
        { status: 400 }
      );
    }

    const linkRes = await pool.query<{ external_id: string }>(
      `SELECT external_id
       FROM integration_links
       WHERE connection_id = $1 AND board_id = $2 AND node_id = $3 AND provider = $4
       LIMIT 1`,
      [conn.id, board.id, parsed.data.nodeId, provider]
    );
    const externalId = linkRes.rows[0]?.external_id ?? parsed.data.externalId;
    if (!externalId) {
      return Response.json(
        { error: "link_not_found", message: "No linked external item found for this card" },
        { status: 404 }
      );
    }

    const patch: IntegrationCardPatch = parsed.data.patch;
    await adapter.pushUpdate(externalId, patch);

    await pool.query(
      `UPDATE integration_links SET last_synced_at = NOW()
       WHERE connection_id = $1 AND external_id = $2`,
      [conn.id, externalId]
    );

    return Response.json({
      ok: true,
      direction: "push",
      externalId,
      origin: INTEGRATION_ORIGINS[provider],
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
