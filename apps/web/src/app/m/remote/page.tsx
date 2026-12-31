"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Radio } from "lucide-react";
import type { ConnectionStatus } from "@velocanvas/sync";
import {
  MobileAppShell,
  type MobileSyncTone,
} from "../../../components/mobile/MobileAppShell";
import {
  MobileCallTeleprompter,
  type TeleprompterCueCard,
} from "../../../components/mobile/MobileCallTeleprompter";
import { useWorkspace } from "../../../hooks/useWorkspace";

interface StoredCompanionPairing {
  boardId?: string;
  roomId?: string;
  boardTitle?: string;
  wsTicket?: string;
  wsUrl?: string;
  pcClientId?: string;
}

function readStoredPairing(roomId: string): StoredCompanionPairing | null {
  if (typeof window === "undefined" || !roomId) return null;
  try {
    const raw = window.sessionStorage.getItem(`vc_companion_${roomId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as StoredCompanionPairing;
  } catch {
    return null;
  }
}

function mapSyncTone(
  status: ConnectionStatus,
  isSandboxMode: boolean,
  ready: boolean,
): MobileSyncTone | undefined {
  if (!ready) return "syncing";
  if (status === "connected") return "synced";
  if (status === "connecting") return "syncing";
  if (status === "auth-expired") return "offline";
  if (isSandboxMode) return undefined;
  return "offline";
}

function RemotePageInner() {
  const params = useSearchParams();
  const roomParam = params.get("room")?.trim() || "";
  const lookupRoomId = roomParam || "sandbox-local";

  const [pairing, setPairing] = useState<StoredCompanionPairing | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [activeCueId, setActiveCueId] = useState<string | null>(null);
  const resumedTicketRef = useRef<string | null>(null);

  useEffect(() => {
    setPairing(readStoredPairing(lookupRoomId));
  }, [lookupRoomId]);

  const targetRoomId = pairing?.roomId?.trim() || lookupRoomId;
  const ticket = pairing?.wsTicket?.trim() || undefined;

  const {
    ready,
    snapshot,
    teamCueRules,
    status,
    isSandboxMode,
    provider,
    lastCompanionSignal,
    sendTypedSignal,
  } = useWorkspace(targetRoomId, null, { ticket });

  // Upgrade WS provider when pairing ticket loads from sessionStorage after boot
  useEffect(() => {
    if (!ready || !ticket) return;
    const resumeKey = `${targetRoomId}:${ticket}`;
    if (resumedTicketRef.current === resumeKey) return;
    const activeProvider = provider.current;
    if (!activeProvider) return;
    resumedTicketRef.current = resumeKey;
    void activeProvider.resumeWithTicket(ticket).catch(() => undefined);
  }, [provider, ready, targetRoomId, ticket]);

  const frameCount = useMemo(() => {
    const count = snapshot.nodes.filter((n) => n.type === "frame").length;
    return count > 0 ? count : 6;
  }, [snapshot.nodes]);

  const teleprompterCues = useMemo<TeleprompterCueCard[] | undefined>(() => {
    const enabledRules = teamCueRules.filter((rule) => rule.enabled);
    if (enabledRules.length === 0) return undefined;
    return enabledRules.map((rule) => {
      const noteLines = rule.privateNotes
        ? rule.privateNotes
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        : [];
      const bullets =
        noteLines.length > 0
          ? noteLines
          : rule.phrases.length > 0
            ? rule.phrases
            : [`Linked card: ${rule.label}`];
      return {
        id: rule.id,
        label: rule.label,
        bullets,
      };
    });
  }, [teamCueRules]);

  // Listen for incoming PC -> Mobile companion signals
  useEffect(() => {
    if (!lastCompanionSignal) return;
    const { kind, data } = lastCompanionSignal;
    if (kind === "companion-cue-fire" && typeof data.cueId === "string" && data.cueId) {
      setActiveCueId(data.cueId);
      return;
    }
    if (kind === "companion-slide") {
      const rawIdx =
        typeof data.slideIndex === "number"
          ? data.slideIndex
          : typeof data.frameIndex === "number"
            ? data.frameIndex
            : null;
      if (rawIdx !== null && Number.isFinite(rawIdx)) {
        setSlideIndex(Math.max(0, Math.min(frameCount - 1, Math.floor(rawIdx))));
        return;
      }
      if (typeof data.delta === "number" && Number.isFinite(data.delta)) {
        const delta = Math.trunc(data.delta);
        if (delta !== 0) {
          setSlideIndex((prev) => Math.max(0, Math.min(frameCount - 1, prev + delta)));
        }
      }
    }
  }, [frameCount, lastCompanionSignal]);

  const handleSlideChange = useCallback(
    (delta: -1 | 1) => {
      setSlideIndex((prev) => Math.max(0, Math.min(frameCount - 1, prev + delta)));
      sendTypedSignal("companion-slide", { delta });
    },
    [frameCount, sendTypedSignal],
  );

  const handleFireCue = useCallback(
    (cueId: string) => {
      setActiveCueId(cueId);
      sendTypedSignal("companion-cue-fire", { cueId });
    },
    [sendTypedSignal],
  );

  const handleLaserMove = useCallback(
    (point: { x: number; y: number; active: boolean }) => {
      sendTypedSignal("companion-laser", {
        x: point.x,
        y: point.y,
        active: point.active,
      });
    },
    [sendTypedSignal],
  );

  const isPaired = Boolean(ticket);
  const badgeLabel =
    isPaired && status === "connected"
      ? "Live"
      : isPaired && status === "connecting"
        ? "Connecting"
        : isPaired
          ? "Reconnecting"
          : "Preview";
  const badgeColor =
    isPaired && status === "connected"
      ? "var(--vc-success)"
      : isPaired
        ? "var(--vc-warning)"
        : "var(--vc-accent)";

  return (
    <MobileAppShell
      title={pairing?.boardTitle?.trim() || "Call Remote"}
      syncStatus={mapSyncTone(status, isSandboxMode, ready)}
      roomId={roomParam || undefined}
      hideInstallBanner
      desktopHref={roomParam ? `/room/${encodeURIComponent(roomParam)}` : "/"}
      headerRight={
        <span
          aria-live="polite"
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shrink-0"
          style={{
            borderColor: `color-mix(in srgb, ${badgeColor} 45%, transparent)`,
            backgroundColor: `color-mix(in srgb, ${badgeColor} 12%, transparent)`,
            color: badgeColor,
          }}
        >
          <Radio className={`w-3 h-3 ${isPaired && status === "connected" ? "animate-pulse" : ""}`} aria-hidden="true" />
          <span>{badgeLabel}</span>
        </span>
      }
    >
      <MobileCallTeleprompter
        cues={teleprompterCues}
        activeCueId={activeCueId}
        slideIndex={slideIndex}
        slideCount={frameCount}
        isPaired={isPaired && status === "connected"}
        pairHref="/m/pair"
        onSlideChange={handleSlideChange}
        onFireCue={handleFireCue}
        onLaserMove={handleLaserMove}
      />
    </MobileAppShell>
  );
}

export default function MobileRemotePage() {
  return (
    <Suspense
      fallback={
        <div
          className="vc-mobile-shell flex items-center justify-center p-6 text-sm"
          style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text-muted)" }}
        >
          Loading remote…
        </div>
      }
    >
      <RemotePageInner />
    </Suspense>
  );
}
