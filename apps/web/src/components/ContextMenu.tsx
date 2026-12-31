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
  Timer,
  Trash2,
  Unlock,
} from "lucide-react";

export type ContextMenuState =
  | { kind: "canvas"; screenX: number; screenY: number; worldX: number; worldY: number }
  | { kind: "node"; screenX: number; screenY: number; node: CanvasNode }
  | { kind: "edge"; screenX: number; screenY: number; edge: CanvasEdge };

export interface ContextMenuProps {
  menu: ContextMenuState | null;
  readOnly?: boolean;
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
  readOnly = false,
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

  const left = typeof window !== "undefined" ? Math.min(menu.screenX, window.innerWidth - 230) : menu.screenX;
  const top = typeof window !== "undefined" ? Math.min(menu.screenY, window.innerHeight - 320) : menu.screenY;

  const itemCls =
    "w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs os-text-primary hover:bg-[var(--vc-surface-hover)] transition-colors text-left";

  return (
    <div
      role="presentation"
      onPointerDown={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-[var(--vc-z-popover-backdrop)]"
    >
      <div
        role="menu"
        aria-label="Canvas context menu"
        data-wheel-trap="true"
        onPointerDown={(e) => e.stopPropagation()}
        style={{ left, top }}
        className="fixed z-[var(--vc-z-popover)] w-56 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-1.5 space-y-0.5 vc-animate-pop"
      >
        {menu.kind === "canvas" && (
          <>
            {!readOnly && (
              <>
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Create Here
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("sticky", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <StickyNote className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  Sticky Note
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("checklist", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <ListChecks className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  Cross-List
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("kanban", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Kanban className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Kanban Board
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("miniapp", menu.worldX, menu.worldY, "calculator");
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Calculator className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                  Calculator Mini-App
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("miniapp", menu.worldX, menu.worldY, "timer");
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Timer className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  Focus Timer Mini-App
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("markdown", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <FileCode className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                  Markdown Note
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("code", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Code2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  Code Cell
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateNodeAt("frame", menu.worldX, menu.worldY);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Frame className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  Presentation Frame
                </button>

                <div className="h-px bg-slate-800 my-1" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onAutoOrganize();
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--vc-warning)]" aria-hidden="true" />
                  Tidy up board
                </button>
              </>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onZoomToFit();
                onClose();
              }}
              className={itemCls}
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Zoom to Fit
            </button>
          </>
        )}

        {menu.kind === "node" && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
              {menu.node.title || menu.node.type}
            </div>
            {readOnly ? (
              <div className="px-2.5 py-1.5 text-[11px] text-amber-300/90">
                Read-only viewer access
              </div>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDuplicateNode(menu.node.id);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Copy className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Duplicate
                </button>
                {menu.node.type !== "frame" && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onPatchNode(menu.node.id, { collapsed: !menu.node.collapsed });
                      onClose();
                    }}
                    className={itemCls}
                  >
                    {menu.node.collapsed ? (
                      <ChevronDown className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    )}
                    {menu.node.collapsed ? "Expand Card" : "Collapse Card"}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onPatchNode(menu.node.id, { locked: !menu.node.locked });
                    onClose();
                  }}
                  className={itemCls}
                >
                  {menu.node.locked ? (
                    <Unlock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  )}
                  {menu.node.locked ? "Unlock Position" : "Lock Position"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onBringToFront(menu.node.id);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Layers className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  Bring to Front
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSendToBack(menu.node.id);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Blocks className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  Send to Back
                </button>

                <div className="h-px bg-slate-800 my-1" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteNode(menu.node.id);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15 transition-colors text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete Card
                </button>
              </>
            )}
          </>
        )}

        {menu.kind === "edge" && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Arrow Animation
            </div>
            {readOnly ? (
              <div className="px-2.5 py-1.5 text-[11px] text-amber-300/90">
                Read-only viewer access
              </div>
            ) : (
              <>
                {(["flow", "pulse", "spark", "none"] as EdgeAnimationStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onUpdateEdge({ ...menu.edge, animationStyle: style, animated: style !== "none" });
                      onClose();
                    }}
                    className={itemCls}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span className="capitalize">
                      {style === "none" ? "Static Line" : `${style} Effect`}
                    </span>
                  </button>
                ))}

                <div className="h-px bg-slate-800 my-1" />

                <button
                  type="button"
                  role="menuitem"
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
                  <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Reverse Arrow
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteEdge(menu.edge.id);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15 transition-colors text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete Arrow
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
