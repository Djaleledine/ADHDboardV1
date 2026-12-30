import {
  buildAuthorizationUrl,
  generatePkcePair,
  isOidcProvider,
} from "@/lib/auth/oidc";
import { sanitizeRelativeRedirect } from "@/lib/auth/magic-link";
import { isRequestSecure, OIDC_COOKIE_NAME } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
): Promise<Response> {
  const { provider } = await context.params;
  if (!isOidcProvider(provider)) {
    return Response.json(
      { error: "unsupported_provider", message: `Unsupported OIDC provider: ${provider}` },
      { status: 400 }
    );
  }

  const reqUrl = new URL(req.url);
  const redirectTo = sanitizeRelativeRedirect(reqUrl.searchParams.get("redirectTo"), "/");
  const origin = (process.env.NEXT_PUBLIC_APP_URL?.trim() || reqUrl.origin).replace(/\/+$/, "");
  const redirectUri = `${origin}/api/auth/oidc/${provider}/callback`;

  const pkce = generatePkcePair();
  let authUrl: URL;
  try {
    authUrl = buildAuthorizationUrl(provider, {
      state: pkce.state,
      codeVerifier: pkce.codeVerifier,
      nonce: pkce.nonce,
      redirectUri,
    });
  } catch (err) {
    return Response.json(
      {
        error: "oidc_not_configured",
        message: err instanceof Error ? err.message : "OIDC provider is not configured",
      },
      { status: 503 }
    );
  }

  let sealedPayload: string;
  try {
    sealedPayload = encryptSecret(
      JSON.stringify({
        provider,
        state: pkce.state,
        codeVerifier: pkce.codeVerifier,
        nonce: pkce.nonce,
        redirectTo,
        redirectUri,
        iat: Math.floor(Date.now() / 1000),
      })
    ).toString("base64url");
  } catch (err) {
    return Response.json(
      {
        error: "oidc_encryption_unconfigured",
        message:
          err instanceof Error
            ? err.message
            : "Server encryption key is required for OIDC state protection",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const cookieParts = [
    `${OIDC_COOKIE_NAME}=${encodeURIComponent(sealedPayload)}`,
    "Path=/api/auth/oidc",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=600",
  ];
  if (isRequestSecure(req)) {
    cookieParts.push("Secure");
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      "Set-Cookie": cookieParts.join("; "),
      "Cache-Control": "no-store",
    },
  });
}
