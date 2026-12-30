"use client";

import React, { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { CanvasNode, ConnectionStatus } from "@velocanvas/sync";
import { Check, Copy, ExternalLink, QrCode, Share2 } from "lucide-react";
import { BootProgressOverlay } from "../../../../components/BootProgressOverlay";
import {
  MobileAppShell,
  type MobileSyncTone,
} from "../../../../components/mobile/MobileAppShell";
import {
  MobileBoardCanvas,
  type MobileRichAddKind,
  type MobileRichAddPayload,
} from "../../../../components/mobile/MobileBoardCanvas";
import { MobileBottomSheet } from "../../../../components/mobile/MobileBottomSheet";
import { SendViaArrowPopover } from "../../../../components/dataflow/SendViaArrowPopover";
import { TransferProvider } from "../../../../components/dataflow/TransferContext";
import { autoArrangeGrid } from "../../../../canvas/organize";
import { BOARD_TEMPLATES, type TemplateId } from "../../../../canvas/templates";
import { useAutoDataFlow } from "../../../../hooks/useAutoDataFlow";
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

function hasLoggedInHintCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim() === "vc_logged_in=1");
}

function parseTemplateId(raw: string | null): TemplateId | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = BOARD_TEMPLATES.find((t) => t.id === trimmed);
  return match ? match.id : null;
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
      color: "#fde047",
      tags: ["offline", "mobile"],
      text: "Pan with one finger, pinch to zoom, tap a card to edit, drag selected cards, or switch to Cards/Frames above.",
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

function MobileRoomPageInner({ roomId }: { roomId: string }) {
  const searchParams = useSearchParams();
  const initialTemplate = parseTemplateId(searchParams.get("template"));
  const [ticket, setTicket] = useState<string | undefined>(undefined);
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"mobile" | "desktop" | null>(null);
  const [bootDismissed, setBootDismissed] = useState(false);
  const mintTicketRef = useRef<(() => Promise<void>) | null>(null);
  const resumedTicketRef = useRef<string | null>(null);
  const seededRoomRef = useRef<string | null>(null);

  const handleAuthExpired = useCallback(() => {
    if (hasLoggedInHintCookie()) {
      void mintTicketRef.current?.();
    }
  }, []);

  const {
    ready,
    bootStage,
    bootProgress,
    wasmError,
    snapshot,
    status,
    isSandboxMode,
    readOnly,
    blobStore,
    crdtDoc,
    spatialWorker,
    provider,
    createNode,
    upsertNodesBatch,
    patchNode,
    duplicateNodes,
    deleteNodes,
    undo,
    redo,
  } = useWorkspace(roomId, initialTemplate, {
    ticket,
    onAuthExpired: handleAuthExpired,
  });

  const dataFlow = useAutoDataFlow(
    crdtDoc.current,
    spatialWorker.current,
    ready && !readOnly,
  );

  // Record visited room in localStorage so /m and /m/boards list cached boards
  useEffect(() => {
    recordRecentRoom(roomId);
  }, [roomId]);

  // Mint short-lived WS ticket ONLY when vc_logged_in=1 cookie is present (zero guest 401 noise)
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
      if (!hasLoggedInHintCookie()) return;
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
      if (hasLoggedInHintCookie()) {
        void mintTicket();
      }
    } else if (hasLoggedInHintCookie()) {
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

  // Seed mobile starter nodes ONLY once after load on demo-* or sandbox-* rooms (when no explicit template)
  useEffect(() => {
    if (
      !ready ||
      snapshot.roomId !== roomId ||
      readOnly ||
      seededRoomRef.current === roomId ||
      initialTemplate
    ) {
      return;
    }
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
  }, [initialTemplate, readOnly, ready, roomId, snapshot.nodes, snapshot.roomId, upsertNodesBatch]);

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
          color: "#fde047",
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

  const handleAddRichNode = useCallback(
    (
      kind: MobileRichAddKind,
      worldX: number,
      worldY: number,
      payload?: MobileRichAddPayload,
    ) => {
      if (kind === "voice") {
        const created = createNode("sticky", worldX, worldY);
        if (!created) return;
        patchNode(created.id, {
          title: payload?.title || "Voice Note",
          color: "#38bdf8",
          tags: ["voice", "mobile"],
          text: payload?.text || "",
        } as Partial<CanvasNode>);
        return;
      }
      if (kind === "image") {
        const created = createNode("image", worldX, worldY);
        if (!created) return;
        const aspect =
          payload?.naturalWidth && payload?.naturalHeight
            ? payload.naturalWidth / Math.max(1, payload.naturalHeight)
            : 4 / 3;
        const w = 300;
        const h = Math.round(Math.max(180, Math.min(360, w / aspect)) + 32);
        patchNode(created.id, {
          title: payload?.title || "Photo",
          width: w,
          height: h,
          src: payload?.src ?? "",
          blobHash: payload?.blobHash,
          fileName: payload?.fileName || "photo.webp",
          caption: payload?.title || "",
          naturalWidth: payload?.naturalWidth,
          naturalHeight: payload?.naturalHeight,
          tags: ["photo", "mobile"],
        } as Partial<CanvasNode>);
        return;
      }
      if (kind === "calculator") {
        createNode("miniapp", worldX, worldY, "calculator");
        return;
      }
      if (kind === "slider") {
        createNode("miniapp", worldX, worldY, "slider");
        return;
      }
      if (kind === "kanban") {
        createNode("kanban", worldX, worldY);
        return;
      }
      if (
        kind === "gantt" ||
        kind === "table" ||
        kind === "chart" ||
        kind === "mindmap" ||
        kind === "decision"
      ) {
        createNode(kind, worldX, worldY);
        return;
      }
      if (kind === "frame") {
        const created = createNode("frame", worldX, worldY);
        if (created && payload?.title) {
          patchNode(created.id, { title: payload.title });
        }
      }
    },
    [createNode, patchNode],
  );

  const handleDeleteNode = useCallback(
    (id: string) => {
      deleteNodes([id]);
    },
    [deleteNodes],
  );

  const handleDuplicateNode = useCallback(
    (id: string) => {
      duplicateNodes([id]);
    },
    [duplicateNodes],
  );

  const handleAutoArrange = useCallback(() => {
    if (readOnly || snapshot.nodes.length === 0) return;
    const contentNodes = snapshot.nodes.filter((n) => n.type !== "frame");
    const targets = contentNodes.length > 0 ? contentNodes : snapshot.nodes;
    const patches = autoArrangeGrid(targets, 28);
    const byId = new Map(patches.map((p) => [p.id, p]));
    const now = Date.now();
    const updated = snapshot.nodes.map((node) => {
      const p = byId.get(node.id);
      if (!p) return node;
      return { ...node, x: p.x, y: p.y, updatedAt: now } as CanvasNode;
    });
    upsertNodesBatch(updated);
  }, [readOnly, snapshot.nodes, upsertNodesBatch]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const mobileRoomUrl = `${origin}/m/room/${encodeURIComponent(roomId)}`;
  const desktopRoomUrl = `${origin}/room/${encodeURIComponent(roomId)}`;

  const handleCopyUrl = useCallback(async (url: string, key: "mobile" | "desktop") => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, []);

  const handleNativeShare = useCallback(async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: `VeloCanvas — ${roomId === "sandbox-local" ? "Local Board" : roomId}`,
        text: "Open this live spatial board in VeloCanvas",
        url: mobileRoomUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  }, [mobileRoomUrl, roomId]);

  const showBootOverlay = !bootDismissed && bootStage !== "ready";

  return (
    <div className="vc-canvas-lock relative h-[100dvh] w-full overflow-hidden bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {showBootOverlay && (
        <BootProgressOverlay
          stage={bootStage}
          progress={bootProgress}
          error={wasmError}
          onContinueOffline={() => setBootDismissed(true)}
          onRetry={() => window.location.reload()}
        />
      )}

      <TransferProvider
        nodes={snapshot.nodes}
        edges={snapshot.edges}
        variables={snapshot.variables ?? {}}
        bindingErrors={dataFlow.bindingErrors}
        executeTransfer={dataFlow.executeTransfer}
        updateVariable={dataFlow.updateVariable}
        unlinkBinding={dataFlow.unlinkBinding}
        toggleBindingMode={dataFlow.toggleBindingMode}
        readOnly={readOnly}
      >
        <MobileAppShell
          title={roomId === "sandbox-local" ? "Local Board" : roomId}
          syncStatus={mapSyncTone(status, isSandboxMode, ready)}
          roomId={roomId}
          desktopHref={`/room/${encodeURIComponent(roomId)}`}
          hideInstallBanner
          headerRight={
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share live room URL"
              title="Share room"
              className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
            >
              <Share2 className="w-4 h-4" />
            </button>
          }
        >
          <MobileBoardCanvas
            nodes={snapshot.nodes}
            edges={snapshot.edges}
            strokes={snapshot.strokes}
            blobStore={blobStore}
            roomId={roomId}
            readOnly={readOnly}
            onPatchNode={handlePatchNode}
            onQuickAdd={handleQuickAdd}
            onAddRichNode={handleAddRichNode}
            onDeleteNode={handleDeleteNode}
            onDuplicateNode={handleDuplicateNode}
            onUndo={readOnly ? undefined : undo}
            onRedo={readOnly ? undefined : redo}
            onAutoArrange={readOnly ? undefined : handleAutoArrange}
            onAutoOrganize={readOnly ? undefined : handleAutoArrange}
          />
        </MobileAppShell>
        <SendViaArrowPopover />
      </TransferProvider>

      <MobileBottomSheet
        open={shareOpen}
        title="Share Live Room"
        subtitle={roomId === "sandbox-local" ? "Local offline sandbox board" : roomId}
        onClose={() => setShareOpen(false)}
      >
        <div className="space-y-4 pb-2 text-sm">
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Link</span>
            </button>
          )}

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--vc-text-muted)]">Mobile Room URL</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={mobileRoomUrl}
                aria-label="Mobile room URL"
                className="flex-1 min-w-0 min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl(mobileRoomUrl, "mobile")}
                aria-label="Copy mobile room URL"
                className="min-h-[42px] px-3 inline-flex items-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold shrink-0"
              >
                {copiedKey === "mobile" ? <Check className="w-4 h-4 text-[var(--vc-success)]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedKey === "mobile" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--vc-text-muted)]">Desktop Room URL</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={desktopRoomUrl}
                aria-label="Desktop room URL"
                className="flex-1 min-w-0 min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl(desktopRoomUrl, "desktop")}
                aria-label="Copy desktop room URL"
                className="min-h-[42px] px-3 inline-flex items-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold shrink-0"
              >
                {copiedKey === "desktop" ? <Check className="w-4 h-4 text-[var(--vc-success)]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedKey === "desktop" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Link
              href={`/m/remote?room=${encodeURIComponent(roomId)}`}
              onClick={() => setShareOpen(false)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
              <span>Call Remote</span>
            </Link>
            <Link
              href="/m/pair"
              onClick={() => setShareOpen(false)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
            >
              <QrCode className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
              <span>Pair PC</span>
            </Link>
          </div>
        </div>
      </MobileBottomSheet>
    </div>
  );
}

export default function MobileRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = use(params);
  return (
    <Suspense
      fallback={
        <div className="vc-canvas-lock flex h-[100dvh] w-full items-center justify-center bg-[var(--vc-bg)] text-sm text-[var(--vc-text-muted)]">
          Loading board…
        </div>
      }
    >
      <MobileRoomPageInner roomId={roomId} />
    </Suspense>
  );
}
