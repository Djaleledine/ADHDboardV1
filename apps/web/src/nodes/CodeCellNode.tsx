"use client";

import React, { useState } from "react";
import type { CodeCellNodeData } from "@velocanvas/sync";
import { Check, Copy, Play, Trash2 } from "lucide-react";

interface CodeCellNodeProps {
  node: CodeCellNodeData;
  onPatch: (id: string, patch: Partial<CodeCellNodeData>) => void;
}

export function CodeCellNode({ node, onPatch }: CodeCellNodeProps) {
  const [copied, setCopied] = useState(false);

  const runCode = () => {
    if (node.language !== "javascript" && node.language !== "typescript") {
      onPatch(node.id, {
        lastOutput: `[${node.language}] Static snippet saved (in-browser runner supports JS).`,
      });
      return;
    }
    const logs: string[] = [];
    const customConsole = {
      log: (...args: unknown[]) =>
        logs.push(
          args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")
        ),
      error: (...args: unknown[]) => logs.push(`ERROR: ${args.map(String).join(" ")}`),
    };
    const t0 = performance.now();
    try {
      const fn = new Function("console", `"use strict";\n${node.code}`);
      const ret = fn(customConsole);
      const elapsed = (performance.now() - t0).toFixed(2);
      if (ret !== undefined) {
        logs.push(`→ ${typeof ret === "object" ? JSON.stringify(ret) : String(ret)}`);
      }
      logs.push(`(${elapsed}ms)`);
      onPatch(node.id, { lastOutput: logs.join("\n") });
    } catch (err) {
      onPatch(node.id, { lastOutput: `Error: ${(err as Error).message}` });
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(node.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-slate-100 font-mono">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 bg-slate-900/70">
        <select
          value={node.language}
          onChange={(e) =>
            onPatch(node.id, { language: e.target.value as CodeCellNodeData["language"] })
          }
          className="bg-slate-800 text-[11px] rounded-md px-2 py-0.5 text-slate-200 outline-none"
        >
          <option value="javascript">JavaScript</option>
          <option value="typescript">TypeScript</option>
          <option value="json">JSON</option>
          <option value="python">Python</option>
        </select>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void copyCode()}
            title="Copy code"
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>
          {node.lastOutput && (
            <button
              type="button"
              onClick={() => onPatch(node.id, { lastOutput: "" })}
              title="Clear output"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={runCode}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-sans font-semibold text-white"
          >
            <Play className="w-3 h-3" />
            Run
          </button>
        </div>
      </div>
      <textarea
        value={node.code}
        onChange={(e) => onPatch(node.id, { code: e.target.value })}
        spellCheck={false}
        className="flex-1 w-full resize-none bg-transparent p-3 text-xs leading-relaxed text-emerald-200 outline-none"
        placeholder="// Write JavaScript here..."
      />
      {node.lastOutput && (
        <pre className="max-h-24 overflow-y-auto border-t border-slate-800 bg-slate-950 px-3 py-2 text-[11px] text-sky-300 whitespace-pre-wrap">
          {node.lastOutput}
        </pre>
      )}
    </div>
  );
}
