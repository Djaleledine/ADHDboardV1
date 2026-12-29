"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Camera, CheckCircle2, Loader2, QrCode, ShieldAlert } from "lucide-react";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";
import {
  MobileQrScanner,
  parsePairingInput,
} from "../../../components/mobile/MobileQrScanner";

interface ClaimResponse {
  boardId: string;
  roomId: string;
  boardTitle: string;
  pcClientId: string;
  wsTicket: string;
  wsUrl: string;
}

type PairStage = "idle" | "validating" | "securing" | "paired" | "error";

const STAGE_LABELS: Record<Exclude<PairStage, "idle" | "error">, string> = {
  validating: "Validating pairing link…",
  securing: "Securing companion session…",
  paired: "Connected! Opening AMOLED remote…",
};

function PairPageInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initialCode = params.get("code") ?? "";

  const [code, setCode] = useState(initialCode);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stage, setStage] = useState<PairStage>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pairedInfo, setPairedInfo] = useState<ClaimResponse | null>(null);

  const claimCode = useCallback(
    async (rawInput: string) => {
      const parsed = parsePairingInput(rawInput);
      if (parsed.kind === "empty") return;

      if (parsed.kind === "redirect") {
        setScannerOpen(false);
        setStage("paired");
        setMessage(null);
        router.push(parsed.href);
        return;
      }

      const trimmed = parsed.code;
      setCode(trimmed);
      setScannerOpen(false);
      setStage("validating");
      setMessage(null);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

      try {
        const res = await fetch("/api/companion/pair/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ pairingCode: trimmed }),
          signal: controller.signal,
        });
        setStage("securing");

        const data = (await res.json().catch(() => null)) as
          | ClaimResponse
          | { message?: string; error?: string }
          | null;

        if (!res.ok) {
          const errText =
            data && "message" in data && data.message
              ? data.message
              : res.status === 401
                ? "Please sign in first to claim a secure pairing code, or scan a Direct Live Room Sync QR."
                : res.status === 503
                  ? "Pairing database is unavailable. Use a Direct Live Room Sync QR from your PC modal instead."
                  : "Pairing link expired, revoked, or already used.";
          setStage("error");
          setMessage(errText);
          return;
        }

        const claimed = data as ClaimResponse;
        setPairedInfo(claimed);
        setStage("paired");
        try {
          window.sessionStorage.setItem(
            `vc_companion_${claimed.roomId}`,
            JSON.stringify({
              wsTicket: claimed.wsTicket,
              wsUrl: claimed.wsUrl,
              pcClientId: claimed.pcClientId,
            })
          );
        } catch {
          // Ignore storage restrictions
        }
        window.setTimeout(() => {
          router.push(`/m/remote?room=${encodeURIComponent(claimed.roomId)}`);
        }, 700);
      } catch (err) {
        const aborted = err instanceof DOMException && err.name === "AbortError";
        setStage("error");
        setMessage(
          aborted
            ? "Pairing request timed out. Please retry or check your network connection."
            : "Network error while claiming pairing code."
        );
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [router]
  );

  useEffect(() => {
    if (initialCode) {
      void claimCode(initialCode);
    }
  }, [claimCode, initialCode]);

  const busy = stage === "validating" || stage === "securing";

  return (
    <MobileAppShell title="Pair PC" desktopHref="/dashboard">
      <div className="flex flex-1 flex-col justify-center gap-4 overflow-y-auto p-4">
        <section className="space-y-4 rounded-[var(--vc-radius-2xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-base font-bold">Pair with Desktop PC</h1>
              <p className="text-xs text-[var(--vc-text-muted)]">
                Scan QR for Direct Live Room Sync or encrypted 120s companion link
              </p>
            </div>
          </div>

          {!scannerOpen ? (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              disabled={busy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] px-4 text-sm font-semibold text-[var(--vc-accent-contrast)] disabled:opacity-50"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Scan PC QR Code
            </button>
          ) : (
            <MobileQrScanner
              onDetected={(val) => void claimCode(val)}
              onClose={() => setScannerOpen(false)}
            />
          )}

          {busy && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-[var(--vc-radius-lg)] border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] p-3 text-xs"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--vc-accent)]" aria-hidden="true" />
              <span>{STAGE_LABELS[stage]}</span>
            </div>
          )}

          {stage === "paired" && (
            <div className="flex items-center gap-2.5 rounded-[var(--vc-radius-lg)] border border-[var(--vc-success)] bg-[var(--vc-surface-elevated)] p-3 text-sm text-[var(--vc-success)]">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {pairedInfo ? `Paired with ${pairedInfo.boardTitle}` : "Opening live room…"}
                </div>
                <div className="text-xs opacity-90">{STAGE_LABELS.paired}</div>
              </div>
            </div>
          )}

          {stage === "error" && message && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--vc-radius-lg)] border border-[var(--vc-danger)] bg-[var(--vc-surface-elevated)] p-3 text-xs text-[var(--vc-danger)]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{message}</span>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-[var(--vc-text-muted)]">
            <div className="h-px flex-1 bg-[var(--vc-border)]" />
            <span>or paste link / code</span>
            <div className="h-px flex-1 bg-[var(--vc-border)]" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void claimCode(code);
            }}
            className="space-y-3"
          >
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--vc-text-muted)]">
                Pairing code or URL
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Paste code or full /m/remote?room=… link"
                autoComplete="off"
                className="min-h-[48px] w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 font-mono text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={busy || code.trim().length === 0}
              className="min-h-[48px] w-full rounded-[var(--vc-radius-lg)] border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] text-sm font-semibold text-[var(--vc-text)] disabled:opacity-40"
            >
              {busy ? "Connecting…" : "Connect Companion"}
            </button>
          </form>
        </section>
      </div>
    </MobileAppShell>
  );
}

export default function MobilePairPage() {
  return (
    <Suspense
      fallback={
        <div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">
          Loading pairing screen…
        </div>
      }
    >
      <PairPageInner />
    </Suspense>
  );
}
