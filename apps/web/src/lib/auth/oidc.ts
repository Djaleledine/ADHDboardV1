import crypto from "node:crypto";

export type OidcProvider = "google" | "entra" | "github";

export interface OidcProviderConfig {
  provider: OidcProvider;
  clientId: string;
  clientSecret: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string;
  scopes: string[];
}

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
  nonce: string;
}

export interface OidcProfile {
  provider: OidcProvider;
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
}

const VALID_PROVIDERS: ReadonlySet<string> = new Set<OidcProvider>([
  "google",
  "entra",
  "github",
]);

export function isOidcProvider(value: string): value is OidcProvider {
  return VALID_PROVIDERS.has(value);
}

/**
 * Computes an RFC 7636 S256 PKCE code challenge from a code verifier.
 */
export function computePkceChallenge(codeVerifier: string): string {
  return crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

/**
 * Generates cryptographically strong PKCE verifier/challenge, CSRF state, and OIDC nonce.
 */
export function generatePkcePair(): PkcePair {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = computePkceChallenge(codeVerifier);
  const state = crypto.randomBytes(24).toString("base64url");
  const nonce = crypto.randomBytes(24).toString("base64url");
  return { codeVerifier, codeChallenge, state, nonce };
}

/**
 * Loads provider endpoints and OAuth client credentials from environment variables.
 */
export function getOidcProviderConfig(
  provider: OidcProvider,
  env: Record<string, string | undefined> = process.env
): OidcProviderConfig {
  if (provider === "google") {
    const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
    const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
    if (!clientId || !clientSecret) {
      throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured");
    }
    return {
      provider,
      clientId,
      clientSecret,
      authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenEndpoint: "https://oauth2.googleapis.com/token",
      userinfoEndpoint: "https://openidconnect.googleapis.com/v1/userinfo",
      scopes: ["openid", "email", "profile"],
    };
  }

  if (provider === "entra") {
    const clientId = (env.ENTRA_CLIENT_ID ?? "").trim();
    const clientSecret = (env.ENTRA_CLIENT_SECRET ?? "").trim();
    const tenantId = (env.ENTRA_TENANT_ID ?? "common").trim();
    if (!clientId || !clientSecret) {
      throw new Error("ENTRA_CLIENT_ID and ENTRA_CLIENT_SECRET must be configured");
    }
    return {
      provider,
      clientId,
      clientSecret,
      authorizationEndpoint: `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize`,
      tokenEndpoint: `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
      userinfoEndpoint: "https://graph.microsoft.com/oidc/userinfo",
      scopes: ["openid", "email", "profile"],
    };
  }

  const clientId = (env.GITHUB_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GITHUB_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) {
    throw new Error("GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be configured");
  }
  return {
    provider: "github",
    clientId,
    clientSecret,
    authorizationEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    userinfoEndpoint: "https://api.github.com/user",
    scopes: ["read:user", "user:email"],
  };
}

/**
 * Builds an OIDC/OAuth2 authorization URL enforcing PKCE (`code_challenge_method=S256`).
 */
export function buildAuthorizationUrl(
  provider: OidcProvider,
  params: {
    state: string;
    codeVerifier: string;
    redirectUri: string;
    nonce?: string;
    config?: OidcProviderConfig;
  }
): URL {
  const cfg = params.config ?? getOidcProviderConfig(provider);
  const url = new URL(cfg.authorizationEndpoint);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", cfg.scopes.join(" "));
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", computePkceChallenge(params.codeVerifier));
  url.searchParams.set("code_challenge_method", "S256");

  if (provider !== "github" && params.nonce) {
    url.searchParams.set("nonce", params.nonce);
  }
  if (provider === "google") {
    url.searchParams.set("access_type", "online");
    url.searchParams.set("prompt", "select_account");
  }
  return url;
}

interface TokenResponseBody {
  access_token?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GitHubEmailRecord {
  email?: string;
  primary?: boolean;
  verified?: boolean;
}

/**
 * Exchanges an OIDC/OAuth2 authorization code with PKCE verifier for a verified user profile.
 */
export async function exchangeCodeForProfile(
  provider: OidcProvider,
  params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    config?: OidcProviderConfig;
    fetchImpl?: typeof fetch;
  }
): Promise<OidcProfile> {
  if (!params.code || !params.codeVerifier) {
    throw new Error("Authorization code and PKCE verifier are required");
  }
  const cfg = params.config ?? getOidcProviderConfig(provider);
  const fetchFn = params.fetchImpl ?? globalThis.fetch;

  const tokenForm = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetchFn(cfg.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: tokenForm.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!tokenRes.ok) {
    throw new Error(`OIDC token exchange failed with status ${tokenRes.status}`);
  }

  const tokenData = (await tokenRes.json()) as TokenResponseBody;
  if (!tokenData.access_token || typeof tokenData.access_token !== "string") {
    throw new Error(tokenData.error_description || tokenData.error || "Missing access_token");
  }

  const userRes = await fetchFn(cfg.userinfoEndpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/json",
      "User-Agent": "VeloCanvas/1.0",
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!userRes.ok) {
    throw new Error(`OIDC userinfo request failed with status ${userRes.status}`);
  }

  const rawProfile = (await userRes.json()) as Record<string, unknown>;

  if (provider === "github") {
    const providerUserId = String(rawProfile.id ?? "").trim();
    if (!providerUserId) {
      throw new Error("GitHub profile missing user id");
    }
    let email = typeof rawProfile.email === "string" ? rawProfile.email.trim() : "";
    let emailVerified = false;

    const emailsRes = await fetchFn("https://api.github.com/user/emails", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "VeloCanvas/1.0",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (emailsRes.ok) {
      const emails = (await emailsRes.json()) as GitHubEmailRecord[];
      const verifiedPrimary = emails.find((e) => e.primary && e.verified && e.email);
      const anyVerified = emails.find((e) => e.verified && e.email);
      const chosen = verifiedPrimary ?? anyVerified;
      if (chosen?.email) {
        email = chosen.email.trim();
        emailVerified = true;
      }
    }

    if (!email) {
      throw new Error("GitHub account does not expose a verified email address");
    }

    const name =
      (typeof rawProfile.name === "string" && rawProfile.name.trim()) ||
      (typeof rawProfile.login === "string" && rawProfile.login.trim()) ||
      email.split("@")[0] ||
      "User";

    return {
      provider: "github",
      providerUserId,
      email: email.toLowerCase(),
      emailVerified,
      name,
      avatarUrl: typeof rawProfile.avatar_url === "string" ? rawProfile.avatar_url : null,
    };
  }

  const providerUserId = typeof rawProfile.sub === "string" ? rawProfile.sub.trim() : "";
  const email = typeof rawProfile.email === "string" ? rawProfile.email.trim().toLowerCase() : "";
  if (!providerUserId || !email) {
    throw new Error(`OIDC profile from ${provider} missing required sub or email`);
  }

  const emailVerified =
    rawProfile.email_verified === true ||
    rawProfile.email_verified === "true" ||
    provider === "entra";

  if (provider === "google" && !emailVerified) {
    throw new Error("Google account email is not verified");
  }

  const name =
    (typeof rawProfile.name === "string" && rawProfile.name.trim()) ||
    email.split("@")[0] ||
    "User";

  return {
    provider,
    providerUserId,
    email,
    emailVerified,
    name,
    avatarUrl: typeof rawProfile.picture === "string" ? rawProfile.picture : null,
  };
}
