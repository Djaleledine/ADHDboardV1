"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import type { CompanySegment } from "@velocanvas/sync";
import { BootProgressOverlay } from "../../../components/BootProgressOverlay";
import { DlpWatermarkOverlay } from "../../../components/canvas/DlpWatermarkOverlay";
import { ErrorBoundary } from "../../../components/ErrorBoundary";
import {
  getBootProgressSnapshot,
  subscribeBootProgress,
  type BootProgressState,
} from "../../../hooks/useWorkspace";

const SERVER_BOOT_SNAPSHOT: BootProgressState = {
  stage: "wasm",
  progress: 15,
  error: null,
};

function getServerBootProgressSnapshot(): BootProgressState {
  return SERVER_BOOT_SNAPSHOT;
}

const CanvasViewport = dynamic(
  () => import("../../../canvas/CanvasViewport").then((mod) => mod.CanvasViewport),
  {
    ssr: false,
    loading: () => <BootProgressOverlay stage="wasm" progress={10} />,
  }
);

const DEFAULT_REFRESH_BEFORE_EXPIRY_MS = 14 * 60_000;
const MIN_REFRESH_DELAY_MS = 15_000;

interface ShareWatermarkMeta {
  viewerEmail: string;
  disableCopyExport: boolean;
}

/**
 * Computes the next proactive WS-ticket refresh delay so tokens renew cleanly
 * before expiration (supports both short-lived 60s and 15-minute tickets).
 */
export function computeTicketRefreshDelayMs(
  expiresAtIso: string | undefined,
  nowMs: number = Date.now()
): number {
  if (!expiresAtIso) return DEFAULT_REFRESH_BEFORE_EXPIRY_MS;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return DEFAULT_REFRESH_BEFORE_EXPIRY_MS;
  const ttlMs = expMs - nowMs;
  if (ttlMs <= 0) return MIN_REFRESH_DELAY_MS;
  return Math.max(MIN_REFRESH_DELAY_MS, Math.min(DEFAULT_REFRESH_BEFORE_EXPIRY_MS, Math.floor(ttlMs * 0.75)));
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
  const [bootDismissed, setBootDismissed] = useState(false);

  const bootState = useSyncExternalStore(
    subscribeBootProgress,
    getBootProgressSnapshot,
    getServerBootProgressSnapshot
  );

  useEffect(() => {
    setBootDismissed(false);
  }, [roomId]);

  useEffect(() => {
    if (initialShareToken || typeof window === "undefined") return;

    const urlTicket = !initialTicketProp
      ? new URLSearchParams(window.location.search).get("ticket")
      : null;

    if (initialTicketProp) {
      setResolvedTicket(initialTicketProp);
    } else if (urlTicket) {
      setResolvedTicket(urlTicket);
    }

    const isLoggedIn = document.cookie.includes("vc_logged_in=1");
    if (!isLoggedIn && !initialTicketProp && !urlTicket) {
      // Unauthenticated sandbox rooms stay local-first with zero 401 console errors.
      return;
    }

    let cancelled = false;
    let refreshTimer: number | null = null;
    let activeController: AbortController | null = null;

    const clearTimer = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
        refreshTimer = null;
      }
    };

    const scheduleRefresh = (expiresAtIso?: string) => {
      clearTimer();
      if (cancelled || !document.cookie.includes("vc_logged_in=1")) return;
      const delayMs = computeTicketRefreshDelayMs(expiresAtIso);
      refreshTimer = window.setTimeout(() => {
        void mintTicket();
      }, delayMs);
    };

    const mintTicket = async () => {
      if (!document.cookie.includes("vc_logged_in=1")) return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(roomId)}/ws-ticket`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        // Gracefully silent in sandbox mode (401/403/404/503)
        if (!res.ok) return;
        const data = (await res.json()) as { ticket?: unknown; expiresAt?: unknown };
        if (cancelled) return;
        if (typeof data.ticket === "string" && data.ticket.trim()) {
          setResolvedTicket(data.ticket.trim());
          scheduleRefresh(typeof data.expiresAt === "string" ? data.expiresAt : undefined);
        }
      } catch {
        // Aborted, offline, or unconfigured backend: stay silent in sandbox mode
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
      }
    };

    // If an explicit URL or prop ticket was already provided, schedule a proactive refresh;
    // otherwise mint the initial ticket immediately for signed-in users.
    if (initialTicketProp || urlTicket) {
      scheduleRefresh(undefined);
    } else {
      void mintTicket();
    }

    return () => {
      cancelled = true;
      clearTimer();
      activeController?.abort();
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

  const showBootOverlay = bootState.stage !== "ready" && !bootDismissed;

  return (
    <ErrorBoundary fallbackTitle="VeloCanvas Workspace Recovery">
      <div className="vc-canvas-lock relative w-screen h-screen overflow-hidden">
        <CanvasViewport
          roomId={roomId}
          initialTicket={resolvedTicket}
          initialShareToken={initialShareToken}
          initialSegment={initialSegment}
        />
        {showBootOverlay && (
          <BootProgressOverlay
            stage={bootState.stage}
            progress={bootState.progress}
            error={bootState.error}
            onContinueOffline={() => setBootDismissed(true)}
            onRetry={() => window.location.reload()}
          />
        )}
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
