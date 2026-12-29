"use client";

import React, { use, useCallback, useState } from "react";
import type { CanvasNode } from "@velocanvas/sync";
import { MobileAppShell } from "../../../../components/mobile/MobileAppShell";
import { MobileBoardCanvas } from "../../../../components/mobile/MobileBoardCanvas";

function buildStarterNodes(): CanvasNode[] {
  const now = Date.now();
  return [
    {
      id: "inbox-frame",
      type: "frame",
      x: 20,
      y: 20,
      width: 340,
      height: 280,
      zIndex: 0,
      title: "📱 Mobile Inbox",
      color: "#38bdf8",
      tags: ["inbox", "mobile"],
      order: 0,
      aspectRatio: "free",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "welcome-sticky",
      type: "sticky",
      x: 40,
      y: 72,
      width: 280,
      height: 150,
      zIndex: 1,
      title: "Ready offline",
      color: "#fbbf24",
      tags: ["offline"],
      text: "Pan with one finger, pinch to zoom, long-press to add cards, or switch to List View above.",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export default function MobileRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = use(params);
  const [nodes, setNodes] = useState<CanvasNode[]>(() => buildStarterNodes());
  const [historyPast, setHistoryPast] = useState<CanvasNode[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<CanvasNode[][]>([]);

  const commitNodes = useCallback((updater: (prev: CanvasNode[]) => CanvasNode[]) => {
    setNodes((prev) => {
      const next = updater(prev);
      setHistoryPast((past) => [...past.slice(-24), prev]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handlePatchNode = useCallback(
    (id: string, patch: Partial<CanvasNode>) => {
      commitNodes((prev) =>
        prev.map((node) =>
          node.id === id ? ({ ...node, ...patch, updatedAt: Date.now() } as CanvasNode) : node,
        ),
      );
    },
    [commitNodes],
  );

  const handleQuickAdd = useCallback(
    (kind: "sticky" | "checklist" | "markdown", worldX: number, worldY: number) => {
      const now = Date.now();
      const id = `${kind}-${now}`;
      let created: CanvasNode;
      if (kind === "checklist") {
        created = {
          id,
          type: "checklist",
          x: worldX,
          y: worldY,
          width: 260,
          height: 170,
          zIndex: nodes.length + 1,
          title: "Checklist",
          color: "#34d399",
          tags: ["mobile"],
          items: [{ id: `item-${now}`, text: "First step", done: false, priority: "med" }],
          createdAt: now,
          updatedAt: now,
        };
      } else if (kind === "markdown") {
        created = {
          id,
          type: "markdown",
          x: worldX,
          y: worldY,
          width: 280,
          height: 180,
          zIndex: nodes.length + 1,
          title: "Note",
          color: "#38bdf8",
          tags: ["mobile"],
          markdown: "## Quick Note\n- Captured on mobile",
          createdAt: now,
          updatedAt: now,
        };
      } else {
        created = {
          id,
          type: "sticky",
          x: worldX,
          y: worldY,
          width: 240,
          height: 140,
          zIndex: nodes.length + 1,
          title: "Quick Sticky",
          color: "#fbbf24",
          tags: ["mobile"],
          text: "Tap to edit…",
          createdAt: now,
          updatedAt: now,
        };
      }
      commitNodes((prev) => [...prev, created]);
    },
    [commitNodes, nodes.length],
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      const previous = past[past.length - 1];
      if (!previous) return past;
      setNodes((current) => {
        setHistoryFuture((future) => [current, ...future.slice(0, 24)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      const next = future[0];
      if (!next) return future;
      setNodes((current) => {
        setHistoryPast((past) => [...past.slice(-24), current]);
        return next;
      });
      return future.slice(1);
    });
  }, []);

  const handleAutoOrganize = useCallback(() => {
    commitNodes((prev) =>
      prev.map((node, index) => ({
        ...node,
        x: 24 + (index % 2) * 300,
        y: 24 + Math.floor(index / 2) * 200,
        updatedAt: Date.now(),
      }) as CanvasNode),
    );
  }, [commitNodes]);

  return (
    <MobileAppShell
      title={roomId === "sandbox-local" ? "Local Board" : roomId}
      roomId={roomId}
      desktopHref={`/room/${encodeURIComponent(roomId)}`}
      hideInstallBanner
    >
      <MobileBoardCanvas
        nodes={nodes}
        onPatchNode={handlePatchNode}
        onQuickAdd={handleQuickAdd}
        onUndo={historyPast.length > 0 ? handleUndo : undefined}
        onRedo={historyFuture.length > 0 ? handleRedo : undefined}
        onAutoOrganize={handleAutoOrganize}
      />
    </MobileAppShell>
  );
}
