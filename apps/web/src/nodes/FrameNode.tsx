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
        className={`inline-flex items-center gap-2 px-3 py-1.5 -mt-9 rounded-t-lg text-[13px] font-semibold border ${
          readOnly || node.locked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
        } ${
          selected
            ? "border-[var(--vc-accent)] bg-[var(--vc-surface)] text-[var(--vc-accent)]"
            : "border-[var(--vc-border-strong)] bg-[var(--vc-surface)] text-[var(--vc-text)]"
        }`}
      >
        <Presentation className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
        <span className="font-mono text-[13px] px-1 rounded bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)]">
          {node.order + 1}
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
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-[var(--vc-accent)] border-2 border-[var(--vc-bg)] cursor-nwse-resize"
          title="Resize frame"
        />
      )}
    </div>
  );
}
