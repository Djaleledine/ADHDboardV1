"use client";

import React from "react";
import type { FrameNodeData } from "@velocanvas/sync";
import { Presentation } from "lucide-react";

interface FrameNodeProps {
  node: FrameNodeData;
  selected: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onMoveStart: (id: string, e: React.PointerEvent) => void;
  onResizeStart: (id: string, e: React.PointerEvent) => void;
  onPatch: (id: string, patch: Partial<FrameNodeData>) => void;
}

export function FrameNode({
  node,
  selected,
  onSelect,
  onMoveStart,
  onResizeStart,
  onPatch,
}: FrameNodeProps) {
  return (
    <div
      data-node-id={node.id}
      data-node-type="frame"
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
          onMoveStart(node.id, e);
        }}
        className={`inline-flex items-center gap-2 px-2.5 py-1 -mt-8 rounded-t-lg text-xs font-semibold cursor-grab active:cursor-grabbing border ${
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
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onPatch(node.id, { title: e.target.value })}
          className="bg-transparent outline-none w-36"
        />
      </div>
      <div
        style={{ pointerEvents: "auto" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onResizeStart(node.id, e);
        }}
        className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border-2 border-slate-950 cursor-nwse-resize"
        title="Resize frame"
      />
    </div>
  );
}
