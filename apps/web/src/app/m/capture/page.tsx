"use client";

import React, { Suspense, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import type {
  CanvasNode,
  ChecklistItem,
  ChecklistNodeData,
  ConnectionStatus,
  FrameNodeData,
  MarkdownNodeData,
  StickyNodeData,
} from "@velocanvas/sync";
import {
  MobileAppShell,
  type MobileSyncTone,
} from "../../../components/mobile/MobileAppShell";
import {
  MobileCaptureStudio,
  type CaptureMode,
  type MobileCapturePayload,
} from "../../../components/mobile/MobileCaptureStudio";
import { useWorkspace } from "../../../hooks/useWorkspace";

const INBOX_FRAME_TITLE = "📱 Mobile Inbox";
const INBOX_CHECKLIST_TITLE = "📱 Mobile Inbox Tasks";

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

function CapturePageInner() {
  const params = useSearchParams();
  const modeParam = params.get("mode");
  const initialMode: CaptureMode =
    modeParam === "camera" || modeParam === "note" || modeParam === "voice"
      ? modeParam
      : "voice";
  const shared = params.get("shared") ?? "";
  const roomParam = params.get("room")?.trim() || "";
  const roomId = roomParam || "sandbox-local";

  const {
    ready,
    status,
    isSandboxMode,
    snapshot,
    upsertNodesBatch,
    patchNode,
  } = useWorkspace(roomId);

  const handleCapture = useCallback(
    (payload: MobileCapturePayload) => {
      const now = payload.createdAt || Date.now();
      const existingNodes = snapshot.nodes;
      const maxZ = existingNodes.reduce((max, node) => Math.max(max, node.zIndex), 1);

      const existingFrame = existingNodes.find(
        (node): node is FrameNodeData =>
          node.type === "frame" && node.title === INBOX_FRAME_TITLE,
      );

      const frameCount = existingNodes.filter((node) => node.type === "frame").length;
      const frame: FrameNodeData = existingFrame ?? {
        id: `inbox-frame-${crypto.randomUUID().slice(0, 8)}`,
        type: "frame",
        x: 20,
        y: 20,
        width: 360,
        height: 360,
        zIndex: 0,
        title: INBOX_FRAME_TITLE,
        color: "#38bdf8",
        tags: ["inbox", "mobile"],
        order: frameCount,
        aspectRatio: "free",
        createdAt: now,
        updatedAt: now,
      };

      const nodesInFrame = existingNodes.filter(
        (node) =>
          node.type !== "frame" &&
          node.x >= frame.x &&
          node.x <= frame.x + frame.width &&
          node.y >= frame.y &&
          node.y <= frame.y + frame.height,
      );
      const nextY = frame.y + 64 + nodesInFrame.length * 168;
      const nextHeight = Math.max(frame.height, nextY - frame.y + 220);

      const batch: CanvasNode[] = [];
      if (!existingFrame) {
        batch.push({ ...frame, height: nextHeight });
      } else if (nextHeight > existingFrame.height) {
        patchNode(existingFrame.id, { height: nextHeight, updatedAt: now });
      }

      if (payload.kind === "task") {
        const itemText = payload.text
          ? `${payload.title}: ${payload.text}`
          : payload.title;
        const newItem: ChecklistItem = {
          id: `item-${crypto.randomUUID().slice(0, 8)}`,
          text: itemText,
          done: false,
          priority: payload.priority ?? "med",
        };
        const existingChecklist = existingNodes.find(
          (node): node is ChecklistNodeData =>
            node.type === "checklist" && node.title === INBOX_CHECKLIST_TITLE,
        );
        if (existingChecklist) {
          if (batch.length > 0) upsertNodesBatch(batch);
          patchNode(existingChecklist.id, {
            items: [...existingChecklist.items, newItem],
            updatedAt: now,
          } as Partial<CanvasNode>);
          return;
        }
        const checklistNode: ChecklistNodeData = {
          id: `node-${crypto.randomUUID().slice(0, 8)}`,
          type: "checklist",
          x: frame.x + 20,
          y: nextY,
          width: 310,
          height: 180,
          zIndex: maxZ + 1,
          title: INBOX_CHECKLIST_TITLE,
          color: "#34d399",
          tags: ["inbox", "mobile", "task"],
          items: [newItem],
          createdAt: now,
          updatedAt: now,
        };
        batch.push(checklistNode);
        upsertNodesBatch(batch);
        return;
      }

      if (payload.kind === "photo" && payload.imageDataUrl) {
        const mdLines = [`![${payload.title}](${payload.imageDataUrl})`];
        if (payload.text) {
          mdLines.push("", payload.text);
        }
        const photoNode: MarkdownNodeData = {
          id: `node-${crypto.randomUUID().slice(0, 8)}`,
          type: "markdown",
          x: frame.x + 20,
          y: nextY,
          width: 310,
          height: 240,
          zIndex: maxZ + 1,
          title: payload.title,
          color: "#38bdf8",
          tags: ["inbox", "mobile", "photo"],
          markdown: mdLines.join("\n"),
          createdAt: now,
          updatedAt: now,
        };
        batch.push(photoNode);
        upsertNodesBatch(batch);
        return;
      }

      const stickyNode: StickyNodeData = {
        id: `node-${crypto.randomUUID().slice(0, 8)}`,
        type: "sticky",
        x: frame.x + 20,
        y: nextY,
        width: 300,
        height: 152,
        zIndex: maxZ + 1,
        title: payload.title,
        color: payload.kind === "voice" ? "#38bdf8" : "#fde047",
        tags: ["inbox", "mobile", payload.kind],
        text: payload.text || payload.title,
        fontSize: "md",
        createdAt: now,
        updatedAt: now,
      };
      batch.push(stickyNode);
      upsertNodesBatch(batch);
    },
    [patchNode, snapshot.nodes, upsertNodesBatch],
  );

  return (
    <MobileAppShell
      title="Capture"
      syncStatus={mapSyncTone(status, isSandboxMode, ready)}
      roomId={roomParam || undefined}
      desktopHref={roomParam ? `/room/${encodeURIComponent(roomParam)}` : "/"}
    >
      <MobileCaptureStudio
        initialMode={initialMode}
        initialSharedText={shared}
        onCapture={handleCapture}
      />
    </MobileAppShell>
  );
}

export default function MobileCapturePage() {
  return (
    <Suspense
      fallback={
        <div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">
          Loading capture studio…
        </div>
      }
    >
      <CapturePageInner />
    </Suspense>
  );
}
