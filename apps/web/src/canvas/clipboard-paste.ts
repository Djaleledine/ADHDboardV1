import {
  importMermaidGraph,
  sanitizeImportedText,
  sanitizeImportedUrl,
  type ImportResult,
} from "./importers";

export type RichLinkProvider = "github" | "linear" | "jira" | "figma" | "loom" | "link";

export interface SmartPasteImageAction {
  kind: "image";
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  file?: File;
}

export interface SmartPasteMermaidAction {
  kind: "mermaid";
  result: ImportResult;
}

export interface SmartPasteLinkAction {
  kind: "link";
  provider: RichLinkProvider;
  url: string;
  title: string;
  subtitle: string;
}

export interface SmartPasteTextAction {
  kind: "text";
  text: string;
}

export type SmartPasteAction =
  | SmartPasteImageAction
  | SmartPasteMermaidAction
  | SmartPasteLinkAction
  | SmartPasteTextAction
  | { kind: "empty" };

export interface ClipboardLike {
  text?: string;
  files?: readonly { name?: string; type?: string; size?: number; raw?: File }[];
}

const MERMAID_START_PATTERN =
  /^\s*(?:```mermaid\s*\n)?\s*(?:flowchart|graph\s+(?:LR|RL|TD|TB|BT)|sequenceDiagram|stateDiagram(?:-v2)?|classDiagram|erDiagram)\b/i;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function stripMermaidFence(text: string): string {
  const match = text.match(/```mermaid\s*([\s\S]*?)```/i);
  return (match?.[1] ?? text).trim();
}

export function classifyRichLink(rawUrl: string): SmartPasteLinkAction | null {
  const safeUrl = sanitizeImportedUrl(rawUrl);
  if (!safeUrl) return null;

  const parsed = new URL(safeUrl);
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  if (host === "github.com" || host === "www.github.com") {
    const prMatch = path.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (prMatch) {
      return {
        kind: "link",
        provider: "github",
        url: safeUrl,
        title: `PR #${prMatch[3]} · ${prMatch[1]}/${prMatch[2]}`,
        subtitle: "GitHub Pull Request",
      };
    }
    const issueMatch = path.match(/^\/([^/]+)\/([^/]+)\/issues\/(\d+)/);
    if (issueMatch) {
      return {
        kind: "link",
        provider: "github",
        url: safeUrl,
        title: `Issue #${issueMatch[3]} · ${issueMatch[1]}/${issueMatch[2]}`,
        subtitle: "GitHub Issue",
      };
    }
    return {
      kind: "link",
      provider: "github",
      url: safeUrl,
      title: `GitHub · ${path.slice(1, 60) || host}`,
      subtitle: "GitHub Repository",
    };
  }

  if (host === "linear.app" || host.endsWith(".linear.app")) {
    const issueMatch = path.match(/\/issue\/([A-Z0-9]+-\d+)/i);
    return {
      kind: "link",
      provider: "linear",
      url: safeUrl,
      title: issueMatch?.[1] ? `Linear ${issueMatch[1].toUpperCase()}` : "Linear Issue",
      subtitle: host,
    };
  }

  if (host.endsWith(".atlassian.net") && path.includes("/browse/")) {
    const keyMatch = path.match(/\/browse\/([A-Z0-9]+-\d+)/i);
    return {
      kind: "link",
      provider: "jira",
      url: safeUrl,
      title: keyMatch?.[1] ? `Jira ${keyMatch[1].toUpperCase()}` : "Jira Ticket",
      subtitle: host,
    };
  }

  if (host === "figma.com" || host === "www.figma.com") {
    return {
      kind: "link",
      provider: "figma",
      url: safeUrl,
      title: "Figma Design File",
      subtitle: sanitizeImportedText(decodeURIComponent(path.split("/").pop() || "Figma"), 80),
    };
  }

  if (host === "loom.com" || host === "www.loom.com") {
    return {
      kind: "link",
      provider: "loom",
      url: safeUrl,
      title: "Loom Recording",
      subtitle: host,
    };
  }

  return null;
}

/**
 * Classifies clipboard data into a structured canvas paste action:
 * 1. `image/*` -> authenticated Blob Store `ImageNode`
 * 2. Mermaid `flowchart`/`graph`/`sequenceDiagram` block -> `importMermaidGraph`
 * 3. GitHub PR / Linear / Jira / Figma / Loom URL -> rich structured link card
 * 4. Plain text -> sanitized sticky note draft
 */
export function handleSmartCanvasPaste(input: ClipboardLike): SmartPasteAction {
  const files = input.files ?? [];
  for (const file of files) {
    const mime = (file.type ?? "").toLowerCase().trim();
    if (ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      return {
        kind: "image",
        fileName: sanitizeImportedText(file.name || "pasted-image.png", 120) || "pasted-image.png",
        mimeType: mime,
        sizeBytes: Math.max(0, Number(file.size ?? 0)),
        ...(file.raw ? { file: file.raw } : {}),
      };
    }
  }

  const rawText = (input.text ?? "").trim();
  if (!rawText) return { kind: "empty" };

  if (MERMAID_START_PATTERN.test(rawText)) {
    const result = importMermaidGraph(stripMermaidFence(rawText));
    if (result.nodes.length > 0) {
      return { kind: "mermaid", result };
    }
  }

  // Single-line URL detection for rich link cards
  if (!rawText.includes("\n") && /^https?:\/\/\S+$/i.test(rawText)) {
    const rich = classifyRichLink(rawText);
    if (rich) return rich;
  }

  return {
    kind: "text",
    text: sanitizeImportedText(rawText, 4000),
  };
}
