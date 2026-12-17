"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AnchorSide,
  CanvasNode,
  ChecklistNodeData,
  FrameNodeData,
  KanbanNodeData,
  MarkdownNodeData,
  MiniAppKind,
  NodeType,
  TaskPriority,
} from "@velocanvas/sync";
import { Cpu } from "lucide-react";
import {
  computeFitCamera,
  getVisibleWorldBounds,
  lerpCamera,
  panByScreenDelta,
  screenToWorld,
  zoomAtPoint,
  type CameraState,
  type Point2D,
} from "./camera";
import { renderCanvasFrame } from "./renderer";
import { animateNodesToPositions } from "./animations";
import {
  alignNodes,
  autoArrangeGrid,
  computeSnapGuides,
  computeWrapFrameBounds,
  distributeNodes,
  hitTestEdge,
  snapToGrid,
  type AlignMode,
  type DistributeAxis,
  type SnapGuideLine,
} from "./organize";
import {
  BOARD_TEMPLATES,
  buildTemplatePayload,
  isValidTemplateId,
  type TemplateId,
} from "./templates";
import { NodeOverlayLayer } from "../nodes/NodeOverlayLayer";
import { Toolbar, type ToolMode } from "../components/Toolbar";
import { TopBar } from "../components/TopBar";
import { Inspector } from "../components/Inspector";
import { CommandPalette, type CommandAction } from "../components/CommandPalette";
import { ContextMenu, type ContextMenuState } from "../components/ContextMenu";
import { PresentationMode } from "../components/PresentationMode";
import { TaskModeDrawer } from "../components/TaskModeDrawer";
import { TaskDetailModal, type TaskDetailDraft } from "../components/TaskDetailModal";
import { MobileWorkspace } from "../components/MobileWorkspace";
import { Minimap } from "../components/Minimap";
import { Toast, type ToastMessage } from "../components/Toast";
import { BoardInsightsModal } from "../components/BoardInsightsModal";
import { TimeTravelModal, type BoardCheckpoint } from "../components/TimeTravelModal";
import { CommentsDrawer } from "../components/CommentsDrawer";
import { HyperfocusOverlay } from "../components/HyperfocusOverlay";
import { QuestHudModal } from "../components/QuestHudModal";
import { playOsSound } from "./sfx";
import {
  solvePinchZoomLocal,
  type BoardAnalytics,
  type BoardTopoResult,
  computeGamificationLocal,
  type DataFlowNode,
} from "./rust-parity";
import { useWorkspace } from "../hooks/useWorkspace";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import {
  downloadBlob,
  exportBoardToJson,
  exportBoardToMarkdown,
  exportBoardToPng,
  exportBoardToSvg,
  parseBoardJson,
} from "../export/exporter";
import type { RoutedConnector } from "../workers/fallback-engine";

interface CanvasViewportProps {
  roomId: string;
}

type InspectingTaskRef =
  | { kind: "checklist"; nodeId: string; itemId: string }
  | { kind: "kanban"; nodeId: string; colId: string; cardId: string };

export function CanvasViewport({ roomId }: CanvasViewportProps) {
  // Read optional ?template=<id> query parameter when opened in a new window
  const initialTemplate = useMemo<TemplateId | null>(() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("template");
    return isValidTemplateId(raw) ? raw : null;
  }, []);

  const {
    snapshot,
    localUser,
    updateUserName,
    status,
    peers,
    workerBackend,
    blobStore,
    spatialWorker,
    provider,
    createNode,
    upsertNodesBatch,
    patchNode,
    patchNodesPositions,
    duplicateNodes,
    deleteNodes,
    upsertEdge,
    deleteEdge,
    addStroke,
    undo,
    redo,
    spawnTenThousandStressNodes,
  } = useWorkspace(roomId, initialTemplate);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 1280, height: 800 });
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [viewModeOverride, setViewModeOverride] = useState<"auto" | "mobile" | "desktop">("auto");
  const [camera, setCamera] = useState<CameraState>({ x: -120, y: -120, zoom: 1 });
  const [activeTool, setActiveTool] = useState<ToolMode>("select");
  const [inkColor, setInkColor] = useState("#38bdf8");
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [visibleNodeIds, setVisibleNodeIds] = useState<string[]>([]);
  const [routedEdges, setRoutedEdges] = useState<Map<string, RoutedConnector>>(new Map());
  const [frameTimeMs, setFrameTimeMs] = useState(3.8);
  const [searchOpen, setSearchOpen] = useState(false);
  const [taskModeOpen, setTaskModeOpen] = useState(false);
  const [taskFocusMode, setTaskFocusMode] = useState(false);
  const [presentIdx, setPresentIdx] = useState<number | null>(null);
  const [arrowSourceNodeId, setArrowSourceNodeId] = useState<string | null>(null);
  const [inspectingTask, setInspectingTask] = useState<InspectingTaskRef | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [boardAnalytics, setBoardAnalytics] = useState<BoardAnalytics | null>(null);
  const [boardTopo, setBoardTopo] = useState<BoardTopoResult | null>(null);
  const pinchRef = useRef<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>(null);
  const multiTapRef = useRef<{ count: number; startedAt: number; moved: boolean } | null>(null);
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [followingPeerId, setFollowingPeerId] = useState<number | null>(null);
  const [hyperfocusActive, setHyperfocusActive] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [timeTravelOpen, setTimeTravelOpen] = useState(false);
  const [checkpoints, setCheckpoints] = useState<BoardCheckpoint[]>([]);
  const [autoShapeInk, setAutoShapeInk] = useState(true);
  const [stylusOnlyInk, setStylusOnlyInk] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [questsOpen, setQuestsOpen] = useState(false);
  const [streakActions, setStreakActions] = useState(0);
  const [focusMinutes, setFocusMinutes] = useState(0);
  const [xpPop, setXpPop] = useState<{ id: number; text: string } | null>(null);
  const prevLevelRef = useRef<number>(1);
  const [animTimeSec, setAnimTimeSec] = useState(0);
  const [, setRenderTick] = useState(0);

  // Interactive gesture refs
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
  const flyAnimRef = useRef<number | null>(null);
  const cancelLayoutAnimRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedTheme = window.localStorage.getItem("adhdboard_theme");
      if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
      const savedSfx = window.localStorage.getItem("adhdboard_sfx");
      if (savedSfx === "false") setSoundEnabled(false);
    } catch {
      // ignore
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "view") setReadOnlyMode(true);
    try {
      const raw = window.localStorage.getItem(`adhdboard_checkpoints_${roomId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as BoardCheckpoint[];
        if (Array.isArray(parsed)) setCheckpoints(parsed.slice(0, 15));
      }
    } catch {
      // ignore
    }
  }, [roomId]);

  // Live "Follow Me" Peer Spotlight camera tracking
  useEffect(() => {
    if (followingPeerId === null) return;
    const peer = peers.find((p) => p.clientId === followingPeerId);
    if (!peer || !peer.cursor) return;
    setCamera((cam) => ({
      ...cam,
      x: viewportSize.width * 0.5 - peer.cursor!.x * cam.zoom,
      y: viewportSize.height * 0.5 - peer.cursor!.y * cam.zoom,
    }));
  }, [followingPeerId, peers, viewportSize.width, viewportSize.height]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.remove("dark", "light");
    document.documentElement.classList.add(theme);
    try {
      window.localStorage.setItem("adhdboard_theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Track Hyperfocus minutes for Rust XP engine
  useEffect(() => {
    if (!hyperfocusActive) return;
    const id = window.setInterval(() => setFocusMinutes((m) => m + 1), 60000);
    return () => window.clearInterval(id);
  }, [hyperfocusActive]);

  const triggerXpPop = useCallback(
    (label: string, sfx: "xp" | "pop" | "levelup" = "xp") => {
      setStreakActions((s) => Math.min(20, s + 1));
      setXpPop({ id: Date.now(), text: label });
      playOsSound(sfx, soundEnabled);
      window.setTimeout(() => setXpPop(null), 1400);
    },
    [soundEnabled]
  );

  // Live Rust-parity ADHD Gamification State
  const gamification = useMemo(() => {
    let completedTasks = 0;
    let highPrioDone = 0;
    for (const n of snapshot.nodes) {
      if (n.type === "checklist") {
        for (const item of n.items) {
          if (item.done) {
            completedTasks++;
            if (item.priority === "high") highPrioDone++;
          }
        }
      } else if (n.type === "kanban") {
        for (const col of n.columns) {
          for (const card of col.cards) {
            const done = card.done ?? /done|shipped|complete/i.test(col.title);
            if (done) {
              completedTasks++;
              if (card.priority === "high") highPrioDone++;
            }
          }
        }
      }
    }
    return computeGamificationLocal({
      completed_tasks: completedTasks,
      high_priority_done: highPrioDone,
      total_nodes: snapshot.nodes.length,
      total_edges: snapshot.edges.length,
      focus_minutes: focusMinutes,
      streak_actions: streakActions,
      rust_wasm_active: workerBackend === "rust-wasm",
    });
  }, [snapshot.nodes, snapshot.edges.length, focusMinutes, streakActions, workerBackend]);

  // Level-up celebration chime & toast
  useEffect(() => {
    if (gamification.level > prevLevelRef.current) {
      playOsSound("levelup", soundEnabled);
      setXpPop({ id: Date.now(), text: `LEVEL UP! Lv.${gamification.level} ${gamification.rank_title}` });
      window.setTimeout(() => setXpPop(null), 1800);
    }
    prevLevelRef.current = gamification.level;
  }, [gamification.level, gamification.rank_title, soundEnabled]);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"] = "info") => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Track recent rooms in localStorage for the v4 Workspace Hub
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

  const showMobileMode =
    viewModeOverride === "mobile" || (viewModeOverride === "auto" && isMobileViewport);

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

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? snapshot.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [selectedEdgeId, snapshot.edges]
  );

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
        count += lines.filter((l) => l.startsWith("- [ ] ")).length;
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

  // Detect mobile viewport
  useEffect(() => {
    const check = () => setIsMobileViewport(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setViewportSize({ width: rect.width, height: rect.height });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [showMobileMode]);

  // Over-the-line 60 FPS animation clock
  useEffect(() => {
    if (showMobileMode || (!hasAnimatedEdges && !arrowSourceNodeId)) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setAnimTimeSec((now - start) / 1000);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showMobileMode, hasAnimatedEdges, arrowSourceNodeId]);

  // Viewport culling via Rust/WASM R-tree Web Worker
  useEffect(() => {
    if (showMobileMode) return;
    let cancelled = false;
    const worker = spatialWorker.current;
    if (!worker) return;

    const bounds = getVisibleWorldBounds(camera, viewportSize.width, viewportSize.height, 140);
    void worker.viewportCull(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY).then((ids) => {
      if (!cancelled) setVisibleNodeIds(ids);
    });

    return () => {
      cancelled = true;
    };
  }, [showMobileMode, camera, viewportSize, snapshot.nodes, spatialWorker]);

  // Batched single-RPC orthogonal connector routing in Rust/WASM (exact schema match: id, stub_margin, routed)
  useEffect(() => {
    if (showMobileMode) return;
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

    void worker.routeEdgesBatch(reqs).then((results) => {
      if (cancelled) return;
      const next = new Map<string, RoutedConnector>();
      for (const r of results) {
        if (r && r.id && r.routed) {
          next.set(r.id, r.routed);
        }
      }
      setRoutedEdges(next);
    });

    return () => {
      cancelled = true;
    };
  }, [showMobileMode, snapshot.edges, snapshot.nodes, spatialWorker]);

  // Sync local selection to multiplayer awareness
  useEffect(() => {
    provider.current?.updateSelection(Array.from(selectedIds));
  }, [selectedIds, provider]);

  useEffect(() => {
    if (activeTool !== "arrow") setArrowSourceNodeId(null);
  }, [activeTool]);

  // 60 FPS Canvas2D render loop
  useEffect(() => {
    if (showMobileMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewportSize.width * dpr);
    canvas.height = Math.floor(viewportSize.height * dpr);

    const connectingFrom = connectRef.current
      ? { nodeId: connectRef.current.fromNodeId, side: connectRef.current.fromSide }
      : arrowSourceNodeId
        ? { nodeId: arrowSourceNodeId, side: "auto" as AnchorSide }
        : null;

    const t0 = performance.now();
    renderCanvasFrame({
      ctx,
      width: viewportSize.width,
      height: viewportSize.height,
      dpr,
      camera,
      nodesById,
      visibleNodeIds,
      edges: snapshot.edges,
      routedEdges,
      strokes: snapshot.strokes,
      activeStrokePoints: activeStrokeRef.current,
      activeStrokeColor: inkColor,
      activeStrokeWidth: 5,
      selectedNodeIds: selectedIds,
      selectedEdgeId,
      taskFocusMode: taskModeOpen && taskFocusMode,
      marquee: marqueeRef.current,
      peers,
      connectingFrom,
      pointerWorld: pointerWorldRef.current,
      animTimeSec,
      snapGuides: snapGuidesRef.current,
      theme,
    });
    const elapsed = performance.now() - t0;
    setFrameTimeMs((prev) => prev * 0.85 + elapsed * 0.15);
  });

  const flyTo = useCallback(
    (target: CameraState, durationMs = 420) => {
      if (flyAnimRef.current) cancelAnimationFrame(flyAnimRef.current);
      const startCam = camera;
      const startTime = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        setCamera(lerpCamera(startCam, target, t));
        if (t < 1) {
          flyAnimRef.current = requestAnimationFrame(step);
        } else {
          flyAnimRef.current = null;
        }
      };
      flyAnimRef.current = requestAnimationFrame(step);
    },
    [camera]
  );

  const zoomToFit = useCallback(async () => {
    const bounds = await spatialWorker.current?.worldBounds();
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
      setSelectedEdgeId(null);
      setSelectedIds(new Set([node.id]));
      flyTo(target);
    },
    [viewportSize, flyTo]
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

  // New Window & Template-in-New-Window launchers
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
    if (selectedIds.size === 0) return;
    const clonedIds = duplicateNodes(Array.from(selectedIds));
    if (clonedIds.length > 0) {
      setSelectedEdgeId(null);
      setSelectedIds(new Set(clonedIds));
      showToast(`Duplicated ${clonedIds.length} card${clonedIds.length > 1 ? "s" : ""}`, "info");
    }
  }, [selectedIds, duplicateNodes, showToast]);

  useKeyboardShortcuts({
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
      if (selectedEdgeId) {
        deleteEdge(selectedEdgeId);
        setSelectedEdgeId(null);
      }
      if (selectedIds.size > 0) {
        deleteNodes(Array.from(selectedIds));
        setSelectedIds(new Set());
      }
    },
    onZoomToFit: () => void zoomToFit(),
    onResetZoom: () => setCamera((c) => ({ ...c, zoom: 1 })),
    onStartPresentation: () => {
      if (frames.length > 0) setPresentIdx(0);
    },
    onEscape: () => {
      setSearchOpen(false);
      setContextMenu(null);
      setInspectingTask(null);
      setPresentIdx(null);
      setActiveTool("select");
      setSelectedIds(new Set());
      setSelectedEdgeId(null);
      setArrowSourceNodeId(null);
      connectRef.current = null;
    },
  });

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 4) {
      const factor = Math.exp(-e.deltaY * 0.0016);
      setCamera((c) => zoomAtPoint(c, { x: e.clientX - rect.left, y: e.clientY - rect.top }, factor));
    } else {
      setCamera((c) => panByScreenDelta(c, -e.deltaX, -e.deltaY));
    }
  };

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const world = screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, camera);
    const hitEdge = hitTestEdge(world, snapshot.edges, nodesById, routedEdges, 10 / camera.zoom);
    if (hitEdge) {
      setSelectedIds(new Set());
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
    if (e.button === 2) return; // handled by onContextMenu
    setContextMenu(null);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld({ x: sx, y: sy }, camera);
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
      if (readOnlyMode) return;
      if (stylusOnlyInk && e.pointerType === "touch") return;
      activeStrokeRef.current = [{ x: world.x, y: world.y, pressure: e.pressure || 0.5 }];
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
    ];
    if (creationTools.includes(activeTool as NodeType)) {
      const x = snapEnabled ? snapToGrid(world.x - 140) : world.x - 140;
      const y = snapEnabled ? snapToGrid(world.y - 100) : world.y - 100;
      const created = createNode(activeTool as NodeType, x, y);
      setSelectedEdgeId(null);
      setSelectedIds(new Set([created.id]));
      setActiveTool("select");
      return;
    }

    const hitEdge = hitTestEdge(world, snapshot.edges, nodesById, routedEdges, 10 / camera.zoom);
    if (hitEdge) {
      setSelectedIds(new Set());
      setSelectedEdgeId(hitEdge.id);
      return;
    }

    setSelectedIds(new Set());
    setSelectedEdgeId(null);
    marqueeRef.current = { startX: world.x, startY: world.y, endX: world.x, endY: world.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld({ x: sx, y: sy }, camera);
    pointerWorldRef.current = world;

    provider.current?.updateCursor(world);

    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.lastX;
      const dy = e.clientY - panStateRef.current.lastY;
      panStateRef.current = { lastX: e.clientX, lastY: e.clientY };
      setCamera((c) => panByScreenDelta(c, dx, dy));
      return;
    }

    if (dragNodesRef.current) {
      const d = dragNodesRef.current;
      const dx = (e.clientX - d.startScreenX) / camera.zoom;
      const dy = (e.clientY - d.startScreenY) / camera.zoom;

      // Single-card magnetic Smart Alignment Guides (when grid-snap is off)
      if (d.items.length === 1 && !snapEnabled) {
        const item = d.items[0]!;
        const dragged = nodesById.get(item.id);
        if (dragged) {
          const siblings = snapshot.nodes.filter(
            (n) => n.id !== item.id && n.type !== "frame"
          );
          const snapRes = computeSnapGuides(
            item.origX + dx,
            item.origY + dy,
            dragged.width,
            dragged.collapsed ? 38 : dragged.height,
            siblings,
            6 / Math.max(0.5, camera.zoom)
          );
          snapGuidesRef.current = snapRes.guides;
          patchNodesPositions([{ id: item.id, x: snapRes.snappedX, y: snapRes.snappedY }]);
          return;
        }
      }

      snapGuidesRef.current = [];
      const updates = d.items.map((item) => ({
        id: item.id,
        x: snapEnabled ? snapToGrid(item.origX + dx) : item.origX + dx,
        y: snapEnabled ? snapToGrid(item.origY + dy) : item.origY + dy,
      }));
      patchNodesPositions(updates);
      return;
    }

    if (resizeNodeRef.current) {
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
      setRenderTick((t) => t + 1);
      return;
    }

    if (connectRef.current || arrowSourceNodeId) {
      setRenderTick((t) => t + 1);
      return;
    }

    if (marqueeRef.current) {
      marqueeRef.current.endX = world.x;
      marqueeRef.current.endY = world.y;
      setRenderTick((t) => t + 1);
    }
  };

  const handlePointerUp = async () => {
    panStateRef.current = null;
    dragNodesRef.current = null;
    resizeNodeRef.current = null;
    if (snapGuidesRef.current.length > 0) {
      snapGuidesRef.current = [];
      setRenderTick((t) => t + 1);
    }
    if (connectRef.current) {
      connectRef.current = null;
      setRenderTick((t) => t + 1);
    }

    if (activeStrokeRef.current) {
      const raw = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (raw.length >= 2) {
        const processed = await spatialWorker.current?.processInk(raw, 1.4, 3, 5);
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
          const shape = await spatialWorker.current?.recognizeShape(raw);
          if (shape && shape.kind !== "freehand" && shape.confidence >= 0.72) {
            if (autoShapeInk && shape.kind === "rectangle" && shape.width >= 60 && shape.height >= 40) {
              const card = createNode("sticky", shape.x, shape.y);
              patchNode(card.id, {
                width: Math.max(180, Math.round(shape.width)),
                height: Math.max(120, Math.round(shape.height)),
                title: "Auto-Shape Card",
              });
              showToast(`Rust converted rectangle → Card (${Math.round(shape.confidence * 100)}%)`, "success");
            } else if (autoShapeInk && shape.kind === "line") {
              const fromHit = await spatialWorker.current?.hitTest(shape.start.x, shape.start.y);
              const toHit = await spatialWorker.current?.hitTest(shape.end.x, shape.end.y);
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
                showToast("Rust snapped line → Animated Arrow!", "success");
              } else {
                showToast(`Rust recognized ${shape.kind} (${Math.round(shape.confidence * 100)}%)`, "accent");
              }
            } else {
              showToast(`Rust recognized ${shape.kind} (${Math.round(shape.confidence * 100)}%)`, "accent");
            }
          }
        }
      }
    }

    if (marqueeRef.current) {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      const ids = await spatialWorker.current?.viewportCull(
        Math.min(m.startX, m.endX),
        Math.min(m.startY, m.endY),
        Math.max(m.startX, m.endX),
        Math.max(m.startY, m.endY)
      );
      if (ids && ids.length > 0) {
        setSelectedEdgeId(null);
        setSelectedIds(new Set(ids));
      }
      setRenderTick((t) => t + 1);
    }
  };

  const selectedNodes = useMemo(
    () =>
      Array.from(selectedIds)
        .map((id) => nodesById.get(id))
        .filter((n): n is CanvasNode => Boolean(n)),
    [selectedIds, nodesById]
  );

  // Organize actions (powered by Rust/WASM DAG + GSAP-style staggered glide)
  const animateUpdates = useCallback(
    (targets: CanvasNode[], nextPositions: { id: string; x: number; y: number }[]) => {
      cancelLayoutAnimRef.current?.();
      const targetMap = new Map(nextPositions.map((p) => [p.id, p]));
      const transitions = targets
        .map((n) => {
          const dest = targetMap.get(n.id);
          if (!dest) return null;
          return { id: n.id, fromX: n.x, fromY: n.y, toX: dest.x, toY: dest.y };
        })
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      if (transitions.length === 0) return;
      cancelLayoutAnimRef.current = animateNodesToPositions(
        transitions,
        (frameUpdates) => patchNodesPositions(frameUpdates),
        { durationMs: 460, staggerMs: 24 }
      );
    },
    [patchNodesPositions]
  );

  const handleAlign = useCallback(
    (mode: AlignMode) => {
      animateUpdates(selectedNodes, alignNodes(selectedNodes, mode));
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
    const targets =
      selectedNodes.length >= 2
        ? selectedNodes.filter((n) => n.type !== "frame")
        : snapshot.nodes.filter((n) => n.type !== "frame");
    if (targets.length === 0) return;

    const targetIds = new Set(targets.map((n) => n.id));
    // Exact Rust LayoutEdgeInput schema: { from_id, to_id, label }
    const relevantEdges = snapshot.edges
      .filter((e) => targetIds.has(e.fromNodeId) && targetIds.has(e.toNodeId))
      .map((e) => ({
        from_id: e.fromNodeId,
        to_id: e.toNodeId,
        label: e.label ?? "",
      }));

    const worker = spatialWorker.current;
    if (worker) {
      const positions = await worker.autoOrganizeDag(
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
      );
      if (positions.length > 0) {
        animateUpdates(targets, positions);
        showToast(
          `Organized ${targets.length} cards (${workerBackend === "rust-wasm" ? "Rust/WASM" : "Worker"} DAG)`,
          "accent"
        );
        return;
      }
    }
    animateUpdates(targets, autoArrangeGrid(targets, 32));
  }, [selectedNodes, snapshot.nodes, snapshot.edges, spatialWorker, animateUpdates, showToast, workerBackend]);

  const handleWrapInFrame = useCallback(() => {
    const nonFrames = selectedNodes.filter((n) => n.type !== "frame");
    const bounds = computeWrapFrameBounds(nonFrames, 44);
    if (!bounds) return;
    const frame = createNode("frame", bounds.x, bounds.y);
    patchNode(frame.id, {
      width: bounds.width,
      height: bounds.height,
      title: `Section ${frames.length + 1}`,
    });
    setSelectedIds(new Set([frame.id]));
    showToast("Wrapped selection in a new Frame", "success");
  }, [selectedNodes, createNode, patchNode, frames.length, showToast]);

  const handleInsertTemplateHere = useCallback(
    (tplId: TemplateId) => {
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        camera
      );
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const { nodes, edges } = buildTemplatePayload(
        tplId,
        center.x - 420,
        center.y - 220,
        maxZ + 1,
        frames.length
      );
      upsertNodesBatch(nodes);
      for (const edge of edges) upsertEdge(edge);
      setSelectedIds(new Set(nodes.map((n) => n.id)));
      showToast(`Inserted template (${nodes.length} cards)`, "success");
    },
    [viewportSize, camera, snapshot.nodes, frames.length, upsertNodesBatch, upsertEdge, showToast]
  );

  const handleQuickAddTask = useCallback(
    (text: string, priority: TaskPriority) => {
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
        patchNode(created.id, {
          title: "Board Tasks",
          items: [{ id: crypto.randomUUID(), text, done: false, priority }],
        });
      }
    },
    [snapshot.nodes, patchNode, viewportSize, camera, createNode]
  );

  const handleQuickCaptureNote = useCallback(
    (title: string, text: string) => {
      const offset = (snapshot.nodes.length % 6) * 40;
      const created = createNode("sticky", 120 + offset, 120 + offset);
      patchNode(created.id, { title, text });
    },
    [snapshot.nodes.length, createNode, patchNode]
  );

  const handleSpawnMiniApp = useCallback(
    (kind: MiniAppKind) => {
      const center = screenToWorld(
        { x: viewportSize.width * 0.5, y: viewportSize.height * 0.5 },
        camera
      );
      const created = createNode("miniapp", center.x - 155, center.y - 175, kind);
      setSelectedIds(new Set([created.id]));
      showToast(`Spawned ${created.title}`, "accent");
    },
    [viewportSize, camera, createNode, showToast]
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
      if (!file) return;
      const text = await file.text();
      const parsed = parseBoardJson(text);
      if (!parsed) {
        showToast("Invalid ADHDboardV1 JSON backup file", "info");
        return;
      }
      upsertNodesBatch(parsed.nodes);
      for (const edge of parsed.edges) upsertEdge(edge);
      for (const stroke of parsed.strokes) addStroke(stroke);
      showToast(
        `Imported ${parsed.nodes.length} cards & ${parsed.edges.length} arrows`,
        "success"
      );
    },
    [upsertNodesBatch, upsertEdge, addStroke, showToast]
  );

  const handleArrowNodeClick = useCallback(
    (nodeId: string) => {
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
      setSelectedIds(new Set());
      setSelectedEdgeId(newEdgeId);
      setActiveTool("select");
    },
    [arrowSourceNodeId, upsertEdge]
  );

  const handleOpenInsights = useCallback(async () => {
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
      spatialWorker.current?.analyzeBoard(layoutNodes, layoutEdges, taskInputs),
      spatialWorker.current?.topologicalSortBoard(layoutNodes, layoutEdges),
    ]);
    if (analytics) setBoardAnalytics(analytics);
    if (topo) setBoardTopo(topo);
    setInsightsOpen(true);
  }, [snapshot.nodes, snapshot.edges]);

  const handleResolveOverlaps = useCallback(async () => {
    const targets = snapshot.nodes.filter((n) => n.type !== "frame");
    if (targets.length <= 1) return;
    const layoutNodes = targets.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.collapsed ? 38 : n.height,
    }));
    const resolved = await spatialWorker.current?.resolveOverlaps(layoutNodes, 24);
    if (resolved && resolved.length > 0) {
      animateUpdates(targets, resolved);
      showToast(`Rust separated overlapping cards (${resolved.length})`, "success");
    }
  }, [snapshot.nodes, animateUpdates, showToast]);

  const handleSaveCheckpoint = useCallback(
    (label: string) => {
      const cp: BoardCheckpoint = {
        id: `cp-${crypto.randomUUID().slice(0, 8)}`,
        label,
        createdAt: Date.now(),
        nodeCount: snapshot.nodes.length,
        edgeCount: snapshot.edges.length,
        snapshot: JSON.parse(JSON.stringify(snapshot)),
      };
      setCheckpoints((prev) => {
        const next = [cp, ...prev].slice(0, 15);
        try {
          window.localStorage.setItem(`adhdboard_checkpoints_${roomId}`, JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
        return next;
      });
      showToast(`Saved checkpoint: ${label}`, "success");
    },
    [snapshot, roomId, showToast]
  );

  const handleRestoreCheckpoint = useCallback(
    (cp: BoardCheckpoint) => {
      if (readOnlyMode) {
        showToast("View-only mode: restore disabled", "info");
        return;
      }
      upsertNodesBatch(cp.snapshot.nodes);
      for (const edge of cp.snapshot.edges) upsertEdge(edge);
      showToast(`Restored checkpoint: ${cp.label}`, "accent");
    },
    [readOnlyMode, upsertNodesBatch, upsertEdge, showToast]
  );

  const handleDeleteCheckpoint = useCallback(
    (id: string) => {
      setCheckpoints((prev) => {
        const next = prev.filter((c) => c.id !== id);
        try {
          window.localStorage.setItem(`adhdboard_checkpoints_${roomId}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [roomId]
  );

  const handlePropagateDataFlow = useCallback(async () => {
    const dfNodes: DataFlowNode[] = snapshot.nodes.map((n) => {
      if (n.type === "checklist") {
        const total = n.items.length;
        const done = n.items.filter((i) => i.done).length;
        return { id: n.id, kind: "checklist", value: total === 0 ? 0 : Math.round((done / total) * 100) };
      }
      if (n.type === "miniapp" && n.appKind === "counter") {
        const st = n.state ?? {};
        return { id: n.id, kind: "counter", value: Number(st.count ?? 0) };
      }
      if (n.type === "miniapp" && n.appKind === "calculator") {
        const st = n.state ?? {};
        return {
          id: n.id,
          kind: "calculator",
          value: Number(st.result ?? 0) || 0,
          expr: typeof st.expr === "string" ? st.expr : "sum",
        };
      }
      return { id: n.id, kind: "other", value: 0 };
    });
    const dfEdges = snapshot.edges.map((e) => ({
      from_id: e.fromNodeId,
      to_id: e.toNodeId,
      label: e.label ?? "",
    }));
    const updates = await spatialWorker.current?.propagateDataFlow(dfNodes, dfEdges);
    if (!updates || updates.length === 0) {
      showToast("Connect a Checklist/Counter → Counter/Calculator with an arrow to flow data", "info");
      return;
    }
    for (const u of updates) {
      const target = nodesById.get(u.id);
      if (target && target.type === "miniapp") {
        if (target.appKind === "counter") {
          patchNode(target.id, { state: { ...(target.state ?? {}), count: u.value } });
        } else if (target.appKind === "calculator") {
          patchNode(target.id, { state: { ...(target.state ?? {}), result: u.formatted } });
        }
      }
    }
    showToast(`Rust Data-Flow updated ${updates.length} connected card${updates.length === 1 ? "" : "s"}`, "success");
    triggerXpPop("+20 XP · Data-Flow");
  }, [snapshot.nodes, snapshot.edges, nodesById, patchNode, showToast]);

  const handleCopyViewOnlyLink = useCallback(async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("mode", "view");
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast("Copied read-only link (?mode=view)", "success");
    } catch {
      window.prompt("Copy View-Only link:", url.toString());
    }
  }, [showToast]);

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 || e.touches.length === 3) {
      multiTapRef.current = { count: e.touches.length, startedAt: performance.now(), moved: false };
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

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (multiTapRef.current) multiTapRef.current.moved = true;
    if (e.touches.length === 2 && pinchRef.current) {
      const t1 = e.touches[0]!;
      const t2 = e.touches[1]!;
      const currP1 = { x: t1.clientX, y: t1.clientY };
      const currP2 = { x: t2.clientX, y: t2.clientY };
      const prev = pinchRef.current;
      pinchRef.current = { p1: currP1, p2: currP2 };
      setCamera((cam) => {
        const next = solvePinchZoomLocal(
          prev.p1,
          prev.p2,
          currP1,
          currP2,
          cam.x,
          cam.y,
          cam.zoom,
          0.15,
          4.0
        );
        return { x: next.x, y: next.y, zoom: next.zoom };
      });
    }
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 0 && multiTapRef.current) {
        const tap = multiTapRef.current;
        multiTapRef.current = null;
        if (!tap.moved && performance.now() - tap.startedAt < 260) {
          if (tap.count === 2) {
            undo();
            showToast("2-Finger Tap: Undo", "info");
          } else if (tap.count === 3) {
            redo();
            showToast("3-Finger Tap: Redo", "info");
          }
        }
      }
      if (e.touches.length < 2) {
        pinchRef.current = null;
      }
    },
    [undo, redo, showToast]
  );

  // Omni-Command Center actions
  const commandActions = useMemo<CommandAction[]>(
    () => [
      {
        id: "dag-organize",
        label: "Rust DAG Auto-Organize",
        hint: "Arrange cards by arrow flow & expand gaps for arrow labels",
        run: () => void handleAutoArrange(),
      },
      {
        id: "rust-insights",
        label: "Rust Board Insights & DAG Health",
        hint: "Analyze clusters, cycles, overlaps & task velocity in Rust",
        run: () => void handleOpenInsights(),
      },
      {
        id: "rust-overlaps",
        label: "Resolve Card Overlaps (Rust)",
        hint: "Smoothly separate overlapping cards with AABB physics",
        run: () => void handleResolveOverlaps(),
      },
      {
        id: "adhd-hyperfocus",
        label: "Toggle ADHD Hyperfocus Mode",
        hint: "Hide distractions + start 25-minute Pomodoro sprint",
        run: () => setHyperfocusActive((v) => !v),
      },
      {
        id: "rust-dataflow",
        label: "Run Live Node Data-Flow (Rust)",
        hint: "Propagate Checklist % & Counter values along arrows",
        run: () => void handlePropagateDataFlow(),
      },
      {
        id: "time-travel",
        label: "Time-Travel Checkpoints",
        hint: "Save or restore full board snapshots",
        run: () => setTimeTravelOpen(true),
      },
      {
        id: "open-comments",
        label: "Open Card Comments & @mentions",
        hint: "Discuss or resolve threaded feedback on cards",
        run: () => setCommentsOpen((o) => !o),
      },
      {
        id: "new-window",
        label: "Open Blank Board in New Window",
        hint: "Create an empty room in a new browser tab",
        shortcut: "Shift+N",
        run: handleOpenNewWindow,
      },
      {
        id: "toggle-tasks",
        label: "Toggle Global Task Mode",
        hint: "Inspect & cross off tasks across the entire board",
        shortcut: "T",
        run: () => setTaskModeOpen((o) => !o),
      },
      {
        id: "spawn-workflow",
        label: "Spawn Workflow Pipeline Runner",
        hint: "Add an interactive step-by-step workflow mini-app",
        shortcut: "W",
        run: () => handleSpawnMiniApp("workflow"),
      },
      {
        id: "spawn-calc",
        label: "Spawn Calculator Mini-App",
        hint: "Add a synced calculator with history",
        run: () => handleSpawnMiniApp("calculator"),
      },
      {
        id: "spawn-timer",
        label: "Spawn Focus Timer Mini-App",
        hint: "Add a Pomodoro / focus countdown timer",
        run: () => handleSpawnMiniApp("timer"),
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
        hint: "Download complete room snapshot (.velocanvas.json)",
        run: handleExportJson,
      },
      {
        id: "import-json",
        label: "Import JSON Backup",
        hint: "Restore cards, arrows & strokes from a .json file",
        run: () => jsonImportRef.current?.click(),
      },
      {
        id: "mobile-view",
        label: "Switch to Mobile Companion View",
        hint: "Task & workflow-focused mobile layout",
        run: () => setViewModeOverride("mobile"),
      },
      ...BOARD_TEMPLATES.map((tpl) => ({
        id: `tpl:${tpl.id}`,
        label: `New Window: ${tpl.name}`,
        hint: tpl.description,
        run: () => handleOpenTemplateInNewWindow(tpl.id),
      })),
    ],
    [
      handleAutoArrange,
      handleOpenNewWindow,
      handleSpawnMiniApp,
      zoomToFit,
      handleExportJson,
      handleOpenTemplateInNewWindow,
    ]
  );

  // Resolve currently inspected TaskDetailDraft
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
      if (!inspectingTask) return;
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
    [inspectingTask, nodesById, patchNode]
  );

  const handleDeleteInspectedTask = useCallback(() => {
    if (!inspectingTask) return;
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
  }, [inspectingTask, nodesById, patchNode]);

  const openCommentCount = useMemo(
    () =>
      snapshot.nodes.reduce(
        (sum, n) => sum + (n.comments?.filter((c) => !c.resolved).length ?? 0),
        0
      ),
    [snapshot.nodes]
  );

  // Dedicated Mobile Companion View (< 768px or toggled)
  if (showMobileMode) {
    return (
      <>
        <MobileWorkspace
          roomId={roomId}
          localUser={localUser}
          status={status}
          peers={peers}
          nodes={snapshot.nodes}
          backend={workerBackend}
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
          onClose={() => setInspectingTask(null)}
          onChange={handleUpdateInspectedTask}
          onDelete={handleDeleteInspectedTask}
        />
      </>
    );
  }

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => void handlePointerUp()}
      onContextMenu={handleCanvasContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={`relative w-screen h-screen overflow-hidden os-canvas-bg bg-[#0b0f19] select-none ${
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

      <NodeOverlayLayer
        camera={camera}
        nodesById={nodesById}
        visibleNodeIds={visibleNodeIds}
        selectedNodeIds={selectedIds}
        blobStore={blobStore}
        taskFocusMode={taskModeOpen && taskFocusMode}
        arrowSourceNodeId={arrowSourceNodeId}
        arrowToolActive={activeTool === "arrow"}
        onSelect={(id, additive) => {
          setSelectedEdgeId(null);
          setSelectedIds((prev) => {
            const next = additive ? new Set(prev) : new Set<string>();
            if (additive && next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          });
        }}
        onArrowNodeClick={handleArrowNodeClick}
        onMoveStart={(id, e) => {
          const targetIds = selectedIds.has(id) ? Array.from(selectedIds) : [id];
          const items = targetIds
            .map((nid) => nodesById.get(nid))
            .filter((n): n is CanvasNode => n !== undefined && !n.locked)
            .map((n) => ({ id: n.id, origX: n.x, origY: n.y }));
          if (items.length === 0) return;
          dragNodesRef.current = {
            startScreenX: e.clientX,
            startScreenY: e.clientY,
            items,
          };
        }}
        onResizeStart={(id, e) => {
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
          connectRef.current = { fromNodeId: id, fromSide: side };
          setRenderTick((t) => t + 1);
        }}
        onConnectEnd={(targetId, targetSide) => {
          const src = connectRef.current;
          connectRef.current = null;
          if (!src || src.fromNodeId === targetId) return;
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
          setSelectedIds(new Set());
          setSelectedEdgeId(newEdgeId);
        }}
        onPatch={patchNode}
        onDuplicate={(id) => {
          const cloned = duplicateNodes([id]);
          if (cloned.length > 0) setSelectedIds(new Set(cloned));
        }}
        onDelete={(id) => {
          deleteNodes([id]);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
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

      {activeTool === "arrow" && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full bg-sky-500/20 border border-sky-400/50 backdrop-blur-md text-xs font-medium text-sky-200 pointer-events-none vc-animate-pop">
          {arrowSourceNodeId
            ? "Click a target card to complete the animated arrow (Esc to cancel)"
            : "Arrow Tool: Click a source card, then click a target card"}
        </div>
      )}

      {presentIdx === null && !hyperfocusActive && (
        <>
          <TopBar
            roomId={roomId}
            localUser={localUser}
            status={status}
            peers={peers}
            openTaskCount={openTaskCount}
            taskModeOpen={taskModeOpen}
            onUpdateUserName={updateUserName}
            onOpenSearch={() => setSearchOpen(true)}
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
            onSpawnStressTest={() => {
              spawnTenThousandStressNodes();
              showToast("Spawned 10,000 nodes into Rust R-Tree", "accent");
            }}
            onOpenInsights={() => void handleOpenInsights()}
            onResolveOverlaps={() => void handleResolveOverlaps()}
            onSwitchToMobile={() => setViewModeOverride("mobile")}
            followingPeerId={followingPeerId}
            onToggleFollowPeer={(cid) =>
              setFollowingPeerId((prev) => (prev === cid ? null : cid))
            }
            hyperfocusActive={hyperfocusActive}
            onToggleHyperfocus={() => { playOsSound("focus", soundEnabled); setHyperfocusActive((v) => !v); }}
            openCommentCount={openCommentCount}
            onToggleComments={() => setCommentsOpen((o) => !o)}
            onOpenTimeTravel={() => setTimeTravelOpen(true)}
            onPropagateDataFlow={() => void handlePropagateDataFlow()}
            autoShapeInk={autoShapeInk}
            onToggleAutoShapeInk={() => setAutoShapeInk((v) => !v)}
            stylusOnlyInk={stylusOnlyInk}
            onToggleStylusOnlyInk={() => setStylusOnlyInk((v) => !v)}
            onCopyViewOnlyLink={() => void handleCopyViewOnlyLink()}
            theme={theme}
            onToggleTheme={() => {
              playOsSound("click", soundEnabled);
              setTheme((t) => (t === "dark" ? "light" : "dark"));
            }}
            soundEnabled={soundEnabled}
            onToggleSound={() => {
              setSoundEnabled((s) => {
                const next = !s;
                try { window.localStorage.setItem("adhdboard_sfx", String(next)); } catch {}
                if (next) playOsSound("pop", true);
                return next;
              });
            }}
            level={gamification.level}
            totalXp={gamification.total_xp}
            onOpenQuests={() => {
              playOsSound("click", soundEnabled);
              setQuestsOpen(true);
            }}
          />

          <Toolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            inkColor={inkColor}
            onInkColorChange={setInkColor}
            snapToGridEnabled={snapEnabled}
            onToggleSnapToGrid={() => setSnapEnabled((s) => !s)}
          />

          <TaskModeDrawer
            open={taskModeOpen}
            nodes={snapshot.nodes}
            focusCanvas={taskFocusMode}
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

          <Inspector
            selectedNodes={selectedNodes}
            selectedEdge={selectedEdge}
            onPatchNode={patchNode}
            onDeleteNodes={(ids) => {
              deleteNodes(ids);
              setSelectedIds(new Set());
            }}
            onDuplicateNodes={(ids) => {
              const cloned = duplicateNodes(ids);
              if (cloned.length > 0) setSelectedIds(new Set(cloned));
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

          {/* Compact Bottom-Right Telemetry HUD */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed bottom-4 right-[206px] z-30 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/75 text-[11px] font-mono text-slate-400 shadow-lg"
          >
            <span className="inline-flex items-center gap-1 text-sky-300" title="Spatial & Layout Engine">
              <Cpu className="w-3 h-3" />
              {workerBackend === "rust-wasm" ? "Rust/WASM" : "Worker TS"}
            </span>
            <span className="text-slate-600">·</span>
            <span>
              {visibleNodeIds.length}/{snapshot.nodes.length}
            </span>
            <span className="text-slate-600">·</span>
            <span>{Math.round(camera.zoom * 100)}%</span>
            <span className="text-slate-600">·</span>
            <span className={frameTimeMs <= 16.6 ? "text-emerald-400" : "text-amber-400"}>
              {frameTimeMs.toFixed(1)}ms
            </span>
          </div>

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
        </>
      )}

      <ContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onCreateNodeAt={(type, wx, wy, miniKind) => {
          const created = createNode(type, wx - 120, wy - 80, miniKind);
          setSelectedEdgeId(null);
          setSelectedIds(new Set([created.id]));
        }}
        onAutoOrganize={() => void handleAutoArrange()}
        onZoomToFit={() => void zoomToFit()}
        onDuplicateNode={(id) => {
          const cloned = duplicateNodes([id]);
          if (cloned.length > 0) setSelectedIds(new Set(cloned));
        }}
        onDeleteNode={(id) => {
          deleteNodes([id]);
          setSelectedIds(new Set());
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
        onClose={() => setInspectingTask(null)}
        onChange={handleUpdateInspectedTask}
        onDelete={handleDeleteInspectedTask}
      />

      <Toast toast={toast} />

      <BoardInsightsModal
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        analytics={boardAnalytics}
        topo={boardTopo}
        backend={workerBackend}
        onResolveOverlaps={() => void handleResolveOverlaps()}
        onAutoOrganize={() => void handleAutoArrange()}
      />

      {readOnlyMode && (
        <div className="fixed top-16 left-4 z-40 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-semibold backdrop-blur-md">
          View-Only Mode (?mode=view)
        </div>
      )}

      <HyperfocusOverlay
        active={hyperfocusActive}
        focusTitle={selectedNodes[0]?.title ?? null}
        onExit={() => setHyperfocusActive(false)}
      />

      <TimeTravelModal
        open={timeTravelOpen}
        onClose={() => setTimeTravelOpen(false)}
        checkpoints={checkpoints}
        onSaveCheckpoint={handleSaveCheckpoint}
        onRestoreCheckpoint={handleRestoreCheckpoint}
        onDeleteCheckpoint={handleDeleteCheckpoint}
      />

      <CommentsDrawer
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        nodes={snapshot.nodes}
        selectedNodeId={selectedNodes[0]?.id ?? null}
        authorName={localUser.name}
        onPatchNode={patchNode}
        onJumpToNode={(id) => {
          const target = nodesById.get(id);
          if (target) jumpToNode(target);
        }}
      />

      {xpPop && (
        <div
          key={xpPop.id}
          className="fixed bottom-20 left-1/2 z-50 pointer-events-none px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-violet-500 text-slate-950 text-xs font-black shadow-2xl vc-xp-float"
        >
          ✨ {xpPop.text}
        </div>
      )}

      <QuestHudModal
        open={questsOpen}
        onClose={() => setQuestsOpen(false)}
        gamification={gamification}
        theme={theme}
      />

      {presentIdx !== null && (
        <PresentationMode
          frames={frames}
          currentIndex={presentIdx}
          onChangeIndex={setPresentIdx}
          onExit={() => setPresentIdx(null)}
        />
      )}
    </div>
  );
}
