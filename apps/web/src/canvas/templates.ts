import type {
  BoardVariable,
  CallCueRule,
  CanvasEdge,
  CanvasNode,
  CompanySegment,
} from "@velocanvas/sync";
import type { ToolMode } from "../components/Toolbar";
import type { WorkspaceMode } from "../stores/useModeStore";

export type TemplateId =
  | "connected-live-workflow"
  | "sales-discovery"
  | "sales-objection-calc"
  | "sales-map"
  | "eng-arch-dag"
  | "eng-rfc"
  | "eng-war-room"
  | "sprint-hub"
  | "ops-roadmap"
  | "ops-review"
  | "weekly-planner"
  | "agency-workshop"
  | "agency-feedback"
  | "brainstorm-flow"
  | "reg-airgap"
  | "reg-compliance"
  | "study-map";

export interface BoardTemplate {
  id: TemplateId;
  name: string;
  description: string;
  segment: CompanySegment;
}

export interface StarterCuePackItem
  extends Omit<CallCueRule, "id" | "createdBy" | "updatedAt"> {
  idHint?: string;
}

export interface CompanyProfile {
  id: CompanySegment;
  label: string;
  shortLabel: string;
  tagline: string;
  recommendedMode: WorkspaceMode;
  primaryTools: ToolMode[];
  templateIds: TemplateId[];
  starterCuePack: StarterCuePackItem[];
  policyNotice?: string;
}

export const BOARD_TEMPLATES: BoardTemplate[] = [
  // Flagship Reactive Suite Workflow
  {
    id: "connected-live-workflow",
    name: "Connected Live Workflow",
    description:
      "Pre-wired Slider ↔ ROI Calculator → KPI Chart, plus Checklist ↔ Gantt Timeline & Decision Gate",
    segment: "product_ops",
  },
  // Sales & Client Calls
  {
    id: "sales-discovery",
    name: "Discovery Battlecards",
    description: "Qualification checklist, pain-point notes, and live objection cue targets",
    segment: "sales",
  },
  {
    id: "sales-objection-calc",
    name: "Objection Deck & ROI Calc",
    description: "Pricing battlecards wired to a live Rust-evaluated ROI calculator",
    segment: "sales",
  },
  {
    id: "sales-map",
    name: "Mutual Action Plan",
    description: "Shared stakeholder milestones, timeline Kanban, and sign-off checklist",
    segment: "sales",
  },
  // Engineering & Architecture
  {
    id: "eng-arch-dag",
    name: "System Architecture DAG",
    description: "Service topology cards with orthogonal arrows and code reference cells",
    segment: "engineering",
  },
  {
    id: "eng-rfc",
    name: "RFC Review Board",
    description: "Proposal doc, trade-off matrix, risks, and decision checklist",
    segment: "engineering",
  },
  {
    id: "eng-war-room",
    name: "Incident War Room",
    description: "Timeline sticky wall, mitigation checklist, and live status Kanban",
    segment: "engineering",
  },
  {
    id: "sprint-hub",
    name: "Project Sprint Hub",
    description: "Frame + Cross-List + Kanban + Goals with animated flow arrows",
    segment: "engineering",
  },
  // Product & Ops
  {
    id: "ops-roadmap",
    name: "Quarterly Roadmap",
    description: "Now / Next / Later Kanban paired with OKR counters and milestone frame",
    segment: "product_ops",
  },
  {
    id: "ops-review",
    name: "Time-Boxed Ops Review",
    description: "Structured agenda frames, KPI calculators, and action-item checklists",
    segment: "product_ops",
  },
  {
    id: "weekly-planner",
    name: "Weekly Planner",
    description: "3 Cross-Lists (Must Do, This Week, Backlog) inside a clean frame",
    segment: "product_ops",
  },
  // Agencies & Consulting
  {
    id: "agency-workshop",
    name: "Client Workshop Frames",
    description: "Multi-frame client facilitation deck with brainstorming stickies and vote list",
    segment: "agencies",
  },
  {
    id: "agency-feedback",
    name: "Branded Feedback Board",
    description: "Deliverable review board with threaded approvals and revision Kanban",
    segment: "agencies",
  },
  {
    id: "brainstorm-flow",
    name: "Brainstorm & Flow",
    description: "Central thesis sticky branching into 4 color-coded idea cards",
    segment: "agencies",
  },
  // Regulated / Self-Hosted Enterprise
  {
    id: "reg-airgap",
    name: "Air-Gapped Deployment Checklist",
    description: "Self-hosted verification runbook for isolated Docker/Kubernetes environments",
    segment: "regulated_enterprise",
  },
  {
    id: "reg-compliance",
    name: "Compliance & Audit Review",
    description: "Control checklist, evidence PDF slot, and remediation tracking board",
    segment: "regulated_enterprise",
  },
  {
    id: "study-map",
    name: "Research & Policy Map",
    description: "PDF reader + Markdown synthesis notes + Cross-List review checklist",
    segment: "regulated_enterprise",
  },
];

export const COMPANY_PROFILES: CompanyProfile[] = [
  {
    id: "sales",
    label: "Sales & Client Calls",
    shortLabel: "Sales",
    tagline:
      "Run live discovery calls with deterministic keyword cue cards, private battlecards, and instant ROI calculators.",
    recommendedMode: "meeting",
    primaryTools: ["select", "sticky", "checklist", "miniapp", "frame", "arrow"],
    templateIds: ["sales-discovery", "sales-objection-calc", "sales-map"],
    starterCuePack: [
      {
        label: "Pricing & Discounting",
        targetNodeId: "node-calc-starter",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["pricing", "how much", "budget"],
        synonyms: ["cost", "discount", "annual plan"],
        triggerAtSec: null,
        priority: 80,
        cooldownMs: 8000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Security & Compliance",
        targetNodeId: "node-overview",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["soc 2", "security", "compliance"],
        synonyms: ["gdpr", "pen test", "sso"],
        triggerAtSec: null,
        priority: 90,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Next Steps Check-In",
        targetNodeId: "node-checklist-starter",
        visibility: "private",
        triggerType: "time",
        action: "queue_up_next",
        phrases: [],
        synonyms: [],
        triggerAtSec: 1200,
        priority: 60,
        cooldownMs: 30000,
        autoSwitch: false,
        enabled: true,
      },
    ],
  },
  {
    id: "engineering",
    label: "Software & Architecture",
    shortLabel: "Engineering",
    tagline:
      "Design distributed systems with Rust DAG auto-layout, RFC review boards, syntax-safe code snippets, and incident war rooms.",
    recommendedMode: "corporate",
    primaryTools: ["select", "code", "markdown", "arrow", "kanban", "frame"],
    templateIds: ["eng-arch-dag", "eng-rfc", "eng-war-room", "sprint-hub"],
    starterCuePack: [
      {
        label: "SLA & Latency Targets",
        targetNodeId: "cue-target-latency",
        visibility: "private",
        triggerType: "keyword",
        action: "highlight_node",
        phrases: ["latency", "p99", "sla"],
        synonyms: ["throughput", "bottleneck"],
        triggerAtSec: null,
        priority: 75,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Rollback Plan",
        targetNodeId: "cue-target-rollback",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["rollback", "migration", "downtime"],
        synonyms: ["revert", "blast radius"],
        triggerAtSec: null,
        priority: 85,
        cooldownMs: 12000,
        autoSwitch: true,
        enabled: true,
      },
    ],
  },
  {
    id: "product_ops",
    label: "Product & Ops",
    shortLabel: "Product/Ops",
    tagline:
      "Align cross-functional roadmaps, live KPI data-flow counters, and time-boxed operational reviews in one fast canvas.",
    recommendedMode: "corporate",
    primaryTools: ["select", "kanban", "checklist", "markdown", "miniapp", "frame"],
    templateIds: ["connected-live-workflow", "ops-roadmap", "ops-review", "weekly-planner"],
    starterCuePack: [
      {
        label: "KPI & Metrics Checkpoint",
        targetNodeId: "cue-target-kpi",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["kpi", "okr", "metrics"],
        synonyms: ["retention", "conversion", "churn"],
        triggerAtSec: null,
        priority: 70,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Time Check (15m)",
        targetNodeId: "cue-target-wrap",
        visibility: "private",
        triggerType: "time",
        action: "queue_up_next",
        phrases: [],
        synonyms: [],
        triggerAtSec: 900,
        priority: 50,
        cooldownMs: 30000,
        autoSwitch: false,
        enabled: true,
      },
    ],
  },
  {
    id: "agencies",
    label: "Agencies & Consulting",
    shortLabel: "Agencies",
    tagline:
      "Facilitate high-energy client workshops with presentation frames, feedback threads, and crisp SVG/PDF/PNG exports.",
    recommendedMode: "meeting",
    primaryTools: ["select", "frame", "sticky", "ink", "kanban", "arrow"],
    templateIds: ["agency-workshop", "agency-feedback", "brainstorm-flow"],
    starterCuePack: [
      {
        label: "Scope & Deliverables",
        targetNodeId: "cue-target-scope",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["scope", "deliverable", "timeline"],
        synonyms: ["milestone", "change request"],
        triggerAtSec: null,
        priority: 75,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Brand Feedback Wrap",
        targetNodeId: "cue-target-feedback",
        visibility: "private",
        triggerType: "time",
        action: "queue_up_next",
        phrases: [],
        synonyms: [],
        triggerAtSec: 1500,
        priority: 55,
        cooldownMs: 30000,
        autoSwitch: false,
        enabled: true,
      },
    ],
  },
  {
    id: "regulated_enterprise",
    label: "Regulated & Self-Hosted",
    shortLabel: "Enterprise",
    tagline:
      "Deploy VeloCanvas with zero external CDNs, local-only AI/STT support, self-hosted WASM/PDF assets, and role-gated sync.",
    recommendedMode: "corporate",
    primaryTools: ["select", "pdf", "checklist", "markdown", "kanban", "frame"],
    templateIds: ["reg-airgap", "reg-compliance", "study-map"],
    starterCuePack: [
      {
        label: "Data Residency & Hosting",
        targetNodeId: "cue-target-residency",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["data residency", "self-hosted", "air-gapped"],
        synonyms: ["on-premise", "eu region", "sovereignty"],
        triggerAtSec: null,
        priority: 90,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
      {
        label: "Audit Logs & RBAC",
        targetNodeId: "cue-target-rbac",
        visibility: "private",
        triggerType: "keyword",
        action: "switch_card",
        phrases: ["audit log", "rbac", "saml"],
        synonyms: ["scim", "sso", "permissions"],
        triggerAtSec: null,
        priority: 85,
        cooldownMs: 10000,
        autoSwitch: true,
        enabled: true,
      },
    ],
    policyNotice:
      "Local-only AI/STT ready · Self-hosted assets · TLS & RBAC (client-side E2EE deferred to future milestone)",
  },
];

export function getCompanyProfile(segment: CompanySegment): CompanyProfile {
  return COMPANY_PROFILES.find((p) => p.id === segment) ?? COMPANY_PROFILES[0]!;
}

export function isValidTemplateId(value: string | null | undefined): value is TemplateId {
  return BOARD_TEMPLATES.some((t) => t.id === value);
}

function makeUid(): string {
  return typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
}

export function buildTemplatePayload(
  templateId: TemplateId,
  originX: number,
  originY: number,
  baseZ: number,
  nextFrameOrder: number
): { nodes: CanvasNode[]; edges: CanvasEdge[]; variables?: BoardVariable[] } {
  const now = Date.now();
  const uid = makeUid;
  const ox = Math.round(originX);
  const oy = Math.round(originY);

  switch (templateId) {
    case "connected-live-workflow": {
      const f = `tpl-clw-frame-${uid()}`;
      const sliderId = `tpl-clw-slider-${uid()}`;
      const calcId = `tpl-clw-calc-${uid()}`;
      const chartId = `tpl-clw-chart-${uid()}`;
      const chkId = `tpl-clw-chk-${uid()}`;
      const ganttId = `tpl-clw-gantt-${uid()}`;
      const decisionId = `tpl-clw-dec-${uid()}`;

      const t1 = `clw-t-${uid()}`;
      const t2 = `clw-t-${uid()}`;
      const t3 = `clw-t-${uid()}`;
      const g1 = `clw-g-${uid()}`;
      const g2 = `clw-g-${uid()}`;
      const g3 = `clw-g-${uid()}`;
      const pSeats = `param-${uid()}`;
      const pRate = `param-${uid()}`;
      const pDisc = `param-${uid()}`;
      const bSliderCalc = `bnd-${uid()}`;
      const bSliderRate = `bnd-${uid()}`;
      const bSliderDisc = `bnd-${uid()}`;
      const bCalcChart = `bnd-${uid()}`;
      const bChkGantt = `bnd-${uid()}`;
      const bGanttDec = `bnd-${uid()}`;
      const today = new Date().toISOString().slice(0, 10);
      const plusDays = (d: number) => new Date(now + d * 86_400_000).toISOString().slice(0, 10);

      const nodes: CanvasNode[] = [
        {
          id: f,
          type: "frame",
          x: ox - 40,
          y: oy - 48,
          width: 1240,
          height: 760,
          zIndex: 0,
          title: `Connected Live Workflow #${nextFrameOrder + 1}`,
          color: "#1e293b",
          tags: ["workflow", "live", "flagship"],
          order: nextFrameOrder,
          aspectRatio: "16:9",
          createdAt: now,
          updatedAt: now,
        },
        {
          id: sliderId,
          type: "miniapp",
          x: ox,
          y: oy + 12,
          width: 320,
          height: 330,
          zIndex: baseZ + 1,
          title: "Parameter Slider",
          color: "#111827",
          tags: ["slider", "variables", "live"],
          appKind: "slider",
          state: {
            params: [
              { id: pSeats, name: "seats", label: "Seats", value: 50, min: 1, max: 500, step: 1, unit: "seats", kind: "slider" },
              { id: pRate, name: "hourly_rate", label: "Hourly Rate", value: 120, min: 10, max: 500, step: 5, unit: "€/h", kind: "slider" },
              { id: pDisc, name: "discount", label: "Discount", value: 0.15, min: 0, max: 0.6, step: 0.01, unit: "ratio", kind: "slider" },
            ],
          },
          createdAt: now + 1,
          updatedAt: now + 1,
        },
        {
          id: calcId,
          type: "miniapp",
          x: ox + 400,
          y: oy + 12,
          width: 320,
          height: 330,
          zIndex: baseZ + 2,
          title: "ROI Calculator",
          color: "#111827",
          tags: ["calculator", "roi", "formula"],
          appKind: "calculator",
          state: {
            expr: "seats * hourly_rate * (1 - discount)",
            result: "5100",
            history: ["50 * 120 * (1 - 0.15) = 5100"],
          },
          createdAt: now + 2,
          updatedAt: now + 2,
        },
        {
          id: chartId,
          type: "chart",
          x: ox + 800,
          y: oy + 12,
          width: 360,
          height: 330,
          zIndex: baseZ + 3,
          title: "Live KPI Chart",
          color: "#111827",
          tags: ["chart", "kpi", "live"],
          chartKind: "kpi",
          unit: "€",
          targetValue: 10000,
          subtitle: "Auto-synced from ROI & seat parameters",
          series: [
            { id: `pt-${uid()}`, label: "Projected ROI", value: 5100, color: "#34d399", variableName: "roi_total" },
            { id: `pt-${uid()}`, label: "Seats", value: 50, color: "#38bdf8", variableName: "seats" },
            { id: `pt-${uid()}`, label: "Rate (€/h)", value: 120, color: "#a78bfa", variableName: "hourly_rate" },
          ],
          createdAt: now + 3,
          updatedAt: now + 3,
        },
        {
          id: chkId,
          type: "checklist",
          x: ox,
          y: oy + 380,
          width: 320,
          height: 290,
          zIndex: baseZ + 4,
          title: "Rollout Checklist",
          color: "#111827",
          tags: ["checklist", "tasks", "live"],
          items: [
            { id: t1, text: "Finalize pricing model", done: true, priority: "high" },
            { id: t2, text: "Run pilot cohort", done: false, priority: "high" },
            { id: t3, text: "Executive launch sign-off", done: false, priority: "med" },
          ],
          createdAt: now + 4,
          updatedAt: now + 4,
        },
        {
          id: ganttId,
          type: "gantt",
          x: ox + 370,
          y: oy + 380,
          width: 450,
          height: 290,
          zIndex: baseZ + 5,
          title: "Gantt Timeline",
          color: "#111827",
          tags: ["gantt", "timeline", "live"],
          zoomScale: "week",
          showDependencies: true,
          tasks: [
            { id: g1, title: "Finalize pricing model", startDate: today, endDate: plusDays(4), progress: 100, color: "#34d399" },
            { id: g2, title: "Run pilot cohort", startDate: plusDays(3), endDate: plusDays(10), progress: 40, color: "#38bdf8", dependsOn: [g1] },
            { id: g3, title: "Executive launch sign-off", startDate: plusDays(11), endDate: plusDays(11), progress: 0, color: "#fbbf24", milestone: true, dependsOn: [g2] },
          ],
          createdAt: now + 5,
          updatedAt: now + 5,
        },
        {
          id: decisionId,
          type: "decision",
          x: ox + 860,
          y: oy + 380,
          width: 300,
          height: 290,
          zIndex: baseZ + 6,
          title: "Decision Gate",
          color: "#111827",
          tags: ["decision", "approval"],
          status: "review",
          owner: "Product Lead",
          summary: "Approve Q1 rollout once ROI & pilot readiness meet threshold.",
          options: [
            { id: `opt-${uid()}`, title: "Approve Rollout", pros: ["Strong ROI", "Pilot ready"], cons: ["Support ramp"], score: 9 },
            { id: `opt-${uid()}`, title: "Extend Pilot", pros: ["More data"], cons: ["Delayed launch"], score: 6 },
          ],
          createdAt: now + 6,
          updatedAt: now + 6,
        },
      ];

      const edges: CanvasEdge[] = [
        {
          id: `edge-${uid()}`,
          fromNodeId: sliderId,
          toNodeId: calcId,
          fromSide: "right",
          toSide: "left",
          label: "seats, rate, discount",
          color: "#f59e0b",
          dashed: false,
          animated: true,
          animationStyle: "flow",
          style: "curved",
          arrowHead: "both",
          strokeWidth: 2,
          bindings: [
            {
              id: bSliderCalc,
              sourceSelector: { kind: "variable", itemId: pSeats, variableName: "seats", label: "Seats" },
              targetSelector: { kind: "number", variableName: "seats", label: "seats" },
              payloadKind: "variable",
              mode: "two-way",
              variableName: "seats",
              lastSyncedAt: now,
            },
            {
              id: bSliderRate,
              sourceSelector: { kind: "variable", itemId: pRate, variableName: "hourly_rate", label: "Hourly Rate" },
              targetSelector: { kind: "number", variableName: "hourly_rate", label: "hourly_rate" },
              payloadKind: "variable",
              mode: "two-way",
              variableName: "hourly_rate",
              lastSyncedAt: now,
            },
            {
              id: bSliderDisc,
              sourceSelector: { kind: "variable", itemId: pDisc, variableName: "discount", label: "Discount" },
              targetSelector: { kind: "number", variableName: "discount", label: "discount" },
              payloadKind: "variable",
              mode: "two-way",
              variableName: "discount",
              lastSyncedAt: now,
            },
          ],
        },
        {
          id: `edge-${uid()}`,
          fromNodeId: calcId,
          toNodeId: chartId,
          fromSide: "right",
          toSide: "left",
          label: "roi_total",
          color: "#34d399",
          dashed: false,
          animated: true,
          animationStyle: "pulse",
          style: "curved",
          arrowHead: "end",
          strokeWidth: 2,
          bindings: [
            {
              id: bCalcChart,
              sourceSelector: { kind: "number", field: "result", variableName: "roi_total", label: "ROI Total" },
              targetSelector: { kind: "number", variableName: "roi_total", label: "Projected ROI" },
              payloadKind: "number",
              mode: "one-way",
              variableName: "roi_total",
              lastSyncedAt: now,
            },
          ],
        },
        {
          id: `edge-${uid()}`,
          fromNodeId: chkId,
          toNodeId: ganttId,
          fromSide: "right",
          toSide: "left",
          label: "tasks ↔ timeline",
          color: "#38bdf8",
          dashed: false,
          animated: true,
          animationStyle: "flow",
          style: "orthogonal",
          arrowHead: "both",
          strokeWidth: 2,
          bindings: [
            {
              id: bChkGantt,
              sourceSelector: { kind: "task-list", label: "Rollout Checklist" },
              targetSelector: { kind: "task-list", label: "Gantt Timeline" },
              payloadKind: "task-list",
              mode: "two-way",
              lastSyncedAt: now,
            },
          ],
        },
        {
          id: `edge-${uid()}`,
          fromNodeId: ganttId,
          toNodeId: decisionId,
          fromSide: "right",
          toSide: "left",
          label: "readiness",
          color: "#a78bfa",
          dashed: false,
          animated: true,
          animationStyle: "spark",
          style: "orthogonal",
          arrowHead: "end",
          strokeWidth: 2,
          bindings: [
            {
              id: bGanttDec,
              sourceSelector: { kind: "number", field: "progress", variableName: "rollout_readiness", label: "Avg Progress %" },
              targetSelector: { kind: "number", variableName: "rollout_readiness", label: "Readiness %" },
              payloadKind: "number",
              mode: "one-way",
              variableName: "rollout_readiness",
              lastSyncedAt: now,
            },
          ],
        },
      ];

      const variables: BoardVariable[] = [
        {
          name: "seats",
          value: 50,
          unit: "seats",
          sourceNodeId: sliderId,
          sourceSelector: { kind: "variable", itemId: pSeats, variableName: "seats", label: "Seats" },
          updatedAt: now,
        },
        {
          name: "hourly_rate",
          value: 120,
          unit: "€/h",
          sourceNodeId: sliderId,
          sourceSelector: { kind: "variable", itemId: pRate, variableName: "hourly_rate", label: "Hourly Rate" },
          updatedAt: now,
        },
        {
          name: "discount",
          value: 0.15,
          unit: "ratio",
          sourceNodeId: sliderId,
          sourceSelector: { kind: "variable", itemId: pDisc, variableName: "discount", label: "Discount" },
          updatedAt: now,
        },
        {
          name: "roi_total",
          value: 5100,
          unit: "€",
          sourceNodeId: calcId,
          sourceSelector: { kind: "number", field: "result", variableName: "roi_total", label: "ROI Total" },
          updatedAt: now,
        },
        {
          name: "rollout_readiness",
          value: 47,
          unit: "%",
          sourceNodeId: ganttId,
          sourceSelector: { kind: "number", field: "progress", variableName: "rollout_readiness", label: "Avg Progress %" },
          updatedAt: now,
        },
      ];

      return { nodes, edges, variables };
    }

    case "sales-discovery": {
      const f = `tpl-frame-${uid()}`;
      const q = `tpl-qual-${uid()}`;
      const b1 = `tpl-price-${uid()}`;
      const b2 = `tpl-sec-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: f, type: "frame", x: ox - 40, y: oy - 40, width: 1180, height: 520, zIndex: 0,
          title: `Discovery Deck #${nextFrameOrder + 1}`, color: "#1e293b", tags: ["sales", "discovery"],
          order: nextFrameOrder, aspectRatio: "16:9", createdAt: now, updatedAt: now,
        },
        {
          id: q, type: "checklist", x: ox, y: oy + 20, width: 320, height: 380, zIndex: baseZ + 1,
          title: "MEDDIC Qualification", color: "#111827", tags: ["sales", "checklist"],
          items: [
            { id: uid(), text: "Identify economic buyer", done: false, priority: "high" },
            { id: uid(), text: "Quantify current workflow cost", done: false, priority: "high" },
            { id: uid(), text: "Confirm security & procurement path", done: false, priority: "med" },
            { id: uid(), text: "Lock target go-live date", done: false, priority: "med" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: b1, type: "markdown", x: ox + 400, y: oy + 20, width: 330, height: 380, zIndex: baseZ + 2,
          title: "Pricing & Value Card", color: "#111827", tags: ["sales", "pricing"],
          markdown: "## Value Summary\n\n- Replaces 3 fragmented tools\n- Runs at 60 FPS on 4 GB Chromebooks\n- **Team Plan:** annual & volume tiers\n\n> Trigger phrase: *\"pricing\"*, *\"budget\"*",
          createdAt: now + 2, updatedAt: now + 2,
        },
        {
          id: b2, type: "markdown", x: ox + 800, y: oy + 20, width: 300, height: 380, zIndex: baseZ + 3,
          title: "Security Overview", color: "#111827", tags: ["sales", "security"],
          markdown: "## Security Posture\n\n- Zero external runtime CDNs\n- Role-gated WebSocket tickets\n- Sandboxed code snippets\n- Self-hosted Docker deployment",
          createdAt: now + 3, updatedAt: now + 3,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: q, toNodeId: b1, fromSide: "right", toSide: "left", label: "ROI", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: b1, toNodeId: b2, fromSide: "right", toSide: "left", label: "review", color: "#a78bfa", dashed: false, animated: true, animationStyle: "pulse", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "sales-objection-calc": {
      const calcId = `tpl-calc-${uid()}`;
      const countId = `tpl-cnt-${uid()}`;
      const objId = `tpl-obj-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: countId, type: "miniapp", x: ox, y: oy, width: 290, height: 320, zIndex: baseZ + 1,
          title: "Seat Count", color: "#111827", tags: ["sales", "seats"], appKind: "counter",
          state: { count: 25, target: 100 }, createdAt: now, updatedAt: now,
        },
        {
          id: calcId, type: "miniapp", x: ox + 370, y: oy, width: 310, height: 320, zIndex: baseZ + 2,
          title: "Annual Savings Calc", color: "#111827", tags: ["sales", "roi"], appKind: "calculator",
          state: { expr: "input * 180", result: "4500", history: ["25 * 180 = 4500"] },
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: objId, type: "sticky", x: ox + 760, y: oy, width: 280, height: 220, zIndex: baseZ + 3,
          title: "Objection Response", color: "#fde047", tags: ["sales", "objection"],
          text: "\"Already have a whiteboard?\" VeloCanvas pairs a local-first Rust/WASM canvas with live call cue cards and self-hosted security.",
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: countId, toNodeId: calcId, fromSide: "right", toSide: "left", label: "seats → ROI", color: "#34d399", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: calcId, toNodeId: objId, fromSide: "right", toSide: "left", label: "backs up", color: "#fbbf24", dashed: true, animated: false, animationStyle: "none", style: "curved", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "sales-map": {
      const kId = `tpl-map-${uid()}`;
      const cId = `tpl-sign-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: kId, type: "kanban", x: ox, y: oy, width: 540, height: 340, zIndex: baseZ + 1,
          title: "Mutual Action Plan", color: "#111827", tags: ["sales", "map"],
          columns: [
            { id: `col-${uid()}`, title: "Discovery", cards: [{ id: uid(), title: "Technical architecture call", priority: "high" }] },
            { id: `col-${uid()}`, title: "Validation", cards: [{ id: uid(), title: "Security & RBAC checklist", priority: "high" }] },
            { id: `col-${uid()}`, title: "Closed Won", cards: [{ id: uid(), title: "Production rollout kickoff", priority: "med" }] },
          ],
          createdAt: now, updatedAt: now,
        },
        {
          id: cId, type: "checklist", x: ox + 620, y: oy, width: 320, height: 340, zIndex: baseZ + 2,
          title: "Sign-Off Checklist", color: "#111827", tags: ["sales", "procurement"],
          items: [
            { id: uid(), text: "Confirm deployment mode (Cloud / Self-Hosted)", done: false, priority: "high" },
            { id: uid(), text: "Approve commercial order form", done: false, priority: "med" },
            { id: uid(), text: "Schedule admin onboarding session", done: false, priority: "low" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: kId, toNodeId: cId, fromSide: "right", toSide: "left", label: "unlocks", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "eng-arch-dag": {
      const web = `tpl-web-${uid()}`;
      const api = `tpl-sync-${uid()}`;
      const db = `tpl-db-${uid()}`;
      const code = `tpl-code-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: web, type: "markdown", x: ox, y: oy + 60, width: 270, height: 210, zIndex: baseZ + 1,
          title: "Web Client (Rust/WASM)", color: "#111827", tags: ["eng", "frontend"],
          markdown: "- React 19 + Next.js\n- Imperative Canvas2D controller\n- Dedicated WASM worker",
          createdAt: now, updatedAt: now,
        },
        {
          id: api, type: "markdown", x: ox + 360, y: oy, width: 270, height: 190, zIndex: baseZ + 2,
          title: "Sync Server (Yjs WS)", color: "#111827", tags: ["eng", "backend"],
          markdown: "- Signed ticket auth\n- Origin allowlist\n- 25s heartbeat & idle eviction",
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: db, type: "markdown", x: ox + 360, y: oy + 240, width: 270, height: 170, zIndex: baseZ + 3,
          title: "PostgreSQL & Blob Store", color: "#111827", tags: ["eng", "storage"],
          markdown: "- Streaming SHA-256 blobs\n- Magic-byte allowlist\n- Binary Yjs checkpoints",
          createdAt: now + 2, updatedAt: now + 2,
        },
        {
          id: code, type: "code", x: ox + 720, y: oy + 60, width: 340, height: 260, zIndex: baseZ + 4,
          title: "Ticket Verification Contract", color: "#0d1117", tags: ["eng", "code"],
          language: "typescript",
          code: "export interface WsTicketPayload {\n  jti: string;\n  sub: string;\n  roomId: string;\n  role: 'owner' | 'admin' | 'editor' | 'viewer';\n}",
          lastOutput: "",
          createdAt: now + 3, updatedAt: now + 3,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: web, toNodeId: api, fromSide: "right", toSide: "left", label: "WS binary", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "both", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: web, toNodeId: db, fromSide: "right", toSide: "left", label: "HTTPS blobs", color: "#34d399", dashed: false, animated: true, animationStyle: "pulse", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: api, toNodeId: code, fromSide: "right", toSide: "left", label: "verifies", color: "#a78bfa", dashed: true, animated: false, animationStyle: "none", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "eng-rfc": {
      const doc = `tpl-rfc-${uid()}`;
      const risks = `tpl-risks-${uid()}`;
      const dec = `tpl-dec-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: doc, type: "markdown", x: ox, y: oy, width: 360, height: 360, zIndex: baseZ + 1,
          title: "RFC-001: Architecture Proposal", color: "#111827", tags: ["eng", "rfc"],
          markdown: "## Context\nDescribe the constraint and user need.\n\n## Proposal\nOutline the minimal viable design.\n\n## Rollout\n- [ ] Canary behind flag\n- [ ] Monitor p99 latency",
          createdAt: now, updatedAt: now,
        },
        {
          id: risks, type: "sticky", x: ox + 430, y: oy, width: 260, height: 210, zIndex: baseZ + 2,
          title: "Risks & Trade-offs", color: "#fb7185", tags: ["eng", "risk"],
          text: "Document failure modes, memory caps, migration rollback steps, and operational ownership.",
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: dec, type: "checklist", x: ox + 750, y: oy, width: 290, height: 260, zIndex: baseZ + 3,
          title: "Approvals & Sign-Off", color: "#111827", tags: ["eng", "checklist"],
          items: [
            { id: uid(), text: "Security review completed", done: false, priority: "high" },
            { id: uid(), text: "Database migration plan approved", done: false, priority: "med" },
            { id: uid(), text: "On-call runbook linked", done: false, priority: "low" },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: doc, toNodeId: risks, fromSide: "right", toSide: "left", label: "trade-offs", color: "#fb7185", dashed: false, animated: false, animationStyle: "none", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: risks, toNodeId: dec, fromSide: "right", toSide: "left", label: "gates", color: "#34d399", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "eng-war-room": {
      const k = `tpl-inc-${uid()}`;
      const c = `tpl-mit-${uid()}`;
      const t = `tpl-tl-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: t, type: "sticky", x: ox, y: oy, width: 260, height: 230, zIndex: baseZ + 1,
          title: "Incident Timeline", color: "#fbbf24", tags: ["eng", "incident"],
          text: "UTC 14:00 Alert fired\nUTC 14:04 Triage started\nUTC 14:12 Mitigation deployed",
          createdAt: now, updatedAt: now,
        },
        {
          id: c, type: "checklist", x: ox + 320, y: oy, width: 300, height: 290, zIndex: baseZ + 2,
          title: "Mitigation Steps", color: "#111827", tags: ["eng", "incident"],
          items: [
            { id: uid(), text: "Freeze non-essential deploys", done: false, priority: "high" },
            { id: uid(), text: "Rollback latest release tag", done: false, priority: "high" },
            { id: uid(), text: "Post customer status update", done: false, priority: "med" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: k, type: "kanban", x: ox + 680, y: oy, width: 460, height: 290, zIndex: baseZ + 3,
          title: "Action Owners", color: "#111827", tags: ["eng", "incident"],
          columns: [
            { id: `col-${uid()}`, title: "Investigating", cards: [{ id: uid(), title: "Check WS replay cache", priority: "high" }] },
            { id: `col-${uid()}`, title: "Resolved", cards: [] },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: t, toNodeId: c, fromSide: "right", toSide: "left", label: "drives", color: "#fb7185", dashed: false, animated: true, animationStyle: "pulse", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: c, toNodeId: k, fromSide: "right", toSide: "left", label: "assigns", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "sprint-hub": {
      const frameId = `tpl-frame-${uid()}`;
      const listId = `tpl-list-${uid()}`;
      const kanbanId = `tpl-kanban-${uid()}`;
      const docId = `tpl-doc-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: frameId, type: "frame", x: ox - 40, y: oy - 40, width: 1200, height: 540, zIndex: 0,
          title: `Sprint Hub #${nextFrameOrder + 1}`, color: "#1e293b", tags: ["template", "sprint"],
          order: nextFrameOrder, aspectRatio: "16:9", createdAt: now, updatedAt: now,
        },
        {
          id: listId, type: "checklist", x: ox, y: oy + 20, width: 310, height: 360, zIndex: baseZ + 1,
          title: "Launch Checklist", color: "#111827", tags: ["tasks", "launch"],
          items: [
            { id: uid(), text: "Finalize UI polish & shortcuts", done: true, priority: "high" },
            { id: uid(), text: "Verify Rust/WASM release build", done: false, priority: "high" },
            { id: uid(), text: "Deploy self-hosted sync server", done: false, priority: "med" },
            { id: uid(), text: "Share read-only review link", done: false, priority: "low" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: kanbanId, type: "kanban", x: ox + 400, y: oy + 20, width: 480, height: 360, zIndex: baseZ + 2,
          title: "Sprint Board", color: "#111827", tags: ["kanban", "sprint"],
          columns: [
            { id: `col-${uid()}`, title: "To Do", cards: [{ id: uid(), title: "Invite team to live room", priority: "high" }] },
            { id: `col-${uid()}`, title: "In Progress", cards: [{ id: uid(), title: "Review cue deck rules", priority: "med" }] },
            { id: `col-${uid()}`, title: "Done", cards: [{ id: uid(), title: "60 FPS spatial canvas", done: true, priority: "low" }] },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
        {
          id: docId, type: "markdown", x: ox + 960, y: oy + 20, width: 240, height: 360, zIndex: baseZ + 3,
          title: "Sprint Goals", color: "#111827", tags: ["goals", "notes"],
          markdown: "## Objectives\n\n- [ ] Ship multiplayer board\n- [ ] Keep 60 FPS frame budget\n- [x] Zero-conflict offline sync",
          createdAt: now + 3, updatedAt: now + 3,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: listId, toNodeId: kanbanId, fromSide: "right", toSide: "left", label: "feeds into", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: kanbanId, toNodeId: docId, fromSide: "right", toSide: "left", label: "tracks", color: "#34d399", dashed: true, animated: true, animationStyle: "pulse", style: "curved", arrowHead: "both", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "ops-roadmap": {
      const k = `tpl-rm-${uid()}`;
      const cnt = `tpl-kpi-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: k, type: "kanban", x: ox, y: oy, width: 580, height: 360, zIndex: baseZ + 1,
          title: "Quarterly Roadmap", color: "#111827", tags: ["ops", "roadmap"],
          columns: [
            { id: `col-${uid()}`, title: "Now", cards: [{ id: uid(), title: "Self-hosted rollout", priority: "high" }] },
            { id: `col-${uid()}`, title: "Next", cards: [{ id: uid(), title: "SSO & audit exports", priority: "med" }] },
            { id: `col-${uid()}`, title: "Later", cards: [{ id: uid(), title: "Partner integrations", priority: "low" }] },
          ],
          createdAt: now, updatedAt: now,
        },
        {
          id: cnt, type: "miniapp", x: ox + 650, y: oy, width: 280, height: 300, zIndex: baseZ + 2,
          title: "OKR Progress", color: "#111827", tags: ["ops", "okr"], appKind: "counter",
          state: { count: 4, target: 10 }, createdAt: now + 1, updatedAt: now + 1,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: k, toNodeId: cnt, fromSide: "right", toSide: "left", label: "tracks", color: "#a78bfa", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "ops-review": {
      const timer = `tpl-tmr-${uid()}`;
      const notes = `tpl-ops-${uid()}`;
      const list = `tpl-act-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: timer, type: "miniapp", x: ox, y: oy, width: 280, height: 300, zIndex: baseZ + 1,
          title: "Meeting Time-Box", color: "#111827", tags: ["ops", "timer"], appKind: "timer",
          state: { durationSec: 900, sessions: 0 }, createdAt: now, updatedAt: now,
        },
        {
          id: notes, type: "markdown", x: ox + 350, y: oy, width: 340, height: 300, zIndex: baseZ + 2,
          title: "Ops Review Agenda", color: "#111827", tags: ["ops", "agenda"],
          markdown: "1. KPI snapshot (5m)\n2. Blockers & escalations (5m)\n3. Decisions & owners (5m)",
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: list, type: "checklist", x: ox + 760, y: oy, width: 310, height: 300, zIndex: baseZ + 3,
          title: "Follow-Up Actions", color: "#111827", tags: ["ops", "actions"],
          items: [
            { id: uid(), text: "Update weekly scorecard", done: false, priority: "high" },
            { id: uid(), text: "Share summary link with leadership", done: false, priority: "med" },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: notes, toNodeId: list, fromSide: "right", toSide: "left", label: "outputs", color: "#34d399", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "agency-workshop": {
      const f = `tpl-wf-${uid()}`;
      const s1 = `tpl-s1-${uid()}`;
      const s2 = `tpl-s2-${uid()}`;
      const vote = `tpl-vt-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: f, type: "frame", x: ox - 40, y: oy - 40, width: 1080, height: 480, zIndex: 0,
          title: `Client Workshop #${nextFrameOrder + 1}`, color: "#1e293b", tags: ["agency", "workshop"],
          order: nextFrameOrder, aspectRatio: "16:9", createdAt: now, updatedAt: now,
        },
        {
          id: s1, type: "sticky", x: ox, y: oy + 20, width: 250, height: 200, zIndex: baseZ + 1,
          title: "Goals & Vision", color: "#38bdf8", tags: ["agency", "goals"],
          text: "Capture the client's top 3 business outcomes for this quarter.",
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: s2, type: "sticky", x: ox + 320, y: oy + 20, width: 250, height: 200, zIndex: baseZ + 2,
          title: "Constraints", color: "#fbbf24", tags: ["agency", "constraints"],
          text: "Budget bands, launch windows, and brand compliance requirements.",
          createdAt: now + 2, updatedAt: now + 2,
        },
        {
          id: vote, type: "checklist", x: ox + 640, y: oy + 20, width: 320, height: 280, zIndex: baseZ + 3,
          title: "Top Priorities", color: "#111827", tags: ["agency", "votes"],
          items: [
            { id: uid(), text: "Approve creative direction A vs B", done: false, priority: "high" },
            { id: uid(), text: "Confirm stakeholder review dates", done: false, priority: "med" },
          ],
          createdAt: now + 3, updatedAt: now + 3,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: s1, toNodeId: s2, fromSide: "right", toSide: "left", label: "scoped by", color: "#38bdf8", dashed: false, animated: false, animationStyle: "none", style: "curved", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: s2, toNodeId: vote, fromSide: "right", toSide: "left", label: "prioritize", color: "#34d399", dashed: false, animated: true, animationStyle: "flow", style: "curved", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "agency-feedback": {
      const k = `tpl-fb-${uid()}`;
      const m = `tpl-fn-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: k, type: "kanban", x: ox, y: oy, width: 540, height: 340, zIndex: baseZ + 1,
          title: "Deliverable Review", color: "#111827", tags: ["agency", "feedback"],
          columns: [
            { id: `col-${uid()}`, title: "For Review", cards: [{ id: uid(), title: "Landing page hero copy", priority: "high" }] },
            { id: `col-${uid()}`, title: "Revisions", cards: [{ id: uid(), title: "Update footer contrast", priority: "med" }] },
            { id: `col-${uid()}`, title: "Approved", cards: [{ id: uid(), title: "Logo SVG kit", done: true, priority: "low" }] },
          ],
          createdAt: now, updatedAt: now,
        },
        {
          id: m, type: "markdown", x: ox + 620, y: oy, width: 320, height: 340, zIndex: baseZ + 2,
          title: "Review Guidelines", color: "#111827", tags: ["agency", "notes"],
          markdown: "## How to leave feedback\n\n- Open **Comments** to start a threaded reply\n- Mention teammates with `@name`\n- Export final deck to PDF/SVG/PNG",
          createdAt: now + 1, updatedAt: now + 1,
        },
      ];
      return { nodes, edges: [] };
    }

    case "brainstorm-flow": {
      const centerId = `tpl-core-${uid()}`;
      const b1 = `tpl-b1-${uid()}`;
      const b2 = `tpl-b2-${uid()}`;
      const b3 = `tpl-b3-${uid()}`;
      const b4 = `tpl-b4-${uid()}`;
      const nodes: CanvasNode[] = [
        { id: centerId, type: "sticky", x: ox + 340, y: oy + 140, width: 260, height: 170, zIndex: baseZ + 1, title: "Core Idea", color: "#fde047", tags: ["brainstorm", "core"], text: "What problem are we solving and why will customers adopt it?", createdAt: now, updatedAt: now },
        { id: b1, type: "sticky", x: ox, y: oy, width: 220, height: 150, zIndex: baseZ + 2, title: "User Pain", color: "#fb7185", tags: ["brainstorm"], text: "List the top 3 frustrations with current tools.", createdAt: now + 1, updatedAt: now + 1 },
        { id: b2, type: "sticky", x: ox + 700, y: oy, width: 220, height: 150, zIndex: baseZ + 3, title: "Key Differentiator", color: "#38bdf8", tags: ["brainstorm"], text: "What makes this faster or simpler?", createdAt: now + 2, updatedAt: now + 2 },
        { id: b3, type: "sticky", x: ox, y: oy + 290, width: 220, height: 150, zIndex: baseZ + 4, title: "Risks & Limits", color: "#a78bfa", tags: ["brainstorm"], text: "What could go wrong? How do we de-risk early?", createdAt: now + 3, updatedAt: now + 3 },
        { id: b4, type: "sticky", x: ox + 700, y: oy + 290, width: 220, height: 150, zIndex: baseZ + 5, title: "Next Experiment", color: "#34d399", tags: ["brainstorm"], text: "Smallest test we can ship this week.", createdAt: now + 4, updatedAt: now + 4 },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: b1, toNodeId: centerId, fromSide: "right", toSide: "left", label: "inspires", color: "#fb7185", dashed: false, animated: true, animationStyle: "flow", style: "curved", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: centerId, toNodeId: b2, fromSide: "right", toSide: "left", label: "enables", color: "#38bdf8", dashed: false, animated: true, animationStyle: "pulse", style: "curved", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: b3, toNodeId: centerId, fromSide: "right", toSide: "left", label: "constrains", color: "#a78bfa", dashed: true, animated: true, animationStyle: "flow", style: "curved", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: centerId, toNodeId: b4, fromSide: "right", toSide: "left", label: "validates", color: "#34d399", dashed: false, animated: true, animationStyle: "pulse", style: "curved", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "reg-airgap": {
      const list = `tpl-ag-${uid()}`;
      const doc = `tpl-agdoc-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: list, type: "checklist", x: ox, y: oy, width: 380, height: 360, zIndex: baseZ + 1,
          title: "Air-Gapped Deployment Runbook", color: "#111827", tags: ["enterprise", "self-hosted"],
          items: [
            { id: uid(), text: "Mirror Docker images to internal registry", done: false, priority: "high" },
            { id: uid(), text: "Verify bundled /wasm/canvas_core.js & /pdfjs/ worker", done: false, priority: "high" },
            { id: uid(), text: "Configure ALLOWED_ORIGINS & TICKET_SECRET", done: false, priority: "high" },
            { id: uid(), text: "Run PostgreSQL & blob backup script test", done: false, priority: "med" },
          ],
          createdAt: now, updatedAt: now,
        },
        {
          id: doc, type: "markdown", x: ox + 450, y: oy, width: 360, height: 360, zIndex: baseZ + 2,
          title: "Environment Policy", color: "#111827", tags: ["enterprise", "policy"],
          markdown: "## Self-Hosted Guarantees\n\n- Zero external runtime CDN calls\n- Local Ollama AI endpoint ready\n- TLS & signed ticket RBAC\n\n> Client-side cryptographic E2EE is not claimed in this release.",
          createdAt: now + 1, updatedAt: now + 1,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: list, toNodeId: doc, fromSide: "right", toSide: "left", label: "governed by", color: "#38bdf8", dashed: false, animated: false, animationStyle: "none", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "reg-compliance": {
      const pdf = `tpl-cpdf-${uid()}`;
      const list = `tpl-cchk-${uid()}`;
      const k = `tpl-crem-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: pdf, type: "pdf", x: ox, y: oy, width: 330, height: 390, zIndex: baseZ + 1,
          title: "Audit Evidence PDF", color: "#111827", tags: ["compliance", "pdf"],
          blobHash: "", fileName: "Drop policy PDF here", pageCount: 1, currentPage: 1, extractedText: "",
          createdAt: now, updatedAt: now,
        },
        {
          id: list, type: "checklist", x: ox + 400, y: oy, width: 310, height: 390, zIndex: baseZ + 2,
          title: "Control Verification", color: "#111827", tags: ["compliance", "controls"],
          items: [
            { id: uid(), text: "Verify CSP & X-Frame-Options headers", done: false, priority: "high" },
            { id: uid(), text: "Validate magic-byte upload restrictions", done: false, priority: "high" },
            { id: uid(), text: "Export board snapshot for auditor", done: false, priority: "med" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: k, type: "kanban", x: ox + 780, y: oy, width: 420, height: 320, zIndex: baseZ + 3,
          title: "Remediation Tracker", color: "#111827", tags: ["compliance", "kanban"],
          columns: [
            { id: `col-${uid()}`, title: "Open", cards: [{ id: uid(), title: "Rotate ticket secret schedule", priority: "high" }] },
            { id: `col-${uid()}`, title: "Verified", cards: [] },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: pdf, toNodeId: list, fromSide: "right", toSide: "left", label: "evidences", color: "#38bdf8", dashed: false, animated: false, animationStyle: "none", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: list, toNodeId: k, fromSide: "right", toSide: "left", label: "tracks", color: "#fbbf24", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "study-map": {
      const pdfId = `tpl-pdf-${uid()}`;
      const notesId = `tpl-notes-${uid()}`;
      const listId = `tpl-study-list-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: pdfId, type: "pdf", x: ox, y: oy, width: 340, height: 420, zIndex: baseZ + 1,
          title: "Source Paper / PDF", color: "#111827", tags: ["study", "pdf"],
          blobHash: "", fileName: "Drop a PDF here", pageCount: 1, currentPage: 1, extractedText: "",
          createdAt: now, updatedAt: now,
        },
        {
          id: notesId, type: "markdown", x: ox + 430, y: oy, width: 340, height: 420, zIndex: baseZ + 2,
          title: "Synthesis Notes", color: "#111827", tags: ["study", "notes"],
          markdown: "# Key Takeaways\n\n- Main thesis:\n- Supporting evidence:\n\n## Open Questions\n- [ ] Verify assumptions\n- [ ] Summarize for review",
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: listId, type: "checklist", x: ox + 860, y: oy, width: 290, height: 420, zIndex: baseZ + 3,
          title: "Study Cross-List", color: "#111827", tags: ["study", "tasks"],
          items: [
            { id: uid(), text: "Skim abstract & conclusions", done: false, priority: "high" },
            { id: uid(), text: "Extract key diagrams", done: false, priority: "med" },
            { id: uid(), text: "Write 3 review questions", done: false, priority: "low" },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
      ];
      const edges: CanvasEdge[] = [
        { id: `edge-${uid()}`, fromNodeId: pdfId, toNodeId: notesId, fromSide: "right", toSide: "left", label: "summarize", color: "#38bdf8", dashed: false, animated: true, animationStyle: "flow", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
        { id: `edge-${uid()}`, fromNodeId: notesId, toNodeId: listId, fromSide: "right", toSide: "left", label: "action items", color: "#fbbf24", dashed: false, animated: true, animationStyle: "pulse", style: "orthogonal", arrowHead: "end", strokeWidth: 2 },
      ];
      return { nodes, edges };
    }

    case "weekly-planner":
    default: {
      const frameId = `tpl-wk-frame-${uid()}`;
      const mustId = `tpl-wk-must-${uid()}`;
      const weekId = `tpl-wk-week-${uid()}`;
      const laterId = `tpl-wk-later-${uid()}`;
      const nodes: CanvasNode[] = [
        {
          id: frameId, type: "frame", x: ox - 36, y: oy - 36, width: 1060, height: 460, zIndex: 0,
          title: `Weekly Planner #${nextFrameOrder + 1}`, color: "#1e293b", tags: ["planner", "weekly"],
          order: nextFrameOrder, aspectRatio: "16:9", createdAt: now, updatedAt: now,
        },
        {
          id: mustId, type: "checklist", x: ox, y: oy + 12, width: 310, height: 360, zIndex: baseZ + 1,
          title: "Must Do Today", color: "#111827", tags: ["today", "priority"],
          items: [
            { id: uid(), text: "Top priority deep-work block", done: false, priority: "high" },
            { id: uid(), text: "Review PRs / messages", done: false, priority: "med" },
          ],
          createdAt: now + 1, updatedAt: now + 1,
        },
        {
          id: weekId, type: "checklist", x: ox + 340, y: oy + 12, width: 310, height: 360, zIndex: baseZ + 2,
          title: "This Week", color: "#111827", tags: ["week"],
          items: [
            { id: uid(), text: "Ship milestone demo", done: false, priority: "high" },
            { id: uid(), text: "Sync with team on board", done: false, priority: "med" },
          ],
          createdAt: now + 2, updatedAt: now + 2,
        },
        {
          id: laterId, type: "checklist", x: ox + 680, y: oy + 12, width: 310, height: 360, zIndex: baseZ + 3,
          title: "Someday / Ideas", color: "#111827", tags: ["backlog"],
          items: [
            { id: uid(), text: "Explore custom mini-apps", done: false, priority: "low" },
          ],
          createdAt: now + 3, updatedAt: now + 3,
        },
      ];
      return { nodes, edges: [] };
    }
  }
}
