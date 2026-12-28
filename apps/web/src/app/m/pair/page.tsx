"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, QrCode, ShieldAlert } from "lucide-react";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";

interface ClaimResponse {
  boardId: string;
  roomId: string;
  boardTitle: string;
  pcClientId: string;
  wsTicket: string;
  wsUrl: string;
}

function PairPageInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initialCode = params.get("code") ?? "";

  const [code, setCode] = useState(initialCode);
  const [status, setStatus] = useState<"idle" | "claiming" | "paired" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pairedInfo, setPairedInfo] = useState<ClaimResponse | null>(null);

  const claimCode = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;
      setStatus("claiming");
      setMessage(null);
      try {
        const res = await fetch("/api/companion/pair/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ pairingCode: trimmed }),
        });
        const data = (await res.json().catch(() => null)) as
          | ClaimResponse
          | { message?: string; error?: string }
          | null;

        if (!res.ok) {
          const errText =
            data && "message" in data && data.message
              ? data.message
              : res.status === 401
                ? "Please sign in first to pair your phone."
                : "Pairing link expired, revoked, or already used.";
          setStatus("error");
          setMessage(errText);
          return;
        }

        const claimed = data as ClaimResponse;
        setPairedInfo(claimed);
        setStatus("paired");
        try {
          window.sessionStorage.setItem(
            `vc_companion_${claimed.roomId}`,
            JSON.stringify({ wsTicket: claimed.wsTicket, wsUrl: claimed.wsUrl, pcClientId: claimed.pcClientId }),
          );
        } catch {
          // Ignore storage restrictions
        }
        window.setTimeout(() => {
          router.push(`/m/remote?room=${encodeURIComponent(claimed.roomId)}`);
        }, 900);
      } catch {
        setStatus("error");
        setMessage("Network error while claiming pairing code.");
      }
    },
    [router],
  );

  useEffect(() => {
    if (initialCode) {
      void claimCode(initialCode);
    }
  }, [claimCode, initialCode]);

  return (
    <MobileAppShell title="Pair PC" desktopHref="/dashboard">
      <div className="flex-1 overflow-y-auto p-4 flex flex-col justify-center gap-4">
        <section className="rounded-[var(--vc-radius-2xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="h-11 w-11 rounded-full bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)] inline-flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-base font-bold">Pair with Desktop PC</h1>
              <p className="text-xs text-[var(--vc-text-muted)]">
                Single-use 120s encrypted link for Live Call HUD &amp; Remote
              </p>
            </div>
          </div>

          {status === "paired" && pairedInfo && (
            <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-success)] bg-[var(--vc-surface-elevated)] p-3 flex items-center gap-2.5 text-sm text-[var(--vc-success)]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold truncate">Paired with {pairedInfo.boardTitle}</div>
                <div className="text-xs opacity-90">Opening AMOLED remote…</div>
              </div>
            </div>
          )}

          {status === "error" && message && (
            <div
              role="alert"
              className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-danger)] bg-[var(--vc-surface-elevated)] p-3 flex items-start gap-2.5 text-xs text-[var(--vc-danger)]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void claimCode(code);
            }}
            className="space-y-3"
          >
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--vc-text-muted)]">Pairing code</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Paste pairing code from PC QR modal"
                autoComplete="off"
                className="w-full min-h-[48px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={status === "claiming" || code.trim().length < 16}
              className="w-full min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm disabled:opacity-40"
            >
              {status === "claiming" ? "Pairing…" : "Connect Companion"}
            </button>
          </form>
        </section>
      </div>
    </MobileAppShell>
  );
}

export default function MobilePairPage() {
  return (
    <Suspense fallback={<div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">Loading pairing screen…</div>}>
      <PairPageInner />
    </Suspense>
  );
}
