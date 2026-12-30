import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { decryptCredentials } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface UpcomingMeeting {
  id: string;
  provider: string;
  title: string;
  startAt: string;
  endAt: string | null;
  attendees: string[];
  accountDomain: string | null;
  autoPrepEnabled: boolean;
}

function extractDomain(emails: string[], ownEmail: string): string | null {
  const ownDomain = ownEmail.split("@")[1]?.toLowerCase() ?? "";
  for (const email of emails) {
    const domain = email.split("@")[1]?.toLowerCase().trim();
    if (!domain || domain === ownDomain) continue;
    if (
      domain === "gmail.com" ||
      domain === "outlook.com" ||
      domain === "hotmail.com" ||
      domain === "yahoo.com" ||
      domain === "icloud.com"
    ) {
      continue;
    }
    return domain;
  }
  return null;
}

async function fetchGoogleEvents(
  accessToken: string,
  ownEmail: string,
  autoPrepEnabled: boolean
): Promise<UpcomingMeeting[]> {
  const now = new Date().toISOString();
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", now);
  url.searchParams.set("maxResults", "10");
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    items?: Array<{
      id?: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      attendees?: Array<{ email?: string }>;
    }>;
  } | null;

  return (data?.items ?? [])
    .filter((item) => item.id && (item.start?.dateTime || item.start?.date))
    .map((item) => {
      const attendees = (item.attendees ?? [])
        .map((a) => (typeof a.email === "string" ? a.email.trim().toLowerCase() : ""))
        .filter(Boolean);
      return {
        id: String(item.id),
        provider: "google_calendar",
        title: item.summary?.trim() || "Upcoming Meeting",
        startAt: String(item.start?.dateTime ?? item.start?.date),
        endAt: item.end?.dateTime ?? item.end?.date ?? null,
        attendees,
        accountDomain: extractDomain(attendees, ownEmail),
        autoPrepEnabled,
      };
    });
}

async function fetchOutlookEvents(
  accessToken: string,
  ownEmail: string,
  autoPrepEnabled: boolean
): Promise<UpcomingMeeting[]> {
  const startIso = new Date().toISOString();
  const endIso = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
  const url = new URL("https://graph.microsoft.com/v1.0/me/calendarView");
  url.searchParams.set("startDateTime", startIso);
  url.searchParams.set("endDateTime", endIso);
  url.searchParams.set("$top", "10");
  url.searchParams.set("$select", "id,subject,start,end,attendees");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    value?: Array<{
      id?: string;
      subject?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
      attendees?: Array<{ emailAddress?: { address?: string } }>;
    }>;
  } | null;

  return (data?.value ?? [])
    .filter((item) => item.id && item.start?.dateTime)
    .map((item) => {
      const attendees = (item.attendees ?? [])
        .map((a) => (typeof a.emailAddress?.address === "string" ? a.emailAddress.address.toLowerCase() : ""))
        .filter(Boolean);
      return {
        id: String(item.id),
        provider: "outlook_365",
        title: item.subject?.trim() || "Upcoming Meeting",
        startAt: String(item.start?.dateTime),
        endAt: item.end?.dateTime ?? null,
        attendees,
        accountDomain: extractDomain(attendees, ownEmail),
        autoPrepEnabled,
      };
    });
}

async function fetchCalComBookings(
  apiKey: string,
  ownEmail: string,
  autoPrepEnabled: boolean
): Promise<UpcomingMeeting[]> {
  const url = new URL("https://api.cal.com/v2/bookings");
  url.searchParams.set("status", "upcoming");
  url.searchParams.set("take", "10");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}`, "cal-api-version": "2024-08-13" },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    data?: Array<{
      uid?: string;
      id?: number | string;
      title?: string;
      start?: string;
      end?: string;
      attendees?: Array<{ email?: string }>;
    }>;
  } | null;

  return (data?.data ?? [])
    .filter((item) => (item.uid || item.id) && item.start)
    .map((item) => {
      const attendees = (item.attendees ?? [])
        .map((a) => (typeof a.email === "string" ? a.email.trim().toLowerCase() : ""))
        .filter(Boolean);
      return {
        id: String(item.uid ?? item.id),
        provider: "cal_com",
        title: item.title?.trim() || "Booked Call",
        startAt: String(item.start),
        endAt: item.end ?? null,
        attendees,
        accountDomain: extractDomain(attendees, ownEmail),
        autoPrepEnabled,
      };
    });
}

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const connRes = await pool.query<{
      id: string;
      provider: string;
      account_email: string | null;
      encrypted_tokens: Buffer;
      auto_prep_enabled: boolean;
    }>(
      `SELECT id, provider, account_email, encrypted_tokens, auto_prep_enabled
       FROM calendar_connections
       WHERE user_id = $1 AND status = 'active'
       ORDER BY created_at DESC`,
      [session.userId]
    );

    const events: UpcomingMeeting[] = [];
    const warnings: string[] = [];

    for (const conn of connRes.rows) {
      let creds: Record<string, string>;
      try {
        creds = decryptCredentials(conn.encrypted_tokens);
      } catch {
        warnings.push(`Unable to decrypt credentials for ${conn.provider}`);
        continue;
      }

      try {
        if (conn.provider === "google_calendar" && creds.accessToken) {
          events.push(
            ...(await fetchGoogleEvents(creds.accessToken, session.email, conn.auto_prep_enabled))
          );
        } else if (conn.provider === "outlook_365" && creds.accessToken) {
          events.push(
            ...(await fetchOutlookEvents(creds.accessToken, session.email, conn.auto_prep_enabled))
          );
        } else if (conn.provider === "cal_com" && creds.apiKey) {
          events.push(
            ...(await fetchCalComBookings(creds.apiKey, session.email, conn.auto_prep_enabled))
          );
        }
      } catch {
        warnings.push(`Failed to fetch events from ${conn.provider}`);
      }
    }

    events.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

    return Response.json(
      {
        connections: connRes.rows.map((c) => ({
          id: c.id,
          provider: c.provider,
          accountEmail: c.account_email,
          autoPrepEnabled: c.auto_prep_enabled,
        })),
        events,
        ...(warnings.length > 0 ? { warnings } : {}),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
