import type { CanvasEdge, CanvasNode } from "@velocanvas/sync";

export type TemplateId =
  | "sprint-hub"
  | "workflow-lab"
  | "brainstorm-flow"
  | "study-map"
  | "weekly-planner";

export interface BoardTemplate {
  id: TemplateId;
  name: string;
  description: string;
}

export const BOARD_TEMPLATES: BoardTemplate[] = [
  {
    id: "sprint-hub",
    name: "Project Sprint Hub",
    description: "Frame + Cross-List + Kanban + Goals with animated flow arrows",
  },
  {
    id: "workflow-lab",
    name: "Workflow & Mini-App Lab",
    description: "Pipeline Runner + Calculator Mini-App + Cross-List with pulse beams",
  },
  {
    id: "brainstorm-flow",
    name: "Brainstorm & Flow",
    description: "Central thesis sticky branching into 4 color-coded idea cards",
  },
  {
    id: "study-map",
    name: "Study & Research Map",
    description: "PDF reader + Markdown notes + Cross-List study checklist",
  },
  {
    id: "weekly-planner",
    name: "Weekly Planner",
    description: "3 Cross-Lists (Must Do, This Week, Backlog) inside a clean frame",
  },
];

export function isValidTemplateId(value: string | null | undefined): value is TemplateId {
  return BOARD_TEMPLATES.some((t) => t.id === value);
}

export function buildTemplatePayload(
  templateId: TemplateId,
  originX: number,
  originY: number,
  baseZ: number,
  nextFrameOrder: number
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const now = Date.now();
  const uid = () =>
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const ox = Math.round(originX);
  const oy = Math.round(originY);

  if (templateId === "workflow-lab") {
    const wfId = `tpl-wf-${uid()}`;
    const calcId = `tpl-calc-${uid()}`;
    const listId = `tpl-wflist-${uid()}`;

    const nodes: CanvasNode[] = [
      {
        id: wfId,
        type: "miniapp",
        x: ox,
        y: oy,
        width: 340,
        height: 360,
        zIndex: baseZ + 1,
        title: "Release Pipeline",
        color: "#111827",
        tags: ["workflow", "automation"],
        appKind: "workflow",
        state: {
          steps: [
            { id: uid(), label: "Compile Rust/WASM spatial core", kind: "trigger", detail: "wasm-pack build", enabled: true },
            { id: uid(), label: "Run cross-list & DAG tests", kind: "condition", detail: "verify-core.mjs", enabled: true },
            { id: uid(), label: "Deploy web & sync room", kind: "action", detail: "Push live build", enabled: true },
            { id: uid(), label: "Notify friends with room link", kind: "notify", detail: "Share room URL", enabled: true },
          ],
          lastLog: "",
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: calcId,
        type: "miniapp",
        x: ox + 460,
        y: oy,
        width: 280,
        height: 360,
        zIndex: baseZ + 2,
        title: "Sprint Budget Calc",
        color: "#111827",
        tags: ["calculator", "miniapp"],
        appKind: "calculator",
        state: {
          expr: "12 * 8",
          result: "96",
          history: ["12 * 8 = 96"],
        },
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: listId,
        type: "checklist",
        x: ox + 860,
        y: oy,
        width: 310,
        height: 360,
        zIndex: baseZ + 3,
        title: "Verification Tasks",
        color: "#111827",
        tags: ["tasks", "qa"],
        items: [
          {
            id: uid(),
            text: "Click any task to inspect notes & subtasks",
            done: false,
            priority: "high",
            notes: "Clicking any checklist or kanban item opens the Task Detail modal.",
            subtasks: [
              { id: uid(), text: "Add a due date", done: false },
              { id: uid(), text: "Add an assignee", done: false },
            ],
          },
          { id: uid(), text: "Hit Organize to test Rust DAG label spacing", done: false, priority: "med" },
          { id: uid(), text: "Try Mobile Companion view on phone", done: false, priority: "low" },
        ],
        createdAt: now + 2,
        updatedAt: now + 2,
      },
    ];

    const edges: CanvasEdge[] = [
      {
        id: `edge-${uid()}`,
        fromNodeId: wfId,
        toNodeId: calcId,
        fromSide: "right",
        toSide: "left",
        label: "estimates cost",
        color: "#a78bfa",
        dashed: false,
        animated: true,
        animationStyle: "pulse",
        style: "orthogonal",
        arrowHead: "end",
        strokeWidth: 2,
      },
      {
        id: `edge-${uid()}`,
        fromNodeId: calcId,
        toNodeId: listId,
        fromSide: "right",
        toSide: "left",
        label: "triggers QA",
        color: "#38bdf8",
        dashed: false,
        animated: true,
        animationStyle: "spark",
        style: "curved",
        arrowHead: "end",
        strokeWidth: 2,
      },
    ];
    return { nodes, edges };
  }

  if (templateId === "sprint-hub") {
    const frameId = `tpl-frame-${uid()}`;
    const listId = `tpl-list-${uid()}`;
    const kanbanId = `tpl-kanban-${uid()}`;
    const docId = `tpl-doc-${uid()}`;

    const nodes: CanvasNode[] = [
      {
        id: frameId,
        type: "frame",
        x: ox - 40,
        y: oy - 40,
        width: 1200,
        height: 540,
        zIndex: 0,
        title: `Sprint Hub #${nextFrameOrder + 1}`,
        color: "#1e293b",
        tags: ["template", "sprint"],
        order: nextFrameOrder,
        aspectRatio: "16:9",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: listId,
        type: "checklist",
        x: ox,
        y: oy + 20,
        width: 310,
        height: 360,
        zIndex: baseZ + 1,
        title: "Launch Checklist",
        color: "#111827",
        tags: ["tasks", "launch"],
        items: [
          { id: uid(), text: "Finalize UI polish & shortcuts", done: true, priority: "high" },
          {
            id: uid(),
            text: "Deploy sync-server to Render (free)",
            done: false,
            priority: "high",
            notes: "Follow HOSTING_FREE.md for zero-cost Render WebSocket setup.",
          },
          { id: uid(), text: "Deploy web app to Vercel", done: false, priority: "med" },
          { id: uid(), text: "Share room link with friends", done: false, priority: "low" },
        ],
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: kanbanId,
        type: "kanban",
        x: ox + 400,
        y: oy + 20,
        width: 480,
        height: 360,
        zIndex: baseZ + 2,
        title: "Sprint Board",
        color: "#111827",
        tags: ["kanban", "sprint"],
        columns: [
          {
            id: `col-${uid()}`,
            title: "To Do",
            cards: [{ id: uid(), title: "Invite team to live room", priority: "high" }],
          },
          {
            id: `col-${uid()}`,
            title: "In Progress",
            cards: [{ id: uid(), title: "Wire up cross-list tasks", priority: "med" }],
          },
          {
            id: `col-${uid()}`,
            title: "Done",
            cards: [{ id: uid(), title: "60 FPS spatial canvas", done: true, priority: "low" }],
          },
        ],
        createdAt: now + 2,
        updatedAt: now + 2,
      },
      {
        id: docId,
        type: "markdown",
        x: ox + 960,
        y: oy + 20,
        width: 240,
        height: 360,
        zIndex: baseZ + 3,
        title: "Sprint Goals",
        color: "#111827",
        tags: ["goals", "notes"],
        markdown:
          "## Objectives\n\n- [ ] Ship multiplayer board\n- [ ] Keep 60 FPS frame budget\n- [x] Zero-conflict offline sync\n\n> Press **T** to open Task Mode.",
        createdAt: now + 3,
        updatedAt: now + 3,
      },
    ];

    const edges: CanvasEdge[] = [
      {
        id: `edge-${uid()}`,
        fromNodeId: listId,
        toNodeId: kanbanId,
        fromSide: "right",
        toSide: "left",
        label: "feeds into",
        color: "#38bdf8",
        dashed: false,
        animated: true,
        animationStyle: "flow",
        style: "orthogonal",
        arrowHead: "end",
        strokeWidth: 2,
      },
      {
        id: `edge-${uid()}`,
        fromNodeId: kanbanId,
        toNodeId: docId,
        fromSide: "right",
        toSide: "left",
        label: "tracks",
        color: "#34d399",
        dashed: true,
        animated: true,
        animationStyle: "pulse",
        style: "curved",
        arrowHead: "both",
        strokeWidth: 2,
      },
    ];
    return { nodes, edges };
  }

  if (templateId === "brainstorm-flow") {
    const centerId = `tpl-core-${uid()}`;
    const b1 = `tpl-b1-${uid()}`;
    const b2 = `tpl-b2-${uid()}`;
    const b3 = `tpl-b3-${uid()}`;
    const b4 = `tpl-b4-${uid()}`;

    const nodes: CanvasNode[] = [
      {
        id: centerId,
        type: "sticky",
        x: ox + 340,
        y: oy + 140,
        width: 260,
        height: 170,
        zIndex: baseZ + 1,
        title: "Core Idea",
        color: "#fde047",
        tags: ["brainstorm", "core"],
        text: "What problem are we solving and why will people love it?",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: b1,
        type: "sticky",
        x: ox,
        y: oy,
        width: 220,
        height: 150,
        zIndex: baseZ + 2,
        title: "User Pain",
        color: "#fb7185",
        tags: ["brainstorm"],
        text: "List the top 3 frustrations with current tools.",
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: b2,
        type: "sticky",
        x: ox + 700,
        y: oy,
        width: 220,
        height: 150,
        zIndex: baseZ + 3,
        title: "Magic Feature",
        color: "#38bdf8",
        tags: ["brainstorm"],
        text: "What makes this 10x faster or simpler?",
        createdAt: now + 2,
        updatedAt: now + 2,
      },
      {
        id: b3,
        type: "sticky",
        x: ox,
        y: oy + 290,
        width: 220,
        height: 150,
        zIndex: baseZ + 4,
        title: "Risks & Limits",
        color: "#a78bfa",
        tags: ["brainstorm"],
        text: "What could go wrong? How do we de-risk early?",
        createdAt: now + 3,
        updatedAt: now + 3,
      },
      {
        id: b4,
        type: "sticky",
        x: ox + 700,
        y: oy + 290,
        width: 220,
        height: 150,
        zIndex: baseZ + 5,
        title: "Next Experiment",
        color: "#34d399",
        tags: ["brainstorm"],
        text: "Smallest test we can ship this weekend.",
        createdAt: now + 4,
        updatedAt: now + 4,
      },
    ];

    const edges: CanvasEdge[] = [
      { id: `edge-${uid()}`, fromNodeId: b1, toNodeId: centerId, fromSide: "right", toSide: "left", label: "inspires", color: "#fb7185", dashed: false, animated: true, animationStyle: "flow", style: "curved", arrowHead: "end", strokeWidth: 2 },
      { id: `edge-${uid()}`, fromNodeId: centerId, toNodeId: b2, fromSide: "right", toSide: "left", label: "enables", color: "#38bdf8", dashed: false, animated: true, animationStyle: "pulse", style: "curved", arrowHead: "end", strokeWidth: 2 },
      { id: `edge-${uid()}`, fromNodeId: b3, toNodeId: centerId, fromSide: "right", toSide: "left", label: "constrains", color: "#a78bfa", dashed: true, animated: true, animationStyle: "flow", style: "curved", arrowHead: "end", strokeWidth: 2 },
      { id: `edge-${uid()}`, fromNodeId: centerId, toNodeId: b4, fromSide: "right", toSide: "left", label: "validates", color: "#34d399", dashed: false, animated: true, animationStyle: "pulse", style: "curved", arrowHead: "end", strokeWidth: 2 },
    ];
    return { nodes, edges };
  }

  if (templateId === "study-map") {
    const pdfId = `tpl-pdf-${uid()}`;
    const notesId = `tpl-notes-${uid()}`;
    const listId = `tpl-study-list-${uid()}`;

    const nodes: CanvasNode[] = [
      {
        id: pdfId,
        type: "pdf",
        x: ox,
        y: oy,
        width: 340,
        height: 420,
        zIndex: baseZ + 1,
        title: "Source Paper / PDF",
        color: "#111827",
        tags: ["study", "pdf"],
        blobHash: "",
        fileName: "Drop a PDF here",
        pageCount: 1,
        currentPage: 1,
        extractedText: "",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: notesId,
        type: "markdown",
        x: ox + 430,
        y: oy,
        width: 340,
        height: 420,
        zIndex: baseZ + 2,
        title: "Synthesis Notes",
        color: "#111827",
        tags: ["study", "notes"],
        markdown:
          "# Key Takeaways\n\n- Main thesis:\n- Supporting evidence:\n\n## Open Questions\n- [ ] Verify formulas\n- [ ] Summarize for presentation",
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: listId,
        type: "checklist",
        x: ox + 860,
        y: oy,
        width: 290,
        height: 420,
        zIndex: baseZ + 3,
        title: "Study Cross-List",
        color: "#111827",
        tags: ["study", "tasks"],
        items: [
          { id: uid(), text: "Skim abstract & conclusions", done: false, priority: "high" },
          { id: uid(), text: "Extract key diagrams", done: false, priority: "med" },
          { id: uid(), text: "Write 3 flashcard questions", done: false, priority: "low" },
        ],
        createdAt: now + 2,
        updatedAt: now + 2,
      },
    ];

    const edges: CanvasEdge[] = [
      { id: `edge-${uid()}`, fromNodeId: pdfId, toNodeId: notesId, fromSide: "right", toSide: "left", label: "summarize", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      { id: `edge-${uid()}`, fromNodeId: notesId, toNodeId: listId, fromSide: "right", toSide: "left", label: "action items", color: "#fbbf24", dashed: false, animated: true, animationStyle: "pulse", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
    ];
    return { nodes, edges };
  }

  // weekly-planner
  const frameId = `tpl-wk-frame-${uid()}`;
  const mustId = `tpl-wk-must-${uid()}`;
  const weekId = `tpl-wk-week-${uid()}`;
  const laterId = `tpl-wk-later-${uid()}`;

  const nodes: CanvasNode[] = [
    {
      id: frameId,
      type: "frame",
      x: ox - 36,
      y: oy - 36,
      width: 1060,
      height: 460,
      zIndex: 0,
      title: `Weekly Planner #${nextFrameOrder + 1}`,
      color: "#1e293b",
      tags: ["planner", "weekly"],
      order: nextFrameOrder,
      aspectRatio: "16:9",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: mustId,
      type: "checklist",
      x: ox,
      y: oy + 12,
      width: 310,
      height: 360,
      zIndex: baseZ + 1,
      title: "Must Do Today",
      color: "#111827",
      tags: ["today", "priority"],
      items: [
        { id: uid(), text: "Top priority deep-work block", done: false, priority: "high" },
        { id: uid(), text: "Review PRs / messages", done: false, priority: "med" },
      ],
      createdAt: now + 1,
      updatedAt: now + 1,
    },
    {
      id: weekId,
      type: "checklist",
      x: ox + 340,
      y: oy + 12,
      width: 310,
      height: 360,
      zIndex: baseZ + 2,
      title: "This Week",
      color: "#111827",
      tags: ["week"],
      items: [
        { id: uid(), text: "Ship milestone demo", done: false, priority: "high" },
        { id: uid(), text: "Sync with friends on board", done: false, priority: "med" },
      ],
      createdAt: now + 2,
      updatedAt: now + 2,
    },
    {
      id: laterId,
      type: "checklist",
      x: ox + 680,
      y: oy + 12,
      width: 310,
      height: 360,
      zIndex: baseZ + 3,
      title: "Someday / Ideas",
      color: "#111827",
      tags: ["backlog"],
      items: [
        { id: uid(), text: "Explore custom mini-apps", done: false, priority: "low" },
      ],
      createdAt: now + 3,
      updatedAt: now + 3,
    },
  ];
  return { nodes, edges: [] };
}
