"use client";

import React from "react";
import type { AnchorSide, CanvasNode } from "@velocanvas/sync";
import { ChevronDown, ChevronUp, Copy, GripHorizontal, Lock, Trash2, Unlock } from "lucide-react";

interface NodeFrameProps {
  node: CanvasNode;
  selected: boolean;
  zoom: number;
  onSelect: (id: string, additive: boolean) => void;
  onMoveStart: (id: string, e: React.PointerEvent) => void;
  onResizeStart: (id: string, e: React.PointerEvent) => void;
  onConnectStart: (id: string, side: AnchorSide, e: React.PointerEvent) => void;
  onConnectEnd: (id: string, side: AnchorSide) => void;
  onPatch: (id: string, patch: Partial<CanvasNode>) => void;
  onDuplicate?: (id: string) => void;
  onDelete: (id: string) => void;
  onContextMenu?: (node: CanvasNode, e: React.MouseEvent) => void;
  children: React.ReactNode;
}

const SIDES: { side: AnchorSide; className: string }[] = [
  { side: "top", className: "left-1/2 -top-2 -translate-x-1/2" },
  { side: "right", className: "-right-2 top-1/2 -translate-y-1/2" },
  { side: "bottom", className: "left-1/2 -bottom-2 -translate-x-1/2" },
  { side: "left", className: "-left-2 top-1/2 -translate-y-1/2" },
];

export function NodeFrame({
  node,
  selected,
  zoom,
  onSelect,
  onMoveStart,
  onResizeStart,
  onConnectStart,
  onConnectEnd,
  onPatch,
  onDuplicate,
  onDelete,
  onContextMenu,
  children,
}: NodeFrameProps) {
  const isSticky = node.type === "sticky";
  const collapsed = Boolean(node.collapsed);

  return (
    <div
      data-node-id={node.id}
      data-node-type={node.type}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect(node.id, e.shiftKey || e.metaKey || e.ctrlKey);
      }}
      onContextMenu={(e) => {
        if (!onContextMenu) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect(node.id, false);
        onContextMenu(node, e);
      }}
      style={{
        position: "absolute",
        left: node.x,
        top: node.y,
        width: node.width,
        height: collapsed ? 38 : node.height,
        zIndex: node.zIndex,
        backgroundColor: isSticky ? node.color : "#111827",
      }}
      className={`group flex flex-col rounded-xl border shadow-xl transition-shadow select-none ${
        selected
          ? "border-sky-400 ring-2 ring-sky-400/50"
          : isSticky
            ? "border-black/15"
            : "border-slate-700/80"
      }`}
    >
      {/* Drag Handle Header */}
      <div
        onPointerDown={(e) => {
          if (node.locked) return;
          e.stopPropagation();
          onSelect(node.id, e.shiftKey || e.metaKey || e.ctrlKey);
          onMoveStart(node.id, e);
        }}
        className={`flex items-center justify-between gap-2 px-3 py-1.5 ${
          collapsed ? "rounded-xl" : "rounded-t-xl border-b"
        } cursor-grab active:cursor-grabbing ${
          isSticky
            ? "border-black/10 text-slate-900"
            : "border-slate-800 bg-slate-900/85 text-slate-200"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 opacity-60 shrink-0" />
          <input
            type="text"
            value={node.title}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => onPatch(node.id, { title: e.target.value })}
            className={`bg-transparent text-xs font-semibold truncate outline-none w-full ${
              isSticky ? "text-slate-900" : "text-slate-100"
            }`}
            aria-label="Node title"
          />
        </div>
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            title={collapsed ? "Expand card" : "Collapse card"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onPatch(node.id, { collapsed: !collapsed })}
            className="p-1 rounded hover:bg-black/15"
          >
            {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          </button>
          {onDuplicate && (
            <button
              type="button"
              title="Duplicate card"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onDuplicate(node.id)}
              className="p-1 rounded hover:bg-black/15"
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            title={node.locked ? "Unlock" : "Lock"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onPatch(node.id, { locked: !node.locked })}
            className="p-1 rounded hover:bg-black/15"
          >
            {node.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          </button>
          <button
            type="button"
            title="Delete node"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onDelete(node.id)}
            className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Node Body */}
      {!collapsed && (
        <div
          className="flex-1 min-h-0 overflow-hidden select-text"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      )}

      {/* Connector Anchor Ports */}
      {SIDES.map(({ side, className }) => (
        <button
          key={side}
          type="button"
          title={`Connect from ${side}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            onConnectStart(node.id, side, e);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onConnectEnd(node.id, side);
          }}
          className={`absolute ${className} w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-slate-950 opacity-0 group-hover:opacity-100 hover:scale-125 transition-all cursor-crosshair`}
        />
      ))}

      {/* Bottom-Right Resize Handle */}
      {!node.locked && !collapsed && (
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeStart(node.id, e);
          }}
          style={{ transform: `scale(${Math.max(0.8, Math.min(1.4, 1 / zoom))})` }}
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border-2 border-slate-950 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity"
          title="Resize"
        />
      )}
    </div>
  );
}
