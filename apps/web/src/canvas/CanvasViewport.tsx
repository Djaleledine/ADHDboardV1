"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AnchorSide,
  CallCueRule,
  CanvasEdge,
  CanvasNode,
  CheckpointMeta,
  ChecklistNodeData,
  CompanySegment,
  FrameNodeData,
  ImageNodeData,
  KanbanNodeData,
  MarkdownNodeData,
  MiniAppKind,
  NodeType,
  TaskPriority,
} from "@velocanvas/sync";
import {
  AlertTriangle,
  Cpu,
  FileUp,
  Gauge,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Timer,
  Users,
  Vote,
  X,
} from "lucide-react";
import {
  computeFitCamera,
  followPeerCameraLocal,
  getVisibleWorldBounds,
  panByScreenDelta,
  screenToWorld,
  zoomAtPoint,
  type CameraState,
  type Point2D,
} from "./camera";
import { CanvasEngineController } from "./engine-controller";
import { animateNodesToPositions } from "./animations";
import {
  alignNodes,
  autoArrangeGrid,
  computeSnapGuides,
  computeWrapFrameBounds,
  distributeNodes,
  getEdgeMidpoint,
  hitTestEdge,
  snapToGrid,
  type AlignMode,
  type DistributeAxis,
  type SnapGuideLine,
} from "./organize";
import {
  BOARD_TEMPLATES,
  buildTemplatePayload,
  getCompanyProfile,
  isValidTemplateId,
  type TemplateId,
} from "./templates";
import { playOsSound } from "./sfx";
import { FloatingSelectionToolbar } from "./FloatingSelectionToolbar";
import { CanvasModalsHost } from "./CanvasModalsHost";
import { handleSmartCanvasPaste } from "./clipboard-paste";
import { useWheelIsolation } from "./useWheelIsolation";
import {
  renderStaticNodesCanvas2d,
  type StaticNodeStyle,
} from "./canvas2d-static-layer";
import { type CloudStencil } from "./stencils/cloud-icons";
import {
  importExcalidrawFile,
  importMarkdownFolder,
  importMermaidGraph,
  importMiroBoard,
  type ImportResult,
} from "./importers";
import { exportFramesToPrintableDeckHtml, type ExportableNode } from "./slide-exporter";
import {
  WorkshopToolkitController,
  type DotVoteSummary,
  type FacilitationTimerState,
} from "./workshop-toolkit";
import { NodeOverlayLayer } from "../nodes/NodeOverlayLayer";
import { Toolbar } from "../components/Toolbar";
import { TopBar } from "../components/TopBar";
import { Inspector } from "../components/Inspector";
import { CommandPalette, type CommandAction } from "../components/CommandPalette";
import { ContextMenu, type ContextMenuState } from "../components/ContextMenu";
import { PresentationMode } from "../components/PresentationMode";
import { TaskModeDrawer } from "../components/TaskModeDrawer";
import { TaskDetailModal, type TaskDetailDraft } from "../components/TaskDetailModal";
import { MobileWorkspace } from "../components/MobileWorkspace";
import { TabletSplitShell } from "../components/mobile/TabletSplitShell";
import { Minimap } from "../components/Minimap";
import { Toast, type ToastMessage } from "../components/Toast";
import { BoardInsightsModal } from "../components/BoardInsightsModal";
import { TimeTravelModal } from "../components/TimeTravelModal";
import { CommentsDrawer } from "../components/CommentsDrawer";
import { HyperfocusOverlay } from "../components/HyperfocusOverlay";
import { QuestHudModal } from "../components/QuestHudModal";
import { ShareDialog } from "../components/ShareDialog";
import { SandboxBanner } from "../components/SandboxBanner";
import { CallDock, CueStage, PrivateCuePopout } from "../components/meeting";
import { TransferProvider } from "../components/dataflow/TransferContext";
import { SendViaArrowPopover } from "../components/dataflow/SendViaArrowPopover";
import { EdgeFlowInspector } from "../components/dataflow/EdgeFlowInspector";
import { VariableDrawer } from "../components/dataflow/VariableDrawer";
import { formatNumberCompact } from "../dataflow/errors";
import { useCameraStore } from "../stores/useCameraStore";
import { useSelectionStore } from "../stores/useSelectionStore";
import { useModeStore } from "../stores/useModeStore";
import { useMeetingStore } from "../stores/useMeetingStore";
import { useWorkspace } from "../hooks/useWorkspace";
import { useAutoDataFlow } from "../hooks/useAutoDataFlow";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import {
  downloadBlob,
  exportBoardToJson,
  exportBoardToMarkdown,
  exportBoardToPng,
  exportBoardToSvg,
  parseBoardJson,
} from "../export/exporter";
import type {
  BoardAnalytics,
  BoardTopoResult,
  CueEngineRuleInput,
  GamificationState,
  RoutedConnector,
} from "../workers/spatial-client";

export interface CanvasViewportProps {
  roomId: string;
  initialTicket?: string;
  initialShareToken?: string;
  initialSegment?: CompanySegment;
}

type InspectingTaskRef =
  | { kind: "checklist"; nodeId: string; itemId: string }
  | { kind: "kanban"; nodeId: string; colId: string; cardId: string };

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return typeof globalThis.btoa === "function" ? globalThis.btoa(binary) : "";
}

function toCueEngineRuleInput(rule: CallCueRule): CueEngineRuleInput {
  return {
    id: rule.id,
    target_node_id: rule.targetNodeId,
    label: rule.label,
    trigger_type: rule.triggerType,
    phrases: rule.phrases,
    synonyms: rule.synonyms,
    trigger_at_sec: rule.triggerAtSec,
    priority: rule.priority,
    cooldown_ms: rule.cooldownMs,
    enabled: rule.enabled,
  };
}

type ImportFormatMode = "auto" | "miro" | "excalidraw" | "mermaid" | "markdown";

function formatTimerMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function detectAndImportBoard(rawText: string, format: ImportFormatMode): ImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      source: "mermaid",
      nodes: [],
      edges: [],
      warnings: ["No content provided to import."],
      stats: { nodeCount: 0, edgeCount: 0, truncated: false },
    };
  }
  if (format === "miro") return importMiroBoard(trimmed);
  if (format === "excalidraw") return importExcalidrawFile(trimmed);
  if (format === "mermaid") return importMermaidGraph(trimmed);
  if (format === "markdown") {
    return importMarkdownFolder([{ path: "imported.md", content: trimmed }]);
  }

  // Auto-detect JSON (Excalidraw vs Miro)
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && (parsed.type === "excalidraw" || Array.isArray(parsed.elements))) {
        return importExcalidrawFile(parsed);
      }
      return importMiroBoard(parsed);
    } catch {
      // fall through to Mermaid / Markdown detection
    }
  }

  if (
    /^\s*(?:```mermaid\s*\n)?\s*(?:flowchart|graph\s+(?:LR|RL|TD|TB|BT)|sequenceDiagram|stateDiagram(?:-v2)?|classDiagram|erDiagram)\b/i.test(
      trimmed
    )
  ) {
    const cleaned = trimmed.replace(/^```mermaid\s*/i, "").replace(/```\s*$/, "").trim();
    return importMermaidGraph(cleaned);
  }

  return importMarkdownFolder([{ path: "imported.md", content: trimmed }]);
}

function convertImportResultToCanvas(
  result: ImportResult,
  offsetX: number,
  offsetY: number,
  baseZ: number
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const nodes: CanvasNode[] = result.nodes.map((n, idx) => {
    const zIndex = baseZ + idx;
    if (n.type === "sticky") {
      return {
        ...n,
        x: n.x + offsetX,
        y: n.y + offsetY,
        zIndex,
      };
    }
    if (n.type === "frame") {
      return {
        ...n,
        x: n.x + offsetX,
        y: n.y + offsetY,
        zIndex: Math.min(zIndex, 0),
      };
    }
    return {
      ...n,
      x: n.x + offsetX,
      y: n.y + offsetY,
      zIndex,
    };
  });
  const edges: CanvasEdge[] = result.edges.map((e) => ({
    id: e.id,
    fromNodeId: e.fromNodeId,
    toNodeId: e.toNodeId,
    fromSide: e.fromSide,
    toSide: e.toSide,
    label: e.label,
    color: e.color,
    dashed: e.dashed,
    style: e.style,
    arrowHead: "end",
    strokeWidth: 2,
  }));
  return { nodes, edges };
}

export function CanvasViewport({
  roomId,
  initialTicket: initialTicketProp,
  initialShareToken,
  initialSegment,
}: CanvasViewportProps) {
  const initialTemplate = useMemo<TemplateId | null>(() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("template");
    return isValidTemplateId(raw) ? raw : null;
  }, []);

  const initialTicket = useMemo<string | undefined>(() => {
    if (initialTicketProp) return initialTicketProp;
    if (typeof window === "undefined") return undefined;
    return new URLSearchParams(window.location.search).get("ticket") ?? undefined;
  }, [initialTicketProp]);

  // Modular Zustand stores
  const camera = useCameraStore((s) => s.camera);
  const viewportSize = useCameraStore((s) => s.viewportSize);
  const followingPeerId = useCameraStore((s) => s.followingPeerId);
  const setCamera = useCameraStore((s) => s.setCamera);
  const setFollowingPeerId = useCameraStore((s) => s.setFollowingPeerId);

  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const selectedEdgeId = useSelectionStore((s) => s.selectedEdgeId);
  const activeTool = useSelectionStore((s) => s.activeTool);
  const selectNode = useSelectionStore((s) => s.selectNode);
  const selectMultiple = useSelectionStore((s) => s.selectMultiple);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const setSelectedEdgeId = useSelectionStore((s) => s.setSelectedEdgeId);
  const setActiveTool = useSelectionStore((s) => s.setActiveTool);

  const mode = useModeStore((s) => s.mode);
  const companySegment = useModeStore((s) => s.companySegment);
  const lowPower = useModeStore((s) => s.lowPower);
  const autoDetectedLowPower = useModeStore((s) => s.autoDetectedLowPower);
  const lowPowerBannerDismissed = useModeStore((s) => s.lowPowerBannerDismissed);
  const focusTargetNodeId = useModeStore((s) => s.focusTargetNodeId);
  const xpHudEnabled = useModeStore((s) => s.xpHudEnabled);
  const soundEnabled = useModeStore((s) => s.soundEnabled);
  const theme = useModeStore((s) => s.theme);
  const setMode = useModeStore((s) => s.setMode);
  const cycleMode = useModeStore((s) => s.cycleMode);
  const setCompanySegment = useModeStore((s) => s.setCompanySegment);
  const setLowPower = useModeStore((s) => s.setLowPower);
  const dismissLowPowerBanner = useModeStore((s) => s.dismissLowPowerBanner);
  const detectHardwareLowPower = useModeStore((s) => s.detectHardwareLowPower);
  const setFocusTargetNodeId = useModeStore((s) => s.setFocusTargetNodeId);
  const setXpHudEnabled = useModeStore((s) => s.setXpHudEnabled);
  const setSoundEnabled = useModeStore((s) => s.setSoundEnabled);
  const setTheme = useModeStore((s) => s.setTheme);
  const hydratePrefs = useModeStore((s) => s.hydratePrefs);
  const getMaxMountedDomNodes = useModeStore((s) => s.getMaxMountedDomNodes);

  const setMeetingRules = useMeetingStore((s) => s.setRules);
  const setMeetingPrivateRules = useMeetingStore((s) => s.setPrivateRules);
  const upsertMeetingRule = useMeetingStore((s) => s.upsertRule);
  const deleteMeetingRule = useMeetingStore((s) => s.deleteRule);
  const selectCue = useMeetingStore((s) => s.selectCue);
  const popoutOpen = useMeetingStore((s) => s.popoutOpen);
  const setPopoutOpen = useMeetingStore((s) => s.setPopoutOpen);

  // Toast helper (defined early so workspace callbacks can report errors cleanly)
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastPausedRef = useRef(false);
  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast(null);
  }, []);
  const showToast = useCallback(
    (
      text: string,
      tone: ToastMessage["tone"] = "info",
      options?: { actionLabel?: string; onAction?: () => void }
    ) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const duration = options?.actionLabel ? 5500 : 2600;
      setToast({ id: Date.now(), text, tone, ...options });
      toastTimerRef.current = window.setTimeout(() => {
        if (!toastPausedRef.current) setToast(null);
      }, duration);
    },
    []
  );
  const handleToastPause = useCallback((paused: boolean) => {
    toastPausedRef.current = paused;
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!paused && toast) {
      toastTimerRef.current = window.setTimeout(() => setToast(null), toast.actionLabel ? 3000 : 1800);
    }
  }, [toast]);
  const [devUi, setDevUi] = useState(false);
  useEffect(() => {
    setDevUi(new URLSearchParams(window.location.search).get("devui") === "1");
  }, []);

  const [authExpired, setAuthExpired] = useState(false);

  const {
    ready,
    snapshot,
    teamCueRules,
    localUser,
    updateUserName,
    status,
    peers,
    workerBackend,
    wasmError,
    readOnly,
    isSandboxMode,
    blobStore,
    checkpointStore,
    privateCueStore,
    offlineQueue,
    crdtDoc,
    spatialWorker,
    provider,
    signalBridge,
    lastCompanionSignal,
    sendTypedSignal,
    createNode,
    upsertNodesBatch,
    patchNode,
    patchNodesPositions,
    duplicateNodes,
    deleteNodes,
    upsertEdge,
    deleteEdge,
    addStroke,
    upsertTeamCueRule,
    deleteTeamCueRule,
    replaceFromYjsSnapshot,
    undo,
    redo,
    spawnTenThousandStressNodes,
  } = useWorkspace(roomId, initialTemplate, {
    ticket: initialTicket,
    shareToken: initialShareToken,
    segment: initialSegment,
    onAuthError: (_code, reason) => showToast(reason || "Sync authentication rejected", "info"),
    onAuthExpired: () => {
      setAuthExpired(true);
      showToast("Session expired — edits queued locally in IndexedDB", "info");
    },
  });

  // 150ms debounced automatic Rust Data-Flow propagation with cycle guard & reactive arrow transfers
  const dataFlow = useAutoDataFlow(
    crdtDoc.current,
    spatialWorker.current,
    ready && !readOnly,
    (cycleIds) => showToast(`Data-flow cycle detected (${cycleIds.length} nodes skipped)`, "info")
  );
  const runAutoDataFlow = dataFlow.runNow;

  // Refs & UI modal state
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticLayerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const topBarRef = useRef<HTMLElement | null>(null);
  const controllerRef = useRef<CanvasEngineController | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);
  const boardImportFileRef = useRef<HTMLInputElement | null>(null);
  const sendTypedSignalRef = useRef(sendTypedSignal);
  sendTypedSignalRef.current = sendTypedSignal;
  const workshopRef = useRef<WorkshopToolkitController | null>(null);
  if (!workshopRef.current) {
    workshopRef.current = new WorkshopToolkitController({
      clientId: localUser.id,
      emitSignal: (kind, data) => sendTypedSignalRef.current(kind, data),
    });
  }

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isTabletViewport, setIsTabletViewport] = useState(false);
  const [viewModeOverride, setViewModeOverride] = useState<"auto" | "mobile" | "desktop">("auto");
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<"auto" | "miro" | "excalidraw" | "mermaid" | "markdown">("auto");
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [workshopTimerOpen, setWorkshopTimerOpen] = useState(false);
  const [workshopTimerState, setWorkshopTimerState] = useState<FacilitationTimerState>({
    running: false,
    durationMs: 0,
    remainingMs: 0,
    endsAtMs: null,
  });
  const [voteModeActive, setVoteModeActive] = useState(false);
  const [voteSummary, setVoteSummary] = useState<DotVoteSummary>({
    revealed: false,
    totalVotes: 0,
    votesPerParticipantLimit: 3,
    countsByNodeId: {},
    votersByNodeId: {},
  });
  const [inkColor, setInkColor] = useState("#38bdf8");
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [visibleNodeIds, setVisibleNodeIds] = useState<string[]>([]);
  const [routedEdges, setRoutedEdges] = useState<Map<string, RoutedConnector>>(new Map());
  const [frameTimeMs, setFrameTimeMs] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [taskModeOpen, setTaskModeOpen] = useState(false);
  const [taskFocusMode, setTaskFocusMode] = useState(false);
  const [presentIdx, setPresentIdx] = useState<number | null>(null);
  const [arrowSourceNodeId, setArrowSourceNodeId] = useState<string | null>(null);
  const [inspectingTask, setInspectingTask] = useState<InspectingTaskRef | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [boardAnalytics, setBoardAnalytics] = useState<BoardAnalytics | null>(null);
  const [boardTopo, setBoardTopo] = useState<BoardTopoResult | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [variableDrawerOpen, setVariableDrawerOpen] = useState(false);
  const [edgeFlowOpenForId, setEdgeFlowOpenForId] = useState<string | null>(null);
  const [timeTravelOpen, setTimeTravelOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [checkpoints, setCheckpoints] = useState<CheckpointMeta[]>([]);
  const [pendingQueuedCount, setPendingQueuedCount] = useState(0);
  const [autoShapeInk, setAutoShapeInk] = useState(true);
  const [stylusOnlyInk, setStylusOnlyInk] = useState(false);
  const [questsOpen, setQuestsOpen] = useState(false);
  const [focusTargetLocked, setFocusTargetLocked] = useState(false);
  const [streakActions, setStreakActions] = useState(0);
  const [focusMinutes, setFocusMinutes] = useState(0);
  const [gamification, setGamification] = useState<GamificationState | null>(null);

  // Interactive gesture refs (updated imperatively into CanvasEngineController without React re-renders)
  const panStateRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const dragNodesRef = useRef<{
    startScreenX: number;
    startScreenY: number;
    items: { id: string; origX: number; origY: number }[];
  } | null>(null);
  const resizeNodeRef = useRef<{
    id: string;
    startScreenX: number;
    startScreenY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const connectRef = useRef<{ fromNodeId: string; fromSide: AnchorSide } | null>(null);
  const activeStrokeRef = useRef<{ x: number; y: number; pressure: number }[] | null>(null);
  const marqueeRef = useRef<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const pointerWorldRef = useRef<Point2D | null>(null);
  const snapGuidesRef = useRef<SnapGuideLine[]>([]);
  const pinchRef = useRef<{ p1: Point2D; p2: Point2D } | null>(null);
  const multiTapRef = useRef<{ count: number; startedAt: number; moved: boolean } | null>(null);
  const cancelLayoutAnimRef = useRef<(() => void) | null>(null);

  // Hydrate persisted mode/theme/lowPower prefs once on mount and run hardware detection
  useEffect(() => {
    hydratePrefs();
    detectHardwareLowPower();
    if (initialSegment) {
      setCompanySegment(initialSegment);
    }
  }, [hydratePrefs, detectHardwareLowPower, initialSegment, setCompanySegment]);

  // Track recent rooms in localStorage
  useEffect(() => {
    if (typeof window === "undefined" || roomId.startsWith("e2e-")) return;
    try {
      const raw = window.localStorage.getItem("velocanvas_recent_rooms");
      const list = raw ? (JSON.parse(raw) as { roomId: string; visitedAt: number }[]) : [];
      const filtered = list.filter((r) => r.roomId !== roomId);
      filtered.unshift({ roomId, visitedAt: Date.now() });
      window.localStorage.setItem("velocanvas_recent_rooms", JSON.stringify(filtered.slice(0, 8)));
    } catch {
      // ignore storage quota errors
    }
  }, [roomId]);

  // Refresh queued offline count when auth expires or board mounts
  useEffect(() => {
    void offlineQueue.count(roomId).then(setPendingQueuedCount).catch(() => undefined);
  }, [offlineQueue, roomId, authExpired, status]);

  // Load binary Yjs checkpoints from IndexedDB
  const refreshCheckpoints = useCallback(async () => {
    try {
      const list = await checkpointStore.list(roomId);
      setCheckpoints(list);
    } catch {
      // ignore
    }
  }, [checkpointStore, roomId]);

  useEffect(() => {
    void refreshCheckpoints();
  }, [refreshCheckpoints]);

  // Sync team cue rules + per-user private cue rules into store & Rust CueEngine
  useEffect(() => {
    setMeetingRules(teamCueRules);
  }, [teamCueRules, setMeetingRules]);

  useEffect(() => {
    let cancelled = false;
    void privateCueStore
      .list(roomId, localUser.id)
      .then((list) => {
        if (!cancelled) setMeetingPrivateRules(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [privateCueStore, roomId, localUser.id, setMeetingPrivateRules]);

  const allCueRules = useMeetingStore((s) => s.rules);
  const allPrivateRules = useMeetingStore((s) => s.privateRules);

  useEffect(() => {
    if (!ready) return;
    const worker = spatialWorker.current;
    if (!worker) return;
    const merged = [...allCueRules, ...allPrivateRules].map(toCueEngineRuleInput);
    void worker.loadCueRules(merged).catch(() => undefined);
  }, [ready, allCueRules, allPrivateRules, spatialWorker]);

  // Detect phone (<640px) vs tablet (640px..1023px) vs desktop (>=1024px)
  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      setIsMobileViewport(w < 640);
      setIsTabletViewport(w >= 640 && w < 1024);
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const showMobileMode =
    viewModeOverride === "mobile" || (viewModeOverride === "auto" && isMobileViewport);
  const showTabletShell = !showMobileMode && viewModeOverride === "auto" && isTabletViewport;

  const nodesById = useMemo(
    () => new Map(snapshot.nodes.map((n) => [n.id, n])),
    [snapshot.nodes]
  );

  const frames = useMemo(
    () =>
      snapshot.nodes
        .filter((n): n is FrameNodeData => n.type === "frame")
        .sort((a, b) => a.order - b.order),
    [snapshot.nodes]
  );

  const selectedNodes = useMemo(
    () =>
      Array.from(selectedIds)
        .map((id) => nodesById.get(id))
        .filter((n): n is CanvasNode => Boolean(n)),
    [selectedIds, nodesById]
  );

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? snapshot.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [selectedEdgeId, snapshot.edges]
  );

  const boardVariables = useMemo(() => snapshot.variables ?? {}, [snapshot.variables]);
  const variableCount = useMemo(() => Object.keys(boardVariables).length, [boardVariables]);

  const boundEdges = useMemo(
    () => snapshot.edges.filter((e) => e.bindings && e.bindings.length > 0),
    [snapshot.edges]
  );

  const activeFlowEdge = useMemo(() => {
    if (!selectedEdge) return null;
    if ((selectedEdge.bindings?.length ?? 0) > 0) return selectedEdge;
    return edgeFlowOpenForId === selectedEdge.id ? selectedEdge : null;
  }, [selectedEdge, edgeFlowOpenForId]);

  const hasAnimatedEdges = useMemo(
    () =>
      snapshot.edges.some(
        (e) =>
          (e.animationStyle && e.animationStyle !== "none") ||
          (e.animated && e.animationStyle !== "none")
      ),
    [snapshot.edges]
  );

  const openTaskCount = useMemo(() => {
    let count = 0;
    for (const node of snapshot.nodes) {
      if (node.type === "checklist") {
        count += (node as ChecklistNodeData).items.filter((i) => !i.done).length;
      } else if (node.type === "markdown") {
        const lines = (node as MarkdownNodeData).markdown.split("\n");
        count += lines.filter((l) => /^-\s\[ \]\s/.test(l)).length;
      } else if (node.type === "kanban") {
        for (const col of (node as KanbanNodeData).columns) {
          const isDoneCol = /done|shipped|complete/i.test(col.title);
          for (const card of col.cards) {
            if (!(card.done ?? isDoneCol)) count += 1;
          }
        }
      }
    }
    return count;
  }, [snapshot.nodes]);

  const openCommentCount = useMemo(
    () =>
      snapshot.nodes.reduce(
        (sum, n) => sum + (n.comments?.filter((c) => !c.resolved).length ?? 0),
        0
      ),
    [snapshot.nodes]
  );

  const companyProfile = useMemo(() => getCompanyProfile(companySegment), [companySegment]);

  // Mount imperative React-free CanvasEngineController (zero idle rAF, ResizeObserver-only sizing)
  useEffect(() => {
    if (showMobileMode) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const controller = new CanvasEngineController({
      onTelemetry: (ms) => setFrameTimeMs(ms),
    });
    controllerRef.current = controller;
    controller.attach(container, canvas);

    return () => {
      controller.detach();
      controllerRef.current = null;
    };
  }, [showMobileMode]);

  // Push render inputs imperatively into controller (never triggers React animation loops)
  useEffect(() => {
    controllerRef.current?.updateRenderInputs({
      nodesById,
      visibleNodeIds,
      edges: snapshot.edges,
      routedEdges,
      strokes: snapshot.strokes,
      activeStrokeColor: inkColor,
      taskFocusMode: taskModeOpen && taskFocusMode,
      peers,
      connectingFrom: connectRef.current
        ? { nodeId: connectRef.current.fromNodeId, side: connectRef.current.fromSide }
        : arrowSourceNodeId
          ? { nodeId: arrowSourceNodeId, side: "auto" }
          : null,
    });
  }, [
    nodesById,
    visibleNodeIds,
    snapshot.edges,
    routedEdges,
    snapshot.strokes,
    inkColor,
    taskModeOpen,
    taskFocusMode,
    peers,
    arrowSourceNodeId,
  ]);

  useEffect(() => {
    controllerRef.current?.setActiveAnimations(Boolean(hasAnimatedEdges || arrowSourceNodeId));
  }, [hasAnimatedEdges, arrowSourceNodeId]);

  // Propagate Focus Mode dimming predicate to Canvas2D LOD renderer
  useEffect(() => {
    if (mode === "focus" && focusTargetNodeId) {
      controllerRef.current?.setDimmedPredicate((nodeId) => nodeId !== focusTargetNodeId);
    } else {
      controllerRef.current?.setDimmedPredicate(null);
    }
  }, [mode, focusTargetNodeId]);

  // Sync focusTargetNodeId with current selection (or first non-frame card) when entering Focus Mode
  useEffect(() => {
    if (mode !== "focus") {
      setFocusTargetLocked(false);
      return;
    }
    if (!focusTargetLocked && !focusTargetNodeId) {
      const target =
        selectedNodes[0] ?? snapshot.nodes.find((n) => n.type !== "frame") ?? null;
      if (target) {
        setFocusTargetNodeId(target.id);
      }
    }
  }, [mode, focusTargetLocked, focusTargetNodeId, selectedNodes, snapshot.nodes, setFocusTargetNodeId]);

  // Track Focus minutes only while in Focus Mode
  useEffect(() => {
    if (mode !== "focus") return;
    const id = window.setInterval(() => setFocusMinutes((m) => m + 1), 60_000);
    return () => window.clearInterval(id);
  }, [mode]);

  // Compute opt-in WASM Gamification State only when user opts into XP HUD in Focus mode
  useEffect(() => {
    if (mode !== "focus" || !xpHudEnabled || !ready) return;
    const worker = spatialWorker.current;
    if (!worker) return;

    let cancelled = false;
    let completedTasks = 0;
    let highPrioDone = 0;
    for (const n of snapshot.nodes) {
      if (n.type === "checklist") {
        for (const item of n.items) {
          if (item.done) {
            completedTasks += 1;
            if (item.priority === "high") highPrioDone += 1;
          }
        }
      } else if (n.type === "kanban") {
        for (const col of n.columns) {
          for (const card of col.cards) {
            if (card.done ?? /done|shipped|complete/i.test(col.title)) {
              completedTasks += 1;
              if (card.priority === "high") highPrioDone += 1;
            }
          }
        }
      }
    }

    void worker
      .computeGamificationState({
        completed_tasks: completedTasks,
        high_priority_done: highPrioDone,
        total_nodes: snapshot.nodes.length,
        total_edges: snapshot.edges.length,
        focus_minutes: focusMinutes,
        streak_actions: streakActions,
        rust_wasm_active: true,
      })
      .then((res) => {
        if (!cancelled) setGamification(res);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [mode, xpHudEnabled, ready, snapshot.nodes, snapshot.edges.length, focusMinutes, streakActions, spatialWorker]);

  // Live "Follow Me" Peer Spotlight camera tracking via Rust/WASM `followPeerCamera`
  useEffect(() => {
    if (followingPeerId === null) return;
    const peer = peers.find((p) => p.clientId === followingPeerId);
    if (!peer || !peer.cursor) return;

    let cancelled = false;
    const worker = spatialWorker.current;
    const { width, height } = viewportSize;
    const zoom = useCameraStore.getState().camera.zoom;

    if (worker && ready) {
      void worker
        .followPeerCamera(peer.cursor.x, peer.cursor.y, width, height, zoom)
        .then((nextCam) => {
          if (!cancelled && nextCam) {
            setCamera(nextCam);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCamera(followPeerCameraLocal(peer.cursor!.x, peer.cursor!.y, width, height, zoom));
          }
        });
    } else {
      setCamera(followPeerCameraLocal(peer.cursor.x, peer.cursor.y, width, height, zoom));
    }

    return () => {
      cancelled = true;
    };
  }, [followingPeerId, peers, viewportSize, ready, spatialWorker, setCamera]);

  // Viewport culling + zero-copy stride-8 render buffer from Rust/WASM worker
  useEffect(() => {
    if (showMobileMode || !ready) return;
    let cancelled = false;
    const worker = spatialWorker.current;
    if (!worker) return;

    const bounds = getVisibleWorldBounds(camera, viewportSize.width, viewportSize.height, 140);
    void Promise.all([
      worker.viewportCull(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY),
      worker.buildRenderBuffer(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, camera.zoom),
    ])
      .then(([ids, buf]) => {
        if (cancelled) return;
        setVisibleNodeIds(ids);
        controllerRef.current?.updateRenderInputs({
          visibleNodeIds: ids,
          renderBuffer: buf,
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [showMobileMode, ready, camera, viewportSize, snapshot.nodes, spatialWorker]);

  // Measure TopBar height dynamically so HUD docks/drawers always sit strictly below it
  useEffect(() => {
    const root = containerRef.current;
    const header = topBarRef.current;
    if (!root || !header) {
      root?.style.setProperty("--vc-topbar-h", "64px");
      return;
    }

    const updateTopBarHeight = () => {
      const rect = header.getBoundingClientRect();
      const topOffset = Math.max(0, rect.top);
      const totalHeight = Math.ceil(topOffset + rect.height);
      if (totalHeight > 0) {
        root.style.setProperty("--vc-topbar-h", `${totalHeight}px`);
      }
    };

    updateTopBarHeight();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateTopBarHeight);
      return () => window.removeEventListener("resize", updateTopBarHeight);
    }

    const ro = new ResizeObserver(updateTopBarHeight);
    ro.observe(header);
    window.addEventListener("resize", updateTopBarHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateTopBarHeight);
    };
  }, [showMobileMode, presentIdx, mode]);

  // Render static unselected nodes via pure Canvas2D when visible node count > 80 or Low-Power mode is active
  const useStaticCanvasLayer = visibleNodeIds.length > 80 || lowPower;
  useEffect(() => {
    const staticCanvas = staticLayerCanvasRef.current;
    if (!staticCanvas) return;
    const ctx = staticCanvas.getContext("2d");
    if (!ctx) return;

    const w = Math.max(1, Math.floor(viewportSize.width));
    const h = Math.max(1, Math.floor(viewportSize.height));
    const dpr = useModeStore.getState().getDprCap();
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (staticCanvas.width !== targetW) staticCanvas.width = targetW;
    if (staticCanvas.height !== targetH) staticCanvas.height = targetH;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!useStaticCanvasLayer || showMobileMode) {
      ctx.clearRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    const nodeMetaById = new Map<string, StaticNodeStyle>();
    const nodeIdsByIndex: string[] = [];
    const fallbackBuffer = new Float32Array(visibleNodeIds.length * 8);

    visibleNodeIds.forEach((id) => {
      const node = nodesById.get(id);
      if (!node) return;
      nodeIdsByIndex.push(id);
      const isSelected = selectedIds.has(id);
      const focusDimmed = mode === "focus" && Boolean(focusTargetNodeId) && id !== focusTargetNodeId;
      const bodyText =
        node.type === "sticky"
          ? node.text
          : node.type === "markdown"
            ? node.markdown
            : undefined;
      nodeMetaById.set(id, {
        id: node.id,
        type: node.type,
        title: node.title,
        text: bodyText,
        color: node.color,
        selected: isSelected,
        dimmed: focusDimmed,
      });

      const base = (nodeIdsByIndex.length - 1) * 8;
      fallbackBuffer[base] = node.x;
      fallbackBuffer[base + 1] = node.y;
      fallbackBuffer[base + 2] = node.width;
      fallbackBuffer[base + 3] = node.collapsed ? 38 : node.height;
      fallbackBuffer[base + 4] = node.type === "frame" ? 9 : node.type === "sticky" ? 0 : 1;
      fallbackBuffer[base + 5] = 0;
      fallbackBuffer[base + 6] = (isSelected ? 1 : 0) | (focusDimmed ? 2 : 0);
      fallbackBuffer[base + 7] = node.zIndex;
    });

    const trimmedFallback =
      nodeIdsByIndex.length === visibleNodeIds.length
        ? fallbackBuffer
        : fallbackBuffer.subarray(0, nodeIdsByIndex.length * 8);

    renderStaticNodesCanvas2d(ctx, trimmedFallback, {
      cameraX: camera.x,
      cameraY: camera.y,
      zoom: camera.zoom,
      viewportWidth: w,
      viewportHeight: h,
      activeEditingNodeId: selectedNodes[0]?.id ?? focusTargetNodeId ?? null,
      nodeMetaById,
      nodeIdsByIndex,
      lowPower,
      theme,
    });
    ctx.restore();
  }, [
    useStaticCanvasLayer,
    showMobileMode,
    visibleNodeIds,
    nodesById,
    selectedIds,
    selectedNodes,
    mode,
    focusTargetNodeId,
    camera,
    viewportSize,
    lowPower,
    theme,
  ]);

  // Batched single-RPC orthogonal connector routing in Rust/WASM
  useEffect(() => {
    if (showMobileMode || !ready) return;
    let cancelled = false;
    const worker = spatialWorker.current;
    if (!worker) return;

    const orthogonalEdges = snapshot.edges.filter((e) => e.style === "orthogonal");
    if (orthogonalEdges.length === 0) {
      setRoutedEdges(new Map());
      return;
    }

    const reqs = orthogonalEdges.map((e) => ({
      id: e.id,
      from_id: e.fromNodeId,
      to_id: e.toNodeId,
      from_side: e.fromSide,
      to_side: e.toSide,
      stub_margin: 24,
    }));

    void worker
      .routeEdgesBatch(reqs)
      .then((results) => {
        if (cancelled) return;
        const next = new Map<string, RoutedConnector>();
        for (const r of results) {
          if (r && r.id && r.routed) next.set(r.id, r.routed);
        }
        setRoutedEdges(next);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [showMobileMode, ready, snapshot.edges, snapshot.nodes, spatialWorker]);

  // Sync local selection to multiplayer awareness
  useEffect(() => {
    provider.current?.updateSelection(Array.from(selectedIds));
  }, [selectedIds, provider]);

  useEffect(() => {
    if (activeTool !== "arrow") setArrowSourceNodeId(null);
  }, [activeTool]);

  const flyTo = useCallback(
    (target: CameraState, durationMs = 420) => {
      if (controllerRef.current) {
        controllerRef.current.flyTo(target, lowPower ? 0 : durationMs);
      } else {
        setCamera(target);
      }
    },
    [lowPower, setCamera]
  );

  const zoomToFit = useCallback(async () => {
    const worker = spatialWorker.current;
    const bounds = await worker?.worldBounds().catch(() => null);
    if (!bounds) return;
    const target = computeFitCamera(
      { minX: bounds.min_x, minY: bounds.min_y, maxX: bounds.max_x, maxY: bounds.max_y },
      viewportSize.width,
      viewportSize.height,
      90
    );
    flyTo(target);
  }, [spatialWorker, viewportSize, flyTo]);

  const jumpToNode = useCallback(
    (node: CanvasNode) => {
      const target = computeFitCamera(
        { minX: node.x, minY: node.y, maxX: node.x + node.width, maxY: node.y + node.height },
        viewportSize.width,
        viewportSize.height,
        140
      );
      selectNode(node.id, false);
      flyTo(target);
    },
    [viewportSize, selectNode, flyTo]
  );

  const handleFlyToNodeId = useCallback(
    (nodeId: string) => {
      const node = nodesById.get(nodeId);
      if (node) jumpToNode(node);
    },
    [nodesById, jumpToNode]
  );

  useEffect(() => {
    if (presentIdx === null) return;
    const frame = frames[presentIdx];
    if (!frame) return;
    const target = computeFitCamera(
      { minX: frame.x, minY: frame.y, maxX: frame.x + frame.width, maxY: frame.y + frame.height },
      viewportSize.width,
      viewportSize.height,
      40
    );
    flyTo(target, 500);
  }, [presentIdx, frames, viewportSize, flyTo]);

  // Handle incoming PC <-> Mobile companion & workshop camera signals
  useEffect(() => {
    if (!lastCompanionSignal) return;
    const { kind, data } = lastCompanionSignal;
    if (kind === "companion-slide") {
      if (frames.length === 0) return;
      const rawIndex =
        typeof data.slideIndex === "number"
          ? data.slideIndex
          : typeof data.frameIndex === "number"
            ? data.frameIndex
            : null;
      if (rawIndex !== null && Number.isFinite(rawIndex)) {
        const clamped = Math.max(0, Math.min(frames.length - 1, Math.floor(rawIndex)));
        setPresentIdx(clamped);
        return;
      }
      const delta = typeof data.delta === "number" && Number.isFinite(data.delta) ? Math.trunc(data.delta) : 0;
      if (delta !== 0) {
        setPresentIdx((prev) => {
          const base = prev ?? 0;
          return Math.max(0, Math.min(frames.length - 1, base + delta));
        });
      }
      return;
    }
    if (kind === "companion-focus") {
      if (typeof data.nodeId === "string" && data.nodeId) {
        handleFlyToNodeId(data.nodeId);
        return;
      }
      if (typeof data.x === "number" && typeof data.y === "number") {
        const zoom = typeof data.zoom === "number" && Number.isFinite(data.zoom) ? data.zoom : camera.zoom;
        flyTo({ x: data.x, y: data.y, zoom }, 450);
      }
      return;
    }
    if (kind === "workshop-bring-all") {
      if (typeof data.x === "number" && typeof data.y === "number") {
        const zoom = typeof data.zoom === "number" && Number.isFinite(data.zoom) ? data.zoom : camera.zoom;
        flyTo({ x: data.x, y: data.y, zoom }, 450);
        showToast("Facilitator brought everyone to this view", "info");
      }
      return;
    }
    if (kind === "workshop-timer") {
      const action = typeof data.action === "string" ? data.action : "";
      const remainingMs = typeof data.remainingMs === "number" && Number.isFinite(data.remainingMs) ? data.remainingMs : 0;
      const durationMs = typeof data.durationMs === "number" && Number.isFinite(data.durationMs) ? data.durationMs : 0;
      const endsAtMs = typeof data.endsAtMs === "number" && Number.isFinite(data.endsAtMs) ? data.endsAtMs : null;
      const running = action === "start" || action === "resume" ? Boolean(data.running) : false;
      setWorkshopTimerState({ running, durationMs, remainingMs, endsAtMs });
      if (action === "start" || action === "resume") {
        setWorkshopTimerOpen(true);
      }
      return;
    }
    if (kind === "workshop-vote") {
      const action = typeof data.action === "string" ? data.action : "";
      if (action === "reset") {
        setVoteSummary({
          revealed: false,
          totalVotes: 0,
          votesPerParticipantLimit: 3,
          countsByNodeId: {},
          votersByNodeId: {},
        });
      } else if (action === "reveal" && data.countsByNodeId && typeof data.countsByNodeId === "object") {
        const rawCounts = data.countsByNodeId as Record<string, unknown>;
        const countsByNodeId: Record<string, number> = {};
        let total = 0;
        for (const [k, v] of Object.entries(rawCounts)) {
          if (typeof v === "number" && Number.isFinite(v)) {
            countsByNodeId[k] = v;
            total += v;
          }
        }
        setVoteSummary((prev) => ({ ...prev, revealed: true, countsByNodeId, totalVotes: total }));
        showToast("Facilitator revealed dot voting results", "info");
      }
    }
  }, [lastCompanionSignal, frames.length, handleFlyToNodeId, flyTo, camera.zoom, showToast]);

  // Tick shared facilitation timer while running
  useEffect(() => {
    if (!workshopTimerState.running || workshopTimerState.endsAtMs === null) return;
    const id = window.setInterval(() => {
      const endsAt = workshopTimerState.endsAtMs;
      if (endsAt === null) return;
      const remaining = Math.max(0, endsAt - Date.now());
      if (remaining <= 0) {
        setWorkshopTimerState((prev) => ({ ...prev, running: false, remainingMs: 0, endsAtMs: null }));
        showToast("Facilitator timer finished!", "accent");
      } else {
        setWorkshopTimerState((prev) => ({ ...prev, remainingMs: remaining }));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [workshopTimerState.running, workshopTimerState.endsAtMs, showToast]);

  // Smart Clipboard Paste: image -> ImageNode, Mermaid -> diagram, GitHub/Linear/Jira/Figma/Loom -> rich card, text -> sticky
  useEffect(() => {
    if (showMobileMode || readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable ||
          Boolean(active.closest('[role="dialog"]')))
      ) {
        return;
      }
      const cd = e.clipboardData;
      if (!cd) return;
      const files: Array<{ name?: string; type?: string; size?: number; raw?: File }> = [];
      for (let i = 0; i < cd.files.length; i += 1) {
        const f = cd.files[i];
        if (f) {
          files.push({ name: f.name, type: f.type, size: f.size, raw: f });
        }
      }
      const text = cd.getData("text/plain");
      const action = handleSmartCanvasPaste({ text, files });
      if (action.kind === "empty") return;

      e.preventDefault();
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        useCameraStore.getState().camera
      );
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const now = Date.now();

      if (action.kind === "image" && action.file) {
        const file = action.file;
        const id = `node-${crypto.randomUUID().slice(0, 8)}`;
        const fileName = action.fileName || "Pasted Image";
        void blobStore
          .putFile(file)
          .then((stored) => {
            const imgNode: ImageNodeData = {
              id,
              type: "image",
              x: center.x - 180,
              y: center.y - 130,
              width: 360,
              height: 260,
              zIndex: maxZ + 1,
              title: fileName,
              color: "#111827",
              tags: ["image"],
              src: "",
              blobHash: stored.hash,
              fileName,
              caption: "",
              markers: [],
              createdAt: now,
              updatedAt: now,
            };
            upsertNodesBatch([imgNode]);
            selectNode(id, false);
            showToast(`Pasted image: ${fileName}`, "success");
          })
          .catch(() => {
            showToast("Failed to save pasted image", "info");
          });
        return;
      }

      if (action.kind === "mermaid") {
        const { nodes, edges } = convertImportResultToCanvas(
          action.result,
          center.x - 240,
          center.y - 160,
          maxZ + 1
        );
        if (nodes.length > 0) {
          upsertNodesBatch(nodes);
          for (const edge of edges) upsertEdge(edge);
          selectMultiple(nodes.map((n) => n.id));
          showToast(`Imported Mermaid (${nodes.length} nodes, ${edges.length} edges)`, "success");
        }
        return;
      }

      if (action.kind === "link") {
        const id = `node-${crypto.randomUUID().slice(0, 8)}`;
        const mdNode: MarkdownNodeData = {
          id,
          type: "markdown",
          x: center.x - 170,
          y: center.y - 90,
          width: 340,
          height: 180,
          zIndex: maxZ + 1,
          title: action.title,
          color: "#111827",
          tags: ["link", action.provider],
          markdown: `### [${action.title}](${action.url})\n\n${action.subtitle}`,
          createdAt: now,
          updatedAt: now,
        };
        upsertNodesBatch([mdNode]);
        selectNode(id, false);
        showToast(`Created ${action.provider} link card`, "success");
        return;
      }

      if (action.kind === "text") {
        const created = createNode("sticky", center.x - 120, center.y - 100);
        if (created) {
          patchNode(created.id, { title: "Pasted Note", text: action.text });
          selectNode(created.id, false);
          showToast("Pasted note onto canvas", "info");
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [
    showMobileMode,
    readOnly,
    viewportSize.width,
    viewportSize.height,
    snapshot.nodes,
    blobStore,
    upsertNodesBatch,
    upsertEdge,
    patchNode,
    createNode,
    selectNode,
    selectMultiple,
    showToast,
  ]);

  const selectionToolbarAnchor = useMemo(() => {
    if (selectedNodes.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    for (const node of selectedNodes) {
      if (node.x < minX) minX = node.x;
      if (node.y < minY) minY = node.y;
      const right = node.x + node.width;
      if (right > maxX) maxX = right;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX)) {
      return null;
    }
    const z = Math.max(0.05, camera.zoom);
    return {
      x: ((minX + maxX) / 2 - camera.x) * z,
      y: (minY - camera.y) * z,
    };
  }, [selectedNodes, camera.x, camera.y, camera.zoom]);

  const handleOpenNewWindow = useCallback(() => {
    const id = `blank-${crypto.randomUUID().slice(0, 6)}`;
    window.open(`/room/${encodeURIComponent(id)}`, "_blank", "noopener");
  }, []);

  const handleOpenTemplateInNewWindow = useCallback((tplId: TemplateId) => {
    const id = `${tplId}-${crypto.randomUUID().slice(0, 5)}`;
    window.open(
      `/room/${encodeURIComponent(id)}?template=${encodeURIComponent(tplId)}`,
      "_blank",
      "noopener"
    );
  }, []);

  const handleDuplicateSelected = useCallback(() => {
    if (readOnly || selectedIds.size === 0) return;
    const clonedIds = duplicateNodes(Array.from(selectedIds));
    if (clonedIds.length > 0) {
      selectMultiple(clonedIds);
      showToast(`Duplicated ${clonedIds.length} card${clonedIds.length > 1 ? "s" : ""}`, "info");
    }
  }, [readOnly, selectedIds, duplicateNodes, selectMultiple, showToast]);

  const handleSelectCueIndex = useCallback(
    (idx: number) => {
      const enabled = allCueRules.filter((r) => r.enabled);
      const target = enabled[idx];
      if (!target) return;
      selectCue(target.id);
      handleFlyToNodeId(target.targetNodeId);
    },
    [allCueRules, selectCue, handleFlyToNodeId]
  );

  const handleStepCue = useCallback(
    (delta: -1 | 1) => {
      const enabled = allCueRules.filter((r) => r.enabled);
      if (enabled.length === 0) return;
      const activeId = useMeetingStore.getState().activeCueId;
      const currIdx = Math.max(0, enabled.findIndex((r) => r.id === activeId));
      const nextIdx = (currIdx + delta + enabled.length) % enabled.length;
      const target = enabled[nextIdx];
      if (target) {
        selectCue(target.id);
        handleFlyToNodeId(target.targetNodeId);
      }
    },
    [allCueRules, selectCue, handleFlyToNodeId]
  );

  useKeyboardShortcuts({
    readOnly,
    meetingMode: mode === "meeting",
    onCycleMode: () => {
      cycleMode();
      const next = useModeStore.getState().mode;
      showToast(`Switched to ${next.charAt(0).toUpperCase() + next.slice(1)} mode`, "info");
    },
    onSelectCueIndex: handleSelectCueIndex,
    onStepCue: handleStepCue,
    onSetTool: setActiveTool,
    onOpenCommandPalette: () => setSearchOpen((o) => !o),
    onToggleTaskMode: () => setTaskModeOpen((o) => !o),
    onToggleSnapToGrid: () =>
      setSnapEnabled((s) => {
        showToast(!s ? "Snap-to-Grid enabled (20px)" : "Snap-to-Grid disabled", "info");
        return !s;
      }),
    onOpenNewWindow: handleOpenNewWindow,
    onDuplicateSelected: handleDuplicateSelected,
    onUndo: undo,
    onRedo: redo,
    onDeleteSelected: () => {
      if (readOnly) return;
      if (selectedEdgeId) {
        deleteEdge(selectedEdgeId);
        setSelectedEdgeId(null);
        showToast("Link removed", "info", { actionLabel: "Undo", onAction: undo });
      }
      if (selectedIds.size > 0) {
        const count = selectedIds.size;
        deleteNodes(Array.from(selectedIds));
        clearSelection();
        showToast(
          count === 1 ? "Card deleted" : `${count} cards deleted`,
          "info",
          { actionLabel: "Undo", onAction: undo }
        );
      }
    },
    onZoomToFit: () => void zoomToFit(),
    onResetZoom: () => setCamera((c) => ({ ...c, zoom: 1 })),
    onStartPresentation: () => {
      if (frames.length > 0) setPresentIdx(0);
    },
    onEscape: () => {
      if (searchOpen || contextMenu || inspectingTask || presentIdx !== null) {
        setSearchOpen(false);
        setContextMenu(null);
        setInspectingTask(null);
        setPresentIdx(null);
        return;
      }
      if (shareOpen || timeTravelOpen || variableDrawerOpen || edgeFlowOpenForId) {
        setShareOpen(false);
        setTimeTravelOpen(false);
        setVariableDrawerOpen(false);
        setEdgeFlowOpenForId(null);
        return;
      }
      if (mode === "focus") {
        setMode("corporate");
        return;
      }
      setActiveTool("select");
      clearSelection();
      setArrowSourceNodeId(null);
      connectRef.current = null;
      controllerRef.current?.updateRenderInputs({ connectingFrom: null });
    },
  });

  const handleWheelZoom = useCallback(
    (e: WheelEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const factor = Math.exp(-e.deltaY * 0.0016);
      setCamera((c) =>
        zoomAtPoint(c, { x: e.clientX - rect.left, y: e.clientY - rect.top }, factor)
      );
    },
    [setCamera]
  );

  const handleWheelPan = useCallback(
    (e: WheelEvent) => {
      setCamera((c) => panByScreenDelta(c, -e.deltaX, -e.deltaY));
    },
    [setCamera]
  );

  useWheelIsolation({
    containerRef,
    enabled: !showMobileMode,
    wheelMode: "pan",
    onZoom: handleWheelZoom,
    onPan: handleWheelPan,
  });

  // Right-panel mutual exclusion: opening Comments auto-closes Inspector (selection/edge)
  const handleToggleComments = useCallback(() => {
    setCommentsOpen((prev) => {
      const next = !prev;
      if (next) {
        clearSelection();
        setSelectedEdgeId(null);
      }
      return next;
    });
  }, [clearSelection, setSelectedEdgeId]);

  // Selecting a node/edge auto-closes CommentsDrawer so right panels never overlap
  useEffect(() => {
    if (commentsOpen && (selectedIds.size > 0 || selectedEdgeId !== null)) {
      setCommentsOpen(false);
    }
  }, [commentsOpen, selectedIds, selectedEdgeId]);

  const handleInsertCloudStencil = useCallback(
    (stencil: CloudStencil) => {
      if (readOnly) return;
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        useCameraStore.getState().camera
      );
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const now = Date.now();
      const id = `node-${crypto.randomUUID().slice(0, 8)}`;
      const stencilNode: MarkdownNodeData = {
        id,
        type: "markdown",
        x: snapEnabled ? snapToGrid(center.x - stencil.defaultWidth * 0.5) : center.x - stencil.defaultWidth * 0.5,
        y: snapEnabled ? snapToGrid(center.y - stencil.defaultHeight * 0.5) : center.y - stencil.defaultHeight * 0.5,
        width: stencil.defaultWidth,
        height: stencil.defaultHeight,
        zIndex: maxZ + 1,
        title: stencil.name,
        color: stencil.defaultColor,
        tags: ["stencil", stencil.category, stencil.id],
        markdown: `### ${stencil.name}\n\n${stencil.description}`,
        createdAt: now,
        updatedAt: now,
      };
      upsertNodesBatch([stencilNode]);
      selectNode(id, false);
      showToast(`Added stencil: ${stencil.name}`, "success");
    },
    [readOnly, viewportSize, snapshot.nodes, snapEnabled, upsertNodesBatch, selectNode, showToast]
  );

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const world = screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, camera);
    const hitEdge = hitTestEdge(world, snapshot.edges, nodesById, routedEdges, 10 / camera.zoom);
    if (hitEdge) {
      setSelectedEdgeId(hitEdge.id);
      setContextMenu({ kind: "edge", screenX: e.clientX, screenY: e.clientY, edge: hitEdge });
      return;
    }
    setContextMenu({
      kind: "canvas",
      screenX: e.clientX,
      screenY: e.clientY,
      worldX: world.x,
      worldY: world.y,
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    setContextMenu(null);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const world = screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, camera);
    pointerWorldRef.current = world;

    if (e.button === 1 || activeTool === "pan") {
      panStateRef.current = { lastX: e.clientX, lastY: e.clientY };
      return;
    }

    if (activeTool === "arrow") {
      setArrowSourceNodeId(null);
      return;
    }

    if (activeTool === "ink") {
      if (readOnly) return;
      if (stylusOnlyInk && e.pointerType === "touch") return;
      activeStrokeRef.current = [{ x: world.x, y: world.y, pressure: e.pressure || 0.5 }];
      controllerRef.current?.updateRenderInputs({
        activeStrokePoints: activeStrokeRef.current,
        pointerWorld: world,
      });
      return;
    }

    const creationTools: NodeType[] = [
      "sticky",
      "markdown",
      "checklist",
      "miniapp",
      "pdf",
      "video",
      "code",
      "kanban",
      "frame",
      "gantt",
      "table",
      "chart",
      "mindmap",
      "decision",
    ];
    if (creationTools.includes(activeTool as NodeType)) {
      if (readOnly) {
        setActiveTool("select");
        return;
      }
      const x = snapEnabled ? snapToGrid(world.x - 140) : world.x - 140;
      const y = snapEnabled ? snapToGrid(world.y - 100) : world.y - 100;
      const created = createNode(activeTool as NodeType, x, y);
      if (created) selectNode(created.id, false);
      setActiveTool("select");
      return;
    }

    const hitEdge = hitTestEdge(world, snapshot.edges, nodesById, routedEdges, 10 / camera.zoom);
    if (hitEdge) {
      setSelectedEdgeId(hitEdge.id);
      return;
    }

    clearSelection();
    marqueeRef.current = { startX: world.x, startY: world.y, endX: world.x, endY: world.y };
    controllerRef.current?.updateRenderInputs({ marquee: marqueeRef.current });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const world = screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, camera);
    pointerWorldRef.current = world;
    provider.current?.updateCursor(world);

    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.lastX;
      const dy = e.clientY - panStateRef.current.lastY;
      panStateRef.current = { lastX: e.clientX, lastY: e.clientY };
      setCamera((c) => panByScreenDelta(c, dx, dy));
      return;
    }

    if (dragNodesRef.current && !readOnly) {
      const d = dragNodesRef.current;
      const dx = (e.clientX - d.startScreenX) / camera.zoom;
      const dy = (e.clientY - d.startScreenY) / camera.zoom;

      if (d.items.length === 1 && !snapEnabled) {
        const item = d.items[0]!;
        const dragged = nodesById.get(item.id);
        if (dragged) {
          const siblings = snapshot.nodes.filter((n) => n.id !== item.id && n.type !== "frame");
          const snapRes = computeSnapGuides(
            item.origX + dx,
            item.origY + dy,
            dragged.width,
            dragged.collapsed ? 38 : dragged.height,
            siblings,
            6 / Math.max(0.5, camera.zoom)
          );
          snapGuidesRef.current = snapRes.guides;
          controllerRef.current?.updateRenderInputs({ snapGuides: snapRes.guides });
          patchNodesPositions([{ id: item.id, x: snapRes.snappedX, y: snapRes.snappedY }]);
          return;
        }
      }

      snapGuidesRef.current = [];
      controllerRef.current?.updateRenderInputs({ snapGuides: [] });
      patchNodesPositions(
        d.items.map((item) => ({
          id: item.id,
          x: snapEnabled ? snapToGrid(item.origX + dx) : item.origX + dx,
          y: snapEnabled ? snapToGrid(item.origY + dy) : item.origY + dy,
        }))
      );
      return;
    }

    if (resizeNodeRef.current && !readOnly) {
      const r = resizeNodeRef.current;
      const dw = (e.clientX - r.startScreenX) / camera.zoom;
      const dh = (e.clientY - r.startScreenY) / camera.zoom;
      const nextW = Math.max(160, r.origW + dw);
      const nextH = Math.max(110, r.origH + dh);
      patchNode(r.id, {
        width: snapEnabled ? snapToGrid(nextW) : nextW,
        height: snapEnabled ? snapToGrid(nextH) : nextH,
      });
      return;
    }

    if (activeStrokeRef.current) {
      activeStrokeRef.current.push({ x: world.x, y: world.y, pressure: e.pressure || 0.5 });
      controllerRef.current?.updateRenderInputs({
        activeStrokePoints: activeStrokeRef.current,
        pointerWorld: world,
      });
      return;
    }

    if (connectRef.current || arrowSourceNodeId) {
      controllerRef.current?.updateRenderInputs({ pointerWorld: world });
      return;
    }

    if (marqueeRef.current) {
      marqueeRef.current.endX = world.x;
      marqueeRef.current.endY = world.y;
      controllerRef.current?.updateRenderInputs({ marquee: marqueeRef.current });
    }
  };

  const handlePointerUp = async () => {
    panStateRef.current = null;
    dragNodesRef.current = null;
    resizeNodeRef.current = null;
    if (snapGuidesRef.current.length > 0) {
      snapGuidesRef.current = [];
      controllerRef.current?.updateRenderInputs({ snapGuides: [] });
    }
    if (connectRef.current) {
      connectRef.current = null;
      controllerRef.current?.updateRenderInputs({ connectingFrom: null });
    }

    if (activeStrokeRef.current) {
      const raw = activeStrokeRef.current;
      activeStrokeRef.current = null;
      controllerRef.current?.updateRenderInputs({ activeStrokePoints: null });
      if (!readOnly && raw.length >= 2) {
        const processed = await spatialWorker.current?.processInk(raw, 1.4, 3, 5).catch(() => null);
        addStroke({
          id: `stroke-${crypto.randomUUID().slice(0, 8)}`,
          color: inkColor,
          width: 5,
          opacity: 1,
          points: processed?.smoothed ?? raw,
          zIndex: snapshot.strokes.length + 100,
          createdAt: Date.now(),
        });
        if (raw.length >= 5) {
          const shape = await spatialWorker.current?.recognizeShape(raw).catch(() => null);
          if (shape && shape.kind !== "freehand" && shape.confidence >= 0.72) {
            if (
              autoShapeInk &&
              shape.kind === "rectangle" &&
              shape.width >= 60 &&
              shape.height >= 40
            ) {
              const card = createNode("sticky", shape.x, shape.y);
              if (card) {
                patchNode(card.id, {
                  width: Math.max(180, Math.round(shape.width)),
                  height: Math.max(120, Math.round(shape.height)),
                  title: "Auto-Shape Card",
                });
                showToast(
                  `Converted rectangle → Card (${Math.round(shape.confidence * 100)}%)`,
                  "success"
                );
              }
            } else if (autoShapeInk && shape.kind === "line") {
              const fromHit = await spatialWorker.current?.hitTest(shape.start.x, shape.start.y).catch(() => null);
              const toHit = await spatialWorker.current?.hitTest(shape.end.x, shape.end.y).catch(() => null);
              if (fromHit && toHit && fromHit !== toHit) {
                upsertEdge({
                  id: `edge-${crypto.randomUUID().slice(0, 8)}`,
                  fromNodeId: fromHit,
                  toNodeId: toHit,
                  fromSide: "auto",
                  toSide: "auto",
                  color: "#38bdf8",
                  dashed: false,
                  style: "orthogonal",
                  strokeWidth: 2.5,
                  arrowHead: "end",
                  animated: true,
                  animationStyle: "flow",
                  label: "",
                });
                showToast("Snapped line → Animated Arrow", "success");
              }
            }
          }
        }
      }
    }

    if (marqueeRef.current) {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      controllerRef.current?.updateRenderInputs({ marquee: null });
      const ids = await spatialWorker.current
        ?.viewportCull(
          Math.min(m.startX, m.endX),
          Math.min(m.startY, m.endY),
          Math.max(m.startX, m.endX),
          Math.max(m.startY, m.endY)
        )
        .catch(() => []);
      if (ids && ids.length > 0) {
        selectMultiple(ids);
      }
    }
  };

  // Layout & organize actions
  const animateUpdates = useCallback(
    (targets: CanvasNode[], nextPositions: { id: string; x: number; y: number }[]) => {
      if (readOnly) return;
      cancelLayoutAnimRef.current?.();
      const targetMap = new Map(nextPositions.map((p) => [p.id, p]));
      const transitions = targets
        .map((n) => {
          const dest = targetMap.get(n.id);
          return dest ? { id: n.id, fromX: n.x, fromY: n.y, toX: dest.x, toY: dest.y } : null;
        })
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      if (transitions.length === 0) return;
      if (lowPower) {
        patchNodesPositions(transitions.map((t) => ({ id: t.id, x: t.toX, y: t.toY })));
        return;
      }
      cancelLayoutAnimRef.current = animateNodesToPositions(
        transitions,
        (frameUpdates) => patchNodesPositions(frameUpdates),
        { durationMs: 420, staggerMs: 20 }
      );
    },
    [readOnly, lowPower, patchNodesPositions]
  );

  const handleAlign = useCallback(
    (alignMode: AlignMode) => {
      animateUpdates(selectedNodes, alignNodes(selectedNodes, alignMode));
    },
    [selectedNodes, animateUpdates]
  );

  const handleDistribute = useCallback(
    (axis: DistributeAxis) => {
      animateUpdates(selectedNodes, distributeNodes(selectedNodes, axis));
    },
    [selectedNodes, animateUpdates]
  );

  const handleAutoArrange = useCallback(async () => {
    if (readOnly) return;
    const targets =
      selectedNodes.length >= 2
        ? selectedNodes.filter((n) => n.type !== "frame")
        : snapshot.nodes.filter((n) => n.type !== "frame");
    if (targets.length === 0) return;

    const targetIds = new Set(targets.map((n) => n.id));
    const relevantEdges = snapshot.edges
      .filter((e) => targetIds.has(e.fromNodeId) && targetIds.has(e.toNodeId))
      .map((e) => ({ from_id: e.fromNodeId, to_id: e.toNodeId, label: e.label ?? "" }));

    const worker = spatialWorker.current;
    if (worker) {
      const positions = await worker
        .autoOrganizeDag(
          targets.map((n) => ({
            id: n.id,
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.collapsed ? 38 : n.height,
          })),
          relevantEdges,
          96,
          44
        )
        .catch(() => []);
      if (positions.length > 0) {
        animateUpdates(targets, positions);
        showToast(`Organized ${targets.length} cards`, "accent");
        return;
      }
    }
    animateUpdates(targets, autoArrangeGrid(targets, 32));
  }, [readOnly, selectedNodes, snapshot.nodes, snapshot.edges, spatialWorker, animateUpdates, showToast]);

  const handleWrapInFrame = useCallback(() => {
    if (readOnly) return;
    const nonFrames = selectedNodes.filter((n) => n.type !== "frame");
    const bounds = computeWrapFrameBounds(nonFrames, 44);
    if (!bounds) return;
    const frame = createNode("frame", bounds.x, bounds.y);
    if (!frame) return;
    patchNode(frame.id, {
      width: bounds.width,
      height: bounds.height,
      title: `Section ${frames.length + 1}`,
    });
    selectNode(frame.id, false);
    showToast("Wrapped selection in a new Frame", "success");
  }, [readOnly, selectedNodes, createNode, patchNode, frames.length, selectNode, showToast]);

  const handleInsertTemplateHere = useCallback(
    (tplId: TemplateId) => {
      if (readOnly) return;
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        camera
      );
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const { nodes, edges, variables } = buildTemplatePayload(
        tplId,
        center.x - 520,
        center.y - 320,
        maxZ + 1,
        frames.length
      );
      upsertNodesBatch(nodes);
      for (const edge of edges) upsertEdge(edge);
      if (variables && crdtDoc.current) {
        for (const v of variables) crdtDoc.current.setVariable(v, "local");
      }
      selectMultiple(nodes.map((n) => n.id));
      showToast(`Inserted template (${nodes.length} cards)`, "success");
    },
    [
      readOnly,
      viewportSize,
      camera,
      snapshot.nodes,
      frames.length,
      upsertNodesBatch,
      upsertEdge,
      crdtDoc,
      selectMultiple,
      showToast,
    ]
  );

  const handleDeleteVariable = useCallback(
    (name: string) => {
      if (readOnly) return;
      crdtDoc.current?.deleteVariable(name, "local");
    },
    [readOnly, crdtDoc]
  );

  const handleRequestDrawArrow = useCallback(
    (fromNodeId: string) => {
      setActiveTool("arrow");
      setArrowSourceNodeId(fromNodeId);
      showToast("Click a target card to draw an arrow (Esc to cancel)", "accent");
    },
    [setActiveTool, showToast]
  );

  const handleCreateSuiteCard = useCallback(
    (type: NodeType, miniAppKind?: MiniAppKind) => {
      if (readOnly) return;
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        camera
      );
      const offset = (snapshot.nodes.length % 5) * 24;
      const created = createNode(type, center.x - 200 + offset, center.y - 150 + offset, miniAppKind);
      if (created) {
        selectNode(created.id, false);
        showToast(`Added ${created.title}`, "success");
      }
    },
    [readOnly, viewportSize, camera, snapshot.nodes.length, createNode, selectNode, showToast]
  );

  const handleQuickAddTask = useCallback(
    (text: string, priority: TaskPriority) => {
      if (readOnly) return;
      const existingChecklist = snapshot.nodes.find(
        (n): n is ChecklistNodeData => n.type === "checklist"
      );
      if (existingChecklist) {
        patchNode(existingChecklist.id, {
          items: [
            ...existingChecklist.items,
            { id: crypto.randomUUID(), text, done: false, priority },
          ],
        });
      } else {
        const center = screenToWorld(
          { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
          camera
        );
        const created = createNode("checklist", center.x - 150, center.y - 140);
        if (created) {
          patchNode(created.id, {
            title: "Board Tasks",
            items: [{ id: crypto.randomUUID(), text, done: false, priority }],
          });
        }
      }
      setStreakActions((s) => Math.min(20, s + 1));
    },
    [readOnly, snapshot.nodes, patchNode, viewportSize, camera, createNode]
  );

  const handleQuickCaptureNote = useCallback(
    (title: string, text: string) => {
      if (readOnly) return;
      const offset = (snapshot.nodes.length % 6) * 40;
      const created = createNode("sticky", 120 + offset, 120 + offset);
      if (created) patchNode(created.id, { title, text });
    },
    [readOnly, snapshot.nodes.length, createNode, patchNode]
  );

  const handleSpawnMiniApp = useCallback(
    (kind: MiniAppKind) => {
      if (readOnly) return;
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        camera
      );
      const created = createNode("miniapp", center.x - 155, center.y - 175, kind);
      if (created) {
        selectNode(created.id, false);
        showToast(`Spawned ${created.title}`, "accent");
      }
    },
    [readOnly, viewportSize, camera, createNode, selectNode, showToast]
  );

  const handleExportJson = useCallback(() => {
    const json = exportBoardToJson(snapshot);
    downloadBlob(new Blob([json], { type: "application/json" }), `${roomId}.velocanvas.json`);
    showToast("Saved lossless JSON backup", "success");
  }, [snapshot, roomId, showToast]);

  const handleImportJsonFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || readOnly) return;
      const text = await file.text();
      const parsed = parseBoardJson(text);
      if (!parsed) {
        showToast("Invalid VeloCanvas JSON backup file", "info");
        return;
      }
      upsertNodesBatch(parsed.nodes);
      for (const edge of parsed.edges) upsertEdge(edge);
      for (const stroke of parsed.strokes) addStroke(stroke);
      showToast(`Imported ${parsed.nodes.length} cards & ${parsed.edges.length} arrows`, "success");
    },
    [readOnly, upsertNodesBatch, upsertEdge, addStroke, showToast]
  );

  const handleExportSlides = useCallback(() => {
    if (frames.length === 0) {
      showToast("Add at least one Frame to export a slide deck", "info");
      return;
    }
    const exportNodes: ExportableNode[] = snapshot.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      title: n.title,
      color: n.color,
      text: n.type === "sticky" ? n.text : undefined,
      markdown: n.type === "markdown" ? n.markdown : undefined,
      code: n.type === "code" ? n.code : undefined,
      caption: n.type === "image" ? n.caption : undefined,
    }));
    const html = exportFramesToPrintableDeckHtml(frames, exportNodes, roomId);
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${roomId}-deck.html`);
    showToast(`Exported ${frames.length} slide${frames.length === 1 ? "" : "s"} (printable deck)`, "success");
  }, [frames, snapshot.nodes, roomId, showToast]);

  const handleBringEveryoneToMe = useCallback(() => {
    const cam = useCameraStore.getState().camera;
    workshopRef.current?.broadcastBringEveryone({
      x: cam.x,
      y: cam.y,
      zoom: cam.zoom,
      senderName: localUser.name,
    });
    showToast("Brought everyone to your current viewport", "accent");
  }, [localUser.name, showToast]);

  const handleToggleWorkshopTimer = useCallback(() => {
    setWorkshopTimerOpen((open) => !open);
  }, []);

  const commitImportResult = useCallback(
    (result: ImportResult) => {
      if (readOnly) return;
      if (result.nodes.length === 0) {
        setImportError(result.warnings[0] ?? "No importable nodes found.");
        setImportWarnings(result.warnings);
        return;
      }
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        useCameraStore.getState().camera
      );
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const { nodes, edges } = convertImportResultToCanvas(
        result,
        center.x - 240,
        center.y - 160,
        maxZ + 1
      );
      upsertNodesBatch(nodes);
      for (const edge of edges) upsertEdge(edge);
      selectMultiple(nodes.map((n) => n.id));
      setImportError(null);
      setImportWarnings(result.warnings);
      setImportText("");
      setImportModalOpen(false);
      showToast(
        `Imported ${result.source}: ${nodes.length} card${nodes.length === 1 ? "" : "s"}, ${edges.length} edge${edges.length === 1 ? "" : "s"}`,
        "success"
      );
    },
    [readOnly, viewportSize.width, viewportSize.height, snapshot.nodes, upsertNodesBatch, upsertEdge, selectMultiple, showToast]
  );

  const handleApplyBoardImport = useCallback(() => {
    setImportError(null);
    const result = detectAndImportBoard(importText, importFormat);
    commitImportResult(result);
  }, [importText, importFormat, commitImportResult]);

  const handleImportBoardFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      e.target.value = "";
      if (!fileList || fileList.length === 0 || readOnly) return;
      setImportError(null);

      const mdFiles: Array<{ path: string; content: string }> = [];
      for (let i = 0; i < fileList.length; i += 1) {
        const f = fileList[i];
        if (!f) continue;
        if (/\.md$|\.markdown$|\.txt$/i.test(f.name) && fileList.length > 1) {
          mdFiles.push({ path: f.name, content: await f.text() });
        }
      }
      if (mdFiles.length > 0) {
        commitImportResult(importMarkdownFolder(mdFiles));
        return;
      }

      const file = fileList[0];
      if (!file) return;
      const content = await file.text();
      let format: ImportFormatMode = importFormat;
      if (format === "auto") {
        if (/\.excalidraw$/i.test(file.name)) format = "excalidraw";
        else if (/\.mmd$|\.mermaid$/i.test(file.name)) format = "mermaid";
        else if (/\.md$|\.markdown$/i.test(file.name)) format = "markdown";
      }
      commitImportResult(detectAndImportBoard(content, format));
    },
    [readOnly, importFormat, commitImportResult]
  );

  const handleArrowNodeClick = useCallback(
    (nodeId: string) => {
      if (readOnly) return;
      if (!arrowSourceNodeId) {
        setArrowSourceNodeId(nodeId);
        return;
      }
      if (arrowSourceNodeId === nodeId) {
        setArrowSourceNodeId(null);
        return;
      }
      const newEdgeId = `edge-${crypto.randomUUID().slice(0, 8)}`;
      upsertEdge({
        id: newEdgeId,
        fromNodeId: arrowSourceNodeId,
        toNodeId: nodeId,
        fromSide: "auto",
        toSide: "auto",
        label: "",
        color: "#38bdf8",
        dashed: false,
        animated: true,
        animationStyle: "flow",
        style: "orthogonal",
        arrowHead: "end",
        strokeWidth: 2,
      });
      setArrowSourceNodeId(null);
      setSelectedEdgeId(newEdgeId);
      setActiveTool("select");
    },
    [readOnly, arrowSourceNodeId, upsertEdge, setSelectedEdgeId, setActiveTool]
  );

  const handleOpenInsights = useCallback(async () => {
    const worker = spatialWorker.current;
    if (!worker) return;
    const layoutNodes = snapshot.nodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.collapsed ? 38 : n.height,
    }));
    const layoutEdges = snapshot.edges.map((e) => ({
      from_id: e.fromNodeId,
      to_id: e.toNodeId,
      label: e.label ?? "",
    }));
    const todayIso = new Date().toISOString().slice(0, 10);
    const taskInputs: { done: boolean; priority: string; overdue: boolean }[] = [];
    for (const n of snapshot.nodes) {
      if (n.type === "checklist") {
        for (const item of n.items) {
          taskInputs.push({
            done: item.done,
            priority: item.priority ?? "med",
            overdue: Boolean(item.dueDate && item.dueDate < todayIso),
          });
        }
      } else if (n.type === "kanban") {
        for (const col of n.columns) {
          for (const card of col.cards) {
            taskInputs.push({
              done: card.done ?? /done|shipped|complete/i.test(col.title),
              priority: card.priority ?? "med",
              overdue: Boolean(card.dueDate && card.dueDate < todayIso),
            });
          }
        }
      }
    }
    const [analytics, topo] = await Promise.all([
      worker.analyzeBoard(layoutNodes, layoutEdges, taskInputs).catch(() => null),
      worker.topologicalSortBoard(layoutNodes, layoutEdges).catch(() => null),
    ]);
    if (analytics) setBoardAnalytics(analytics);
    if (topo) setBoardTopo(topo);
    setInsightsOpen(true);
  }, [snapshot.nodes, snapshot.edges, spatialWorker]);

  const handleResolveOverlaps = useCallback(async () => {
    if (readOnly) return;
    const targets = snapshot.nodes.filter((n) => n.type !== "frame");
    if (targets.length <= 1) return;
    const resolved = await spatialWorker.current
      ?.resolveOverlaps(
        targets.map((n) => ({
          id: n.id,
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.collapsed ? 38 : n.height,
        })),
        24
      )
      .catch(() => []);
    if (resolved && resolved.length > 0) {
      animateUpdates(targets, resolved);
      showToast(`Separated overlapping cards (${resolved.length})`, "success");
    }
  }, [readOnly, snapshot.nodes, spatialWorker, animateUpdates, showToast]);

  // Exact binary Yjs Time-Travel checkpoint handlers (IndexedDB only)
  const handleSaveCheckpoint = useCallback(
    async (label: string) => {
      const doc = crdtDoc.current;
      if (!doc) return;
      try {
        const update = doc.encodeStateAsUpdate();
        await checkpointStore.save(roomId, label, update, {
          nodes: snapshot.nodes.length,
          edges: snapshot.edges.length,
          strokes: snapshot.strokes.length,
        });
        await refreshCheckpoints();
        showToast(`Saved checkpoint: ${label}`, "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to save checkpoint", "info");
      }
    },
    [crdtDoc, checkpointStore, roomId, snapshot, refreshCheckpoints, showToast]
  );

  const handleRestoreCheckpoint = useCallback(
    async (cp: CheckpointMeta) => {
      if (readOnly) {
        showToast("Read-only mode: restore disabled", "info");
        return;
      }
      try {
        const bytes = await checkpointStore.loadBinary(cp.id);
        if (!bytes) {
          showToast("Checkpoint binary not found in IndexedDB", "info");
          return;
        }
        replaceFromYjsSnapshot(bytes);
        showToast(`Restored checkpoint: ${cp.label}`, "accent");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to restore checkpoint", "info");
      }
    },
    [readOnly, checkpointStore, replaceFromYjsSnapshot, showToast]
  );

  const handleDeleteCheckpoint = useCallback(
    async (id: string) => {
      if (readOnly) return;
      await checkpointStore.remove(id);
      await refreshCheckpoints();
    },
    [readOnly, checkpointStore, refreshCheckpoints]
  );

  const handlePropagateDataFlow = useCallback(async () => {
    if (readOnly) return;
    const count = await runAutoDataFlow();
    if (count > 0) {
      showToast(`Data-Flow updated ${count} connected card${count === 1 ? "" : "s"}`, "success");
    } else {
      showToast("Connect a Checklist or Counter → Counter/Calculator to flow data", "info");
    }
  }, [readOnly, runAutoDataFlow, showToast]);

  const handleEvaluateExpression = useCallback(
    async (expr: string): Promise<{ ok: boolean; formatted: string }> => {
      const worker = spatialWorker.current;
      if (!worker) return { ok: false, formatted: "Error" };
      try {
        const res = await worker.evaluateExpression(expr);
        return { ok: res.ok, formatted: res.ok ? res.formatted : res.error ?? "Error" };
      } catch {
        return { ok: false, formatted: "Error" };
      }
    },
    [spatialWorker]
  );

  // Cue rule handlers (team rules in Yjs, private rules exclusively in IndexedDB)
  const handleSaveTeamRule = useCallback(
    (rule: CallCueRule) => {
      if (readOnly) return;
      const teamRule: CallCueRule = { ...rule, visibility: "team" };
      delete teamRule.privateNotes;
      upsertTeamCueRule(teamRule);
      upsertMeetingRule(teamRule);
      void privateCueStore.remove(roomId, localUser.id, rule.id).catch(() => undefined);
    },
    [readOnly, upsertTeamCueRule, upsertMeetingRule, privateCueStore, roomId, localUser.id]
  );

  const handleDeleteTeamRule = useCallback(
    (ruleId: string) => {
      if (readOnly) return;
      deleteTeamCueRule(ruleId);
      deleteMeetingRule(ruleId);
    },
    [readOnly, deleteTeamCueRule, deleteMeetingRule]
  );

  const handleSavePrivateRule = useCallback(
    async (rule: CallCueRule) => {
      const privateRule: CallCueRule = { ...rule, visibility: "private" };
      await privateCueStore.upsert(roomId, localUser.id, privateRule);
      upsertMeetingRule(privateRule);
      if (!readOnly) {
        deleteTeamCueRule(rule.id);
      }
    },
    [privateCueStore, roomId, localUser.id, upsertMeetingRule, readOnly, deleteTeamCueRule]
  );

  const handleDeletePrivateRule = useCallback(
    async (ruleId: string) => {
      await privateCueStore.remove(roomId, localUser.id, ruleId);
      deleteMeetingRule(ruleId);
    },
    [privateCueStore, roomId, localUser.id, deleteMeetingRule]
  );

  const handleSpawnActionCards = useCallback(
    (cards: CanvasNode[], rules?: CallCueRule[]) => {
      if (readOnly) return;
      if (cards.length > 0) upsertNodesBatch(cards);
      if (rules && rules.length > 0) {
        for (const r of rules) {
          if (r.visibility === "private") {
            void handleSavePrivateRule(r);
          } else {
            handleSaveTeamRule(r);
          }
        }
      }
      showToast(`Inserted ${cards.length} card${cards.length === 1 ? "" : "s"}`, "success");
    },
    [readOnly, upsertNodesBatch, handleSavePrivateRule, handleSaveTeamRule, showToast]
  );

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 || e.touches.length === 3) {
      multiTapRef.current = {
        count: e.touches.length,
        startedAt: performance.now(),
        moved: false,
      };
    }
    if (e.touches.length === 2) {
      const t1 = e.touches[0]!;
      const t2 = e.touches[1]!;
      pinchRef.current = {
        p1: { x: t1.clientX, y: t1.clientY },
        p2: { x: t2.clientX, y: t2.clientY },
      };
    }
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (multiTapRef.current) multiTapRef.current.moved = true;
      if (e.touches.length === 2 && pinchRef.current) {
        const t1 = e.touches[0]!;
        const t2 = e.touches[1]!;
        const currP1 = { x: t1.clientX, y: t1.clientY };
        const currP2 = { x: t2.clientX, y: t2.clientY };
        const prev = pinchRef.current;
        pinchRef.current = { p1: currP1, p2: currP2 };

        const worker = spatialWorker.current;
        const cam = useCameraStore.getState().camera;
        if (worker && ready) {
          void worker
            .solvePinchZoom(prev.p1, prev.p2, currP1, currP2, cam.x, cam.y, cam.zoom, 0.05, 4.0)
            .then((next) => {
              if (next && Number.isFinite(next.zoom)) {
                setCamera({ x: next.x, y: next.y, zoom: next.zoom });
              }
            })
            .catch(() => undefined);
        }
      }
    },
    [spatialWorker, ready, setCamera]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 0 && multiTapRef.current) {
        const tap = multiTapRef.current;
        multiTapRef.current = null;
        if (!readOnly && !tap.moved && performance.now() - tap.startedAt < 260) {
          if (tap.count === 2) {
            undo();
            showToast("2-Finger Tap: Undo", "info");
          } else if (tap.count === 3) {
            redo();
            showToast("3-Finger Tap: Redo", "info");
          }
        }
      }
      if (e.touches.length < 2) pinchRef.current = null;
    },
    [readOnly, undo, redo, showToast]
  );

  const commandActions = useMemo<CommandAction[]>(
    () => [
      {
        id: "mode-corporate",
        label: "Switch to Corporate Clean Mode",
        hint: "Distraction-free enterprise workspace",
        run: () => setMode("corporate"),
      },
      {
        id: "mode-focus",
        label: "Switch to Focus Mode",
        hint: "Dim other cards & start a Pomodoro sprint",
        run: () => {
          if (selectedNodes[0]) setFocusTargetNodeId(selectedNodes[0].id);
          setMode("focus");
        },
      },
      {
        id: "mode-meeting",
        label: "Switch to Meeting Co-Pilot Mode",
        hint: "Live call bar, cues & private cues window",
        run: () => setMode("meeting"),
      },
      {
        id: "dag-organize",
        label: "DAG Auto-Organize",
        hint: "Arrange cards by arrow flow & label spacing (Rust/WASM)",
        run: () => void handleAutoArrange(),
      },
      {
        id: "rust-insights",
        label: "Board Insights & DAG Health",
        hint: "Analyze clusters, cycles, overlaps & task velocity in Rust",
        run: () => void handleOpenInsights(),
      },
      {
        id: "rust-overlaps",
        label: "Resolve Card Overlaps",
        hint: "Separate overlapping cards with AABB physics",
        run: () => void handleResolveOverlaps(),
      },
      {
        id: "rust-dataflow",
        label: "Run Data-Flow Propagation",
        hint: "Propagate Checklist % & Counter values along arrows",
        run: () => void handlePropagateDataFlow(),
      },
      {
        id: "time-travel",
        label: "Version history",
        hint: "Save or restore exact binary Yjs snapshots",
        run: () => setTimeTravelOpen(true),
      },
      {
        id: "share-dialog",
        label: "Share Read-Only Link",
        hint: "Create or revoke expiring viewer share links",
        run: () => setShareOpen(true),
      },
      {
        id: "open-comments",
        label: "Open Comments & @mentions",
        hint: "Threaded discussions on cards",
        run: handleToggleComments,
      },
      {
        id: "new-window",
        label: "Open Blank Board in New Window",
        shortcut: "Shift+N",
        run: handleOpenNewWindow,
      },
      {
        id: "toggle-tasks",
        label: "Toggle Global Task Mode",
        shortcut: "T",
        run: () => setTaskModeOpen((o) => !o),
      },
      {
        id: "spawn-calc",
        label: "Spawn Calculator Mini-App",
        run: () => handleSpawnMiniApp("calculator"),
      },
      {
        id: "spawn-timer",
        label: "Spawn Focus Timer Mini-App",
        run: () => handleSpawnMiniApp("timer"),
      },
      {
        id: "spawn-slider",
        label: "Add Parameter Slider",
        hint: "Two-way named numeric inputs for formulas & charts",
        run: () => handleCreateSuiteCard("miniapp", "slider"),
      },
      {
        id: "spawn-gantt",
        label: "Add Gantt Timeline",
        hint: "Schedule bars, progress & dependencies",
        run: () => handleCreateSuiteCard("gantt"),
      },
      {
        id: "spawn-table",
        label: "Add Live Table",
        hint: "Spreadsheet rows, summaries & formula columns",
        run: () => handleCreateSuiteCard("table"),
      },
      {
        id: "spawn-chart",
        label: "Add Live Chart / KPI",
        hint: "Bar, line, donut, progress & KPI widgets",
        run: () => handleCreateSuiteCard("chart"),
      },
      {
        id: "spawn-mindmap",
        label: "Add Mind-Map",
        hint: "Branching brainstorm tree & outline",
        run: () => handleCreateSuiteCard("mindmap"),
      },
      {
        id: "spawn-decision",
        label: "Add Decision Gate",
        hint: "Options matrix, pros/cons & approval stamp",
        run: () => handleCreateSuiteCard("decision"),
      },
      {
        id: "open-variables",
        label: "Open Variables Drawer (fx)",
        hint: "Inspect and live-edit named board variables",
        run: () => setVariableDrawerOpen(true),
      },
      {
        id: "insert-live-workflow",
        label: "Insert Template: Connected Live Workflow",
        hint: "Slider ↔ ROI Calc → KPI Chart, Checklist ↔ Gantt & Decision Gate",
        run: () => handleInsertTemplateHere("connected-live-workflow"),
      },
      {
        id: "zoom-fit",
        label: "Zoom to Fit Board",
        shortcut: "Shift+1",
        run: () => void zoomToFit(),
      },
      {
        id: "export-json",
        label: "Export Lossless JSON Backup",
        run: handleExportJson,
      },
      {
        id: "export-slides",
        label: "Export Slides (Printable Deck)",
        hint: "Export Presentation Frames as a landscape PDF-ready deck",
        run: handleExportSlides,
      },
      {
        id: "import-board",
        label: "Import Miro / Excalidraw / Mermaid",
        hint: "Upload or paste diagrams and markdown folders",
        run: () => {
          if (!readOnly) setImportModalOpen(true);
        },
      },
      {
        id: "workshop-bring-all",
        label: "Bring Everyone to Me",
        hint: "Broadcast your current viewport to collaborators",
        run: handleBringEveryoneToMe,
      },
      {
        id: "workshop-timer",
        label: "Facilitator Timer & Dot Voting",
        hint: "Toggle shared countdown timer and anonymous voting",
        run: handleToggleWorkshopTimer,
      },
      {
        id: "mobile-view",
        label: "Switch to Mobile Companion View",
        run: () => setViewModeOverride("mobile"),
      },
      ...(mode === "meeting"
        ? allCueRules
            .filter((r) => r.enabled)
            .map((rule, idx) => ({
              id: `cue:${rule.id}`,
              label: `Cue ${idx + 1}: ${rule.label}`,
              hint: rule.phrases.slice(0, 3).join(", ") || "Timer trigger",
              run: () => {
                selectCue(rule.id);
                handleFlyToNodeId(rule.targetNodeId);
              },
            }))
        : []),
      ...BOARD_TEMPLATES.map((tpl) => ({
        id: `tpl:${tpl.id}`,
        label: `New Window: ${tpl.name}`,
        hint: tpl.description,
        run: () => handleOpenTemplateInNewWindow(tpl.id),
      })),
    ],
    [
      setMode,
      selectedNodes,
      setFocusTargetNodeId,
      handleAutoArrange,
      handleOpenInsights,
      handleResolveOverlaps,
      handlePropagateDataFlow,
      handleOpenNewWindow,
      handleSpawnMiniApp,
      handleCreateSuiteCard,
      handleInsertTemplateHere,
      zoomToFit,
      handleExportJson,
      handleExportSlides,
      readOnly,
      handleBringEveryoneToMe,
      handleToggleWorkshopTimer,
      handleToggleComments,
      mode,
      allCueRules,
      selectCue,
      handleFlyToNodeId,
      handleOpenTemplateInNewWindow,
    ]
  );

  // Task Detail Modal draft resolution
  const activeTaskDraft = useMemo<TaskDetailDraft | null>(() => {
    if (!inspectingTask) return null;
    const node = nodesById.get(inspectingTask.nodeId);
    if (!node) return null;
    if (inspectingTask.kind === "checklist" && node.type === "checklist") {
      const item = node.items.find((i) => i.id === inspectingTask.itemId);
      if (!item) return null;
      return {
        sourceLabel: `Cross-List · ${node.title}`,
        title: item.text,
        done: item.done,
        priority: item.priority ?? "med",
        notes: item.notes ?? "",
        dueDate: item.dueDate ?? "",
        assignee: item.assignee ?? "",
        subtasks: item.subtasks ?? [],
        tags: item.tags ?? [],
      };
    }
    if (inspectingTask.kind === "kanban" && node.type === "kanban") {
      const col = node.columns.find((c) => c.id === inspectingTask.colId);
      const card = col?.cards.find((c) => c.id === inspectingTask.cardId);
      if (!col || !card) return null;
      return {
        sourceLabel: `Kanban · ${node.title} / ${col.title}`,
        title: card.title,
        done: card.done ?? false,
        priority: card.priority ?? "med",
        notes: card.notes ?? "",
        dueDate: card.dueDate ?? "",
        assignee: card.assignee ?? "",
        subtasks: card.subtasks ?? [],
        tags: card.tags ?? [],
      };
    }
    return null;
  }, [inspectingTask, nodesById]);

  const handleUpdateInspectedTask = useCallback(
    (updated: TaskDetailDraft) => {
      if (readOnly || !inspectingTask) return;
      const node = nodesById.get(inspectingTask.nodeId);
      if (!node) return;
      if (inspectingTask.kind === "checklist" && node.type === "checklist") {
        patchNode(node.id, {
          items: node.items.map((item) =>
            item.id === inspectingTask.itemId
              ? {
                  ...item,
                  text: updated.title,
                  done: updated.done,
                  priority: updated.priority,
                  notes: updated.notes,
                  dueDate: updated.dueDate,
                  assignee: updated.assignee,
                  subtasks: updated.subtasks,
                  tags: updated.tags,
                }
              : item
          ),
        });
      } else if (inspectingTask.kind === "kanban" && node.type === "kanban") {
        patchNode(node.id, {
          columns: node.columns.map((col) =>
            col.id === inspectingTask.colId
              ? {
                  ...col,
                  cards: col.cards.map((card) =>
                    card.id === inspectingTask.cardId
                      ? {
                          ...card,
                          title: updated.title,
                          done: updated.done,
                          priority: updated.priority,
                          notes: updated.notes,
                          dueDate: updated.dueDate,
                          assignee: updated.assignee,
                          subtasks: updated.subtasks,
                          tags: updated.tags,
                        }
                      : card
                  ),
                }
              : col
          ),
        });
      }
    },
    [readOnly, inspectingTask, nodesById, patchNode]
  );

  const handleDeleteInspectedTask = useCallback(() => {
    if (readOnly || !inspectingTask) return;
    const node = nodesById.get(inspectingTask.nodeId);
    if (!node) return;
    if (inspectingTask.kind === "checklist" && node.type === "checklist") {
      patchNode(node.id, {
        items: node.items.filter((i) => i.id !== inspectingTask.itemId),
      });
    } else if (inspectingTask.kind === "kanban" && node.type === "kanban") {
      patchNode(node.id, {
        columns: node.columns.map((col) =>
          col.id === inspectingTask.colId
            ? { ...col, cards: col.cards.filter((c) => c.id !== inspectingTask.cardId) }
            : col
        ),
      });
    }
    setInspectingTask(null);
  }, [readOnly, inspectingTask, nodesById, patchNode]);

  if (showMobileMode) {
    return (
      <TransferProvider
        nodes={snapshot.nodes}
        edges={snapshot.edges}
        variables={boardVariables}
        bindingErrors={dataFlow.bindingErrors}
        executeTransfer={dataFlow.executeTransfer}
        updateVariable={dataFlow.updateVariable}
        deleteVariable={handleDeleteVariable}
        unlinkBinding={dataFlow.unlinkBinding}
        toggleBindingMode={dataFlow.toggleBindingMode}
        onRequestDrawArrow={handleRequestDrawArrow}
        readOnly={readOnly}
      >
        <MobileWorkspace
          roomId={roomId}
          localUser={localUser}
          status={status}
          peers={peers}
          nodes={snapshot.nodes}
          backend={workerBackend}
          readOnly={readOnly}
          evaluateExpression={handleEvaluateExpression}
          onRecognizeShape={(pts) =>
            spatialWorker.current?.recognizeShape(pts).catch(() => null) ?? Promise.resolve(null)
          }
          onClassifySwipe={(dx, dy, dtMs) =>
            spatialWorker.current?.classifySwipe(dx, dy, dtMs).catch(() => null) ??
            Promise.resolve(null)
          }
          onOpenShare={() => setShareOpen(true)}
          onPatchNode={patchNode}
          onQuickAddTask={handleQuickAddTask}
          onQuickCaptureNote={handleQuickCaptureNote}
          onSpawnMiniApp={handleSpawnMiniApp}
          onInspectChecklistTask={(nodeId, itemId) =>
            setInspectingTask({ kind: "checklist", nodeId, itemId })
          }
          onInspectKanbanCard={(nodeId, colId, cardId) =>
            setInspectingTask({ kind: "kanban", nodeId, colId, cardId })
          }
          onUpdateUserName={updateUserName}
          onOpenNewWindow={handleOpenNewWindow}
          onOpenTemplateInNewWindow={handleOpenTemplateInNewWindow}
          onSwitchToDesktop={() => setViewModeOverride("desktop")}
        />
        <TaskDetailModal
          task={activeTaskDraft}
          readOnly={readOnly}
          onClose={() => setInspectingTask(null)}
          onChange={handleUpdateInspectedTask}
          onDelete={handleDeleteInspectedTask}
        />
        <ShareDialog
          open={shareOpen}
          boardId={roomId}
          readOnly={readOnly}
          onClose={() => setShareOpen(false)}
        />
        <SendViaArrowPopover />
      </TransferProvider>
    );
  }

  const focusNodeTitle = focusTargetNodeId
    ? nodesById.get(focusTargetNodeId)?.title ?? null
    : selectedNodes[0]?.title ?? null;

  const cueStageVisible = mode === "meeting" && presentIdx === null && !showTabletShell;
  const workshopToolkitVisible = workshopTimerOpen || workshopTimerState.running || voteModeActive;
  const sandboxBannerVisible = (isSandboxMode || authExpired) && !readOnly && presentIdx === null;

  const workspaceSurface = (
    <div
      ref={containerRef}
      aria-label="Workspace Canvas"
      data-engine-backend={workerBackend}
      data-workspace-mode={mode}
      data-low-power={lowPower ? "true" : "false"}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => void handlePointerUp()}
      onContextMenu={handleCanvasContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={`vc-canvas-lock relative w-full h-full overflow-hidden os-canvas-bg select-none ${
        activeTool === "pan"
          ? "cursor-grab active:cursor-grabbing"
          : activeTool === "ink" || activeTool === "arrow"
            ? "cursor-crosshair"
            : "cursor-default"
      }`}
    >
      <input
        ref={jsonImportRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void handleImportJsonFile(e)}
      />

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
      <canvas
        ref={staticLayerCanvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />

      <NodeOverlayLayer
        camera={camera}
        nodesById={nodesById}
        visibleNodeIds={visibleNodeIds}
        selectedNodeIds={selectedIds}
        blobStore={blobStore}
        taskFocusMode={taskModeOpen && taskFocusMode}
        focusTargetNodeId={mode === "focus" ? focusTargetNodeId : null}
        readOnly={readOnly}
        boardId={roomId}
        maxMountedDomNodes={getMaxMountedDomNodes()}
        evaluateExpression={handleEvaluateExpression}
        arrowSourceNodeId={arrowSourceNodeId}
        arrowToolActive={activeTool === "arrow"}
        onSelect={(id, additive) => selectNode(id, additive)}
        onArrowNodeClick={handleArrowNodeClick}
        onMoveStart={(id, e) => {
          if (readOnly) return;
          const targetIds = selectedIds.has(id) ? Array.from(selectedIds) : [id];
          const items = targetIds
            .map((nid) => nodesById.get(nid))
            .filter((n): n is CanvasNode => n !== undefined && !n.locked)
            .map((n) => ({ id: n.id, origX: n.x, origY: n.y }));
          if (items.length === 0) return;
          dragNodesRef.current = { startScreenX: e.clientX, startScreenY: e.clientY, items };
        }}
        onResizeStart={(id, e) => {
          if (readOnly) return;
          const n = nodesById.get(id);
          if (!n) return;
          resizeNodeRef.current = {
            id,
            startScreenX: e.clientX,
            startScreenY: e.clientY,
            origW: n.width,
            origH: n.height,
          };
        }}
        onConnectStart={(id, side) => {
          if (readOnly) return;
          connectRef.current = { fromNodeId: id, fromSide: side };
          controllerRef.current?.updateRenderInputs({
            connectingFrom: { nodeId: id, side },
          });
        }}
        onConnectEnd={(targetId, targetSide) => {
          const src = connectRef.current;
          connectRef.current = null;
          controllerRef.current?.updateRenderInputs({ connectingFrom: null });
          if (readOnly || !src || src.fromNodeId === targetId) return;
          const newEdgeId = `edge-${crypto.randomUUID().slice(0, 8)}`;
          upsertEdge({
            id: newEdgeId,
            fromNodeId: src.fromNodeId,
            toNodeId: targetId,
            fromSide: src.fromSide,
            toSide: targetSide,
            label: "",
            color: "#38bdf8",
            dashed: false,
            animated: true,
            animationStyle: "flow",
            style: "orthogonal",
            arrowHead: "end",
            strokeWidth: 2,
          });
          setSelectedEdgeId(newEdgeId);
        }}
        onPatch={patchNode}
        onDuplicate={(id) => {
          if (readOnly) return;
          const cloned = duplicateNodes([id]);
          if (cloned.length > 0) selectMultiple(cloned);
        }}
        onDelete={(id) => {
          if (readOnly) return;
          deleteNodes([id]);
          clearSelection();
        }}
        onNodeContextMenu={(node, e) => {
          setContextMenu({ kind: "node", screenX: e.clientX, screenY: e.clientY, node });
        }}
        onInspectChecklistTask={(nodeId, itemId) =>
          setInspectingTask({ kind: "checklist", nodeId, itemId })
        }
        onInspectKanbanCard={(nodeId, colId, cardId) =>
          setInspectingTask({ kind: "kanban", nodeId, colId, cardId })
        }
      />

      {/* World-space SVG overlay for clickable reactive arrow flow & error pills */}
      {camera.zoom >= 0.25 && boundEdges.length > 0 && (
        <svg
          aria-label="Reactive arrow binding badges"
          className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
          style={{ zIndex: 2 }}
        >
          <g transform={`scale(${camera.zoom}) translate(${-camera.x}, ${-camera.y})`}>
            {boundEdges.map((edge) => {
              const from = nodesById.get(edge.fromNodeId);
              const to = nodesById.get(edge.toNodeId);
              if (!from || !to) return null;
              const bindings = edge.bindings ?? [];
              if (bindings.length === 0) return null;
              const mid = getEdgeMidpoint(edge, from, to, routedEdges.get(edge.id));
              const hasError = bindings.some((b) => Boolean(b.error));
              const hasTwoWay = bindings.some((b) => b.mode === "two-way");
              const single = bindings.length === 1 ? bindings[0]! : null;
              const linkedVar = single?.variableName ? boardVariables[single.variableName] : undefined;
              const pillText = hasError
                ? "Error"
                : single?.variableName && linkedVar
                  ? `${single.variableName} = ${formatNumberCompact(linkedVar.value)} ${single.mode === "two-way" ? "↔" : "→"}`
                  : single?.variableName
                    ? `${single.variableName} ${single.mode === "two-way" ? "↔" : "→"}`
                    : `${bindings.length} link${bindings.length === 1 ? "" : "s"} ${hasTwoWay ? "↔" : "→"}`;
              const invScale = 1 / Math.max(0.4, camera.zoom);
              return (
                <foreignObject
                  key={edge.id}
                  x={mid.x - 100 * invScale}
                  y={mid.y - 18 * invScale}
                  width={200 * invScale}
                  height={36 * invScale}
                  className="overflow-visible pointer-events-none"
                >
                  <div className="w-full h-full flex items-center justify-center pointer-events-none">
                    <button
                      type="button"
                      data-edge-flow-pill={edge.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setEdgeFlowOpenForId(edge.id);
                        setVariableDrawerOpen(false);
                      }}
                      style={{ transform: `scale(${invScale})` }}
                      title={
                        hasError
                          ? "Click to inspect binding error & tip"
                          : "Click to inspect live arrow bindings"
                      }
                      className={`pointer-events-auto inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-mono font-semibold shadow-md backdrop-blur-md transition-transform hover:scale-105 ${
                        hasError
                          ? "border-rose-500/70 bg-rose-50 dark:bg-rose-950/90 text-rose-800 dark:text-rose-200"
                          : selectedEdgeId === edge.id
                            ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                            : "border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)]"
                      }`}
                    >
                      {hasError && <AlertTriangle className="w-2.5 h-2.5 text-amber-600 dark:text-amber-300 shrink-0" aria-hidden="true" />}
                      <span>{pillText}</span>
                    </button>
                  </div>
                </foreignObject>
              );
            })}
          </g>
        </svg>
      )}

      {wasmError && (
        <div
          role="alert"
          className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)] px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/50 text-xs font-semibold text-[var(--vc-danger)] shadow-xl"
        >
          {wasmError}
        </div>
      )}

      {autoDetectedLowPower && lowPower && !lowPowerBannerDismissed && (
        <div
          role="status"
          className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)] flex items-center gap-3 px-4 py-1.5 rounded-full os-popover border border-emerald-500/40 text-xs os-text-primary shadow-lg"
        >
          <Gauge className="w-3.5 h-3.5 text-[var(--vc-success)] shrink-0" />
          <span>Low-Power Mode enabled for smooth performance on this device.</span>
          <button
            type="button"
            onClick={() => setLowPower(false)}
            className="text-[var(--vc-accent)] hover:underline font-semibold"
          >
            Turn off
          </button>
          <button
            type="button"
            aria-label="Dismiss low-power notice"
            onClick={dismissLowPowerBanner}
            className="os-text-muted hover:text-[var(--vc-text)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTool === "arrow" && (
        <div
          style={{ borderColor: "color-mix(in srgb, var(--vc-accent) 50%, transparent)" }}
          className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)] px-4 py-1.5 rounded-full os-popover border text-xs font-medium text-[var(--vc-accent)] pointer-events-none"
        >
          {arrowSourceNodeId
            ? "Click a target card to complete the arrow (Esc to cancel)"
            : "Arrow Tool: Click a source card, then click a target card"}
        </div>
      )}

      {presentIdx === null && mode !== "focus" && (
        <>
          <TopBar
            headerRef={topBarRef}
            roomId={roomId}
            localUser={localUser}
            status={status}
            peers={peers}
            openTaskCount={openTaskCount}
            taskModeOpen={taskModeOpen}
            readOnly={readOnly}
            mode={mode}
            lowPower={lowPower}
            companySegment={companySegment}
            xpHudEnabled={xpHudEnabled}
            onSelectMode={(next) => {
              if (next === "focus" && selectedNodes[0]) {
                setFocusTargetNodeId(selectedNodes[0].id);
              }
              setMode(next);
            }}
            onToggleLowPower={() => setLowPower(!lowPower)}
            onSelectCompanySegment={setCompanySegment}
            onOpenShare={() => setShareOpen(true)}
            onOpenMeeting={() => setMode(mode === "meeting" ? "corporate" : "meeting")}
            onUpdateUserName={updateUserName}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCommandPalette={() => setSearchOpen(true)}
            onToggleTaskMode={() => setTaskModeOpen((o) => !o)}
            onOpenNewWindow={handleOpenNewWindow}
            onOpenTemplateInNewWindow={handleOpenTemplateInNewWindow}
            onInsertTemplateHere={handleInsertTemplateHere}
            onAutoOrganizeBoard={() => void handleAutoArrange()}
            onUndo={undo}
            onRedo={redo}
            onZoomToFit={() => void zoomToFit()}
            onStartPresentation={() => frames.length > 0 && setPresentIdx(0)}
            onExportMarkdown={() => {
              const md = exportBoardToMarkdown(snapshot);
              downloadBlob(new Blob([md], { type: "text/markdown" }), `${roomId}.md`);
              showToast("Exported Markdown (.md)", "success");
            }}
            onExportSvg={() => {
              const svg = exportBoardToSvg(snapshot);
              downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${roomId}.svg`);
              showToast("Exported Vector (.svg)", "success");
            }}
            onExportPng={() => {
              void exportBoardToPng(snapshot).then((blob) => {
                downloadBlob(blob, `${roomId}.png`);
                showToast("Exported High-DPI (.png)", "success");
              });
            }}
            onExportJson={handleExportJson}
            onImportJson={() => jsonImportRef.current?.click()}
            onOpenImportModal={() => setImportModalOpen(true)}
            onExportSlides={handleExportSlides}
            onBringEveryoneToMe={handleBringEveryoneToMe}
            onToggleWorkshopTimer={handleToggleWorkshopTimer}
            onSpawnStressTest={() => {
              if (readOnly) return;
              spawnTenThousandStressNodes();
              showToast("Added 10,000 test cards", "accent");
            }}
            onOpenInsights={() => void handleOpenInsights()}
            onResolveOverlaps={() => void handleResolveOverlaps()}
            onSwitchToMobile={() => setViewModeOverride("mobile")}
            followingPeerId={followingPeerId}
            onToggleFollowPeer={(cid) => setFollowingPeerId(followingPeerId === cid ? null : cid)}
            hyperfocusActive={false}
            onToggleHyperfocus={() => {
              if (soundEnabled) playOsSound("focus", true);
              const target =
                selectedNodes[0] ?? snapshot.nodes.find((n) => n.type !== "frame") ?? null;
              if (target) setFocusTargetNodeId(target.id);
              setMode("focus");
            }}
            openCommentCount={openCommentCount}
            onToggleComments={handleToggleComments}
            variableCount={variableCount}
            variableDrawerOpen={variableDrawerOpen}
            onToggleVariablesDrawer={() => {
              setVariableDrawerOpen((o) => !o);
              setEdgeFlowOpenForId(null);
            }}
            onOpenTimeTravel={() => setTimeTravelOpen(true)}
            onPropagateDataFlow={() => void handlePropagateDataFlow()}
            autoShapeInk={autoShapeInk}
            onToggleAutoShapeInk={() => setAutoShapeInk((v) => !v)}
            stylusOnlyInk={stylusOnlyInk}
            onToggleStylusOnlyInk={() => setStylusOnlyInk((v) => !v)}
            onCopyViewOnlyLink={() => setShareOpen(true)}
            theme={theme}
            onToggleTheme={() =>
              setTheme(theme === "dark" ? "light" : theme === "light" ? "amoled" : "dark")
            }
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled(!soundEnabled)}
            level={gamification?.level ?? 1}
            totalXp={gamification?.total_xp ?? 0}
            onOpenQuests={() => setQuestsOpen(true)}
            showDevTools={devUi}
          />

          <Toolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            inkColor={inkColor}
            onInkColorChange={setInkColor}
            snapToGridEnabled={snapEnabled}
            onToggleSnapToGrid={() => setSnapEnabled((s) => !s)}
            onInsertCloudStencil={handleInsertCloudStencil}
            onCreateCard={handleCreateSuiteCard}
            onUndo={undo}
            onRedo={redo}
            readOnly={readOnly}
            primaryTools={companyProfile.primaryTools}
          />

          {selectionToolbarAnchor && !readOnly && (
            <FloatingSelectionToolbar
              selectedCount={selectedNodes.length}
              isLocked={selectedNodes.every((n) => Boolean(n.locked))}
              anchorX={selectionToolbarAnchor.x}
              anchorY={selectionToolbarAnchor.y}
              readOnly={readOnly}
              onChangeColor={(hex) => {
                for (const node of selectedNodes) {
                  patchNode(node.id, { color: hex });
                }
              }}
              onToggleLock={() => {
                const nextLocked = !selectedNodes.every((n) => Boolean(n.locked));
                for (const node of selectedNodes) {
                  patchNode(node.id, { locked: nextLocked });
                }
              }}
              onDuplicate={handleDuplicateSelected}
              onDelete={() => {
                const count = selectedNodes.length;
                deleteNodes(selectedNodes.map((n) => n.id));
                clearSelection();
                showToast(
                  count === 1 ? "Card deleted" : `${count} cards deleted`,
                  "info",
                  { actionLabel: "Undo", onAction: undo }
                );
              }}
              onAutoOrganize={() => void handleAutoArrange()}
            />
          )}

          <TaskModeDrawer
            open={taskModeOpen}
            nodes={snapshot.nodes}
            focusCanvas={taskFocusMode}
            readOnly={readOnly}
            onToggleFocusCanvas={() => setTaskFocusMode((f) => !f)}
            onClose={() => setTaskModeOpen(false)}
            onPatchNode={patchNode}
            onQuickAddTask={handleQuickAddTask}
            onJumpToNode={jumpToNode}
            onInspectChecklistTask={(nodeId, itemId) =>
              setInspectingTask({ kind: "checklist", nodeId, itemId })
            }
            onInspectKanbanCard={(nodeId, colId, cardId) =>
              setInspectingTask({ kind: "kanban", nodeId, colId, cardId })
            }
          />

          {!variableDrawerOpen && (
            <Inspector
              selectedNodes={selectedNodes}
              selectedEdge={selectedEdge}
              readOnly={readOnly}
              onPatchNode={patchNode}
              onDeleteNodes={(ids) => {
                deleteNodes(ids);
                clearSelection();
              }}
              onDuplicateNodes={(ids) => {
                const cloned = duplicateNodes(ids);
                if (cloned.length > 0) selectMultiple(cloned);
              }}
              onAlign={handleAlign}
              onDistribute={handleDistribute}
              onAutoArrange={() => void handleAutoArrange()}
              onWrapInFrame={handleWrapInFrame}
              onBringToFront={(id) => {
                const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
                patchNode(id, { zIndex: maxZ + 1 });
              }}
              onSendToBack={(id) => {
                const minZ = snapshot.nodes
                  .filter((n) => n.type !== "frame")
                  .reduce((m, n) => Math.min(m, n.zIndex), 2);
                patchNode(id, { zIndex: Math.max(1, minZ - 1) });
              }}
              onUpdateEdge={upsertEdge}
              onDeleteEdge={(id) => {
                deleteEdge(id);
                setSelectedEdgeId(null);
              }}
            />
          )}

          {!variableDrawerOpen && activeFlowEdge && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed right-3 bottom-16 z-[var(--vc-z-drawer)] w-72 vc-animate-slide-right"
            >
              <EdgeFlowInspector
                edge={activeFlowEdge}
                onClose={() => {
                  setEdgeFlowOpenForId(null);
                  setSelectedEdgeId(null);
                }}
              />
            </div>
          )}

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed bottom-3 right-3 z-[var(--vc-z-hud)] hidden sm:flex items-center gap-1 p-1 rounded-2xl os-glass border shadow-lg"
          >
            <button
              type="button"
              onClick={() =>
                setCamera((c) => {
                  const nextZoom = Math.max(0.2, c.zoom / 1.2);
                  const cx = c.x + viewportSize.width / (2 * c.zoom);
                  const cy = c.y + viewportSize.height / (2 * c.zoom);
                  return {
                    x: cx - viewportSize.width / (2 * nextZoom),
                    y: cy - viewportSize.height / (2 * nextZoom),
                    zoom: nextZoom,
                  };
                })
              }
              aria-label="Zoom out"
              className="w-9 h-9 rounded-xl os-surface-btn text-[15px] font-semibold flex items-center justify-center"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => void zoomToFit()}
              className="px-3 h-9 rounded-xl os-surface-btn text-[13px] font-medium"
            >
              See all
            </button>
            <button
              type="button"
              onClick={() =>
                setCamera((c) => {
                  const nextZoom = Math.min(3, c.zoom * 1.2);
                  const cx = c.x + viewportSize.width / (2 * c.zoom);
                  const cy = c.y + viewportSize.height / (2 * c.zoom);
                  return {
                    x: cx - viewportSize.width / (2 * nextZoom),
                    y: cy - viewportSize.height / (2 * nextZoom),
                    zoom: nextZoom,
                  };
                })
              }
              aria-label="Zoom in"
              className="w-9 h-9 rounded-xl os-surface-btn text-[15px] font-semibold flex items-center justify-center"
            >
              +
            </button>
            {devUi && (
              <span className="ml-1 px-2 text-[11px] font-mono os-text-muted inline-flex items-center gap-1">
                <Cpu className="w-3 h-3 text-[var(--vc-accent)]" />
                Rust/WASM · {visibleNodeIds.length}/{snapshot.nodes.length} ·{" "}
                {Math.round(camera.zoom * 100)}% · {frameTimeMs.toFixed(1)}ms
              </span>
            )}
          </div>

          {!cueStageVisible && (
            <Minimap
              nodes={snapshot.nodes}
              peers={peers}
              camera={camera}
              viewportWidth={viewportSize.width}
              viewportHeight={viewportSize.height}
              onNavigate={(wx, wy) => {
                setCamera((c) => ({
                  ...c,
                  x: wx - viewportSize.width / (2 * c.zoom),
                  y: wy - viewportSize.height / (2 * c.zoom),
                }));
              }}
            />
          )}
        </>
      )}

      {/* Meeting Co-Pilot overlays */}
      {mode === "meeting" && presentIdx === null && (
        <>
          <CallDock
            boardId={roomId}
            nodes={snapshot.nodes}
            onFlyToNode={handleFlyToNodeId}
            onSpawnActionCards={handleSpawnActionCards}
            onSaveTeamRule={handleSaveTeamRule}
            onDeleteTeamRule={handleDeleteTeamRule}
            onSavePrivateRule={handleSavePrivateRule}
            onDeletePrivateRule={handleDeletePrivateRule}
            spatialWorker={spatialWorker.current}
            wsProvider={signalBridge}
            localUserId={localUser.id}
            localUserName={localUser.name}
          />
          {!showTabletShell && (
            <CueStage
              nodes={snapshot.nodes}
              onFlyToNode={handleFlyToNodeId}
              onOpenPopout={() => setPopoutOpen(true)}
            />
          )}
          <PrivateCuePopout open={popoutOpen} onClose={() => setPopoutOpen(false)} />
        </>
      )}

      {readOnly && (
        <div
          role="status"
          className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] left-16 z-[var(--vc-z-hud)] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-semibold"
        >
          Read-Only Viewer Access
        </div>
      )}

      <ContextMenu
        menu={contextMenu}
        readOnly={readOnly}
        onClose={() => setContextMenu(null)}
        onCreateNodeAt={(type, wx, wy, miniKind) => {
          if (readOnly) return;
          const created = createNode(type, wx - 120, wy - 80, miniKind);
          if (created) selectNode(created.id, false);
        }}
        onAutoOrganize={() => void handleAutoArrange()}
        onZoomToFit={() => void zoomToFit()}
        onDuplicateNode={(id) => {
          if (readOnly) return;
          const cloned = duplicateNodes([id]);
          if (cloned.length > 0) selectMultiple(cloned);
        }}
        onDeleteNode={(id) => {
          if (readOnly) return;
          deleteNodes([id]);
          clearSelection();
        }}
        onPatchNode={patchNode}
        onBringToFront={(id) => {
          const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
          patchNode(id, { zIndex: maxZ + 1 });
        }}
        onSendToBack={(id) => {
          const minZ = snapshot.nodes
            .filter((n) => n.type !== "frame")
            .reduce((m, n) => Math.min(m, n.zIndex), 2);
          patchNode(id, { zIndex: Math.max(1, minZ - 1) });
        }}
        onUpdateEdge={upsertEdge}
        onDeleteEdge={(id) => {
          deleteEdge(id);
          setSelectedEdgeId(null);
        }}
      />

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        nodesById={nodesById}
        onSearch={(q) => spatialWorker.current?.search(q, 12) ?? Promise.resolve([])}
        onJumpToNode={jumpToNode}
        actions={commandActions}
      />

      <TaskDetailModal
        task={activeTaskDraft}
        readOnly={readOnly}
        onClose={() => setInspectingTask(null)}
        onChange={handleUpdateInspectedTask}
        onDelete={handleDeleteInspectedTask}
      />

      <Toast
        toast={toast}
        onPauseTimer={handleToastPause}
        onDismiss={dismissToast}
        bottomOffsetClass={mode === "focus" ? "bottom-24" : "bottom-5"}
      />

      <BoardInsightsModal
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        analytics={boardAnalytics}
        topo={boardTopo}
        backend={workerBackend}
        readOnly={readOnly}
        onResolveOverlaps={() => void handleResolveOverlaps()}
        onAutoOrganize={() => void handleAutoArrange()}
      />

      <HyperfocusOverlay
        active={mode === "focus"}
        focusTitle={focusNodeTitle}
        locked={focusTargetLocked}
        xpHudEnabled={xpHudEnabled}
        onToggleLockTarget={() => {
          setFocusTargetLocked((prev) => {
            const next = !prev;
            if (next) {
              const candidate =
                selectedNodes[0] ?? snapshot.nodes.find((n) => n.type !== "frame") ?? null;
              if (!candidate) return false;
              setFocusTargetNodeId(candidate.id);
            }
            return next;
          });
        }}
        onCenterTarget={() => {
          const cards = snapshot.nodes.filter((n) => n.type !== "frame");
          if (cards.length === 0) return;
          const idx = cards.findIndex((n) => n.id === focusTargetNodeId);
          const nextCard = cards[(idx + 1) % cards.length]!;
          setFocusTargetNodeId(nextCard.id);
          handleFlyToNodeId(nextCard.id);
        }}
        onToggleXpHud={(enabled) => setXpHudEnabled(enabled)}
        onSessionComplete={() => {
          setFocusMinutes((m) => m + 25);
          showToast("Focus sprint complete!", "success");
        }}
        onExit={() => setMode("corporate")}
      />

      <TimeTravelModal
        open={timeTravelOpen}
        onClose={() => setTimeTravelOpen(false)}
        checkpoints={checkpoints}
        readOnly={readOnly}
        onSaveCheckpoint={handleSaveCheckpoint}
        onRestoreCheckpoint={handleRestoreCheckpoint}
        onDeleteCheckpoint={handleDeleteCheckpoint}
      />

      <ShareDialog
        open={shareOpen}
        boardId={roomId}
        readOnly={readOnly}
        onClose={() => setShareOpen(false)}
      />

      <CommentsDrawer
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        nodes={snapshot.nodes}
        selectedNodeId={selectedNodes[0]?.id ?? null}
        authorName={localUser.name}
        readOnly={readOnly}
        onPatchNode={patchNode}
        onJumpToNode={(id) => {
          const target = nodesById.get(id);
          if (target) jumpToNode(target);
        }}
      />

      {gamification && mode === "focus" && xpHudEnabled && (
        <QuestHudModal
          open={questsOpen}
          onClose={() => setQuestsOpen(false)}
          gamification={gamification}
          theme={theme}
        />
      )}

      {(sandboxBannerVisible || workshopToolkitVisible || presentIdx !== null) && (
        <div
          aria-label="Bottom canvas HUD dock"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)] flex flex-col-reverse items-center gap-2 pointer-events-none max-w-[calc(100vw-2rem)] sm:max-w-[calc(100vw-28rem)]"
        >
          <SandboxBanner
            visible={sandboxBannerVisible}
            stacked
            boardTitle={roomId}
            companyTab={companySegment}
            pendingQueuedCount={pendingQueuedCount}
            expiredSession={authExpired}
            getSnapshotBase64={() => {
              const doc = crdtDoc.current;
              return doc ? toBase64(doc.encodeStateAsUpdate()) : null;
            }}
            onImported={({ boardId }) => {
              showToast("Saved board to workspace", "success");
              window.location.href = `/room/${encodeURIComponent(boardId)}`;
            }}
            onRequestSignIn={() => {
              window.location.href = "/";
            }}
          />

          {presentIdx !== null && (
            <PresentationMode
              frames={frames}
              currentIndex={presentIdx}
              stacked
              onChangeIndex={setPresentIdx}
              onExit={() => setPresentIdx(null)}
            />
          )}

          {workshopToolkitVisible && (
            <aside
              aria-label="Workshop Facilitator Toolkit"
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-2xl os-glass backdrop-blur-xl border shadow-2xl text-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--vc-accent)]">
                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                {formatTimerMs(workshopTimerState.remainingMs)}
              </span>
              {!workshopTimerState.running ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = workshopRef.current?.startTimer(120);
                      if (next) setWorkshopTimerState(next);
                    }}
                    className="px-2 py-0.5 rounded-lg os-surface-btn border text-[11px]"
                  >
                    2m
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = workshopRef.current?.startTimer(300);
                      if (next) setWorkshopTimerState(next);
                    }}
                    className="px-2 py-0.5 rounded-lg os-surface-btn border text-[11px]"
                  >
                    5m
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next =
                        workshopTimerState.remainingMs > 0
                          ? workshopRef.current?.resumeTimer()
                          : workshopRef.current?.startTimer(300);
                      if (next) setWorkshopTimerState(next);
                    }}
                    aria-label="Start facilitation timer"
                    className="p-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const next = workshopRef.current?.pauseTimer();
                    if (next) setWorkshopTimerState(next);
                  }}
                  aria-label="Pause facilitation timer"
                  className="p-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-400"
                >
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = workshopRef.current?.resetTimer();
                  if (next) setWorkshopTimerState(next);
                }}
                aria-label="Reset facilitation timer"
                className="p-1 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <div className="w-px h-4 os-divider" />

              <button
                type="button"
                aria-pressed={voteModeActive}
                onClick={() => setVoteModeActive((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold ${
                  voteModeActive
                    ? "bg-violet-500 text-slate-950"
                    : "os-surface-btn border text-violet-400"
                }`}
              >
                <Vote className="w-3 h-3" aria-hidden="true" />
                Dot Vote ({workshopRef.current?.getRemainingVotesFor() ?? 3})
              </button>
              {voteModeActive && selectedNodes[0] && !voteSummary.revealed && (
                <button
                  type="button"
                  onClick={() => {
                    const targetId = selectedNodes[0]?.id;
                    if (!targetId || !workshopRef.current) return;
                    const res = workshopRef.current.castVote(targetId);
                    if (res.ok) {
                      setVoteSummary(workshopRef.current.getVoteSummary());
                      showToast("Cast anonymous dot vote", "success");
                    } else {
                      showToast(res.reason === "vote_limit_reached" ? "No votes remaining" : "Voting closed", "info");
                    }
                  }}
                  className="px-2 py-0.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-[var(--vc-accent)] text-[11px] font-semibold"
                >
                  +1 Vote
                </button>
              )}
              {voteModeActive && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const summary = workshopRef.current?.revealVotes();
                      if (summary) setVoteSummary(summary);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 text-[11px]"
                  >
                    Reveal ({voteSummary.totalVotes})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      workshopRef.current?.resetVotes();
                      setVoteSummary({
                        revealed: false,
                        totalVotes: 0,
                        votesPerParticipantLimit: 3,
                        countsByNodeId: {},
                        votersByNodeId: {},
                      });
                    }}
                    className="px-2 py-0.5 rounded-lg os-surface-btn border text-[11px]"
                  >
                    Reset
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleBringEveryoneToMe}
                aria-label="Bring everyone to my viewport"
                title="Bring Everyone to Me"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 text-[11px]"
              >
                <Users className="w-3 h-3" aria-hidden="true" />
                Bring All
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkshopTimerOpen(false);
                  setVoteModeActive(false);
                }}
                aria-label="Close facilitator toolkit"
                className="p-1 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </aside>
          )}
        </div>
      )}

      <CanvasModalsHost
        open={importModalOpen}
        title="Import Miro / Excalidraw / Mermaid / Markdown"
        onClose={() => {
          setImportModalOpen(false);
          setImportError(null);
        }}
      >
        <div className="space-y-3 text-xs">
          <p className="text-slate-300">
            Paste JSON or diagram markup below, or upload files (<code>.json</code>,{" "}
            <code>.excalidraw</code>, <code>.mmd</code>, <code>.md</code>). HTML and unsafe links
            are sanitized automatically before inserting into the board.
          </p>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Import format">
            {(["auto", "miro", "excalidraw", "mermaid", "markdown"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                aria-pressed={importFormat === fmt}
                onClick={() => setImportFormat(fmt)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold capitalize ${
                  importFormat === fmt
                    ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] border-[var(--vc-accent)]"
                    : "os-surface-btn"
                }`}
              >
                {fmt}
              </button>
            ))}
            <button
              type="button"
              onClick={() => boardImportFileRef.current?.click()}
              className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-400 text-[11px] font-semibold"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              Upload Files
            </button>
            <input
              ref={boardImportFileRef}
              type="file"
              multiple
              accept=".json,.excalidraw,.mmd,.mermaid,.md,.markdown,.txt"
              className="hidden"
              onChange={(e) => void handleImportBoardFiles(e)}
            />
          </div>
          <label className="block">
            <span className="sr-only">Paste Miro JSON, Excalidraw JSON, Mermaid diagram, or Markdown</span>
            <textarea
              data-wheel-trap="true"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={8}
              placeholder={"flowchart LR\n  A[Idea] --> B[Plan]\n  B --> C[Ship]"}
              className="w-full rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3 font-mono text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)] overscroll-contain"
            />
          </label>
          {importError && (
            <p role="alert" className="text-rose-400 font-medium">
              {importError}
            </p>
          )}
          {importWarnings.length > 0 && (
            <ul className="list-disc pl-4 text-amber-400 space-y-0.5">
              {importWarnings.slice(0, 5).map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="px-3 py-1.5 rounded-lg os-surface-btn border font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={readOnly || !importText.trim()}
              onClick={handleApplyBoardImport}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--vc-accent)] hover:opacity-90 disabled:opacity-40 text-[var(--vc-accent-contrast)] font-semibold"
            >
              Import to Board
            </button>
          </div>
        </div>
      </CanvasModalsHost>
      <VariableDrawer
        open={variableDrawerOpen}
        onClose={() => setVariableDrawerOpen(false)}
      />

      <SendViaArrowPopover />
    </div>
  );

  const transferWrappedSurface = (
    <TransferProvider
      nodes={snapshot.nodes}
      edges={snapshot.edges}
      variables={boardVariables}
      bindingErrors={dataFlow.bindingErrors}
      executeTransfer={dataFlow.executeTransfer}
      updateVariable={dataFlow.updateVariable}
      deleteVariable={handleDeleteVariable}
      unlinkBinding={dataFlow.unlinkBinding}
      toggleBindingMode={dataFlow.toggleBindingMode}
      onRequestDrawArrow={handleRequestDrawArrow}
      readOnly={readOnly}
    >
      {workspaceSurface}
    </TransferProvider>
  );

  if (showTabletShell) {
    return (
      <TabletSplitShell
        title={`VeloCanvas · ${roomId}`}
        onPointerModeChange={(pointerMode) => setStylusOnlyInk(pointerMode === "pen")}
        leftRail={
          <div className="space-y-2 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Actions
            </div>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              disabled={readOnly}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 text-left"
            >
              <FileUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Import Board
            </button>
            <button
              type="button"
              onClick={handleExportSlides}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-left"
            >
              <Presentation className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              Export Slides
            </button>
            <button
              type="button"
              onClick={handleToggleWorkshopTimer}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-left"
            >
              <Users className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              Facilitator Toolkit
            </button>
            <button
              type="button"
              onClick={handleBringEveryoneToMe}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-left"
            >
              <Users className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              Bring All to Me
            </button>
          </div>
        }
        cueDeck={
          mode === "meeting" ? (
            <CueStage
              nodes={snapshot.nodes}
              onFlyToNode={handleFlyToNodeId}
              onOpenPopout={() => setPopoutOpen(true)}
            />
          ) : undefined
        }
      >
        {transferWrappedSurface}
      </TabletSplitShell>
    );
  }

  return <main className="w-screen h-screen overflow-hidden">{transferWrappedSurface}</main>;
}
