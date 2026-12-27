"use client";

import React from "react";
import type { FrameNodeData } from "@velocanvas/sync";
import { Presentation } from "lucide-react";

export interface FrameNodeProps {
  node: FrameNodeData;
  selected: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onMoveStart: (id: string, e: React.PointerEvent) => void;
  onResizeStart: (id: string, e: React.PointerEvent) => void;
  onPatch: (id: string, patch: Partial<FrameNodeData>) => void;
  readOnly?: boolean;
}

export function FrameNode({
  node,
  selected,
  onSelect,
  onMoveStart,
  onResizeStart,
  onPatch,
  readOnly = false,
}: FrameNodeProps) {
  return (
    <div
      data-node-id={node.id}
      data-node-type="frame"
      role="region"
      aria-label={`Presentation frame ${node.order + 1}: ${node.title || "Untitled"}`}
      style={{
        position: "absolute",
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
        zIndex: node.zIndex,
        pointerEvents: "none",
      }}
      className="rounded-xl"
    >
      <div
        style={{ pointerEvents: "auto" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect(node.id, e.shiftKey || e.metaKey || e.ctrlKey);
          if (!readOnly && !node.locked) {
            onMoveStart(node.id, e);
          }
        }}
        className={`inline-flex items-center gap-2 px-2.5 py-1 -mt-8 rounded-t-lg text-xs font-semibold border ${
          readOnly || node.locked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
        } ${
          selected
            ? "bg-sky-500/20 border-sky-400 text-sky-200"
            : "bg-slate-900/90 border-slate-700 text-slate-300"
        }`}
      >
        <Presentation className="w-3.5 h-3.5 text-sky-400" />
        <span className="font-mono text-[10px] px-1 rounded bg-slate-800 text-sky-300">
          #{node.order + 1}
        </span>
        <input
          type="text"
          value={node.title}
          readOnly={readOnly}
          disabled={readOnly}
          aria-label={`Frame ${node.order + 1} title`}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            if (!readOnly) onPatch(node.id, { title: e.target.value });
          }}
          className="bg-transparent outline-none w-36 disabled:cursor-default"
        />
      </div>
      {!readOnly && !node.locked && (
        <div
          role="presentation"
          aria-label="Resize frame"
          style={{ pointerEvents: "auto" }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeStart(node.id, e);
          }}
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border-2 border-slate-950 cursor-nwse-resize"
          title="Resize frame"
        />
      )}
    </div>
  );
}
