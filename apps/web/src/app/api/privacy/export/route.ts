import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { exportUserDataBundle } from "@/lib/privacy/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();
    const bundle = await exportUserDataBundle(pool, session.userId);
    const dateStamp = new Date().toISOString().slice(0, 10);

    return new Response(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="velocanvas-gdpr-export-${dateStamp}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
