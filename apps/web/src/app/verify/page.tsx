"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

function VerifyContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const errorParam = searchParams.get("error");
  const redirectTo = searchParams.get("redirectTo") ?? "/dashboard";
  const safeRedirect =
    redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/dashboard";

  const [status, setStatus] = useState<"verifying" | "success" | "error">(
    errorParam ? "error" : token ? "verifying" : "error"
  );
  const [message, setMessage] = useState<string>(
    errorParam
      ? "This sign-in link is invalid, expired, or has already been used."
      : token
        ? "Verifying your single-use sign-in link…"
        : "Missing verification token. Please request a new magic link."
  );

  useEffect(() => {
    if (!token || errorParam) return;
    let active = true;
    fetch(`/api/auth/magic-link/verify?token=${encodeURIComponent(token)}`, {
      method: "GET",
      redirect: "manual",
    })
      .then((res) => {
        if (!active) return;
        if (res.ok || res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
          setStatus("success");
          setMessage("Verified! Redirecting to your EU workspace…");
          window.setTimeout(() => {
            router.push(safeRedirect);
            router.refresh();
          }, 900);
        } else {
          setStatus("error");
          setMessage("This sign-in link is invalid or expired. Request a new one below.");
        }
      })
      .catch(() => {
        if (!active) return;
        setStatus("error");
        setMessage("Unable to verify right now. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [token, errorParam, router, safeRedirect]);

  return (
    <div
      className="w-full max-w-md rounded-2xl border p-8 text-center shadow-xl"
      style={{
        backgroundColor: "var(--vc-surface)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text)",
      }}
    >
      <div className="mb-4 flex justify-center">
        {status === "verifying" && (
          <Loader2 className="h-10 w-10 animate-spin" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
        )}
        {status === "success" && (
          <CheckCircle2 className="h-10 w-10" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
        )}
        {status === "error" && (
          <XCircle className="h-10 w-10" style={{ color: "var(--vc-danger)" }} aria-hidden="true" />
        )}
      </div>

      <h1 className="text-xl font-bold">
        {status === "verifying"
          ? "Checking your link"
          : status === "success"
            ? "You’re signed in"
            : "Verification failed"}
      </h1>
      <p className="mt-2 text-sm" style={{ color: "var(--vc-text-muted)" }} aria-live="polite">
        {message}
      </p>

      <div className="mt-6 flex flex-col gap-2">
        {status === "success" ? (
          <Link
            href={safeRedirect}
            className="flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Open workspace
          </Link>
        ) : (
          <Link
            href="/login"
            className="flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Back to sign in
          </Link>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <main
      className="flex min-h-screen w-full items-center justify-center px-4 py-12"
      style={{ backgroundColor: "var(--vc-bg)" }}
    >
      <Suspense fallback={null}>
        <VerifyContent />
      </Suspense>
    </main>
  );
}
