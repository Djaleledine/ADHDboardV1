import { getDbClientOrNull } from "@/lib/db";
import {
  buildSlackUnfurlAttachment,
  verifySlackRequest,
} from "@/lib/integrations/slack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SlackEventPayload {
  type?: string;
  challenge?: string;
  event?: {
    type?: string;
    channel?: string;
    message_ts?: string;
    links?: Array<{ url?: string; domain?: string }>;
  };
}

function extractBoardRefFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const match = parsed.pathname.match(/\/(?:room|boards)\/([A-Za-z0-9_-]+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<Response> {
  const signingSecret = process.env.SLACK_SIGNING_SECRET?.trim() ?? "";
  if (!signingSecret) {
    return Response.json(
      { error: "slack_not_configured", message: "SLACK_SIGNING_SECRET is not configured" },
      { status: 503 }
    );
  }

  // Read raw body BEFORE parsing JSON so HMAC verification covers exact wire bytes.
  const rawBody = await req.text();
  const timestampHeader = req.headers.get("x-slack-request-timestamp") ?? "";
  const signatureHeader = req.headers.get("x-slack-signature") ?? "";

  if (!verifySlackRequest(signingSecret, timestampHeader, rawBody, signatureHeader)) {
    return Response.json(
      { error: "invalid_slack_signature", message: "Invalid or expired Slack request signature" },
      { status: 401 }
    );
  }

  let payload: SlackEventPayload;
  try {
    payload = JSON.parse(rawBody) as SlackEventPayload;
  } catch {
    return Response.json({ error: "invalid_json", message: "Invalid JSON payload" }, { status: 400 });
  }

  // Slack URL verification handshake
  if (payload.type === "url_verification" && typeof payload.challenge === "string") {
    return Response.json({ challenge: payload.challenge }, { status: 200 });
  }

  if (payload.event?.type === "link_shared" && Array.isArray(payload.event.links)) {
    const unfurls: Record<string, unknown> = {};
    const dbClient = getDbClientOrNull();

    for (const link of payload.event.links.slice(0, 10)) {
      if (!link.url) continue;
      const boardRef = extractBoardRefFromUrl(link.url);
      if (!boardRef) continue;

      let visibility: "private" | "workspace" | "org" = "private";
      let title: string | undefined;

      if (dbClient) {
        const res = await dbClient.pool.query<{
          title: string;
          visibility: "private" | "workspace" | "org";
        }>(
          `SELECT title, visibility
           FROM boards
           WHERE (id::text = $1 OR room_id = $1) AND archived_at IS NULL
           LIMIT 1`,
          [boardRef]
        );
        const row = res.rows[0];
        if (row) {
          visibility = row.visibility;
          // Never pass private board titles into unauthenticated Slack link unfurls.
          if (row.visibility !== "private") {
            title = row.title;
          }
        }
      }

      unfurls[link.url] = buildSlackUnfurlAttachment({
        boardId: boardRef,
        boardUrl: link.url,
        visibility,
        hasMembership: false,
        title,
      });
    }

    return Response.json({ ok: true, unfurls }, { status: 200 });
  }

  return Response.json({ ok: true }, { status: 200 });
}
