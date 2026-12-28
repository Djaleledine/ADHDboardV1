"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Globe,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import {
  getMessages,
  LOCALE_COOKIE_NAME,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "@/i18n";

export interface AuthCardProps {
  mode: "login" | "signup";
  redirectTo?: string;
  initialLocale?: AppLocale;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(input.length / 4) * 4,
    "="
  );
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function setLocaleCookie(locale: AppLocale): void {
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }
}

export function AuthCard({
  mode,
  redirectTo = "/dashboard",
  initialLocale = "en",
}: AuthCardProps) {
  const router = useRouter();
  const [locale, setLocale] = useState<AppLocale>(initialLocale);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptTos, setAcceptTos] = useState(false);
  const [authTab, setAuthTab] = useState<"password" | "magic">("password");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const m = getMessages(locale);
  const safeRedirect =
    redirectTo.startsWith("/") && !redirectTo.startsWith("//")
      ? redirectTo
      : "/dashboard";

  function handleLocaleChange(next: AppLocale) {
    setLocale(next);
    setLocaleCookie(next);
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "signup") {
      if (password.length < 12) {
        setError("Password must be at least 12 characters long.");
        return;
      }
      if (!acceptTos) {
        setError("Please accept the Terms of Service and Privacy Policy to continue.");
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/register" : "/api/auth/login";
      const body =
        mode === "signup"
          ? { email, password, name, acceptTos: true, locale }
          : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.message || m.auth.invalidCredentials);
        return;
      }
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleMagicLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, redirectTo: safeRedirect, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(data.message || "Could not send sign-in link.");
        return;
      }
      setNotice(
        data.message || "If that email is eligible, a single-use sign-in link has been sent."
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskeyLogin() {
    setError(null);
    setNotice(null);
    if (typeof window === "undefined" || !("credentials" in navigator)) {
      setError("Passkeys are not supported in this browser.");
      return;
    }

    setLoading(true);
    try {
      const optsRes = await fetch("/api/auth/passkey/login-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(email.trim() ? { email: email.trim() } : {}),
      });
      if (!optsRes.ok) {
        setError("Could not start Passkey sign-in.");
        return;
      }
      const opts = (await optsRes.json()) as {
        challenge: string;
        rpId: string;
        timeout: number;
        userVerification?: UserVerificationRequirement;
        allowCredentials?: Array<{ id: string; type: "public-key"; transports?: AuthenticatorTransport[] }>;
      };

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToUint8Array(opts.challenge) as BufferSource,
          rpId: opts.rpId,
          timeout: opts.timeout,
          userVerification: opts.userVerification ?? "preferred",
          allowCredentials: (opts.allowCredentials ?? []).map((c) => ({
            id: base64UrlToUint8Array(c.id) as BufferSource,
            type: "public-key" as const,
            transports: c.transports,
          })),
        },
      })) as PublicKeyCredential | null;

      if (!assertion) {
        setError("Passkey authentication was canceled.");
        return;
      }
      const response = assertion.response as AuthenticatorAssertionResponse;
      const verifyRes = await fetch("/api/auth/passkey/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: assertion.id,
          response: {
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            authenticatorData: bufferToBase64Url(response.authenticatorData),
            signature: bufferToBase64Url(response.signature),
            userHandle: response.userHandle
              ? bufferToBase64Url(response.userHandle)
              : null,
          },
        }),
      });
      const data = (await verifyRes.json().catch(() => ({}))) as { message?: string };
      if (!verifyRes.ok) {
        setError(data.message || "Passkey sign-in failed.");
        return;
      }
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setError("Passkey sign-in could not be completed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="w-full max-w-md rounded-2xl border p-6 sm:p-8 shadow-xl"
      style={{
        backgroundColor: "var(--vc-surface)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text)",
      }}
    >
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-semibold tracking-tight text-sm"
            style={{ color: "var(--vc-text)" }}
          >
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
              aria-hidden="true"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            {m.common.appName}
          </Link>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">
            {mode === "signup" ? m.auth.signUpTitle : m.auth.signInTitle}
          </h1>
          <p
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--vc-success)" }}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {m.common.euResidencyBadge}
          </p>
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs">
          <Globe className="h-3.5 w-3.5" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
          <span className="sr-only">Language</span>
          <select
            aria-label="Language"
            value={locale}
            onChange={(e) => handleLocaleChange(e.target.value as AppLocale)}
            className="rounded-md border px-2 py-1 text-xs focus:outline-none focus:ring-2"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {LOCALE_LABELS[loc]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {mode === "login" && (
        <div
          role="tablist"
          aria-label="Sign-in method"
          className="mb-5 grid grid-cols-2 rounded-lg border p-1 text-xs font-medium"
          style={{
            backgroundColor: "var(--vc-surface-elevated)",
            borderColor: "var(--vc-border)",
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={authTab === "password"}
            onClick={() => setAuthTab("password")}
            className="rounded-md py-2 transition"
            style={
              authTab === "password"
                ? {
                    backgroundColor: "var(--vc-accent)",
                    color: "var(--vc-accent-contrast)",
                  }
                : { color: "var(--vc-text-muted)" }
            }
          >
            Email &amp; Password
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authTab === "magic"}
            onClick={() => setAuthTab("magic")}
            className="rounded-md py-2 transition"
            style={
              authTab === "magic"
                ? {
                    backgroundColor: "var(--vc-accent)",
                    color: "var(--vc-accent-contrast)",
                  }
                : { color: "var(--vc-text-muted)" }
            }
          >
            {m.auth.magicLinkButton}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border px-3 py-2.5 text-sm"
          style={{
            borderColor: "var(--vc-danger)",
            backgroundColor: "color-mix(in srgb, var(--vc-danger) 12%, transparent)",
            color: "var(--vc-text)",
          }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 rounded-lg border px-3 py-2.5 text-sm"
          style={{
            borderColor: "var(--vc-success)",
            backgroundColor: "color-mix(in srgb, var(--vc-success) 12%, transparent)",
            color: "var(--vc-text)",
          }}
        >
          {notice}
        </div>
      )}

      {mode === "signup" || authTab === "password" ? (
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium">
                {m.auth.nameLabel}
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: "var(--vc-text-muted)" }}
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--vc-surface-elevated)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium">
              {m.auth.emailLabel}
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--vc-text-muted)" }}
                aria-hidden="true"
              />
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium">
              {m.auth.passwordLabel}
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--vc-text-muted)" }}
                aria-hidden="true"
              />
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                minLength={mode === "signup" ? 12 : 1}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </div>
            {mode === "signup" && (
              <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                Minimum 12 characters ({password.length}/12). Hashed with Node scrypt.
              </p>
            )}
          </div>

          {mode === "signup" && (
            <label className="flex items-start gap-2.5 text-xs leading-relaxed">
              <input
                type="checkbox"
                checked={acceptTos}
                onChange={(e) => setAcceptTos(e.target.checked)}
                required
                className="mt-0.5 h-4 w-4 rounded border"
              />
              <span style={{ color: "var(--vc-text-muted)" }}>
                {m.auth.acceptTosLabel}{" "}
                <Link href="/legal/terms" className="underline" style={{ color: "var(--vc-accent)" }}>
                  ToS
                </Link>{" "}
                ·{" "}
                <Link href="/legal/privacy" className="underline" style={{ color: "var(--vc-accent)" }}>
                  Privacy
                </Link>
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            {loading
              ? m.common.loading
              : mode === "signup"
                ? m.auth.signUpButton
                : m.auth.signInButton}
          </button>
        </form>
      ) : (
        <form onSubmit={handleMagicLinkSubmit} className="space-y-4">
          <div>
            <label htmlFor="magic-email" className="mb-1.5 block text-xs font-medium">
              {m.auth.emailLabel}
            </label>
            <input
              id="magic-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border px-3 py-2.5 text-sm focus:outline-none focus:ring-2"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            {loading ? m.common.loading : m.auth.magicLinkButton}
          </button>
        </form>
      )}

      <div className="my-5 flex items-center gap-3 text-xs" style={{ color: "var(--vc-text-muted)" }}>
        <div className="h-px flex-1" style={{ backgroundColor: "var(--vc-border)" }} />
        <span>or continue with</span>
        <div className="h-px flex-1" style={{ backgroundColor: "var(--vc-border)" }} />
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={handlePasskeyLogin}
        className="mb-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:opacity-60"
        style={{
          backgroundColor: "var(--vc-surface-elevated)",
          borderColor: "var(--vc-border-strong)",
          color: "var(--vc-text)",
        }}
      >
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        {m.auth.passkeyButton}
      </button>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: "google", label: "Google" },
            { id: "entra", label: "Microsoft" },
            { id: "github", label: "GitHub" },
          ] as const
        ).map((provider) => (
          <a
            key={provider.id}
            href={`/api/auth/oidc/${provider.id}?redirectTo=${encodeURIComponent(safeRedirect)}`}
            className="flex min-h-[44px] items-center justify-center rounded-lg border px-2 py-2 text-xs font-medium transition hover:opacity-90"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          >
            {provider.label}
          </a>
        ))}
      </div>

      <p className="mt-6 text-center text-xs" style={{ color: "var(--vc-text-muted)" }}>
        {mode === "signup" ? (
          <>
            Already have an account?{" "}
            <Link
              href={`/login?redirectTo=${encodeURIComponent(safeRedirect)}`}
              className="font-semibold underline"
              style={{ color: "var(--vc-accent)" }}
            >
              {m.auth.signInButton}
            </Link>
          </>
        ) : (
          <>
            New to VeloCanvas?{" "}
            <Link
              href={`/signup?redirectTo=${encodeURIComponent(safeRedirect)}`}
              className="font-semibold underline"
              style={{ color: "var(--vc-accent)" }}
            >
              {m.auth.signUpButton}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
