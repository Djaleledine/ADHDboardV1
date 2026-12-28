"use client";

import React, { useEffect, useRef, useState } from "react";
import type { CodeCellNodeData } from "@velocanvas/sync";
import { Check, Copy, Play, Shield, Trash2 } from "lucide-react";

export interface CodeCellNodeProps {
  node: CodeCellNodeData;
  onPatch: (id: string, patch: Partial<CodeCellNodeData>) => void;
  /** Disabled by default for security; enables opaque-origin sandboxed JS execution. */
  allowCodeExecution?: boolean;
  /** Convenience alias for `allowCodeExecution`. */
  allowExecution?: boolean;
  readOnly?: boolean;
}

const DEFAULT_TIMEOUT_MS = 1000;

/**
 * Builds an isolated HTML `srcdoc` with `default-src 'none'` CSP for opaque-origin
 * iframe execution. User code runs directly inside a sandboxed `<script>` block
 * and returns captured console output via `parent.postMessage`.
 */
export function buildSandboxSrcDoc(code: string, runId: string): string {
  const safeRunId = JSON.stringify(runId).replace(/</g, "\\u003c");
  const safeCode = code.replace(/<\/(script)/gi, "<\\/$1");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'" />
</head>
<body>
<script>
(function () {
  "use strict";
  var runId = ${safeRunId};
  var logs = [];
  function formatVal(v) {
    if (typeof v === "string") return v;
    try {
      return typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);
    } catch (_) {
      return String(v);
    }
  }
  var console = {
    log: function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));
      logs.push(parts.join(" "));
    },
    warn: function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));
      logs.push("WARN: " + parts.join(" "));
    },
    error: function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));
      logs.push("ERROR: " + parts.join(" "));
    }
  };
  var t0 = Date.now();
  try {
    ${safeCode}
    var elapsed = Date.now() - t0;
    logs.push("(" + elapsed + "ms)");
  } catch (err) {
    logs.push("Error: " + (err && err.message ? err.message : String(err)));
  }
  parent.postMessage({ runId: runId, output: logs.join("\\n") }, "*");
})();
</script>
</body>
</html>`;
}

/**
 * Executes JavaScript strictly inside a dynamically created opaque-origin
 * `<iframe sandbox="allow-scripts">` with a hard timeout tearing down the frame.
 */
export function runCodeInSandboxedIframe(
  code: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<string> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return Promise.resolve("Error: Sandboxed execution is only available in a browser.");
  }

  const effectiveTimeout = Math.max(100, Math.min(timeoutMs, 5000));
  const runId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise<string>((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.opacity = "0";
    iframe.style.pointerEvents = "none";

    let settled = false;
    let timer: number | undefined;

    const cleanup = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      window.removeEventListener("message", onMessage);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const finish = (output: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(output);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow || event.origin !== "null") {
        return;
      }
      const data = event.data as { runId?: unknown; output?: unknown } | null;
      if (!data || typeof data !== "object" || data.runId !== runId) {
        return;
      }
      finish(typeof data.output === "string" ? data.output : String(data.output ?? ""));
    };

    window.addEventListener("message", onMessage);
    timer = window.setTimeout(() => {
      finish(`Error: Execution timed out (${effectiveTimeout}ms limit)`);
    }, effectiveTimeout);

    iframe.srcdoc = buildSandboxSrcDoc(code, runId);
    document.body.appendChild(iframe);
  });
}

function getLanguageBadgeClass(language: CodeCellNodeData["language"]): string {
  switch (language) {
    case "javascript":
      return "text-amber-300";
    case "typescript":
      return "text-sky-300";
    case "json":
      return "text-emerald-300";
    case "python":
      return "text-violet-300";
    default:
      return "text-slate-300";
  }
}

export function CodeCellNode({
  node,
  onPatch,
  allowCodeExecution = false,
  allowExecution,
  readOnly = false,
}: CodeCellNodeProps) {
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [sandboxRun, setSandboxRun] = useState<{ runId: string; srcDoc: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const canExecute = Boolean(allowCodeExecution || allowExecution) && !readOnly;

  useEffect(() => {
    if (!sandboxRun) return;
    const { runId } = sandboxRun;

    const clearTimer = () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };

    const onMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || event.source !== iframe.contentWindow || event.origin !== "null") {
        return;
      }
      const data = event.data as { runId?: unknown; output?: unknown } | null;
      if (!data || typeof data !== "object" || data.runId !== runId) {
        return;
      }
      clearTimer();
      const output = typeof data.output === "string" ? data.output : String(data.output ?? "");
      setSandboxRun(null);
      setRunning(false);
      onPatch(node.id, { lastOutput: output });
    };

    window.addEventListener("message", onMessage);
    timeoutRef.current = window.setTimeout(() => {
      setSandboxRun(null);
      setRunning(false);
      onPatch(node.id, {
        lastOutput: `Error: Execution timed out (${DEFAULT_TIMEOUT_MS}ms limit)`,
      });
    }, DEFAULT_TIMEOUT_MS);

    return () => {
      clearTimer();
      window.removeEventListener("message", onMessage);
    };
  }, [sandboxRun, node.id, onPatch]);

  const runCode = () => {
    if (!canExecute || running) return;
    if (node.language !== "javascript") {
      onPatch(node.id, {
        lastOutput: `[${node.language}] Static snippet saved (sandboxed runner supports JavaScript only).`,
      });
      return;
    }
    const runId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setRunning(true);
    setSandboxRun({ runId, srcDoc: buildSandboxSrcDoc(node.code, runId) });
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(node.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be blocked in insecure contexts
    }
  };

  const lineCount = Math.max(1, node.code.split("\n").length);

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-slate-100 font-mono">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800 bg-slate-900/70">
        <div className="flex items-center gap-2 min-w-0">
          <select
            value={node.language}
            disabled={readOnly}
            aria-label="Code language"
            onChange={(e) =>
              onPatch(node.id, { language: e.target.value as CodeCellNodeData["language"] })
            }
            className={`bg-slate-800 text-[11px] rounded-md px-2 py-0.5 outline-none disabled:opacity-60 ${getLanguageBadgeClass(node.language)}`}
          >
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
            <option value="json">JSON</option>
            <option value="python">Python</option>
          </select>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[10px] font-sans text-slate-400"
            title={
              canExecute
                ? "Sandboxed opaque-origin iframe (1000ms limit)"
                : "Static snippet mode (execution disabled)"
            }
          >
            <Shield className="w-3 h-3 text-emerald-400/80" />
            {canExecute ? "Sandboxed" : "Static"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void copyCode()}
            aria-label="Copy code snippet"
            title="Copy code"
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>
          {node.lastOutput && !readOnly && (
            <button
              type="button"
              onClick={() => onPatch(node.id, { lastOutput: "" })}
              aria-label="Clear code output"
              title="Clear output"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {canExecute && (
            <button
              type="button"
              onClick={runCode}
              disabled={running}
              aria-label="Run JavaScript in sandboxed iframe"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-sans font-semibold text-white"
            >
              <Play className="w-3 h-3" />
              {running ? "Running..." : "Run"}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <div
          aria-hidden="true"
          className="select-none px-2 py-3 text-right text-[10px] leading-relaxed text-slate-600 bg-slate-950/60 border-r border-slate-800/70 min-w-[2rem]"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          value={node.code}
          readOnly={readOnly}
          disabled={readOnly}
          aria-label="Code snippet editor"
          onChange={(e) => {
            if (!readOnly) onPatch(node.id, { code: e.target.value });
          }}
          spellCheck={false}
          className={`flex-1 w-full resize-none bg-transparent p-3 text-xs leading-relaxed outline-none disabled:cursor-default ${
            node.language === "json"
              ? "text-amber-200"
              : node.language === "python"
                ? "text-violet-200"
                : node.language === "typescript"
                  ? "text-sky-200"
                  : "text-emerald-200"
          }`}
          placeholder="// Write snippet here..."
        />
      </div>

      {sandboxRun && (
        <iframe
          ref={iframeRef}
          title="Sandboxed code runner"
          aria-hidden="true"
          sandbox="allow-scripts"
          srcDoc={sandboxRun.srcDoc}
          className="hidden"
        />
      )}

      {node.lastOutput && (
        <pre
          aria-label="Code output"
          className="max-h-24 overflow-y-auto border-t border-slate-800 bg-slate-950 px-3 py-2 text-[11px] text-sky-300 whitespace-pre-wrap"
        >
          {node.lastOutput}
        </pre>
      )}
    </div>
  );
}
