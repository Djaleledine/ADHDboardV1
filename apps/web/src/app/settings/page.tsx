"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Globe, KeyRound, Laptop, Trash2 } from "lucide-react";
import {
  LOCALE_COOKIE_NAME,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "@/i18n";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  orgId: string | null;
  role: string;
}

interface SessionItem {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

function bufToB64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(input.length / 4) * 4,
    "="
  );
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export default function SettingsProfilePage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [locale, setLocale] = useState<AppLocale>("en");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyPasskey, setBusyPasskey] = useState(false);

  const loadData = useCallback(async () => {
    const [meRes, sessRes] = await Promise.all([
      fetch("/api/auth/session"),
      fetch("/api/auth/sessions"),
    ]);
    if (meRes.ok) {
      const me = (await meRes.json()) as { user?: UserProfile };
      setUser(me.user ?? null);
    }
    if (sessRes.ok) {
      const data = (await sessRes.json()) as { sessions?: SessionItem[] };
      setSessions(data.sessions ?? []);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE_NAME}=([^;]+)`));
    const rawLoc = match?.[1];
    if (rawLoc && (SUPPORTED_LOCALES as readonly string[]).includes(rawLoc)) {
      setLocale(rawLoc as AppLocale);
    }
  }, [loadData]);

  function handleLocaleChange(next: AppLocale) {
    setLocale(next);
    document.cookie = `${LOCALE_COOKIE_NAME}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setStatus(`Preferred language set to ${LOCALE_LABELS[next]}.`);
  }

  async function handleRevokeSession(sessionId: string) {
    setError(null);
    setStatus(null);
    const res = await fetch(`/api/auth/sessions?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("Could not revoke session.");
      return;
    }
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setStatus("Session revoked immediately.");
  }

  async function handleRegisterPasskey() {
    setError(null);
    setStatus(null);
    if (typeof window === "undefined" || !("credentials" in navigator)) {
      setError("Passkeys are not supported in this browser.");
      return;
    }
    setBusyPasskey(true);
    try {
      const optsRes = await fetch("/api/auth/passkey/register-options", { method: "POST" });
      if (!optsRes.ok) {
        setError("Could not start Passkey registration.");
        return;
      }
      const opts = (await optsRes.json()) as {
        challenge: string;
        rp: PublicKeyCredentialRpEntity;
        user: { id: string; name: string; displayName: string };
        pubKeyCredParams: PublicKeyCredentialParameters[];
        timeout: number;
      };
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: b64UrlToBytes(opts.challenge) as BufferSource,
          rp: opts.rp,
          user: {
            id: b64UrlToBytes(opts.user.id) as BufferSource,
            name: opts.user.name,
            displayName: opts.user.displayName,
          },
          pubKeyCredParams: opts.pubKeyCredParams,
          timeout: opts.timeout,
        },
      })) as PublicKeyCredential | null;
      if (!cred) {
        setError("Passkey registration canceled.");
        return;
      }
      const resp = cred.response as AuthenticatorAttestationResponse;
      const publicKeyBuf = typeof resp.getPublicKey === "function" ? resp.getPublicKey() : null;
      const verifyRes = await fetch("/api/auth/passkey/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cred.id,
          friendlyName: "Browser Passkey",
          response: {
            clientDataJSON: bufToB64Url(resp.clientDataJSON),
            attestationObject: bufToB64Url(resp.attestationObject),
            ...(publicKeyBuf ? { publicKey: bufToB64Url(publicKeyBuf) } : {}),
          },
        }),
      });
      const data = (await verifyRes.json().catch(() => ({}))) as { message?: string };
      if (!verifyRes.ok) {
        setError(data.message || "Passkey verification failed.");
        return;
      }
      setStatus("Passkey added! You can now sign in with Face ID, Touch ID, or device biometrics.");
    } catch {
      setError("Passkey registration could not be completed.");
    } finally {
      setBusyPasskey(false);
    }
  }

  return (
    <>
      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-danger)" }}>
          {error}
        </div>
      )}
      {status && (
        <div role="status" aria-live="polite" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-success)" }}>
          {status}
        </div>
      )}

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <h2 className="text-lg font-bold">Profile &amp; Language</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
          <div>
            <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>Name</p>
            <p className="mt-0.5 font-medium">{user?.name ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>Email</p>
            <p className="mt-0.5 font-medium">{user?.email ?? "—"}</p>
          </div>
          <label className="sm:col-span-2 max-w-xs text-xs">
            <span className="mb-1 inline-flex items-center gap-1.5 font-medium">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Preferred language (EU)
            </span>
            <select
              value={locale}
              onChange={(e) => handleLocaleChange(e.target.value as AppLocale)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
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
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">WebAuthn Passkeys</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              Sign in passwordlessly across Desktop, Android Chrome, and iOS Face ID / Touch ID.
            </p>
          </div>
          <button
            type="button"
            disabled={busyPasskey}
            onClick={() => void handleRegisterPasskey()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {busyPasskey ? "Waiting for device…" : "Add a Passkey"}
          </button>
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <h2 className="text-lg font-bold">Active Sessions (Desktop &amp; Mobile PWA)</h2>
        <div className="mt-4 divide-y" style={{ borderColor: "var(--vc-border)" }}>
          {sessions.length === 0 ? (
            <p className="py-3 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              No active session records found.
            </p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <Laptop className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
                  <div>
                    <p className="font-medium">
                      {s.userAgent?.slice(0, 72) || "Unknown device"}{" "}
                      {s.isCurrent && (
                        <span
                          className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: "var(--vc-accent)",
                            color: "var(--vc-accent-contrast)",
                          }}
                        >
                          Current
                        </span>
                      )}
                    </p>
                    <p style={{ color: "var(--vc-text-muted)" }}>
                      IP: {s.ipAddress ?? "—"} · Expires {new Date(s.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeSession(s.id)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-80"
                  style={{ borderColor: "var(--vc-border-strong)", color: "var(--vc-danger)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
