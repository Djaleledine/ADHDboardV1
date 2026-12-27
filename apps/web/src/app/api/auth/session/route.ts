import { authErrorResponse, requireSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    return Response.json(
      {
        user: {
          id: session.userId,
          email: session.email,
          name: session.name,
          orgId: session.orgId,
          role: session.role,
        },
        expiresAt: new Date(session.expiresAt).toISOString(),
        mode: session.mode,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
