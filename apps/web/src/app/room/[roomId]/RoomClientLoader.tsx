"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { CompanySegment } from "@velocanvas/sync";
import { DlpWatermarkOverlay } from "../../../components/canvas/DlpWatermarkOverlay";
import { ErrorBoundary } from "../../../components/ErrorBoundary";

const CanvasViewport = dynamic(
  () => import("../../../canvas/CanvasViewport").then((mod) => mod.CanvasViewport),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-screen h-screen flex flex-col items-center justify-center bg-[#090d16] text-slate-200 gap-4 select-none"
        role="status"
        aria-live="polite"
      >
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
          <span className="text-lg font-black text-slate-950">VC</span>
        </div>
        <div className="text-center space-y-1">
          <div className="text-sm font-bold tracking-tight text-white">
            Starting VeloCanvas Workspace
          </div>
          <div className="text-xs text-slate-400">
            Loading Rust/WASM spatial engine &amp; local-first CRDT sync…
          </div>
        </div>
      </div>
    ),
  }
);

interface ShareWatermarkMeta {
  viewerEmail: string;
  disableCopyExport: boolean;
}

/**
 * Display-only unsafe JWT payload decoder for rendering guest DLP watermarks.
 * NEVER used for authentication or authorization (server validates signatures).
 */
function parseShareWatermarkUnsafe(token: string | undefined): ShareWatermarkMeta | null {
  if (!token) return null;
  const parts = token.split(".");
  const payloadPart = parts[1];
  if (!payloadPart) return null;
  try {
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded)) as Record<string, unknown>;
    const email =
      typeof decoded.watermarkEmail === "string" && decoded.watermarkEmail.trim()
        ? decoded.watermarkEmail.trim()
        : "";
    const watermarkEnabled = decoded.watermarkEnabled === true || Boolean(email);
    if (!watermarkEnabled || !email) return null;
    return {
      viewerEmail: email,
      disableCopyExport: decoded.allowExport === false,
    };
  } catch {
    return null;
  }
}

export interface RoomClientLoaderProps {
  roomId: string;
  initialTicket?: string;
  initialShareToken?: string;
  initialSegment?: CompanySegment;
  watermarkEmail?: string;
  disableCopyExport?: boolean;
}

export function RoomClientLoader({
  roomId,
  initialTicket: initialTicketProp,
  initialShareToken,
  initialSegment,
  watermarkEmail,
  disableCopyExport = false,
}: RoomClientLoaderProps) {
  const [resolvedTicket, setResolvedTicket] = useState<string | undefined>(initialTicketProp);

  useEffect(() => {
    if (initialTicketProp) {
      setResolvedTicket(initialTicketProp);
      return;
    }
    if (initialShareToken || typeof window === "undefined") return;

    const urlTicket = new URLSearchParams(window.location.search).get("ticket");
    if (urlTicket) {
      setResolvedTicket(urlTicket);
      return;
    }

    let cancelled = false;
    const mintTicket = async () => {
      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(roomId)}/ws-ticket`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        });
        // Fall back gracefully to local sandbox mode on 401/403/404/503
        if (!res.ok) return;
        const data = (await res.json()) as { ticket?: unknown };
        if (!cancelled && typeof data.ticket === "string" && data.ticket.trim()) {
          setResolvedTicket(data.ticket.trim());
        }
      } catch {
        // Offline / unconfigured backend: stay in local sandbox mode
      }
    };

    void mintTicket();
    return () => {
      cancelled = true;
    };
  }, [roomId, initialTicketProp, initialShareToken]);

  const watermarkMeta = useMemo<ShareWatermarkMeta | null>(() => {
    if (watermarkEmail && watermarkEmail.trim()) {
      return {
        viewerEmail: watermarkEmail.trim(),
        disableCopyExport,
      };
    }
    return parseShareWatermarkUnsafe(initialShareToken);
  }, [watermarkEmail, disableCopyExport, initialShareToken]);

  return (
    <ErrorBoundary fallbackTitle="VeloCanvas Workspace Recovery">
      <div className="relative w-screen h-screen overflow-hidden">
        <CanvasViewport
          roomId={roomId}
          initialTicket={resolvedTicket}
          initialShareToken={initialShareToken}
          initialSegment={initialSegment}
        />
        {watermarkMeta && (
          <DlpWatermarkOverlay
            viewerEmail={watermarkMeta.viewerEmail}
            disableCopyExport={watermarkMeta.disableCopyExport}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
