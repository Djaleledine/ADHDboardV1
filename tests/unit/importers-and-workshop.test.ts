import { describe, expect, it } from "vitest";
import {
  importExcalidrawFile,
  importMarkdownFolder,
  importMermaidGraph,
  importMiroBoard,
  sanitizeImportedText,
} from "../../apps/web/src/canvas/importers";
import { handleSmartCanvasPaste } from "../../apps/web/src/canvas/clipboard-paste";
import { renderStaticNodesCanvas2d } from "../../apps/web/src/canvas/canvas2d-static-layer";
import {
  exportFramesToPrintableDeckHtml,
  exportFramesToSlideSvgBundle,
} from "../../apps/web/src/canvas/slide-exporter";
import { computeCheckpointVisualDiff } from "../../apps/web/src/canvas/time-travel-diff";
import { WorkshopToolkitController } from "../../apps/web/src/canvas/workshop-toolkit";

describe("Importers & XSS sanitization", () => {
  it("strips script tags, event handlers, encoded XSS, and dangerous schemes", () => {
    expect(sanitizeImportedText("<script>alert(1)</script>Pricing")).toBe("Pricing");
    expect(sanitizeImportedText("<img src=x onerror=alert(1)>Safe")).toBe("Safe");
    expect(sanitizeImportedText("&lt;script&gt;evil()&lt;/script&gt;Note")).toBe("Note");
    expect(sanitizeImportedText("javascript:alert(1) Hello")).toBe("alert(1) Hello");
  });

  it("imports Mermaid flowcharts with sanitized labels and DAG coordinates", () => {
    const src = `flowchart LR
      A[Client <script>alert(1)</script>] -->|https| B[API Gateway]
      B -.->|async| C{Worker Queue}
    `;
    const res = importMermaidGraph(src);
    expect(res.source).toBe("mermaid");
    expect(res.nodes.length).toBe(3);
    expect(res.edges.length).toBe(2);

    const nodeA = res.nodes.find((n) => n.id === "mmd-A");
    const nodeB = res.nodes.find((n) => n.id === "mmd-B");
    const nodeC = res.nodes.find((n) => n.id === "mmd-C");
    expect(nodeA?.title).toBe("Client");
    expect(nodeA?.title).not.toContain("script");
    expect(nodeB!.x).toBeGreaterThan(nodeA!.x);
    expect(nodeC!.x).toBeGreaterThan(nodeB!.x);
    expect(res.edges[1]?.dashed).toBe(true);
  });

  it("imports Excalidraw files, merges bound text, skips deleted items, and handles malformed JSON", () => {
    const bad = importExcalidrawFile("{not valid json");
    expect(bad.nodes).toEqual([]);
    expect(bad.warnings.length).toBeGreaterThan(0);

    const res = importExcalidrawFile({
      elements: [
        { id: "r1", type: "rectangle", x: 10, y: 20, width: 220, height: 120, backgroundColor: "#bae6fd" },
        { id: "t1", type: "text", containerId: "r1", text: "<b>Roadmap</b><script>x()</script>" },
        { id: "r2", type: "rectangle", x: 350, y: 20, width: 220, height: 120, text: "Launch" },
        { id: "del", type: "rectangle", x: 0, y: 0, width: 100, height: 100, isDeleted: true },
        {
          id: "a1",
          type: "arrow",
          startBinding: { elementId: "r1" },
          endBinding: { elementId: "r2" },
          strokeStyle: "dashed",
        },
      ],
    });

    expect(res.nodes.length).toBe(2);
    expect(res.nodes[0]?.title).toBe("Roadmap");
    expect(res.nodes[0]?.title).not.toContain("script");
    expect(res.edges.length).toBe(1);
    expect(res.edges[0]?.dashed).toBe(true);
  });

  it("imports Miro REST exports and maps connectors safely", () => {
    const res = importMiroBoard({
      data: [
        { id: "1", type: "sticky_note", position: { x: 200, y: 200 }, data: { content: "<p>EU Deal</p>" }, style: { fillColor: "light_yellow" } },
        { id: "2", type: "card", position: { x: 600, y: 200 }, data: { title: "CISO Review", content: "GDPR ready" } },
      ],
      connectors: [
        { startItem: { id: "1" }, endItem: { id: "2" }, captions: [{ content: "blocks" }] },
      ],
    });

    expect(res.source).toBe("miro");
    expect(res.nodes.length).toBe(2);
    expect(res.nodes[0]?.type).toBe("sticky");
    expect(res.nodes[0]?.title).toBe("EU Deal");
    expect(res.nodes[1]?.type).toBe("markdown");
    expect(res.edges.length).toBe(1);
    expect(res.edges[0]?.label).toBe("blocks");
  });

  it("imports Markdown folders and wires [[wikilink]] arrows", () => {
    const res = importMarkdownFolder([
      { path: "notes/Intro.md", content: "# Intro\nSee [[Architecture]] and [[Security]]." },
      { path: "notes/Architecture.md", content: "# Architecture\nRust + WASM <script>bad()</script>" },
      { path: "notes/Security.md", content: "# Security\nNonce CSP & AEAD cookies." },
      { path: "notes/ignore.txt", content: "skip me" },
    ]);

    expect(res.source).toBe("markdown-folder");
    expect(res.nodes.length).toBe(3);
    expect(res.edges.length).toBe(2);
    const arch = res.nodes.find((n) => n.title === "Architecture");
    expect(arch?.type).toBe("markdown");
    if (arch?.type === "markdown") {
      expect(arch.markdown).not.toContain("<script>");
    }
  });
});

describe("Smart paste, Visual Time-Travel Diff, Workshop Toolkit, Slide Exporter & Canvas2D", () => {
  it("routes smart clipboard paste for images, Mermaid, and rich URLs", () => {
    const img = handleSmartCanvasPaste({
      files: [{ name: "shot.png", type: "image/png", size: 2048 }],
    });
    expect(img.kind).toBe("image");

    const mmd = handleSmartCanvasPaste({
      text: "```mermaid\nflowchart LR\n  A[Start] --> B[Done]\n```",
    });
    expect(mmd.kind).toBe("mermaid");
    if (mmd.kind === "mermaid") {
      expect(mmd.result.nodes.length).toBe(2);
    }

    const pr = handleSmartCanvasPaste({ text: "https://github.com/Djaleledine/ADHDboardV1/pull/42" });
    expect(pr.kind).toBe("link");
    if (pr.kind === "link") {
      expect(pr.provider).toBe("github");
      expect(pr.title).toContain("PR #42");
    }

    const lin = handleSmartCanvasPaste({ text: "https://linear.app/acme/issue/EU-108/launch" });
    expect(lin.kind).toBe("link");
    if (lin.kind === "link") {
      expect(lin.provider).toBe("linear");
      expect(lin.title).toContain("EU-108");
    }

    const plain = handleSmartCanvasPaste({ text: "<script>x</script>Meeting note" });
    expect(plain.kind).toBe("text");
    if (plain.kind === "text") {
      expect(plain.text).toBe("Meeting note");
    }
  });

  it("computes exact added, deleted, moved, and modified diffs between snapshots", () => {
    const snapA = {
      nodes: [
        { id: "n1", x: 10, y: 20, text: "Same" },
        { id: "n2", x: 100, y: 100, text: "Will move" },
        { id: "n3", x: 200, y: 200, text: "Deleted soon" },
        { id: "n4", x: 300, y: 300, text: "Old text" },
      ],
    };
    const snapB = {
      nodes: [
        { id: "n1", x: 10, y: 20, text: "Same" },
        { id: "n2", x: 240, y: 160, text: "Will move" },
        { id: "n4", x: 300, y: 300, text: "New text" },
        { id: "n5", x: 400, y: 100, text: "Brand new" },
      ],
    };

    const diff = computeCheckpointVisualDiff(snapA, snapB);
    expect(diff.addedIds).toEqual(["n5"]);
    expect(diff.deletedIds).toEqual(["n3"]);
    expect(diff.modifiedIds).toEqual(["n4"]);
    expect(diff.moved).toEqual([{ id: "n2", fromX: 100, fromY: 100, toX: 240, toY: 160, dx: 140, dy: 60 }]);
    expect(diff.summary.unchanged).toBe(1);
  });

  it("enforces anonymous dot voting, timer lifecycle, and Awareness-only laser pointer", () => {
    const signals: Array<{ kind: string; data: Record<string, unknown> }> = [];
    const awareness: Array<{ channel: string; payload: Record<string, unknown> }> = [];
    const toolkit = new WorkshopToolkitController({
      clientId: "host-1",
      votesPerParticipant: 2,
      laserTtlMs: 1000,
      emitSignal: (kind, data) => signals.push({ kind, data }),
      emitAwareness: (channel, payload) => awareness.push({ channel, payload }),
    });

    expect(toolkit.castVote("card-a", "alice").ok).toBe(true);
    expect(toolkit.castVote("card-a", "alice").ok).toBe(true);
    expect(toolkit.castVote("card-b", "alice").ok).toBe(false);
    expect(toolkit.castVote("card-b", "bob").ok).toBe(true);

    const hidden = toolkit.getVoteSummary();
    expect(hidden.revealed).toBe(false);
    expect(hidden.totalVotes).toBe(3);
    expect(hidden.countsByNodeId["card-a"]).toBe(2);
    expect(hidden.votersByNodeId).toEqual({});

    const revealed = toolkit.revealVotes();
    expect(revealed.revealed).toBe(true);
    expect(revealed.votersByNodeId["card-a"]).toEqual(["alice", "alice"]);
    expect(toolkit.castVote("card-a", "bob").ok).toBe(false);

    toolkit.pushLaserPoint(100, 200, "#f43f5e", 1000);
    expect(toolkit.crdtMutations).toBe(0);
    expect(awareness.some((a) => a.channel === "laser")).toBe(true);
    expect(toolkit.getActiveLaserTrail(1500).length).toBe(1);
    expect(toolkit.getActiveLaserTrail(2500).length).toBe(0);

    toolkit.startTimer(60, 10_000);
    expect(toolkit.getTimerState(25_000).remainingMs).toBe(45_000);
    toolkit.pauseTimer(25_000);
    expect(toolkit.getTimerState(50_000).remainingMs).toBe(45_000);

    toolkit.broadcastBringEveryone({ x: 50, y: 75, zoom: 1.25 });
    expect(signals.some((s) => s.kind === "workshop-bring-all")).toBe(true);
  });

  it("exports Presentation Frames to escaped SVG bundle and printable HTML deck", () => {
    const frames = [
      { id: "f1", title: "Intro <script>bad()</script>", x: 0, y: 0, width: 1280, height: 720, order: 1 },
      { id: "f2", title: "Pricing", x: 1400, y: 0, width: 1280, height: 720, order: 2 },
    ];
    const nodes = [
      { id: "n1", type: "sticky", x: 100, y: 100, width: 240, height: 140, title: "Goal", text: "Ship EU launch & grow" },
      { id: "n2", type: "sticky", x: 1500, y: 120, width: 240, height: 140, title: "Team Plan", text: "EUR 12/seat" },
    ];

    const bundle = exportFramesToSlideSvgBundle(frames, nodes);
    expect(bundle.manifest.slideCount).toBe(2);
    expect(bundle.slides[0]?.svg).toContain("<svg");
    expect(bundle.slides[0]?.svg).not.toContain("<script>");
    expect(bundle.slides[0]?.nodeCount).toBe(1);

    const html = exportFramesToPrintableDeckHtml(frames, nodes, "Board <Deck>");
    expect(html).toContain("@page { size: landscape;");
    expect(html).toContain("Board &lt;Deck&gt;");
    expect(html).not.toContain("<script>");
  });

  it("renders stride-8 static nodes on Canvas2D, skips active editor, and culls offscreen", () => {
    const ops: string[] = [];
    const mockCtx = {
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      clearRect: () => ops.push("clear"),
      beginPath: () => ops.push("beginPath"),
      moveTo: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => ops.push("fill"),
      stroke: () => ops.push("stroke"),
      fillText: () => {},
      globalAlpha: 1,
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetY: 0,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
    } as unknown as CanvasRenderingContext2D;

    const buffer = new Float32Array([
      10, 10, 200, 120, 0, 0xfef08a, 0, 0,      // visible static node
      50, 50, 200, 120, 0, 0xbae6fd, 0, 1,      // active editing node (skip)
      5000, 5000, 200, 120, 0, 0xbbf7d0, 0, 2,  // offscreen (cull)
    ]);

    const stats = renderStaticNodesCanvas2d(mockCtx, buffer, {
      cameraX: 0,
      cameraY: 0,
      zoom: 1,
      viewportWidth: 1280,
      viewportHeight: 720,
      activeEditingNodeId: "edit-me",
      nodeIdsByIndex: ["n-static", "edit-me", "n-offscreen"],
    });

    expect(stats).toEqual({ drawnCount: 1, skippedActiveCount: 1, culledCount: 1 });
  });
});
