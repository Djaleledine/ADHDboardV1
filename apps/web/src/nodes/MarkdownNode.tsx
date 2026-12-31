"use client";

import React, { useMemo, useState } from "react";
import type { MarkdownNodeData } from "@velocanvas/sync";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { ArrowUpRight, Bold, CheckSquare, Eye, Heading2, Pencil, Quote } from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { interpolateVariables } from "../dataflow/adapters";
import { extractFirstNumber, sanitizeVariableName } from "../dataflow/errors";

export interface MarkdownNodeProps {
  node: MarkdownNodeData;
  onPatch: (id: string, patch: Partial<MarkdownNodeData>) => void;
  readOnly?: boolean;
}

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|#|\/)/i;
const TASK_LINE_RE = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)/;
const FENCE_RE = /^(\s*)(`{3,}|~{3,})/;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function findTaskLineIndices(markdown: string): number[] {
  const lines = markdown.split("\n");
  const indices: number[] = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[2] ?? "";
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0] ?? "`";
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }
    if (!inFence && TASK_LINE_RE.test(line)) {
      indices.push(i);
    }
  }
  return indices;
}

/**
 * Renders GFM Markdown into DOMPurify-sanitized HTML with safe external links
 * and interactive task-list checkboxes tagged by source checkbox ordinal.
 */
export function renderSanitizedMarkdown(markdown: string, readOnly: boolean = false): string {
  const rawParsed = marked.parse(markdown || "", {
    gfm: true,
    breaks: true,
    async: false,
  });
  let html = typeof rawParsed === "string" ? rawParsed : "";

  if (typeof window === "undefined" || !DOMPurify.isSupported) {
    let ssrCheckboxIdx = 0;
    const escapedLines = (markdown || "").split(/\r?\n/).map((line) => {
      const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
      if (taskMatch) {
        const checked = (taskMatch[1] ?? "").toLowerCase() === "x";
        const idx = ssrCheckboxIdx++;
        const text = escapeHtml(taskMatch[2] ?? "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        return `<div class="flex items-start gap-1.5 my-0.5"><input type="checkbox" data-md-checkbox-idx="${idx}"${checked ? " checked" : ""} disabled class="vc-md-checkbox" aria-label="Toggle markdown task ${idx + 1}" /><span>${text}</span></div>`;
      }
      const h3Match = line.match(/^###\s+(.*)$/);
      if (h3Match) return `<h3>${escapeHtml(h3Match[1] ?? "")}</h3>`;
      const h2Match = line.match(/^##\s+(.*)$/);
      if (h2Match) return `<h2>${escapeHtml(h2Match[1] ?? "")}</h2>`;
      const h1Match = line.match(/^#\s+(.*)$/);
      if (h1Match) return `<h1>${escapeHtml(h1Match[1] ?? "")}</h1>`;
      return escapeHtml(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    });
    return escapedLines.join("<br />");
  }

  let checkboxIdx = 0;
  html = html.replace(
    /<input\b([^>]*\btype=["']checkbox["'][^>]*)>/gi,
    (_full, attrs: string) => {
      const isChecked = /\bchecked\b/i.test(attrs);
      const idx = checkboxIdx;
      checkboxIdx += 1;
      return `<input type="checkbox" data-md-checkbox-idx="${idx}"${isChecked ? " checked" : ""}${readOnly ? " disabled" : ""} class="vc-md-checkbox" aria-label="Toggle markdown task ${idx + 1}" />`;
    }
  );

  const sanitized = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#|\.|\/)/i,
    ADD_ATTR: ["target", "rel", "data-md-checkbox-idx", "checked", "disabled", "type", "class", "aria-label"],
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "textarea", "select", "button"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur", "style"],
  });

  // Enforce safe link attributes (target="_blank" rel="noopener noreferrer") and strip unsafe hrefs
  const template = document.createElement("template");
  template.innerHTML = sanitized;
  const anchors = template.content.querySelectorAll("a");
  for (const anchor of anchors) {
    const href = anchor.getAttribute("href")?.trim() ?? "";
    if (!href || !SAFE_URL_RE.test(href)) {
      anchor.removeAttribute("href");
    } else {
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    }
  }
  return template.innerHTML;
}

export function MarkdownNode({ node, onPatch, readOnly = false }: MarkdownNodeProps) {
  const { openSendViaArrow, variables } = useTransfer();
  const [editing, setEditing] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const isEditing = editing && !readOnly;

  const taskIndices = useMemo(() => findTaskLineIndices(node.markdown), [node.markdown]);

  const taskStats = useMemo(() => {
    const lines = node.markdown.split("\n");
    let done = 0;
    for (const idx of taskIndices) {
      const m = (lines[idx] ?? "").match(TASK_LINE_RE);
      if (m && (m[2] === "x" || m[2] === "X")) {
        done += 1;
      }
    }
    return { total: taskIndices.length, done };
  }, [node.markdown, taskIndices]);

  const interpolatedMarkdown = useMemo(
    () => (isEditing ? node.markdown : interpolateVariables(node.markdown, variables)),
    [isEditing, node.markdown, variables]
  );

  const sanitizedHtml = useMemo(
    () => (isEditing ? "" : renderSanitizedMarkdown(interpolatedMarkdown, readOnly)),
    [isEditing, interpolatedMarkdown, readOnly]
  );

  const captureTextareaSelection = (el: HTMLTextAreaElement) => {
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const slice = end > start ? el.value.slice(start, end).trim() : "";
    setSelectedText(slice);
  };

  const capturePreviewSelection = () => {
    if (typeof window === "undefined") return;
    const sel = window.getSelection()?.toString().trim() ?? "";
    setSelectedText(sel);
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
        nodeType: "markdown",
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

  const handleToggleCheckbox = (checkboxOrdinal: number) => {
    if (readOnly) return;
    const lineIdx = taskIndices[checkboxOrdinal];
    if (lineIdx === undefined) return;
    const lines = node.markdown.split("\n");
    const target = lines[lineIdx];
    if (target === undefined) return;
    lines[lineIdx] = target.replace(TASK_LINE_RE, (_m, prefix: string, mark: string, suffix: string) => {
      const next = mark === "x" || mark === "X" ? " " : "x";
      return `${prefix}${next}${suffix}`;
    });
    onPatch(node.id, { markdown: lines.join("\n") });
  };

  const insertSnippet = (snippet: string) => {
    if (readOnly) return;
    const sep = node.markdown.endsWith("\n") || node.markdown.length === 0 ? "" : "\n";
    onPatch(node.id, { markdown: `${node.markdown}${sep}${snippet}` });
    setEditing(true);
  };

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)]">
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]">
        <div className="flex items-center gap-1 min-w-0">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={() => insertSnippet("## Heading")}
                aria-label="Insert heading"
                title="Insert Heading"
                className="p-1 rounded hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("- [ ] New task")}
                aria-label="Insert task checkbox"
                title="Insert Task"
                className="p-1 rounded hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text-muted)] hover:text-[var(--vc-success)]"
              >
                <CheckSquare className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("> Callout note")}
                aria-label="Insert blockquote"
                title="Insert Quote"
                className="p-1 rounded hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text-muted)] hover:text-[var(--vc-accent)]"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("**bold text**")}
                aria-label="Insert bold text"
                title="Insert Bold"
                className="p-1 rounded hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
            </>
          ) : taskStats.total > 0 ? (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-[var(--vc-success)] border border-emerald-500/25">
              {taskStats.done}/{taskStats.total} tasks
            </span>
          ) : (
            <span className="text-[10px] text-[var(--vc-text-muted)] truncate">
              {readOnly ? "Read-only preview" : "Double-click to edit"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!readOnly && selectedText && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleSendSelection}
              aria-label="Send selected markdown text via arrow"
              title={`Send "${selectedText}" via arrow`}
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-400 hover:bg-sky-500/30 transition-colors"
            >
              <ArrowUpRight className="w-2.5 h-2.5" />
              Send
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-label={isEditing ? "Switch to markdown preview" : "Edit markdown"}
              aria-pressed={isEditing}
              className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-[var(--vc-surface)] border border-[var(--vc-border)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
            >
              {isEditing ? <Eye className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
              {isEditing ? "Preview" : "Edit"}
            </button>
          )}
        </div>
      </div>

      {isEditing ? (
        <textarea
          value={node.markdown}
          onChange={(e) => onPatch(node.id, { markdown: e.target.value })}
          onSelect={(e) => captureTextareaSelection(e.currentTarget)}
          onMouseUp={(e) => captureTextareaSelection(e.currentTarget)}
          onKeyUp={(e) => captureTextareaSelection(e.currentTarget)}
          aria-label="Markdown editor"
          data-wheel-trap="true"
          className="flex-1 w-full resize-none bg-transparent p-3.5 text-xs font-mono text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)] outline-none leading-relaxed overflow-y-auto overscroll-contain"
          placeholder="# Heading&#10;- [ ] Task item"
        />
      ) : (
        <div
          data-wheel-trap="true"
          onDoubleClick={() => {
            if (!readOnly) setEditing(true);
          }}
          onMouseUp={capturePreviewSelection}
          onKeyUp={capturePreviewSelection}
          onClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (!target) return;
            if (target.tagName === "INPUT" && target.hasAttribute("data-md-checkbox-idx")) {
              const rawIdx = target.getAttribute("data-md-checkbox-idx");
              const parsedIdx = rawIdx ? Number.parseInt(rawIdx, 10) : NaN;
              if (Number.isFinite(parsedIdx) && !readOnly) {
                e.preventDefault();
                handleToggleCheckbox(parsedIdx);
              }
            }
          }}
          aria-label="Markdown preview"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 text-xs leading-relaxed text-[var(--vc-text)] cursor-text [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-[var(--vc-text)] [&_h1]:mt-1 [&_h1]:mb-1.5 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[var(--vc-accent)] [&_h2]:mt-2 [&_h2]:mb-1 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-[var(--vc-text)] [&_h3]:mt-2 [&_h3]:mb-1 [&_p]:my-1 [&_strong]:font-bold [&_strong]:text-[var(--vc-text)] [&_em]:italic [&_code]:font-mono [&_code]:text-[11px] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-[var(--vc-surface-elevated)] [&_code]:text-[var(--vc-success)] [&_pre]:my-2 [&_pre]:p-2.5 [&_pre]:rounded-lg [&_pre]:bg-[var(--vc-surface-elevated)] [&_pre]:border [&_pre]:border-[var(--vc-border)] [&_pre]:overflow-x-auto [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--vc-accent)] [&_blockquote]:pl-2.5 [&_blockquote]:italic [&_blockquote]:text-[var(--vc-text-muted)] [&_blockquote]:my-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:space-y-0.5 [&_ul:has(.vc-md-checkbox)]:list-none [&_ul:has(.vc-md-checkbox)]:pl-0 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:space-y-0.5 [&_a]:text-[var(--vc-accent)] [&_a]:underline [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_table]:text-[11px] [&_th]:border [&_th]:border-[var(--vc-border-strong)] [&_th]:bg-[var(--vc-surface-elevated)] [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_td]:border [&_td]:border-[var(--vc-border)] [&_td]:px-2 [&_td]:py-1 [&_.vc-md-checkbox]:mr-1.5 [&_.vc-md-checkbox]:w-3.5 [&_.vc-md-checkbox]:h-3.5 [&_.vc-md-checkbox]:align-middle [&_.vc-md-checkbox]:rounded [&_.vc-md-checkbox]:border [&_.vc-md-checkbox]:border-[var(--vc-border-strong)] [&_.vc-md-checkbox]:bg-[var(--vc-surface)] [&_.vc-md-checkbox]:accent-[var(--vc-accent)] [&_.vc-md-checkbox]:cursor-pointer [&_.vc-md-checkbox:disabled]:cursor-not-allowed [&_.vc-md-checkbox:disabled]:opacity-60"
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
      )}
    </div>
  );
}
