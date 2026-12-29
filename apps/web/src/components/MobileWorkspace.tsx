"use client";

import React, { useState } from "react";
import type {
  CanvasNode,
  ConnectionStatus,
  MiniAppKind,
  PeerAwarenessState,
  TaskPriority,
} from "@velocanvas/sync";
import {
  LayoutGrid,
  Mic,
  Monitor,
  Share2,
  Smartphone,
  Target,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { ExpressionEvaluator } from "../nodes/MiniAppNode";
import type { TemplateId } from "../canvas/templates";
import type {
  InkPoint,
  RecognizedShape,
  SwipeGesture,
} from "../workers/spatial-client";
import { MobileBoardCanvas } from "./mobile/MobileBoardCanvas";
import { MobileCaptureStudio } from "./mobile/MobileCaptureStudio";
import { MobileFocusTasks } from "./mobile/MobileFocusTasks";
import { MobileCallTeleprompter } from "./mobile/MobileCallTeleprompter";

export interface MobileWorkspaceProps {
  roomId: string;
  localUser: { id: string; name: string; color: string };
  status: ConnectionStatus;
  peers: PeerAwarenessState[];
  nodes: CanvasNode[];
  backend?: "rust-wasm";
  readOnly?: boolean;
  evaluateExpression?: ExpressionEvaluator;
  onRecognizeShape?: (points: InkPoint[]) => Promise<RecognizedShape | null>;
  onClassifySwipe?: (dx: number, dy: number, dtMs: number) => Promise<SwipeGesture | null>;
  onOpenShare?: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onQuickAddTask: (text: string, priority: TaskPriority) => void;
  onQuickCaptureNote: (title: string, text: string) => void;
  onSpawnMiniApp: (kind: MiniAppKind) => void;
  onInspectChecklistTask: (nodeId: string, itemId: string) => void;
  onInspectKanbanCard: (nodeId: string, colId: string, cardId: string) => void;
  onUpdateUserName: (name: string) => void;
  onOpenNewWindow: () => void;
  onOpenTemplateInNewWindow: (id: TemplateId) => void;
  onSwitchToDesktop: () => void;
}

type WorkspaceTab = "board" | "capture" | "focus" | "remote";

/**
 * Unified mobile workspace delegating to the dedicated `/m/*` PWA components
 * (`MobileBoardCanvas`, `MobileCaptureStudio`, `MobileFocusTasks`, `MobileCallTeleprompter`)
 * while preserving the exact `MobileWorkspaceProps` contract for `CanvasViewport.tsx`.
 */
export function MobileWorkspace({
  roomId,
  status,
  peers,
  nodes,
  readOnly = false,
  onOpenShare,
  onPatchNode,
  onQuickAddTask,
  onQuickCaptureNote,
  onInspectChecklistTask,
  onInspectKanbanCard,
  onSwitchToDesktop,
}: MobileWorkspaceProps) {
  const [tab, setTab] = useState<WorkspaceTab>("board");
  const [slideIndex, setSlideIndex] = useState(0);

  const isConnected = status === "connected";
  const tabs: readonly {
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  }[] = [
    { id: "board", label: "Board", icon: LayoutGrid },
    { id: "capture", label: "Capture", icon: Mic },
    { id: "focus", label: "Focus", icon: Target },
    { id: "remote", label: "Remote", icon: Smartphone },
  ];

  const handleDesktopSwitch = () => {
    if (typeof document !== "undefined") {
      document.cookie = "vc_device_pref=desktop; Path=/; Max-Age=31536000; SameSite=Lax";
    }
    onSwitchToDesktop();
  };

  return (
    <div
      className={`vc-mobile-shell flex flex-col w-full overflow-hidden ${
        tab === "remote" ? "bg-black text-zinc-50" : "bg-[var(--vc-bg)] text-[var(--vc-text)]"
      }`}
    >
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-bold tracking-tight truncate">{roomId}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 py-0.5 text-[11px] font-medium shrink-0 ${
              isConnected ? "text-[var(--vc-success)]" : "text-[var(--vc-warning)]"
            }`}
          >
            {isConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            <span>{isConnected ? `${peers.length + 1}` : "Offline"}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenShare && (
            <button
              type="button"
              onClick={onOpenShare}
              aria-label="Share board"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text)]"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleDesktopSwitch}
            aria-label="Switch to Desktop View"
            className="min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-medium text-[var(--vc-text-muted)]"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Desktop</span>
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
        {tab === "board" && (
          <MobileBoardCanvas
            nodes={nodes}
            readOnly={readOnly}
            onPatchNode={onPatchNode}
            onQuickAdd={(kind) => {
              if (kind === "checklist") onQuickAddTask("New task", "med");
              else onQuickCaptureNote("Quick Note", "Tap to edit…");
            }}
          />
        )}

        {tab === "capture" && (
          <MobileCaptureStudio
            onCapture={(payload) => {
              if (payload.kind === "task") {
                onQuickAddTask(payload.text || payload.title, payload.priority ?? "med");
              } else {
                onQuickCaptureNote(payload.title, payload.text);
              }
            }}
          />
        )}

        {tab === "focus" && (
          <MobileFocusTasks
            nodes={nodes}
            onQuickAddTask={onQuickAddTask}
            onToggleChecklistItem={onInspectChecklistTask}
            onToggleKanbanCard={onInspectKanbanCard}
          />
        )}

        {tab === "remote" && (
          <MobileCallTeleprompter
            slideIndex={slideIndex}
            slideCount={9}
            onSlideChange={(delta) => setSlideIndex((prev) => Math.max(0, Math.min(8, prev + delta)))}
          />
        )}
      </main>

      <nav
        aria-label="Mobile workspace tabs"
        className={`shrink-0 grid grid-cols-4 border-t border-[var(--vc-border)] ${
          tab === "remote" ? "bg-black" : "bg-[var(--vc-surface)]"
        }`}
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={`min-h-[52px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? "text-[var(--vc-accent)]" : "text-[var(--vc-text-muted)]"
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
