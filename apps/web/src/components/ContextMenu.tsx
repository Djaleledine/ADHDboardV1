"use client";

import React, { useEffect } from "react";
import type { CanvasEdge, CanvasNode, EdgeAnimationStyle, MiniAppKind, NodeType } from "@velocanvas/sync";
import {
  ArrowLeftRight,
  Blocks,
  Calculator,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  FileCode,
  Frame,
  Kanban,
  Layers,
  ListChecks,
  Lock,
  Maximize2,
  Sparkles,
  StickyNote,
  Trash2,
  Unlock,
  Workflow,
} from "lucide-react";

export type ContextMenuState =
  | { kind: "canvas"; screenX: number; screenY: number; worldX: number; worldY: number }
  | { kind: "node"; screenX: number; screenY: number; node: CanvasNode }
  | { kind: "edge"; screenX: number; screenY: number; edge: CanvasEdge };

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onCreateNodeAt: (type: NodeType, worldX: number, worldY: number, miniAppKind?: MiniAppKind) => void;
  onAutoOrganize: () => void;
  onZoomToFit: () => void;
  onDuplicateNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onUpdateEdge: (edge: CanvasEdge) => void;
  onDeleteEdge: (id: string) => void;
}

export function ContextMenu({
  menu,
  onClose,
  onCreateNodeAt,
  onAutoOrganize,
  onZoomToFit,
  onDuplicateNode,
  onDeleteNode,
  onPatchNode,
  onBringToFront,
  onSendToBack,
  onUpdateEdge,
  onDeleteEdge,
}: ContextMenuProps) {
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, onClose]);

  if (!menu) return null;

  // Keep menu comfortably inside viewport
  const left = typeof window !== "undefined" ? Math.min(menu.screenX, window.innerWidth - 230) : menu.screenX;
  const top = typeof window !== "undefined" ? Math.min(menu.screenY, window.innerHeight - 320) : menu.screenY;

  const itemCls =
    "w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800 hover:text-white transition-colors text-left";

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-50"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{ left, top }}
        className="fixed w-56 rounded-2xl bg-slate-900/98 backdrop-blur-xl border border-slate-700/80 shadow-2xl p-1.5 space-y-0.5 vc-animate-pop"
      >
        {menu.kind === "canvas" && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Create Here
            </div>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("sticky", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <StickyNote className="w-3.5 h-3.5 text-amber-300" />
              Sticky Note
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("checklist", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <ListChecks className="w-3.5 h-3.5 text-emerald-400" />
              Cross-List
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("kanban", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <Kanban className="w-3.5 h-3.5 text-sky-400" />
              Kanban Board
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("miniapp", menu.worldX, menu.worldY, "workflow");
                onClose();
              }}
              className={itemCls}
            >
              <Workflow className="w-3.5 h-3.5 text-violet-400" />
              Workflow Runner
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("miniapp", menu.worldX, menu.worldY, "calculator");
                onClose();
              }}
              className={itemCls}
            >
              <Calculator className="w-3.5 h-3.5 text-violet-300" />
              Calculator Mini-App
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("markdown", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <FileCode className="w-3.5 h-3.5 text-slate-300" />
              Markdown Note
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("code", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <Code2 className="w-3.5 h-3.5 text-cyan-400" />
              Code Cell
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNodeAt("frame", menu.worldX, menu.worldY);
                onClose();
              }}
              className={itemCls}
            >
              <Frame className="w-3.5 h-3.5 text-slate-400" />
              Presentation Frame
            </button>

            <div className="h-px bg-slate-800 my-1" />

            <button
              type="button"
              onClick={() => {
                onAutoOrganize();
                onClose();
              }}
              className={itemCls}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Rust DAG Auto-Organize
            </button>
            <button
              type="button"
              onClick={() => {
                onZoomToFit();
                onClose();
              }}
              className={itemCls}
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
              Zoom to Fit
            </button>
          </>
        )}

        {menu.kind === "node" && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
              {menu.node.title || menu.node.type}
            </div>
            <button
              type="button"
              onClick={() => {
                onDuplicateNode(menu.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Copy className="w-3.5 h-3.5 text-sky-400" />
              Duplicate
            </button>
            {menu.node.type !== "frame" && (
              <button
                type="button"
                onClick={() => {
                  onPatchNode(menu.node.id, { collapsed: !menu.node.collapsed });
                  onClose();
                }}
                className={itemCls}
              >
                {menu.node.collapsed ? (
                  <ChevronDown className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                )}
                {menu.node.collapsed ? "Expand Card" : "Collapse Card"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onPatchNode(menu.node.id, { locked: !menu.node.locked });
                onClose();
              }}
              className={itemCls}
            >
              {menu.node.locked ? (
                <Unlock className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-400" />
              )}
              {menu.node.locked ? "Unlock Position" : "Lock Position"}
            </button>
            <button
              type="button"
              onClick={() => {
                onBringToFront(menu.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              Bring to Front
            </button>
            <button
              type="button"
              onClick={() => {
                onSendToBack(menu.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Blocks className="w-3.5 h-3.5 text-slate-400" />
              Send to Back
            </button>

            <div className="h-px bg-slate-800 my-1" />

            <button
              type="button"
              onClick={() => {
                onDeleteNode(menu.node.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15 transition-colors text-left"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Card
            </button>
          </>
        )}

        {menu.kind === "edge" && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Arrow Animation
            </div>
            {(["flow", "pulse", "spark", "none"] as EdgeAnimationStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => {
                  onUpdateEdge({ ...menu.edge, animationStyle: style, animated: style !== "none" });
                  onClose();
                }}
                className={itemCls}
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                <span className="capitalize">{style === "none" ? "Static Line" : `${style} Effect`}</span>
              </button>
            ))}

            <div className="h-px bg-slate-800 my-1" />

            <button
              type="button"
              onClick={() => {
                onUpdateEdge({
                  ...menu.edge,
                  fromNodeId: menu.edge.toNodeId,
                  toNodeId: menu.edge.fromNodeId,
                  fromSide: menu.edge.toSide,
                  toSide: menu.edge.fromSide,
                });
                onClose();
              }}
              className={itemCls}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" />
              Reverse Arrow
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteEdge(menu.edge.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15 transition-colors text-left"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Arrow
            </button>
          </>
        )}
      </div>
    </div>
  );
}
