import { describe, expect, it } from "vitest";
import { exportBoardToMarkdown, exportBoardToSvg } from "../../apps/web/src/export/exporter";
import type { BoardSnapshot } from "@velocanvas/sync";

const sampleSnapshot: BoardSnapshot = {
  roomId: "demo-room",
  nodes: [
    {
      id: "n1",
      type: "sticky",
      x: 0,
      y: 0,
      width: 240,
      height: 180,
      zIndex: 1,
      title: "Idea One",
      color: "#fde047",
      tags: ["brainstorm"],
      text: "Infinite 60 FPS canvas",
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: "n2",
      type: "code",
      x: 360,
      y: 0,
      width: 320,
      height: 200,
      zIndex: 2,
      title: "Benchmark",
      color: "#0d1117",
      tags: ["perf"],
      language: "javascript",
      code: "console.log(60);",
      lastOutput: "60",
      createdAt: 2,
      updatedAt: 2,
    },
  ],
  edges: [
    {
      id: "e1",
      fromNodeId: "n1",
      toNodeId: "n2",
      fromSide: "right",
      toSide: "left",
      label: "verifies",
      color: "#38bdf8",
      dashed: false,
      style: "orthogonal",
    },
  ],
  strokes: [],
};

describe("Board Exporters", () => {
  it("exports structured Markdown with nodes and connections", () => {
    const md = exportBoardToMarkdown(sampleSnapshot);
    expect(md).toContain("# ADHDboardV1 Export — demo-room");
    expect(md).toContain("### Idea One (`sticky`)");
    expect(md).toContain("**Idea One** → **Benchmark** — *verifies*");
  });

  it("exports valid vector SVG containing nodes and connector path", () => {
    const svg = exportBoardToSvg(sampleSnapshot);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain("Idea One");
    expect(svg).toContain('marker-end="url(#arrow)"');
  });
});
