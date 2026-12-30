import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as moduleApi from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  BoardVariable,
  CanvasNode,
  ChecklistNodeData,
  DecisionNodeData,
  EdgeTransferBinding,
  GanttNodeData,
  KanbanNodeData,
  MarkdownNodeData,
  MindMapNodeData,
  MiniAppNodeData,
  NodeType,
  StickyNodeData,
  TableNodeData,
  TransferErrorCode,
} from "@velocanvas/sync";
import type { DataSelection } from "../../apps/web/src/dataflow/types";

type ErrorsModule = typeof import("../../apps/web/src/dataflow/errors");
type AdaptersModule = typeof import("../../apps/web/src/dataflow/adapters");

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const DATAFLOW_DIR = resolve(TEST_DIR, "../../apps/web/src/dataflow");

async function loadDataflowModules(): Promise<{
  errors: ErrorsModule;
  adapters: AdaptersModule;
}> {
  const isVitest = typeof (globalThis as { __vitest_worker__?: unknown }).__vitest_worker__ !== "undefined";
  if (isVitest) {
    const [errors, adapters] = await Promise.all([
      import("../../apps/web/src/dataflow/errors"),
      import("../../apps/web/src/dataflow/adapters"),
    ]);
    return { errors, adapters };
  }

  // Node 22 standalone loader: strips TypeScript and resolves extensionless `./errors` import.
  const errorsPath = resolve(DATAFLOW_DIR, "errors.ts");
  const adaptersPath = resolve(DATAFLOW_DIR, "adapters.ts");
  const strip = (moduleApi as unknown as {
    stripTypeScriptTypes: (src: string, opts?: { mode?: string }) => string;
  }).stripTypeScriptTypes;

  const errorsJs = strip(readFileSync(errorsPath, "utf8"), { mode: "transform" });
  const errorsDataUrl = `data:text/javascript;base64,${Buffer.from(errorsJs, "utf8").toString("base64")}`;

  const rawAdaptersJs = strip(readFileSync(adaptersPath, "utf8"), { mode: "transform" });
  const adaptersJs = rawAdaptersJs.replace(
    /from\s+["']\.\/errors["']/g,
    `from ${JSON.stringify(errorsDataUrl)}`,
  );
  const adaptersDataUrl = `data:text/javascript;base64,${Buffer.from(adaptersJs, "utf8").toString("base64")}`;

  const [errors, adapters] = (await Promise.all([
    import(errorsDataUrl),
    import(adaptersDataUrl),
  ])) as [ErrorsModule, AdaptersModule];

  void pathToFileURL;
  return { errors, adapters };
}

function makeBase(id: string, type: NodeType, title: string) {
  return {
    id,
    type,
    x: 0,
    y: 0,
    width: 320,
    height: 220,
    zIndex: 1,
    title,
    color: "#1e293b",
    tags: [] as string[],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  };
}

function makeNodeByType(type: NodeType, id: string): CanvasNode {
  switch (type) {
    case "sticky":
      return { ...makeBase(id, "sticky", "Sticky"), text: "Hello 42 seats" } as StickyNodeData;
    case "markdown":
      return { ...makeBase(id, "markdown", "Doc"), markdown: "## Spec\nBody" } as MarkdownNodeData;
    case "checklist":
      return {
        ...makeBase(id, "checklist", "Checklist"),
        items: [
          { id: `${id}-i1`, text: "Ship MVP", done: false, priority: "high" },
          { id: `${id}-i2`, text: "Verify EU region", done: true, priority: "med" },
        ],
      } as ChecklistNodeData;
    case "kanban":
      return {
        ...makeBase(id, "kanban", "Kanban"),
        columns: [
          {
            id: `${id}-col-todo`,
            title: "To Do",
            cards: [{ id: `${id}-k1`, title: "Wire arrows", done: false, priority: "high" }],
          },
          { id: `${id}-col-done`, title: "Done", cards: [] },
        ],
      } as KanbanNodeData;
    case "miniapp":
      return {
        ...makeBase(id, "miniapp", "Slider"),
        appKind: "slider",
        state: {
          params: [
            { id: `${id}-p1`, name: "seats", label: "Seats", value: 50, min: 1, max: 500, step: 1, kind: "slider" },
          ],
        },
      } as MiniAppNodeData;
    case "pdf":
      return {
        ...makeBase(id, "pdf", "PDF"),
        blobHash: "abc",
        fileName: "spec.pdf",
        pageCount: 2,
        currentPage: 1,
        extractedText: "Extracted PDF text",
      };
    case "video":
      return {
        ...makeBase(id, "video", "Video"),
        fileName: "demo.mp4",
        bookmarks: [{ id: `${id}-b1`, timeSeconds: 12, label: "Intro" }],
      };
    case "image":
      return {
        ...makeBase(id, "image", "Image"),
        src: "https://example.com/pic.png",
        fileName: "pic.png",
        caption: "Diagram",
      };
    case "code":
      return {
        ...makeBase(id, "code", "Code"),
        language: "javascript",
        code: "return 1 + 1;",
        lastOutput: "2",
      };
    case "frame":
      return { ...makeBase(id, "frame", "Frame"), order: 0, aspectRatio: "16:9" };
    case "gantt":
      return {
        ...makeBase(id, "gantt", "Timeline"),
        zoomScale: "week",
        tasks: [
          {
            id: `${id}-t1`,
            title: "Design phase",
            startDate: "2026-01-05",
            endDate: "2026-01-12",
            progress: 40,
          },
        ],
      } as GanttNodeData;
    case "table":
      return {
        ...makeBase(id, "table", "Budget"),
        columns: [
          { id: "c-title", name: "Item", kind: "text" },
          { id: "c-done", name: "Done", kind: "checkbox" },
          { id: "c-amount", name: "Amount", kind: "number" },
        ],
        rows: [
          { id: `${id}-r1`, cells: { "c-title": "Servers", "c-done": false, "c-amount": 120 } },
        ],
      } as TableNodeData;
    case "chart":
      return {
        ...makeBase(id, "chart", "KPI"),
        chartKind: "bar",
        series: [{ id: `${id}-s1`, label: "ARR", value: 5100, variableName: "arr" }],
        unit: "€",
        targetValue: 6000,
      };
    case "mindmap":
      return {
        ...makeBase(id, "mindmap", "Ideas"),
        layout: "outline",
        branches: [
          { id: `${id}-root`, parentId: null, text: "Launch" },
          { id: `${id}-br1`, parentId: `${id}-root`, text: "EU Cloud" },
        ],
      } as MindMapNodeData;
    case "decision":
      return {
        ...makeBase(id, "decision", "Gate"),
        status: "review",
        owner: "Lead",
        summary: "Pick hosting vendor",
        options: [
          { id: `${id}-opt1`, title: "Self-host AMS", pros: ["EU sovereign"], cons: ["Ops"], score: 9 },
        ],
        chosenOptionId: `${id}-opt1`,
      } as DecisionNodeData;
  }
}

const ALL_15_TYPES: NodeType[] = [
  "sticky",
  "markdown",
  "checklist",
  "kanban",
  "miniapp",
  "pdf",
  "video",
  "image",
  "code",
  "frame",
  "gantt",
  "table",
  "chart",
  "mindmap",
  "decision",
];

function defineSuites(
  register: (name: string, fn: () => void | Promise<void>) => void,
  mods: { errors: ErrorsModule; adapters: AdaptersModule },
) {
  const { errors, adapters } = mods;

  register("15/15 same-type lossless compatibility", () => {
    for (const nodeType of ALL_15_TYPES) {
      const src = makeNodeByType(nodeType, `src-${nodeType}`);
      const tgt = makeNodeByType(nodeType, `tgt-${nodeType}`);
      const sel: DataSelection = {
        nodeId: src.id,
        nodeType,
        kind: "whole-card",
        label: src.title,
        rawValue: src,
      };
      const compat = adapters.checkTransferCompatibility(sel, src, tgt);
      assert.equal(compat.compatible, true, `Expected ${nodeType} -> ${nodeType} compatible`);
      assert.equal(compat.quality, "lossless", `Expected ${nodeType} -> ${nodeType} lossless`);
    }
  });

  register("cross-type mappings: Checklist <-> Kanban <-> Gantt <-> Table <-> MindMap + DecisionOption", () => {
    const checklist = makeNodeByType("checklist", "c1") as ChecklistNodeData;
    const kanban = makeNodeByType("kanban", "k1") as KanbanNodeData;
    const gantt = makeNodeByType("gantt", "g1") as GanttNodeData;
    const table = makeNodeByType("table", "t1") as TableNodeData;
    const mindmap = makeNodeByType("mindmap", "m1") as MindMapNodeData;
    const decision = makeNodeByType("decision", "d1") as DecisionNodeData;

    const pairs: Array<[CanvasNode, CanvasNode, DataSelection]> = [
      [
        checklist,
        kanban,
        { nodeId: checklist.id, nodeType: "checklist", kind: "task", label: "Ship MVP", rawValue: checklist.items[0], itemId: checklist.items[0]!.id },
      ],
      [
        kanban,
        gantt,
        { nodeId: kanban.id, nodeType: "kanban", kind: "task", label: "Wire arrows", rawValue: kanban.columns[0]!.cards[0], itemId: kanban.columns[0]!.cards[0]!.id },
      ],
      [
        gantt,
        table,
        { nodeId: gantt.id, nodeType: "gantt", kind: "task", label: "Design phase", rawValue: gantt.tasks[0], numericValue: gantt.tasks[0]!.progress, itemId: gantt.tasks[0]!.id },
      ],
      [
        table,
        mindmap,
        { nodeId: table.id, nodeType: "table", kind: "row", label: "Servers", rawValue: table.rows[0], itemId: table.rows[0]!.id },
      ],
      [
        mindmap,
        checklist,
        { nodeId: mindmap.id, nodeType: "mindmap", kind: "branch", label: "EU Cloud", rawValue: mindmap.branches[1], itemId: mindmap.branches[1]!.id },
      ],
      [
        decision,
        checklist,
        { nodeId: decision.id, nodeType: "decision", kind: "option", label: "Self-host AMS", rawValue: decision.options[0], numericValue: 9, itemId: decision.options[0]!.id },
      ],
      [
        decision,
        gantt,
        { nodeId: decision.id, nodeType: "decision", kind: "option", label: "Self-host AMS", rawValue: decision.options[0], numericValue: 9, itemId: decision.options[0]!.id },
      ],
    ];

    for (const [src, tgt, sel] of pairs) {
      const compat = adapters.checkTransferCompatibility(sel, src, tgt);
      assert.equal(compat.compatible, true, `Expected ${src.type} -> ${tgt.type} compatible`);
      assert.equal(compat.quality, "mapped", `Expected ${src.type} -> ${tgt.type} mapped`);

      const applied = adapters.applyTransferBetweenNodes(src, tgt, {
        mode: "two-way",
        selection: sel,
        edgeId: `e-${src.type}-${tgt.type}`,
      });
      assert.equal(applied.error, undefined, `Unexpected error for ${src.type} -> ${tgt.type}`);
      assert.ok(applied.targetPatch, `Expected targetPatch for ${src.type} -> ${tgt.type}`);
    }
  });

  register("named numeric variable two-way sync and word-boundary formula evaluation (rate vs tax_rate)", () => {
    const formulaRes = adapters.evaluateFormulaLocal("seats * rate * (1 + tax_rate)", {
      seats: 10,
      rate: 100,
      tax_rate: 0.2,
    });
    assert.equal(formulaRes.ok, true);
    assert.equal(formulaRes.value, 1200);

    const shortCircuit = adapters.evaluateFormulaLocal("IF(rate == 0, 0, 100 / rate)", { rate: 0 });
    assert.equal(shortCircuit.ok, true);
    assert.equal(shortCircuit.value, 0);

    const builtIns = adapters.evaluateFormulaLocal(
      "CLAMP(ROUND(AVG(10, 20, 30) + MIN(2, 5) + MAX(1, 3) + ABS(-4), 2), 0, 25)",
      {},
    );
    assert.equal(builtIns.ok, true);
    assert.equal(builtIns.value, 25);

    const slider = makeNodeByType("miniapp", "s-slider") as MiniAppNodeData;
    const calc: MiniAppNodeData = {
      ...makeBase("s-calc", "miniapp", "ROI Calc"),
      appKind: "calculator",
      state: { expr: "seats * 100", result: "0" },
    };

    const sel: DataSelection = {
      nodeId: slider.id,
      nodeType: "miniapp",
      kind: "variable",
      label: "Seats",
      rawValue: 75,
      numericValue: 75,
      suggestedVarName: "seats",
    };

    const res = adapters.applyTransferBetweenNodes(slider, calc, {
      mode: "two-way",
      selection: sel,
      variableName: "seats",
      edgeId: "e-var",
    });
    assert.equal(res.error, undefined);
    assert.equal(res.variableUpdate?.name, "seats");
    assert.equal(res.variableUpdate?.value, 75);

    const vars: Record<string, BoardVariable> = { seats: res.variableUpdate! };
    const interpolated = adapters.interpolateVariables("Total seats: {{seats}}", vars);
    assert.equal(interpolated, "Total seats: 75");

    // Two-way reverse write: update counter/variable back to slider
    const counter: MiniAppNodeData = {
      ...makeBase("s-counter", "miniapp", "Counter"),
      appKind: "counter",
      state: { count: 90, target: 100 },
    };
    const binding: EdgeTransferBinding = {
      id: "b-twoway",
      mode: "two-way",
      sourceSelector: { kind: "variable", field: "seats" },
      targetSelector: { kind: "number", field: "count" },
      variableName: "seats",
      lastSyncedAt: 1,
    };
    const reverseRes = adapters.applyTransferBetweenNodes(counter, slider, {
      mode: "two-way",
      binding,
      isSync: true,
      direction: "target-to-source",
    }, vars);
    assert.equal(reverseRes.error, undefined);
    assert.equal(reverseRes.variableUpdate?.value, 90);
  });

  register("safe unlink-on-delete never deletes peer items", () => {
    const checklist = makeNodeByType("checklist", "src-del") as ChecklistNodeData;
    const kanban = makeNodeByType("kanban", "tgt-del") as KanbanNodeData;

    const binding: EdgeTransferBinding = {
      id: "b-missing",
      mode: "two-way",
      sourceSelector: { kind: "task", itemId: "deleted-item-id" },
      targetSelector: { kind: "task", itemId: kanban.columns[0]!.cards[0]!.id },
      lastSyncedAt: 1,
    };

    const syncRes = adapters.applyTransferBetweenNodes(checklist, kanban, {
      mode: "two-way",
      binding,
      isSync: true,
      direction: "source-to-target",
    });
    assert.equal(syncRes.unlinked, true, "Expected safe unlink when source item was deleted");
    assert.equal(syncRes.targetPatch, undefined, "Peer item must NOT be deleted");
  });

  register("all 8 TransferErrorDiagnostic codes produce clear messages and actionable tips", () => {
    const allCodes: TransferErrorCode[] = [
      "TYPE_MISMATCH",
      "NO_NUMERIC_VALUE",
      "UNKNOWN_VARIABLE",
      "FORMULA_SYNTAX",
      "DIV_BY_ZERO",
      "CYCLE_DETECTED",
      "TARGET_LOCKED",
      "MISSING_ITEM",
    ];
    for (const code of allCodes) {
      const diag = errors.makeDiagnostic(code, {
        sourceLabel: "Pricing Note",
        targetLabel: "ROI Calc",
        variableName: "seats",
        detail: "test detail",
      });
      assert.equal(diag.code, code);
      assert.ok(diag.message.length > 10, `Diagnostic ${code} must have a clear message`);
      assert.ok(diag.tip.length > 10, `Diagnostic ${code} must have an actionable tip`);
    }

    assert.equal(errors.sanitizeVariableName("  123 Tax Rate (%) "), "v_123_Tax_Rate");
    assert.equal(errors.extractFirstNumber("€120/mo"), 120);
    assert.equal(errors.extractFirstNumber("$1,250.50"), 1250.5);
    assert.equal(errors.extractFirstNumber("15%"), 15);
    assert.equal(errors.extractFirstNumber("no numbers here"), null);

    const divZero = adapters.evaluateFormulaLocal("100 / 0", {});
    assert.equal(divZero.ok, false);
    assert.equal(divZero.errorCode, "DIV_BY_ZERO");

    const unknownVar = adapters.evaluateFormulaLocal("seats * mystery", { seats: 5 });
    assert.equal(unknownVar.ok, false);
    assert.equal(unknownVar.errorCode, "UNKNOWN_VARIABLE");

    const syntaxErr = adapters.evaluateFormulaLocal("(1 + 2", {});
    assert.equal(syntaxErr.ok, false);
    assert.equal(syntaxErr.errorCode, "FORMULA_SYNTAX");

    const lockedTarget = makeNodeByType("sticky", "locked-1");
    lockedTarget.locked = true;
    const srcSticky = makeNodeByType("sticky", "src-1");
    const lockedCompat = adapters.checkTransferCompatibility(
      { nodeId: srcSticky.id, nodeType: "sticky", kind: "text", label: "Note", rawValue: "Hi" },
      srcSticky,
      lockedTarget,
    );
    assert.equal(lockedCompat.compatible, false);
    assert.equal(lockedCompat.diagnostic?.code, "TARGET_LOCKED");

    const calcTarget: MiniAppNodeData = {
      ...makeBase("calc-1", "miniapp", "ROI Calc"),
      appKind: "calculator",
      state: { expr: "1", result: "1" },
    };
    const nonNumCompat = adapters.checkTransferCompatibility(
      { nodeId: srcSticky.id, nodeType: "sticky", kind: "text", label: "Hello", rawValue: "no digits" },
      srcSticky,
      calcTarget,
    );
    assert.equal(nonNumCompat.compatible, false);
    assert.equal(nonNumCompat.diagnostic?.code, "NO_NUMERIC_VALUE");
    assert.ok((nonNumCompat.diagnostic?.tip ?? "").length > 0);
  });

  register("Connected Live Workflow: formula calculator preservation & Gantt -> Decision readiness sync", () => {
    const slider = makeNodeByType("miniapp", "clw-slider") as MiniAppNodeData;
    const calc: MiniAppNodeData = {
      ...makeBase("clw-calc", "miniapp", "ROI Calculator"),
      appKind: "calculator",
      state: { expr: "seats * hourly_rate * (1 - discount)", result: "5100" },
    };
    const vars: Record<string, BoardVariable> = {
      seats: {
        name: "seats",
        value: 50,
        sourceNodeId: slider.id,
        sourceSelector: { kind: "variable", variableName: "seats", label: "Seats" },
        updatedAt: 1,
      },
      hourly_rate: {
        name: "hourly_rate",
        value: 120,
        sourceNodeId: slider.id,
        sourceSelector: { kind: "variable", variableName: "hourly_rate", label: "Rate" },
        updatedAt: 1,
      },
      discount: {
        name: "discount",
        value: 0.15,
        sourceNodeId: slider.id,
        sourceSelector: { kind: "variable", variableName: "discount", label: "Discount" },
        updatedAt: 1,
      },
    };
    const res = adapters.applyTransferBetweenNodes(
      slider,
      calc,
      {
        mode: "two-way",
        variableName: "seats",
        selection: {
          nodeId: slider.id,
          nodeType: "miniapp",
          kind: "variable",
          label: "Seats",
          rawValue: 100,
          numericValue: 100,
        },
      },
      vars,
    );
    assert.equal(res.error, undefined);
    const nextState = (res.targetPatch as Partial<MiniAppNodeData>)?.state ?? {};
    assert.equal(nextState.expr, "seats * hourly_rate * (1 - discount)");
    assert.equal(nextState.result, "10200");

    const gantt = makeNodeByType("gantt", "clw-gantt") as GanttNodeData;
    const decision = makeNodeByType("decision", "clw-dec") as DecisionNodeData;
    const decRes = adapters.applyTransferBetweenNodes(
      gantt,
      decision,
      {
        mode: "one-way",
        variableName: "rollout_readiness",
        selection: {
          nodeId: gantt.id,
          nodeType: "gantt",
          kind: "number",
          field: "progress",
          label: "Avg Progress %",
          rawValue: 40,
          numericValue: 40,
        },
      },
      {},
    );
    assert.equal(decRes.error, undefined);
    const nextSummary = (decRes.targetPatch as Partial<DecisionNodeData>)?.summary ?? "";
    assert.ok(nextSummary.includes("{{rollout_readiness}}%"), `Expected readiness token in summary, got: ${nextSummary}`);
  });
}

const isVitest = typeof (globalThis as { __vitest_worker__?: unknown }).__vitest_worker__ !== "undefined";

if (isVitest) {
  const { describe, it } = await import("vitest");
  const mods = await loadDataflowModules();
  describe("dataflow adapters & diagnostics", () => {
    defineSuites((name, fn) => {
      it(name, fn);
    }, mods);
  });
} else {
  const mods = await loadDataflowModules();
  let passed = 0;
  let failed = 0;
  const tasks: Array<{ name: string; fn: () => void | Promise<void> }> = [];
  defineSuites((name, fn) => {
    tasks.push({ name, fn });
  }, mods);
  for (const t of tasks) {
    try {
      await t.fn();
      passed += 1;
      console.log(`PASS: ${t.name}`);
    } catch (err) {
      failed += 1;
      console.error(`FAIL: ${t.name}`);
      console.error(err);
    }
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
