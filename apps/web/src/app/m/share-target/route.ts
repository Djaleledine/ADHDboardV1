import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SHARED_TEXT_LEN = 1200;

/**
 * Handles OS Share Sheet POST requests (Android Web Share Target / multipart or URL-encoded)
 * and redirects cleanly (303) to `/m/capture?mode=note&shared=...` with sanitized text.
 */
export async function POST(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const contentType = req.headers.get("content-type") ?? "";
  const parts: string[] = [];

  try {
    if (
      contentType.includes("multipart/form-data") ||
      contentType.includes("application/x-www-form-urlencoded")
    ) {
      const formData = await req.formData();
      const title = formData.get("title");
      const text = formData.get("text");
      const sharedUrl = formData.get("url");
      const media = formData.get("media");

      if (typeof title === "string" && title.trim()) parts.push(title.trim());
      if (typeof text === "string" && text.trim()) parts.push(text.trim());
      if (typeof sharedUrl === "string" && sharedUrl.trim()) parts.push(sharedUrl.trim());
      if (media && typeof media === "object" && "name" in media && typeof media.name === "string") {
        parts.push(`[Shared file: ${media.name}]`);
      }
    }
  } catch {
    // Gracefully redirect to capture studio even if body parsing fails
  }

  const combined = parts.join("\n").slice(0, MAX_SHARED_TEXT_LEN).trim();
  const redirectTarget = new URL("/m/capture", url.origin);
  redirectTarget.searchParams.set("mode", "note");
  if (combined) {
    redirectTarget.searchParams.set("shared", combined);
  }

  return NextResponse.redirect(redirectTarget, { status: 303 });
}
