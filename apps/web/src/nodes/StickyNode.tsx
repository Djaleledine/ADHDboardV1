"use client";

import React, { useMemo, useState } from "react";
import type { StickyNodeData } from "@velocanvas/sync";
import { ArrowUpRight } from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { interpolateVariables } from "../dataflow/adapters";
import { extractFirstNumber, sanitizeVariableName } from "../dataflow/errors";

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
  const { openSendViaArrow, variables } = useTransfer();
  const [selectedText, setSelectedText] = useState("");
  const [focused, setFocused] = useState(false);

  const size = node.fontSize ?? "md";
  const words = node.text.trim() ? node.text.trim().split(/\s+/).length : 0;
  const hasTemplateVars = node.text.includes("{{");
  const resolvedText = useMemo(
    () => (hasTemplateVars ? interpolateVariables(node.text, variables) : ""),
    [hasTemplateVars, node.text, variables]
  );

  const captureSelection = (el: HTMLTextAreaElement) => {
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const slice = end > start ? el.value.slice(start, end).trim() : "";
    setSelectedText(slice);
  };

  const handleSendSelection = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const raw = selectedText.trim();
    if (!raw) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const numeric = extractFirstNumber(raw);
    const label = raw.length > 32 ? `${raw.slice(0, 29)}…` : raw;
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "sticky",
        kind: numeric !== null ? "number" : "text",
        label,
        rawValue: raw,
        ...(numeric !== null
          ? {
              numericValue: numeric,
              suggestedVarName: sanitizeVariableName(node.title || raw),
            }
          : {}),
      },
      { x: rect.left, y: rect.bottom + 4 }
    );
  };

  return (
    <div className="flex flex-col h-full">
      <textarea
        value={node.text}
        readOnly={readOnly}
        disabled={readOnly}
        aria-label={`Sticky note text: ${node.title || "Untitled"}`}
        data-wheel-trap="true"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSelect={(e) => captureSelection(e.currentTarget)}
        onMouseUp={(e) => captureSelection(e.currentTarget)}
        onKeyUp={(e) => captureSelection(e.currentTarget)}
        onChange={(e) => {
          if (!readOnly) onPatch(node.id, { text: e.target.value });
        }}
        placeholder="Write a quick note..."
        className={`flex-1 w-full resize-none bg-transparent p-3.5 leading-relaxed text-[var(--vc-input-card-text)] placeholder:text-[var(--vc-input-card-text)] placeholder:opacity-55 outline-none font-medium disabled:cursor-default overflow-y-auto overscroll-contain ${FONT_CLASS[size]}`}
      />
      {hasTemplateVars && !focused && resolvedText !== node.text && (
        <div
          aria-label="Resolved live variables"
          className="px-3 py-1.5 border-t border-black/10 bg-black/5 text-[11px] text-[var(--vc-input-card-text)] leading-snug truncate"
          title={resolvedText}
        >
          <span className="font-semibold opacity-65 mr-1">Live:</span>
          {resolvedText}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 px-3 py-1 border-t border-black/10 text-[10px] text-[var(--vc-input-card-text)] opacity-80">
        <div className="flex items-center gap-2 min-w-0">
          <span>{words} words</span>
          {!readOnly && selectedText && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleSendSelection}
              aria-label="Send selected text via arrow"
              title={`Send "${selectedText}" via arrow`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/15 hover:bg-black/25 text-[var(--vc-input-card-text)] font-semibold transition-colors"
            >
              <ArrowUpRight className="w-2.5 h-2.5" />
              Send
            </button>
          )}
        </div>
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
                size === sz ? "bg-black/20 text-[var(--vc-input-card-text)]" : "hover:bg-black/10"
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
