import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import {
  exchangeCodeForProfile,
  getOidcProviderConfig,
  isOidcProvider,
  type OidcProfile,
  type OidcProvider,
} from "@/lib/auth/oidc";
import { DEFAULT_SESSION_TTL_SEC } from "@/lib/auth/jwt";
import { sanitizeRelativeRedirect } from "@/lib/auth/magic-link";
import {
  appendSessionCookies,
  authErrorResponse,
  ensurePersonalWorkspaceForUser,
  isRequestSecure,
  issueSessionForUser,
  OIDC_COOKIE_NAME,
  parseCookieHeader,
} from "@/lib/auth/session";
import { decryptSecret, timingSafeEqualStrings } from "@/lib/security/crypto";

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

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getRemoteJwks(jwksUri: string): ReturnType<typeof createRemoteJWKSet> {
  let cached = jwksCache.get(jwksUri);
  if (!cached) {
    cached = createRemoteJWKSet(new URL(jwksUri));
    jwksCache.set(jwksUri, cached);
  }
  return cached;
}

function getProviderJwksUri(provider: OidcProvider): string | null {
  if (provider === "google") {
    return "https://www.googleapis.com/oauth2/v3/certs";
  }
  if (provider === "entra") {
    const tenantId = (process.env.ENTRA_TENANT_ID ?? "common").trim() || "common";
    return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/discovery/v2.0/keys`;
  }
  return null;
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

function oidcErrorJson(
  status: number,
  error: string,
  message: string,
  secure: boolean
): Response {
  return Response.json(
    { error, message },
    {
      status,
      headers: {
        "Set-Cookie": clearOidcCookie(secure),
        "Cache-Control": "no-store",
      },
    }
  );
}

function isValidBase64Url(value: string): boolean {
  return value.length > 0 && /^[A-Za-z0-9_-]+$/.test(value);
}

function validateEntraMultiTenantIssuer(payload: JWTPayload): boolean {
  const iss = typeof payload.iss === "string" ? payload.iss : "";
  const tid = typeof payload.tid === "string" ? payload.tid : "";
  if (!iss || !tid) return false;
  if (!/^[0-9a-f-]{36}$/i.test(tid)) return false;
  return iss.toLowerCase() === `https://login.microsoftonline.com/${tid.toLowerCase()}/v2.0`;
}

async function exchangeAndVerifyOidcProfile(
  provider: "google" | "entra",
  params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    expectedNonce: string;
    jwksUri: string;
  }
): Promise<{ profile: OidcProfile } | { error: string; message: string; status: 401 | 502 }> {
  const cfg = getOidcProviderConfig(provider);
  const tokenForm = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(cfg.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: tokenForm.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!tokenRes.ok) {
    return {
      error: "oidc_token_exchange_failed",
      message: `OIDC token exchange failed with status ${tokenRes.status}`,
      status: 502,
    };
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenData.id_token || typeof tokenData.id_token !== "string") {
    return {
      error: "missing_id_token",
      message: `OIDC provider "${provider}" did not return an id_token`,
      status: 401,
    };
  }

  const jwks = getRemoteJwks(params.jwksUri);
  const entraTenant = (process.env.ENTRA_TENANT_ID ?? "common").trim().toLowerCase();
  const isEntraMultiTenant =
    provider === "entra" &&
    (entraTenant === "common" || entraTenant === "organizations" || entraTenant === "consumers");

  let payload: JWTPayload;
  try {
    const verifyOptions =
      provider === "google"
        ? {
            audience: cfg.clientId,
            issuer: ["https://accounts.google.com", "accounts.google.com"],
          }
        : isEntraMultiTenant
          ? { audience: cfg.clientId }
          : {
              audience: cfg.clientId,
              issuer: `https://login.microsoftonline.com/${entraTenant}/v2.0`,
            };

    const verified = await jwtVerify(tokenData.id_token, jwks, verifyOptions);
    payload = verified.payload;
  } catch {
    return {
      error: "invalid_id_token",
      message: "OIDC id_token signature or claim verification failed",
      status: 401,
    };
  }

  if (isEntraMultiTenant && !validateEntraMultiTenantIssuer(payload)) {
    return {
      error: "invalid_id_token_issuer",
      message: "Entra ID token issuer does not match tenant claim",
      status: 401,
    };
  }

  const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!tokenNonce || !timingSafeEqualStrings(tokenNonce, params.expectedNonce)) {
    return {
      error: "oidc_nonce_mismatch",
      message: "OIDC id_token nonce verification failed",
      status: 401,
    };
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  if (!sub) {
    return {
      error: "invalid_id_token",
      message: "OIDC id_token is missing subject claim",
      status: 401,
    };
  }

  let email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  let name = typeof payload.name === "string" ? payload.name.trim() : "";
  let avatarUrl = typeof payload.picture === "string" ? payload.picture : null;
  let emailVerified =
    payload.email_verified === true ||
    payload.email_verified === "true" ||
    provider === "entra";

  // Fall back to userinfo only when optional profile claims are omitted from id_token.
  if ((!email || !name) && tokenData.access_token) {
    const userRes = await fetch(cfg.userinfoEndpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: "application/json",
        "User-Agent": "VeloCanvas/1.0",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (userRes.ok) {
      const userInfo = (await userRes.json()) as Record<string, unknown>;
      const infoSub = typeof userInfo.sub === "string" ? userInfo.sub.trim() : "";
      if (infoSub && !timingSafeEqualStrings(infoSub, sub)) {
        return {
          error: "oidc_sub_mismatch",
          message: "OIDC userinfo subject does not match verified id_token",
          status: 401,
        };
      }
      if (!email && typeof userInfo.email === "string") {
        email = userInfo.email.trim().toLowerCase();
      }
      if (!name && typeof userInfo.name === "string") {
        name = userInfo.name.trim();
      }
      if (!avatarUrl && typeof userInfo.picture === "string") {
        avatarUrl = userInfo.picture;
      }
      if (userInfo.email_verified === true || userInfo.email_verified === "true") {
        emailVerified = true;
      }
    }
  }

  if (!email) {
    return {
      error: "missing_email",
      message: `OIDC profile from ${provider} did not include an email address`,
      status: 401,
    };
  }

  if (provider === "google" && !emailVerified) {
    return {
      error: "email_not_verified",
      message: "Google account email is not verified",
      status: 401,
    };
  }

  return {
    profile: {
      provider,
      providerUserId: sub,
      email,
      emailVerified,
      name: name || email.split("@")[0] || "User",
      avatarUrl,
    },
  };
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
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const reqUrl = new URL(req.url);
  const oauthError = reqUrl.searchParams.get("error");
  if (oauthError) {
    return oidcErrorJson(
      401,
      "oidc_denied",
      reqUrl.searchParams.get("error_description") ?? oauthError,
      secure
    );
  }

  const code = reqUrl.searchParams.get("code") ?? "";
  const state = reqUrl.searchParams.get("state") ?? "";
  if (!code || !state) {
    return oidcErrorJson(400, "invalid_callback", "Missing authorization code or state", secure);
  }

  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const rawTx = cookies[OIDC_COOKIE_NAME];
  if (!rawTx) {
    return oidcErrorJson(400, "missing_oidc_state", "OIDC state cookie missing or expired", secure);
  }
  if (!isValidBase64Url(rawTx)) {
    return oidcErrorJson(403, "tampered_oidc_state", "Malformed or tampered OIDC state cookie", secure);
  }

  let decryptedJson: string;
  try {
    decryptedJson = decryptSecret(Buffer.from(rawTx, "base64url"));
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("INTEGRATION_ENCRYPTION_KEY")) {
      return oidcErrorJson(
        503,
        "oidc_encryption_unconfigured",
        "Server encryption key is not configured",
        secure
      );
    }
    return oidcErrorJson(
      403,
      "tampered_oidc_state",
      "OIDC state cookie failed integrity verification",
      secure
    );
  }

  let tx: OidcTxState;
  try {
    tx = JSON.parse(decryptedJson) as OidcTxState;
  } catch {
    return oidcErrorJson(400, "corrupt_oidc_state", "Invalid OIDC state cookie payload", secure);
  }

  const ageSec = Math.floor(Date.now() / 1000) - Number(tx.iat ?? 0);
  if (
    !tx ||
    tx.provider !== provider ||
    typeof tx.state !== "string" ||
    !tx.state ||
    typeof tx.codeVerifier !== "string" ||
    !tx.codeVerifier ||
    typeof tx.redirectUri !== "string" ||
    !tx.redirectUri ||
    !Number.isFinite(ageSec) ||
    ageSec < -30 ||
    ageSec > 600 ||
    !timingSafeEqualStrings(state, tx.state)
  ) {
    return oidcErrorJson(401, "oidc_state_mismatch", "OIDC state verification failed", secure);
  }

  const jwksUri = getProviderJwksUri(provider);
  if (jwksUri && (typeof tx.nonce !== "string" || !tx.nonce)) {
    return oidcErrorJson(401, "missing_oidc_nonce", "OIDC transaction nonce is missing", secure);
  }

  try {
    let profile: OidcProfile;

    if (jwksUri && (provider === "google" || provider === "entra")) {
      const verified = await exchangeAndVerifyOidcProfile(provider, {
        code,
        codeVerifier: tx.codeVerifier,
        redirectUri: tx.redirectUri,
        expectedNonce: tx.nonce!,
        jwksUri,
      });
      if ("error" in verified) {
        return oidcErrorJson(verified.status, verified.error, verified.message, secure);
      }
      profile = verified.profile;
    } else {
      profile = await exchangeCodeForProfile(provider, {
        code,
        codeVerifier: tx.codeVerifier,
        redirectUri: tx.redirectUri,
      });
    }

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
    appendSessionCookies(headers, session.token, DEFAULT_SESSION_TTL_SEC, secure);
    return new Response(null, { status: 302, headers });
  } catch (err) {
    return authErrorResponse(err);
  }
}
