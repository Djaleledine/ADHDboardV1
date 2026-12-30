import type { BoardSnapshot, CanvasNode, FrameNodeData, WorkflowStep } from "@velocanvas/sync";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Exports the entire board as structured Markdown grouped by presentation frames and connections. */
export function exportBoardToMarkdown(snapshot: BoardSnapshot): string {
  const lines: string[] = [];
  lines.push(`# VeloCanvas Export — ${snapshot.roomId}`);
  lines.push("");
  lines.push(`- **Nodes:** ${snapshot.nodes.length}`);
  lines.push(`- **Connectors:** ${snapshot.edges.length}`);
  lines.push(`- **Ink Strokes:** ${snapshot.strokes.length}`);
  lines.push("");

  const nodesById = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const frames = snapshot.nodes
    .filter((n): n is FrameNodeData => n.type === "frame")
    .sort((a, b) => a.order - b.order);

  if (frames.length > 0) {
    lines.push("## Presentation Frames");
    for (const frame of frames) {
      lines.push(`### ${frame.order + 1}. ${frame.title}`);
      const inside = snapshot.nodes.filter(
        (n) =>
          n.id !== frame.id &&
          n.x >= frame.x &&
          n.y >= frame.y &&
          n.x + n.width <= frame.x + frame.width &&
          n.y + n.height <= frame.y + frame.height
      );
      for (const child of inside) {
        lines.push(`- **${child.title}** (${child.type})`);
      }
      lines.push("");
    }
  }

  lines.push("## Nodes");
  for (const node of snapshot.nodes) {
    if (node.type === "frame") continue;
    lines.push(`### ${node.title} (\`${node.type}\`)`);
    if (node.tags.length > 0) {
      lines.push(`*Tags:* ${node.tags.map((t) => `#${t}`).join(" ")}`);
    }
    lines.push("");
    switch (node.type) {
      case "sticky":
        lines.push(node.text || "_Empty sticky note_");
        break;
      case "markdown":
        lines.push(node.markdown);
        break;
      case "checklist":
        for (const item of node.items) {
          const prio = item.priority ? ` [${item.priority.toUpperCase()}]` : "";
          const due = item.dueDate ? ` (due ${item.dueDate})` : "";
          lines.push(`- [${item.done ? "x" : " "}] ${item.text}${prio}${due}`);
          if (item.notes?.trim()) {
            lines.push(`  - _Note:_ ${item.notes.trim()}`);
          }
          for (const sub of item.subtasks ?? []) {
            lines.push(`  - [${sub.done ? "x" : " "}] ${sub.text}`);
          }
        }
        break;
      case "miniapp": {
        const st = node.state ?? {};
        lines.push(`Mini-App Type: **${node.appKind}**`);
        if (node.appKind === "workflow") {
          const steps = Array.isArray(st.steps) ? (st.steps as WorkflowStep[]) : [];
          for (const step of steps) {
            lines.push(`- [${step.enabled ? "x" : " "}] ${step.label} (${step.kind})`);
          }
        } else if (node.appKind === "calculator") {
          lines.push(`Result: \`${String(st.result ?? "0")}\``);
          const hist = Array.isArray(st.history) ? (st.history as string[]) : [];
          if (hist.length > 0) {
            lines.push(`History: ${hist.join(" · ")}`);
          }
        } else if (node.appKind === "counter") {
          lines.push(`Progress: **${Number(st.count ?? 0)} / ${Number(st.target ?? 10)}**`);
        } else if (node.appKind === "timer") {
          const secs = Number(st.remaining ?? 1500);
          lines.push(`Timer: **${Math.floor(secs / 60)}m ${secs % 60}s**`);
        } else if (node.appKind === "converter") {
          lines.push(`Converter: \`${String(st.value ?? "0")}\` (${String(st.mode ?? "length")})`);
        }
        break;
      }
      case "pdf":
        lines.push(
          `PDF Document: **${node.fileName}** (${node.pageCount} pages, SHA-256: \`${node.blobHash.slice(0, 12)}\`)`
        );
        if (node.extractedText) {
          lines.push("", "> " + node.extractedText.slice(0, 400).replace(/\n+/g, " "));
        }
        break;
      case "video":
        lines.push(`Video: **${node.fileName}**`);
        for (const bm of node.bookmarks) {
          lines.push(
            `- [${Math.floor(bm.timeSeconds / 60)}:${String(Math.floor(bm.timeSeconds % 60)).padStart(2, "0")}] ${bm.label}`
          );
        }
        break;
      case "code":
        lines.push(`\`\`\`${node.language}`, node.code, "```");
        if (node.lastOutput) {
          lines.push("", "**Output:**", "```text", node.lastOutput, "```");
        }
        break;
      case "kanban":
        for (const col of node.columns) {
          lines.push(`#### ${col.title}`);
          for (const card of col.cards) {
            lines.push(`- [${card.done ? "x" : " "}] ${card.title}`);
          }
        }
        break;
      case "image":
        lines.push(`Image: **${node.fileName || node.title || "Image"}**`);
        if (node.caption?.trim()) {
          lines.push("", `> ${node.caption.trim()}`);
        }
        if (node.blobHash) {
          lines.push(`SHA-256: \`${node.blobHash.slice(0, 12)}\``);
        }
        break;
      case "gantt":
        for (const task of node.tasks) {
          lines.push(`- ${task.title} (${task.startDate} → ${task.endDate}, ${task.progress}%)`);
        }
        break;
      case "table":
        if (node.columns.length > 0) {
          lines.push(`| ${node.columns.map((c) => c.name).join(" | ")} |`);
          lines.push(`| ${node.columns.map(() => "---").join(" | ")} |`);
          for (const row of node.rows) {
            lines.push(`| ${node.columns.map((c) => String(row.cells[c.id] ?? "")).join(" | ")} |`);
          }
        }
        break;
      case "chart":
        lines.push(`Chart (${node.chartKind}):`);
        for (const pt of node.series) {
          lines.push(`- ${pt.label}: **${pt.value}${node.unit ?? ""}**`);
        }
        break;
      case "mindmap":
        for (const br of node.branches) {
          lines.push(`- ${br.text}`);
        }
        break;
      case "decision":
        lines.push(`Status: **${node.status.toUpperCase()}**${node.owner ? ` · Owner: ${node.owner}` : ""}`);
        if (node.summary) lines.push("", node.summary);
        for (const opt of node.options) {
          const chosen = opt.id === node.chosenOptionId ? " **(Chosen)**" : "";
          lines.push(`- ${opt.title}${chosen}`);
        }
        break;
    }
    lines.push("");
  }

  if (snapshot.edges.length > 0) {
    lines.push("## Connections");
    for (const edge of snapshot.edges) {
      const from = nodesById.get(edge.fromNodeId);
      const to = nodesById.get(edge.toNodeId);
      if (!from || !to) continue;
      const lbl = edge.label ? ` — *${edge.label}*` : "";
      const arrow = edge.arrowHead === "both" ? "↔" : edge.arrowHead === "none" ? "—" : "→";
      lines.push(`- **${from.title}** ${arrow} **${to.title}**${lbl}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

/** Exports the infinite canvas board as a crisp vector SVG document. */
export function exportBoardToSvg(snapshot: BoardSnapshot): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of snapshot.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  for (const s of snapshot.strokes) {
    for (const p of s.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1200;
    maxY = 800;
  }

  const pad = 60;
  const vbX = Math.floor(minX - pad);
  const vbY = Math.floor(minY - pad);
  const vbW = Math.ceil(maxX - minX + pad * 2);
  const vbH = Math.ceil(maxY - minY + pad * 2);

  const nodesById = new Map<string, CanvasNode>(snapshot.nodes.map((n) => [n.id, n]));
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}">`,
    `<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="#94a3b8" /></marker><marker id="arrow-start" markerWidth="10" markerHeight="10" refX="1" refY="3" orient="auto-start-reverse"><path d="M0,0 L0,6 L9,3 z" fill="#94a3b8" /></marker></defs>`,
    `<rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="#0b0f19" />`
  );

  // Frames
  for (const n of snapshot.nodes) {
    if (n.type !== "frame") continue;
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" fill="rgba(30,41,59,0.35)" stroke="#64748b" stroke-dasharray="8 6" stroke-width="1.5" />`,
      `<text x="${n.x + 12}" y="${n.y - 10}" fill="#94a3b8" font-family="Inter,sans-serif" font-size="14" font-weight="600">${escapeXml(n.title)}</text>`
    );
  }

  // Connectors
  for (const e of snapshot.edges) {
    const f = nodesById.get(e.fromNodeId);
    const t = nodesById.get(e.toNodeId);
    if (!f || !t) continue;
    const x1 = f.x + f.width * 0.5;
    const y1 = f.y + f.height * 0.5;
    const x2 = t.x + t.width * 0.5;
    const y2 = t.y + t.height * 0.5;
    const midX = (x1 + x2) * 0.5;
    const d =
      e.style === "straight"
        ? `M ${x1} ${y1} L ${x2} ${y2}`
        : e.style === "curved"
          ? `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`
          : `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
    const head = e.arrowHead ?? "end";
    const markerEnd = head === "end" || head === "both" ? 'marker-end="url(#arrow)"' : "";
    const markerStart = head === "both" ? 'marker-start="url(#arrow-start)"' : "";
    parts.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(e.color || "#94a3b8")}" stroke-width="${e.strokeWidth ?? 2}" ${e.dashed ? 'stroke-dasharray="8 6"' : ""} ${markerStart} ${markerEnd} />`
    );
    if (e.label) {
      parts.push(
        `<text x="${midX}" y="${(y1 + y2) * 0.5 - 6}" text-anchor="middle" fill="#e2e8f0" font-family="Inter,sans-serif" font-size="12">${escapeXml(e.label)}</text>`
      );
    }
  }

  // Cards
  for (const n of snapshot.nodes) {
    if (n.type === "frame") continue;
    const fill = n.type === "sticky" ? n.color : "#111827";
    const textFill = n.type === "sticky" ? "#0f172a" : "#f8fafc";
    const preview =
      n.type === "sticky"
        ? n.text
        : n.type === "markdown"
          ? n.markdown
          : n.type === "checklist"
            ? `${n.items.filter((i) => i.done).length}/${n.items.length} done · ${n.items.map((i) => i.text).join(", ")}`
            : n.type === "miniapp"
              ? `Mini-App (${n.appKind})`
              : n.type === "code"
                ? n.code
                : n.type === "image"
                  ? n.caption || n.fileName || n.title || "Image"
                  : n.title;
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" fill="${escapeXml(fill)}" stroke="#334155" stroke-width="1.5" />`,
      `<text x="${n.x + 14}" y="${n.y + 26}" fill="${textFill}" font-family="Inter,sans-serif" font-size="14" font-weight="700">${escapeXml(n.title.slice(0, 40))}</text>`,
      `<text x="${n.x + 14}" y="${n.y + 52}" fill="${textFill}" opacity="0.82" font-family="Inter,sans-serif" font-size="12">${escapeXml(preview.replace(/\s+/g, " ").slice(0, 64))}</text>`
    );
  }

  // Ink strokes
  for (const s of snapshot.strokes) {
    if (s.points.length < 2) continue;
    const d = s.points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    parts.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(s.color)}" stroke-width="${s.width}" stroke-opacity="${s.opacity}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  }

  parts.push("</svg>");
  return parts.join("\n");
}

/** Triggers a browser file download for Markdown, SVG, or PNG exports. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function exportBoardToPng(snapshot: BoardSnapshot, scale = 2): Promise<Blob> {
  const svgStr = exportBoardToSvg(snapshot);
  const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.min(4096, Math.max(800, img.width * scale));
    canvas.height = Math.min(4096, Math.max(600, img.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("PNG encoding failed"));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lossless JSON backup of all nodes, connectors, and ink strokes. */
export function exportBoardToJson(snapshot: BoardSnapshot): string {
  return JSON.stringify(
    {
      version: 4,
      exportedAt: new Date().toISOString(),
      roomId: snapshot.roomId,
      nodes: snapshot.nodes,
      edges: snapshot.edges,
      strokes: snapshot.strokes,
    },
    null,
    2
  );
}

/** Validates and parses a VeloCanvas JSON backup file. */
export function parseBoardJson(raw: string): Pick<BoardSnapshot, "nodes" | "edges" | "strokes"> | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BoardSnapshot>;
    if (!Array.isArray(parsed.nodes)) return null;
    return {
      nodes: parsed.nodes,
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
    };
  } catch {
    return null;
  }
}
