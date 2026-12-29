"use client";

import React, { use, useCallback, useEffect, useRef, useState } from "react";
import type { CanvasNode, ConnectionStatus } from "@velocanvas/sync";
import {
  MobileAppShell,
  type MobileSyncTone,
} from "../../../../components/mobile/MobileAppShell";
import { MobileBoardCanvas } from "../../../../components/mobile/MobileBoardCanvas";
import { useWorkspace } from "../../../../hooks/useWorkspace";

const RECENT_ROOMS_KEY = "velocanvas_recent_rooms";
const MAX_RECENT_ROOMS = 10;
const DEFAULT_REFRESH_BEFORE_EXPIRY_MS = 14 * 60_000;
const MIN_REFRESH_DELAY_MS = 15_000;

const DESKTOP_STARTER_IDS = new Set([
  "frame-welcome",
  "node-overview",
  "node-tips",
  "node-checklist-starter",
  "node-calc-starter",
  "node-roadmap",
]);

interface RecentRoomEntry {
  roomId: string;
  visitedAt: number;
}

function computeTicketRefreshDelayMs(
  expiresAtIso: string | undefined,
  nowMs: number = Date.now(),
): number {
  if (!expiresAtIso) return DEFAULT_REFRESH_BEFORE_EXPIRY_MS;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return DEFAULT_REFRESH_BEFORE_EXPIRY_MS;
  const ttlMs = expMs - nowMs;
  if (ttlMs <= 0) return MIN_REFRESH_DELAY_MS;
  return Math.max(
    MIN_REFRESH_DELAY_MS,
    Math.min(DEFAULT_REFRESH_BEFORE_EXPIRY_MS, Math.floor(ttlMs * 0.75)),
  );
}

function recordRecentRoom(roomId: string): void {
  if (typeof window === "undefined" || !roomId || roomId.startsWith("e2e-")) return;
  try {
    const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const existing: RecentRoomEntry[] = Array.isArray(parsed)
      ? parsed.filter(
          (item): item is RecentRoomEntry =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as RecentRoomEntry).roomId === "string" &&
            typeof (item as RecentRoomEntry).visitedAt === "number",
        )
      : [];
    const next: RecentRoomEntry[] = [
      { roomId, visitedAt: Date.now() },
      ...existing.filter((entry) => entry.roomId !== roomId),
    ].slice(0, MAX_RECENT_ROOMS);
    window.localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function buildStarterNodes(offsetY: number): CanvasNode[] {
  const now = Date.now();
  return [
    {
      id: "inbox-frame",
      type: "frame",
      x: 20,
      y: 20 + offsetY,
      width: 340,
      height: 280,
      zIndex: 0,
      title: "📱 Mobile Inbox",
      color: "#38bdf8",
      tags: ["inbox", "mobile"],
      order: offsetY > 0 ? 1 : 0,
      aspectRatio: "free",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "welcome-sticky",
      type: "sticky",
      x: 40,
      y: 72 + offsetY,
      width: 280,
      height: 150,
      zIndex: 10,
      title: "Ready offline",
      color: "#fbbf24",
      tags: ["offline", "mobile"],
      text: "Pan with one finger, pinch to zoom, long-press to add cards, or switch to List View above.",
      createdAt: now,
      updatedAt: now,
    },
  ];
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

export default function MobileRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = use(params);
  const [ticket, setTicket] = useState<string | undefined>(undefined);
  const mintTicketRef = useRef<(() => Promise<void>) | null>(null);
  const resumedTicketRef = useRef<string | null>(null);
  const seededRoomRef = useRef<string | null>(null);

  const handleAuthExpired = useCallback(() => {
    void mintTicketRef.current?.();
  }, []);

  const {
    ready,
    snapshot,
    status,
    isSandboxMode,
    readOnly,
    provider,
    createNode,
    upsertNodesBatch,
    patchNode,
    undo,
    redo,
  } = useWorkspace(roomId, null, {
    ticket,
    onAuthExpired: handleAuthExpired,
  });

  // Record visited room in localStorage so /m and /m/offline list cached boards
  useEffect(() => {
    recordRecentRoom(roomId);
  }, [roomId]);

  // Mint short-lived WS ticket with silent fallback to offline/sandbox IndexedDB mode
  useEffect(() => {
    if (typeof window === "undefined") return;

    const urlTicket = new URLSearchParams(window.location.search).get("ticket")?.trim();
    if (urlTicket) {
      setTicket(urlTicket);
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

    const mintTicket = async () => {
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
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as
          | { ticket?: unknown; expiresAt?: unknown }
          | null;
        if (cancelled || !data) return;
        if (typeof data.ticket === "string" && data.ticket.trim()) {
          const nextTicket = data.ticket.trim();
          setTicket(nextTicket);
          clearTimer();
          const delayMs = computeTicketRefreshDelayMs(
            typeof data.expiresAt === "string" ? data.expiresAt : undefined,
          );
          refreshTimer = window.setTimeout(() => {
            void mintTicket();
          }, delayMs);
        }
      } catch {
        // Offline, aborted, or unconfigured backend — stay silently in sandbox mode
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
      }
    };

    mintTicketRef.current = mintTicket;

    if (!urlTicket) {
      void mintTicket();
    } else {
      refreshTimer = window.setTimeout(() => {
        void mintTicket();
      }, computeTicketRefreshDelayMs(undefined));
    }

    return () => {
      cancelled = true;
      mintTicketRef.current = null;
      clearTimer();
      activeController?.abort();
    };
  }, [roomId]);

  // Upgrade live WS provider when a minted/refreshed ticket arrives after boot
  useEffect(() => {
    if (!ready || !ticket) return;
    const resumeKey = `${roomId}:${ticket}`;
    if (resumedTicketRef.current === resumeKey) return;
    const activeProvider = provider.current;
    if (!activeProvider) return;
    resumedTicketRef.current = resumeKey;
    void activeProvider.resumeWithTicket(ticket).catch(() => undefined);
  }, [provider, ready, roomId, ticket]);

  // Seed mobile starter nodes ONLY once after load on demo-* or sandbox-* rooms
  useEffect(() => {
    if (!ready || snapshot.roomId !== roomId || readOnly || seededRoomRef.current === roomId) return;
    seededRoomRef.current = roomId;

    const isDemoOrSandbox =
      roomId.startsWith("demo-") || roomId.startsWith("sandbox-");
    if (!isDemoOrSandbox) return;

    if (snapshot.nodes.length === 0) {
      upsertNodesBatch(buildStarterNodes(0));
      return;
    }

    const hasMobileStarter = snapshot.nodes.some(
      (n) =>
        n.id === "inbox-frame" ||
        n.id === "welcome-sticky" ||
        /Ready offline/i.test(n.title),
    );
    const onlyDesktopSeed = snapshot.nodes.every((n) => DESKTOP_STARTER_IDS.has(n.id));
    if (!hasMobileStarter && onlyDesktopSeed) {
      upsertNodesBatch(buildStarterNodes(680));
    }
  }, [readOnly, ready, roomId, snapshot.nodes, upsertNodesBatch]);

  const handlePatchNode = useCallback(
    (id: string, patch: Partial<CanvasNode>) => {
      patchNode(id, patch);
    },
    [patchNode],
  );

  const handleQuickAdd = useCallback(
    (kind: "sticky" | "checklist" | "markdown", worldX: number, worldY: number) => {
      const created = createNode(kind, worldX, worldY);
      if (!created) return;
      if (kind === "sticky") {
        patchNode(created.id, {
          title: "Quick Sticky",
          color: "#fbbf24",
          tags: ["mobile"],
          text: "Tap to edit…",
        } as Partial<CanvasNode>);
      } else if (kind === "checklist") {
        patchNode(created.id, {
          title: "Checklist",
          color: "#34d399",
          tags: ["mobile"],
        } as Partial<CanvasNode>);
      } else {
        patchNode(created.id, {
          title: "Note",
          color: "#38bdf8",
          tags: ["mobile"],
          markdown: "## Quick Note\n- Captured on mobile",
        } as Partial<CanvasNode>);
      }
    },
    [createNode, patchNode],
  );

  const handleAutoOrganize = useCallback(() => {
    if (readOnly || snapshot.nodes.length === 0) return;
    const now = Date.now();
    const organized = snapshot.nodes.map(
      (node, index) =>
        ({
          ...node,
          x: 24 + (index % 2) * 300,
          y: 24 + Math.floor(index / 2) * 200,
          updatedAt: now,
        }) as CanvasNode,
    );
    upsertNodesBatch(organized);
  }, [readOnly, snapshot.nodes, upsertNodesBatch]);

  return (
    <MobileAppShell
      title={roomId === "sandbox-local" ? "Local Board" : roomId}
      syncStatus={mapSyncTone(status, isSandboxMode, ready)}
      roomId={roomId}
      desktopHref={`/room/${encodeURIComponent(roomId)}`}
      hideInstallBanner
    >
      <MobileBoardCanvas
        nodes={snapshot.nodes}
        readOnly={readOnly}
        onPatchNode={handlePatchNode}
        onQuickAdd={handleQuickAdd}
        onUndo={readOnly ? undefined : undo}
        onRedo={readOnly ? undefined : redo}
        onAutoOrganize={readOnly ? undefined : handleAutoOrganize}
      />
    </MobileAppShell>
  );
}
