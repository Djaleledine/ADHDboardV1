"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CodeCellNodeData } from "@velocanvas/sync";
import { ArrowUpRight, Check, Copy, Play, Shield, Trash2 } from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { extractFirstNumber, sanitizeVariableName } from "../dataflow/errors";

export type SupportedCodeLanguage =
  | "javascript"
  | "typescript"
  | "json"
  | "sql"
  | "mermaid"
  | "python";

export interface CodeCellNodeProps {
  node: CodeCellNodeData;
  onPatch: (id: string, patch: Partial<CodeCellNodeData>) => void;
  /** Disabled by default for security; enables opaque-origin sandboxed JS execution. */
  allowCodeExecution?: boolean;
  /** Convenience alias for `allowCodeExecution`. */
  allowExecution?: boolean;
  readOnly?: boolean;
}

export interface CodeToken {
  text: string;
  kind: "plain" | "comment" | "string" | "number" | "keyword" | "literal" | "property" | "arrow";
}

const DEFAULT_TIMEOUT_MS = 1500;
const SANDBOX_RUNNER_URL = "/sandbox/code-runner.html";

const JS_TS_KEYWORDS = new Set([
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "default",
  "delete",
  "else",
  "enum",
  "export",
  "extends",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "of",
  "return",
  "static",
  "switch",
  "throw",
  "try",
  "type",
  "typeof",
  "var",
  "void",
  "while",
  "yield",
  "as",
  "readonly",
]);

const PYTHON_KEYWORDS = new Set([
  "and",
  "as",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
]);

const SQL_KEYWORDS = new Set([
  "select",
  "from",
  "where",
  "join",
  "inner",
  "left",
  "right",
  "full",
  "outer",
  "on",
  "group",
  "by",
  "order",
  "having",
  "limit",
  "offset",
  "insert",
  "into",
  "values",
  "update",
  "set",
  "delete",
  "create",
  "table",
  "alter",
  "drop",
  "index",
  "as",
  "and",
  "or",
  "not",
  "distinct",
  "union",
  "all",
  "case",
  "when",
  "then",
  "else",
  "end",
  "with",
  "returning",
  "count",
  "sum",
  "avg",
  "min",
  "max",
  "primary",
  "key",
  "references",
  "null",
  "is",
  "in",
  "exists",
  "between",
  "like",
  "ilike",
  "desc",
  "asc",
]);

const MERMAID_KEYWORDS = new Set([
  "flowchart",
  "graph",
  "sequenceDiagram",
  "stateDiagram",
  "stateDiagram-v2",
  "classDiagram",
  "erDiagram",
  "subgraph",
  "end",
  "participant",
  "actor",
  "Note",
  "over",
  "loop",
  "alt",
  "else",
  "opt",
  "par",
  "and",
  "LR",
  "TD",
  "TB",
  "RL",
  "BT",
  "style",
  "classDef",
  "class",
]);

const LITERAL_WORDS = new Set(["true", "false", "null", "undefined", "NaN", "None", "True", "False"]);

/**
 * Builds the isolated Web Worker script that executes user JavaScript inside
 * a dedicated thread with mocked `console` and network globals shadowed.
 */
export function buildWorkerScript(code: string): string {
  return [
    '"use strict";',
    "var logs = [];",
    "function formatVal(v) {",
    '  if (typeof v === "string") return v;',
    "  try {",
    '    return typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);',
    "  } catch (_) {",
    "    return String(v);",
    "  }",
    "}",
    "var console = {",
    "  log: function () {",
    "    var parts = [];",
    "    for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));",
    '    logs.push(parts.join(" "));',
    "  },",
    "  warn: function () {",
    "    var parts = [];",
    "    for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));",
    '    logs.push("WARN: " + parts.join(" "));',
    "  },",
    "  error: function () {",
    "    var parts = [];",
    "    for (var i = 0; i < arguments.length; i++) parts.push(formatVal(arguments[i]));",
    '    logs.push("ERROR: " + parts.join(" "));',
    "  }",
    "};",
    "try { self.fetch = undefined; } catch (_) {}",
    "try { self.XMLHttpRequest = undefined; } catch (_) {}",
    "try { self.WebSocket = undefined; } catch (_) {}",
    "try { self.importScripts = undefined; } catch (_) {}",
    "var t0 = Date.now();",
    "try {",
    "  (function () {",
    code,
    "  })();",
    "  var elapsed = Date.now() - t0;",
    '  logs.push("(" + elapsed + "ms)");',
    '  self.postMessage({ type: "done", output: logs.join("\\n") });',
    "} catch (err) {",
    '  logs.push("Error: " + (err && err.message ? err.message : String(err)));',
    '  self.postMessage({ type: "done", output: logs.join("\\n") });',
    "}",
  ].join("\n");
}

/**
 * Builds an isolated HTML `srcdoc` with `default-src 'none'; worker-src blob:` CSP
 * for opaque-origin iframe execution. Spawns user JS inside a dedicated Blob Web
 * Worker and calls `worker.terminate()` at `timeoutMs` (default 1000ms) so infinite
 * loops like `while(true){}` cannot freeze the UI thread.
 */
export function buildSandboxSrcDoc(
  code: string,
  runId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): string {
  const effectiveTimeout = Math.max(100, Math.min(Math.floor(timeoutMs), 5000));
  const safeRunId = JSON.stringify(runId).replace(/</g, "\\u003c");
  const safeWorkerCodeJson = JSON.stringify(buildWorkerScript(code))
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:;" />
</head>
<body>
<script>
(function () {
  "use strict";
  var runId = ${safeRunId};
  var timeoutMs = ${effectiveTimeout};
  var workerSource = ${safeWorkerCodeJson};
  var settled = false;
  var worker = null;
  var workerUrl = null;
  var timer = null;

  function finish(output) {
    if (settled) return;
    settled = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (worker) {
      try { worker.terminate(); } catch (_) {}
      worker = null;
    }
    if (workerUrl) {
      try { URL.revokeObjectURL(workerUrl); } catch (_) {}
      workerUrl = null;
    }
    parent.postMessage({ runId: runId, output: output }, "*");
  }

  timer = setTimeout(function () {
    finish("Error: Execution timed out (" + timeoutMs + "ms limit)");
  }, timeoutMs);

  try {
    var blob = new Blob([workerSource], { type: "text/javascript" });
    workerUrl = URL.createObjectURL(blob);
    worker = new Worker(workerUrl);
    worker.onmessage = function (event) {
      var data = event && event.data;
      finish(data && typeof data.output === "string" ? data.output : "");
    };
    worker.onerror = function (event) {
      var msg = event && event.message ? event.message : "Worker execution error";
      finish("Error: " + msg);
    };
  } catch (err) {
    finish("Error: " + (err && err.message ? err.message : String(err)));
  }
})();
</script>
</body>
</html>`;
}

/**
 * Executes JavaScript strictly inside an opaque-origin `<iframe sandbox="allow-scripts">`
 * loading the isolated static runner `/sandbox/code-runner.html` via `postMessage`,
 * enforcing a hard timeout (default 1500ms) that tears down the frame.
 */
export function runCodeInSandboxedIframe(
  code: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<string> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return Promise.resolve("Error: Sandboxed execution is only available in a browser.");
  }

  const effectiveTimeout = Math.max(100, Math.min(Math.floor(timeoutMs), 5000));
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
    let dispatched = false;
    let timer: number | undefined;

    const dispatch = () => {
      if (settled || dispatched) return;
      const win = iframe.contentWindow;
      if (!win) return;
      dispatched = true;
      win.postMessage({ type: "vc-run-code", runId, code }, "*");
    };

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
      const data = event.data as { type?: unknown; runId?: unknown; output?: unknown } | null;
      if (!data || typeof data !== "object") {
        return;
      }
      if (data.type === "vc-runner-ready") {
        dispatch();
        return;
      }
      if (data.runId !== runId) {
        return;
      }
      if (data.type !== undefined && data.type !== "vc-run-result") {
        return;
      }
      finish(typeof data.output === "string" ? data.output : String(data.output ?? ""));
    };

    window.addEventListener("message", onMessage);
    timer = window.setTimeout(() => {
      finish(`Error: Execution timed out (${effectiveTimeout}ms limit)`);
    }, effectiveTimeout);

    iframe.addEventListener("load", dispatch);
    iframe.src = SANDBOX_RUNNER_URL;
    document.body.appendChild(iframe);
  });
}

/**
 * Pure zero-dependency tokenizer for safe JSX syntax highlighting (no HTML injection).
 */
export function tokenizeCode(code: string, language: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  if (!code) return tokens;

  const lang = language.toLowerCase();
  const isSql = lang === "sql";
  const isJson = lang === "json";
  const isMermaid = lang === "mermaid";
  const isPython = lang === "python";

  const patterns: RegExp = isJson
    ? /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g
    : isSql
      ? /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g
      : isMermaid
        ? /(%%[^\n]*)|("(?:\\.|[^"\\])*")|(-->|-\.->|==>|--|-\.-|\|[^|]*\|)|(\b[A-Za-z][A-Za-z0-9_-]*\b)/g
        : isPython
          ? /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g
          : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(=>|===|!==|==|!=|<=|>=)|(\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = patterns.exec(code)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: code.slice(lastIndex, match.index), kind: "plain" });
    }
    const text = match[0];

    if (isJson) {
      if (match[1]) tokens.push({ text, kind: "property" });
      else if (match[2]) tokens.push({ text, kind: "string" });
      else if (match[3]) tokens.push({ text, kind: "number" });
      else tokens.push({ text, kind: "literal" });
    } else if (isSql) {
      if (match[1]) tokens.push({ text, kind: "comment" });
      else if (match[2]) tokens.push({ text, kind: "string" });
      else if (match[3]) tokens.push({ text, kind: "number" });
      else if (SQL_KEYWORDS.has(text.toLowerCase())) tokens.push({ text, kind: "keyword" });
      else tokens.push({ text, kind: "plain" });
    } else if (isMermaid) {
      if (match[1]) tokens.push({ text, kind: "comment" });
      else if (match[2]) tokens.push({ text, kind: "string" });
      else if (match[3]) tokens.push({ text, kind: "arrow" });
      else if (MERMAID_KEYWORDS.has(text)) tokens.push({ text, kind: "keyword" });
      else tokens.push({ text, kind: "plain" });
    } else if (isPython) {
      if (match[1]) tokens.push({ text, kind: "comment" });
      else if (match[2]) tokens.push({ text, kind: "string" });
      else if (match[3]) tokens.push({ text, kind: "number" });
      else if (PYTHON_KEYWORDS.has(text)) tokens.push({ text, kind: "keyword" });
      else if (LITERAL_WORDS.has(text)) tokens.push({ text, kind: "literal" });
      else tokens.push({ text, kind: "plain" });
    } else {
      if (match[1]) tokens.push({ text, kind: "comment" });
      else if (match[2]) tokens.push({ text, kind: "string" });
      else if (match[3]) tokens.push({ text, kind: "number" });
      else if (match[4]) tokens.push({ text, kind: "arrow" });
      else if (JS_TS_KEYWORDS.has(text)) tokens.push({ text, kind: "keyword" });
      else if (LITERAL_WORDS.has(text)) tokens.push({ text, kind: "literal" });
      else tokens.push({ text, kind: "plain" });
    }

    lastIndex = match.index + text.length;
  }

  if (lastIndex < code.length) {
    tokens.push({ text: code.slice(lastIndex), kind: "plain" });
  }
  return tokens;
}

function getTokenClassName(kind: CodeToken["kind"]): string {
  switch (kind) {
    case "comment":
      return "text-slate-500 italic";
    case "string":
      return "text-emerald-300";
    case "number":
      return "text-amber-300";
    case "keyword":
      return "text-fuchsia-300 font-medium";
    case "literal":
      return "text-sky-300";
    case "property":
      return "text-sky-300";
    case "arrow":
      return "text-cyan-300";
    default:
      return "text-slate-100";
  }
}

function getLanguageBadgeClass(language: string): string {
  switch (language) {
    case "javascript":
      return "text-amber-300";
    case "typescript":
      return "text-sky-300";
    case "json":
      return "text-emerald-300";
    case "sql":
      return "text-indigo-300";
    case "mermaid":
      return "text-teal-300";
    case "python":
      return "text-violet-300";
    default:
      return "text-slate-300";
  }
}

function classifyCodePayload(raw: string): {
  kind: "json" | "number" | "text";
  numericValue?: number;
} {
  const trimmed = raw.trim();
  if (trimmed && (trimmed.startsWith("{") || trimmed.startsWith("["))) {
    try {
      JSON.parse(trimmed);
      return { kind: "json" };
    } catch {
      // fall through to number/text
    }
  }
  const numeric = extractFirstNumber(trimmed);
  if (numeric !== null) {
    return { kind: "number", numericValue: numeric };
  }
  return { kind: "text" };
}

export function CodeCellNode({
  node,
  onPatch,
  allowCodeExecution = false,
  allowExecution,
  readOnly = false,
}: CodeCellNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [sandboxRun, setSandboxRun] = useState<{ runId: string; code: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const dispatchedRunIdRef = useRef<string | null>(null);

  const language = node.language as string;
  const canExecute = Boolean(allowCodeExecution || allowExecution) && !readOnly;
  const tokens = useMemo(() => tokenizeCode(node.code, language), [node.code, language]);

  const handleSendOutput = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const raw = node.lastOutput?.trim() ? node.lastOutput : node.code;
    const classified = classifyCodePayload(raw);
    const rect = e.currentTarget.getBoundingClientRect();
    const label = node.lastOutput?.trim()
      ? `${node.title || "Code"} output`
      : node.title || "Code snippet";
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "code",
        kind: classified.kind,
        label,
        rawValue: raw,
        ...(classified.numericValue !== undefined
          ? {
              numericValue: classified.numericValue,
              suggestedVarName: sanitizeVariableName(node.title || "code_output"),
            }
          : {}),
      },
      { x: rect.left, y: rect.bottom + 4 }
    );
  };

  const dispatchSandboxRun = () => {
    if (!sandboxRun) return;
    if (dispatchedRunIdRef.current === sandboxRun.runId) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    dispatchedRunIdRef.current = sandboxRun.runId;
    win.postMessage(
      { type: "vc-run-code", runId: sandboxRun.runId, code: sandboxRun.code },
      "*"
    );
  };

  useEffect(() => {
    if (!sandboxRun) {
      dispatchedRunIdRef.current = null;
      return;
    }
    const { runId, code } = sandboxRun;
    dispatchedRunIdRef.current = null;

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
      const data = event.data as { type?: unknown; runId?: unknown; output?: unknown } | null;
      if (!data || typeof data !== "object") {
        return;
      }
      if (data.type === "vc-runner-ready") {
        if (dispatchedRunIdRef.current !== runId) {
          dispatchedRunIdRef.current = runId;
          iframe.contentWindow?.postMessage({ type: "vc-run-code", runId, code }, "*");
        }
        return;
      }
      if (data.runId !== runId) {
        return;
      }
      if (data.type !== undefined && data.type !== "vc-run-result") {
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
    if (language !== "javascript") {
      onPatch(node.id, {
        lastOutput: `[${language}] Static snippet saved (sandboxed runner supports JavaScript only).`,
      });
      return;
    }
    const runId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setRunning(true);
    setSandboxRun({ runId, code: node.code });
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

  const syncScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (highlightRef.current) {
      highlightRef.current.scrollTop = e.currentTarget.scrollTop;
      highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  const lineCount = Math.max(1, node.code.split("\n").length);

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-slate-100 font-mono">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800 bg-slate-900/70">
        <div className="flex items-center gap-2 min-w-0">
          <select
            value={language}
            disabled={readOnly}
            aria-label="Code language"
            onChange={(e) =>
              onPatch(node.id, { language: e.target.value as CodeCellNodeData["language"] })
            }
            className={`bg-slate-800 text-[11px] rounded-md px-2 py-0.5 outline-none disabled:opacity-60 ${getLanguageBadgeClass(language)}`}
          >
            <option value="javascript">JS</option>
            <option value="typescript">TS</option>
            <option value="json">JSON</option>
            <option value="sql">SQL</option>
            <option value="mermaid">Mermaid</option>
            {language === "python" && <option value="python">Python</option>}
          </select>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[10px] font-sans text-slate-400"
            title={
              canExecute
                ? `Sandboxed opaque-origin iframe (${DEFAULT_TIMEOUT_MS}ms limit)`
                : "Static snippet mode (execution disabled)"
            }
          >
            <Shield className="w-3 h-3 text-emerald-400/80" />
            {canExecute ? "Worker Sandbox" : "Static"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={handleSendOutput}
              aria-label={node.lastOutput?.trim() ? "Send code output via arrow" : "Send code via arrow"}
              title={node.lastOutput?.trim() ? "Send output via arrow" : "Send code via arrow"}
              className="p-1 rounded hover:bg-sky-500/20 text-slate-400 hover:text-sky-400"
            >
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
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
              aria-label="Run JavaScript in sandboxed runner"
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

        <div className="relative flex-1 min-w-0 overflow-hidden">
          <pre
            ref={highlightRef}
            aria-hidden={!readOnly}
            data-wheel-trap={readOnly ? "true" : undefined}
            className={`absolute inset-0 m-0 p-3 text-xs leading-relaxed whitespace-pre-wrap break-words pointer-events-none overflow-hidden ${
              readOnly ? "overflow-auto overscroll-contain pointer-events-auto" : ""
            }`}
          >
            {node.code ? (
              tokens.map((tok, idx) => (
                <span key={idx} className={getTokenClassName(tok.kind)}>
                  {tok.text}
                </span>
              ))
            ) : (
              <span className="text-slate-600">// Write snippet here...</span>
            )}
            {node.code.endsWith("\n") ? "\n" : null}
          </pre>

          {!readOnly && (
            <textarea
              value={node.code}
              aria-label="Code snippet editor"
              data-wheel-trap="true"
              onChange={(e) => onPatch(node.id, { code: e.target.value })}
              onScroll={syncScroll}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="relative z-10 h-full w-full resize-none overscroll-contain bg-transparent p-3 text-xs leading-relaxed text-transparent caret-slate-100 selection:bg-sky-500/35 outline-none whitespace-pre-wrap break-words"
              placeholder="// Write snippet here..."
            />
          )}
        </div>
      </div>

      {sandboxRun && (
        <iframe
          ref={iframeRef}
          title="Sandboxed code runner"
          aria-hidden="true"
          sandbox="allow-scripts"
          src={SANDBOX_RUNNER_URL}
          onLoad={dispatchSandboxRun}
          className="hidden"
        />
      )}

      {node.lastOutput && (
        <pre
          aria-label="Code output"
          data-wheel-trap="true"
          className="max-h-24 overflow-y-auto overscroll-contain border-t border-slate-800 bg-slate-950 px-3 py-2 text-[11px] text-sky-300 whitespace-pre-wrap"
        >
          {node.lastOutput}
        </pre>
      )}
    </div>
  );
}
