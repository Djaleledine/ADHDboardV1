import { exchangeCodeForProfile, isOidcProvider } from "@/lib/auth/oidc";
import { sanitizeRelativeRedirect } from "@/lib/auth/magic-link";
import {
  authErrorResponse,
  ensurePersonalWorkspaceForUser,
  isRequestSecure,
  issueSessionForUser,
  OIDC_COOKIE_NAME,
  parseCookieHeader,
} from "@/lib/auth/session";
import { timingSafeEqualStrings } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface OidcTxState {
  provider: string;
  state: string;
  codeVerifier: string;
  nonce?: string;
  redirectTo: string;
  redirectUri: string;
  iat: number;
}

function clearOidcCookie(secure: boolean): string {
  const parts = [
    `${OIDC_COOKIE_NAME}=`,
    "Path=/api/auth/oidc",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
): Promise<Response> {
  const secure = isRequestSecure(req);
  const { provider } = await context.params;
  if (!isOidcProvider(provider)) {
    return Response.json(
      { error: "unsupported_provider", message: `Unsupported OIDC provider: ${provider}` },
      { status: 400 }
    );
  }

  const reqUrl = new URL(req.url);
  const oauthError = reqUrl.searchParams.get("error");
  if (oauthError) {
    return Response.json(
      { error: "oidc_denied", message: reqUrl.searchParams.get("error_description") ?? oauthError },
      { status: 401, headers: { "Set-Cookie": clearOidcCookie(secure) } }
    );
  }

  const code = reqUrl.searchParams.get("code") ?? "";
  const state = reqUrl.searchParams.get("state") ?? "";
  if (!code || !state) {
    return Response.json(
      { error: "invalid_callback", message: "Missing authorization code or state" },
      { status: 400, headers: { "Set-Cookie": clearOidcCookie(secure) } }
    );
  }

  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const rawTx = cookies[OIDC_COOKIE_NAME];
  if (!rawTx) {
    return Response.json(
      { error: "missing_oidc_state", message: "OIDC state cookie missing or expired" },
      { status: 400, headers: { "Set-Cookie": clearOidcCookie(secure) } }
    );
  }

  let tx: OidcTxState;
  try {
    tx = JSON.parse(Buffer.from(rawTx, "base64url").toString("utf8")) as OidcTxState;
  } catch {
    return Response.json(
      { error: "corrupt_oidc_state", message: "Invalid OIDC state cookie" },
      { status: 400, headers: { "Set-Cookie": clearOidcCookie(secure) } }
    );
  }

  const ageSec = Math.floor(Date.now() / 1000) - Number(tx.iat ?? 0);
  if (
    tx.provider !== provider ||
    !tx.state ||
    !tx.codeVerifier ||
    ageSec > 600 ||
    !timingSafeEqualStrings(state, tx.state)
  ) {
    return Response.json(
      { error: "oidc_state_mismatch", message: "OIDC state verification failed" },
      { status: 401, headers: { "Set-Cookie": clearOidcCookie(secure) } }
    );
  }

  try {
    const profile = await exchangeCodeForProfile(provider, {
      code,
      codeVerifier: tx.codeVerifier,
      redirectUri: tx.redirectUri,
    });

    const provisioned = await ensurePersonalWorkspaceForUser({
      email: profile.email,
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      provider: profile.provider,
      externalId: profile.providerUserId,
    });

    const session = await issueSessionForUser({
      userId: provisioned.userId,
      email: provisioned.email,
      name: provisioned.name,
      orgId: provisioned.orgId,
      role: "owner",
      req,
    });

    const destination = sanitizeRelativeRedirect(tx.redirectTo, "/");
    const headers = new Headers();
    headers.set("Location", destination);
    headers.set("Cache-Control", "no-store");
    headers.append("Set-Cookie", clearOidcCookie(secure));
    headers.append("Set-Cookie", session.cookie);
    return new Response(null, { status: 302, headers });
  } catch (err) {
    return authErrorResponse(err);
  }
}
