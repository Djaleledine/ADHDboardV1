"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AnchorSide, CanvasNode } from "@velocanvas/sync";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Copy,
  GripHorizontal,
  Lock,
  Trash2,
  Unlock,
} from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { getNodeDisplayLabel, getNodePrimaryNumericValue } from "../dataflow/adapters";
import { sanitizeVariableName } from "../dataflow/errors";

export interface NodeFrameProps {
  node: CanvasNode;
  selected: boolean;
  zoom: number;
  readOnly?: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onMoveStart: (id: string, e: React.PointerEvent) => void;
  onResizeStart: (id: string, e: React.PointerEvent) => void;
  onConnectStart: (id: string, side: AnchorSide, e: React.PointerEvent) => void;
  onConnectEnd: (id: string, side: AnchorSide) => void;
  onPatch: (id: string, patch: Partial<CanvasNode>, origin?: string) => void;
  onDuplicate?: (id: string) => void;
  onDelete: (id: string) => void;
  onSendCard?: (node: CanvasNode) => void;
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
  readOnly = false,
  onSelect,
  onMoveStart,
  onResizeStart,
  onConnectStart,
  onConnectEnd,
  onPatch,
  onDuplicate,
  onDelete,
  onSendCard,
  onContextMenu,
  children,
}: NodeFrameProps) {
  const { openSendViaArrow, getNodeErrors } = useTransfer();
  const [showErrors, setShowErrors] = useState(false);
  const nodeErrors = getNodeErrors(node.id);
  const isSticky = node.type === "sticky";
  const collapsed = Boolean(node.collapsed);
  const canDrag = !readOnly && !node.locked;
  const allowAutoGrow =
    node.type !== "markdown" &&
    node.type !== "pdf" &&
    node.type !== "table" &&
    node.type !== "video" &&
    node.type !== "image" &&
    node.type !== "code";
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!allowAutoGrow || collapsed || readOnly) return;
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let rafId = 0;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const measured = Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight);
      if (!Number.isFinite(measured) || measured <= node.height + 2) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        onPatch(node.id, { height: measured }, "layout-measure");
      });
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [allowAutoGrow, collapsed, readOnly, node.id, node.height, onPatch]);

  const handleSendCard = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onSendCard) {
      onSendCard(node);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const numeric = getNodePrimaryNumericValue(node);
    const label = getNodeDisplayLabel(node);
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: node.type,
        kind: "whole-card",
        label,
        rawValue: node,
        ...(numeric !== null
          ? {
              numericValue: numeric,
              suggestedVarName: sanitizeVariableName(label),
            }
          : {}),
      },
      { x: rect.left, y: rect.bottom + 4 }
    );
  };

  const firstErr = nodeErrors[0];
  const errorTooltip = firstErr
    ? `${firstErr.diagnostic.message}${firstErr.diagnostic.tip ? ` — Tip: ${firstErr.diagnostic.tip}` : ""}`
    : "";

  return (
    <div
      ref={cardRef}
      role="region"
      aria-label={`${node.type} card: ${node.title || "Untitled"}`}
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
        ...(collapsed
          ? { height: 38 }
          : allowAutoGrow
            ? { minHeight: node.height, height: "auto" }
            : { height: node.height }),
        zIndex: node.zIndex,
        backgroundColor: isSticky ? "var(--vc-input-card)" : "var(--vc-surface)",
        color: isSticky ? "var(--vc-input-card-text)" : "var(--vc-text)",
      }}
      className={`group flex flex-col rounded-xl border shadow-xl transition-shadow select-none ${
        selected
          ? "border-[var(--vc-accent)] ring-2 ring-[var(--vc-accent)]"
          : isSticky
            ? "border-black/15"
            : "border-[var(--vc-border-strong)]"
      }`}
    >
      {/* Drag Handle Header */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect(node.id, e.shiftKey || e.metaKey || e.ctrlKey);
          if (!canDrag) return;
          onMoveStart(node.id, e);
        }}
        className={`relative flex items-center justify-between gap-2 px-3 py-1.5 ${
          collapsed ? "rounded-xl" : "rounded-t-xl border-b"
        } ${canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-default"} ${
          isSticky
            ? "border-black/10 text-[var(--vc-input-card-text)]"
            : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text)]"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {canDrag && <GripHorizontal className="w-3.5 h-3.5 opacity-60 shrink-0" />}
          <input
            type="text"
            value={node.title}
            readOnly={readOnly}
            disabled={readOnly}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (!readOnly) onPatch(node.id, { title: e.target.value });
            }}
            className={`bg-transparent text-xs font-semibold truncate outline-none w-full disabled:cursor-default ${
              isSticky ? "text-[var(--vc-input-card-text)]" : "text-[var(--vc-text)]"
            }`}
            aria-label={`Card title: ${node.title || node.type}`}
          />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {nodeErrors.length > 0 && (
            <button
              type="button"
              aria-label={`${nodeErrors.length} data-flow ${nodeErrors.length === 1 ? "error" : "errors"} on ${node.title || node.type}`}
              aria-expanded={showErrors}
              title={errorTooltip}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setShowErrors((prev) => !prev);
              }}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[10px] font-semibold hover:bg-amber-500/30 transition-colors"
            >
              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
              <span>{nodeErrors.length}</span>
            </button>
          )}
          {!readOnly && (
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
              <button
                type="button"
                aria-label={`Send ${node.title || "card"} via arrow`}
                title="Send card via arrow"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleSendCard}
                className="p-1 rounded hover:bg-sky-500/20 hover:text-sky-400"
              >
                <ArrowUpRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label={collapsed ? `Expand ${node.title || "card"}` : `Collapse ${node.title || "card"}`}
                aria-expanded={!collapsed}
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
                  aria-label={`Duplicate ${node.title || "card"}`}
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
                aria-label={node.locked ? `Unlock ${node.title || "card"}` : `Lock ${node.title || "card"}`}
                aria-pressed={Boolean(node.locked)}
                title={node.locked ? "Unlock" : "Lock"}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onPatch(node.id, { locked: !node.locked })}
                className="p-1 rounded hover:bg-black/15"
              >
                {node.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              </button>
              <button
                type="button"
                aria-label={`Delete ${node.title || "card"}`}
                title="Delete node"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onDelete(node.id)}
                className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
        {showErrors && nodeErrors.length > 0 && (
          <div
            role="alert"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute right-2 top-full mt-1 z-50 w-72 rounded-lg border border-amber-500/40 bg-[var(--vc-surface-popover)] p-2.5 text-[11px] text-[var(--vc-text)] shadow-xl space-y-2"
          >
            {nodeErrors.map((err) => (
              <div key={err.bindingId} className="space-y-0.5">
                <p className="font-semibold text-amber-500 dark:text-amber-300 leading-snug">
                  {err.diagnostic.message}
                </p>
                {err.diagnostic.tip && (
                  <p className="text-[10px] text-[var(--vc-text-muted)] leading-snug">
                    Tip: {err.diagnostic.tip}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Node Body */}
      {!collapsed && (
        <div
          className="flex-1 min-h-0 overflow-hidden overscroll-contain select-text"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      )}

      {/* Connector Anchor Ports */}
      {!readOnly &&
        SIDES.map(({ side, className }) => (
          <button
            key={side}
            type="button"
            aria-label={`Connect from ${side} of ${node.title || node.type}`}
            title={`Connect from ${side}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onConnectStart(node.id, side, e);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onConnectEnd(node.id, side);
            }}
            className={`absolute ${className} w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-[var(--vc-surface)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:scale-125 transition-all cursor-crosshair`}
          />
        ))}

      {/* Bottom-Right Resize Handle */}
      {!readOnly && !node.locked && !collapsed && (
        <div
          role="presentation"
          aria-label={`Resize ${node.title || node.type}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeStart(node.id, e);
          }}
          style={{ transform: `scale(${Math.max(0.8, Math.min(1.4, 1 / zoom))})` }}
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border-2 border-[var(--vc-surface)] cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity"
          title="Resize"
        />
      )}
    </div>
  );
}
