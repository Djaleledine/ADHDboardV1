"use client";

import React, { Suspense, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import type {
  CanvasNode,
  ChecklistItem,
  ChecklistNodeData,
  ConnectionStatus,
  KanbanNodeData,
  TaskPriority,
} from "@velocanvas/sync";
import {
  MobileAppShell,
  type MobileSyncTone,
} from "../../../components/mobile/MobileAppShell";
import { MobileFocusTasks } from "../../../components/mobile/MobileFocusTasks";
import { useWorkspace } from "../../../hooks/useWorkspace";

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

function FocusPageInner() {
  const params = useSearchParams();
  const roomParam = params.get("room")?.trim() || "";
  const roomId = roomParam || "sandbox-local";

  const {
    ready,
    status,
    isSandboxMode,
    snapshot,
    createNode,
    patchNode,
  } = useWorkspace(roomId);

  const handleToggleChecklistItem = useCallback(
    (nodeId: string, itemId: string) => {
      const target = snapshot.nodes.find(
        (node): node is ChecklistNodeData =>
          node.id === nodeId && node.type === "checklist",
      );
      if (!target) return;
      const nextItems = target.items.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item,
      );
      patchNode(nodeId, {
        items: nextItems,
        updatedAt: Date.now(),
      } as Partial<CanvasNode>);
    },
    [patchNode, snapshot.nodes],
  );

  const handleToggleKanbanCard = useCallback(
    (nodeId: string, columnId: string, cardId: string) => {
      const target = snapshot.nodes.find(
        (node): node is KanbanNodeData =>
          node.id === nodeId && node.type === "kanban",
      );
      if (!target) return;
      const nextColumns = target.columns.map((col) =>
        col.id === columnId
          ? {
              ...col,
              cards: col.cards.map((card) =>
                card.id === cardId ? { ...card, done: !card.done } : card,
              ),
            }
          : col,
      );
      patchNode(nodeId, {
        columns: nextColumns,
        updatedAt: Date.now(),
      } as Partial<CanvasNode>);
    },
    [patchNode, snapshot.nodes],
  );

  const handleQuickAddTask = useCallback(
    (text: string, priority: TaskPriority) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const newItem: ChecklistItem = {
        id: `task-${crypto.randomUUID().slice(0, 8)}`,
        text: trimmed,
        done: false,
        priority,
      };
      const existingChecklist =
        snapshot.nodes.find(
          (node): node is ChecklistNodeData =>
            node.type === "checklist" &&
            (node.title === "Focus Tasks" || node.title === "📱 Mobile Inbox Tasks"),
        ) ??
        snapshot.nodes.find(
          (node): node is ChecklistNodeData => node.type === "checklist",
        );

      if (existingChecklist) {
        patchNode(existingChecklist.id, {
          items: [newItem, ...existingChecklist.items],
          updatedAt: Date.now(),
        } as Partial<CanvasNode>);
        return;
      }

      const created = createNode("checklist", 40, 40);
      if (!created) return;
      patchNode(created.id, {
        title: "Focus Tasks",
        color: "#34d399",
        tags: ["tasks", "mobile", "focus"],
        items: [newItem],
      } as Partial<CanvasNode>);
    },
    [createNode, patchNode, snapshot.nodes],
  );

  return (
    <MobileAppShell
      title="Focus"
      syncStatus={mapSyncTone(status, isSandboxMode, ready)}
      roomId={roomParam || undefined}
      desktopHref={roomParam ? `/room/${encodeURIComponent(roomParam)}` : "/"}
    >
      <MobileFocusTasks
        nodes={snapshot.nodes}
        onToggleChecklistItem={handleToggleChecklistItem}
        onToggleKanbanCard={handleToggleKanbanCard}
        onQuickAddTask={handleQuickAddTask}
      />
    </MobileAppShell>
  );
}

export default function MobileFocusPage() {
  return (
    <Suspense
      fallback={
        <div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">
          Loading focus studio…
        </div>
      }
    >
      <FocusPageInner />
    </Suspense>
  );
}
