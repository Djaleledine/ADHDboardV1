"use client";

import React, { useMemo, useState } from "react";
import type { MarkdownNodeData } from "@velocanvas/sync";
import { Bold, Check, CheckSquare, Eye, Heading2, Pencil, Quote } from "lucide-react";

interface MarkdownNodeProps {
  node: MarkdownNodeData;
  onPatch: (id: string, patch: Partial<MarkdownNodeData>) => void;
}

function renderSimpleMarkdown(
  md: string,
  onToggleCheckbox: (lineIndex: number) => void
): React.ReactNode[] {
  const lines = md.split("\n");
  return lines.map((line, i) => {
    if (line.startsWith("### ")) {
      return (
        <h4 key={i} className="text-sm font-bold text-slate-100 mt-2 mb-1">
          {line.slice(4)}
        </h4>
      );
    }
    if (line.startsWith("## ")) {
      return (
        <h3 key={i} className="text-base font-bold text-sky-300 mt-2 mb-1">
          {line.slice(3)}
        </h3>
      );
    }
    if (line.startsWith("# ")) {
      return (
        <h2 key={i} className="text-lg font-bold text-white mt-1 mb-1.5">
          {line.slice(2)}
        </h2>
      );
    }
    if (line.startsWith("- [x] ") || line.startsWith("- [X] ")) {
      return (
        <button
          key={i}
          type="button"
          onClick={() => onToggleCheckbox(i)}
          className="w-full flex items-center gap-2 text-left text-xs text-slate-400 line-through hover:text-slate-200 py-0.5"
        >
          <span className="w-3.5 h-3.5 rounded bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
            <Check className="w-2.5 h-2.5 stroke-[3]" />
          </span>
          <span>{line.slice(6)}</span>
        </button>
      );
    }
    if (line.startsWith("- [ ] ")) {
      return (
        <button
          key={i}
          type="button"
          onClick={() => onToggleCheckbox(i)}
          className="w-full flex items-center gap-2 text-left text-xs text-slate-200 hover:text-white py-0.5"
        >
          <span className="w-3.5 h-3.5 rounded border border-slate-500 bg-slate-950 shrink-0" />
          <span>{line.slice(6)}</span>
        </button>
      );
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      return (
        <div key={i} className="flex items-start gap-2 text-xs text-slate-200">
          <span className="text-sky-400">•</span>
          <span>{line.slice(2)}</span>
        </div>
      );
    }
    if (line.startsWith("> ")) {
      return (
        <blockquote key={i} className="border-l-2 border-sky-400 pl-2.5 italic text-xs text-slate-300 my-1">
          {line.slice(2)}
        </blockquote>
      );
    }
    if (!line.trim()) {
      return <div key={i} className="h-2" />;
    }
    return (
      <p key={i} className="text-xs leading-relaxed text-slate-200">
        {line}
      </p>
    );
  });
}

export function MarkdownNode({ node, onPatch }: MarkdownNodeProps) {
  const [editing, setEditing] = useState(false);

  const taskStats = useMemo(() => {
    const lines = node.markdown.split("\n");
    let total = 0;
    let done = 0;
    for (const line of lines) {
      if (line.startsWith("- [x] ") || line.startsWith("- [X] ")) {
        total++;
        done++;
      } else if (line.startsWith("- [ ] ")) {
        total++;
      }
    }
    return { total, done };
  }, [node.markdown]);

  const handleToggleCheckbox = (lineIdx: number) => {
    const lines = node.markdown.split("\n");
    const target = lines[lineIdx];
    if (target === undefined) return;
    if (target.startsWith("- [ ] ")) {
      lines[lineIdx] = `- [x] ${target.slice(6)}`;
    } else if (target.startsWith("- [x] ") || target.startsWith("- [X] ")) {
      lines[lineIdx] = `- [ ] ${target.slice(6)}`;
    }
    onPatch(node.id, { markdown: lines.join("\n") });
  };

  const insertSnippet = (snippet: string) => {
    const sep = node.markdown.endsWith("\n") || node.markdown.length === 0 ? "" : "\n";
    onPatch(node.id, { markdown: `${node.markdown}${sep}${snippet}` });
    setEditing(true);
  };

  return (
    <div className="flex flex-col h-full bg-slate-950/60">
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-800/80 bg-slate-900/50">
        <div className="flex items-center gap-1">
          {editing ? (
            <>
              <button
                type="button"
                onClick={() => insertSnippet("## Heading")}
                title="Insert Heading"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("- [ ] New task")}
                title="Insert Task"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-300"
              >
                <CheckSquare className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("> Callout note")}
                title="Insert Quote"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-sky-300"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet("**bold text**")}
                title="Insert Bold"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
            </>
          ) : taskStats.total > 0 ? (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
              {taskStats.done}/{taskStats.total} tasks
            </span>
          ) : (
            <span className="text-[10px] text-slate-500">Double-click to edit</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:text-white"
        >
          {editing ? <Eye className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
          {editing ? "Preview" : "Edit"}
        </button>
      </div>
      {editing ? (
        <textarea
          value={node.markdown}
          onChange={(e) => onPatch(node.id, { markdown: e.target.value })}
          className="flex-1 w-full resize-none bg-transparent p-3.5 text-xs font-mono text-slate-100 outline-none leading-relaxed"
          placeholder="# Heading&#10;- [ ] Task item"
        />
      ) : (
        <div
          onDoubleClick={() => setEditing(true)}
          className="flex-1 overflow-y-auto p-3.5 space-y-1.5 cursor-text"
        >
          {renderSimpleMarkdown(node.markdown, handleToggleCheckbox)}
        </div>
      )}
    </div>
  );
}
