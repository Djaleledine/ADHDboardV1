"use client";

import React from "react";
import type { StickyNodeData } from "@velocanvas/sync";

export interface StickyNodeProps {
  node: StickyNodeData;
  onPatch: (id: string, patch: Partial<StickyNodeData>) => void;
  readOnly?: boolean;
}

const FONT_CLASS = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base",
};

export function StickyNode({ node, onPatch, readOnly = false }: StickyNodeProps) {
  const size = node.fontSize ?? "md";
  const words = node.text.trim() ? node.text.trim().split(/\s+/).length : 0;

  return (
    <div className="flex flex-col h-full">
      <textarea
        value={node.text}
        readOnly={readOnly}
        disabled={readOnly}
        aria-label={`Sticky note text: ${node.title || "Untitled"}`}
        data-wheel-trap="true"
        onChange={(e) => {
          if (!readOnly) onPatch(node.id, { text: e.target.value });
        }}
        placeholder="Write a quick note..."
        className={`flex-1 w-full resize-none bg-transparent p-3.5 leading-relaxed text-slate-900 placeholder:text-slate-800/45 outline-none font-medium disabled:cursor-default overflow-y-auto overscroll-contain ${FONT_CLASS[size]}`}
      />
      <div className="flex items-center justify-between px-3 py-1 border-t border-black/10 text-[10px] text-slate-900/65">
        <span>{words} words</span>
        <div className="flex items-center gap-1" role="group" aria-label="Sticky note font size">
          {(["sm", "md", "lg"] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              disabled={readOnly}
              aria-pressed={size === sz}
              aria-label={`Font size ${sz}`}
              onClick={() => {
                if (!readOnly) onPatch(node.id, { fontSize: sz });
              }}
              className={`px-1.5 py-0.2 rounded font-bold uppercase disabled:opacity-50 ${
                size === sz ? "bg-black/15 text-slate-950" : "hover:bg-black/10"
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
