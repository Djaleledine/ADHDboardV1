"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ContentAddressedBlobStore,
  IndexedDBPersistence,
  VeloCanvasDoc,
  VeloCanvasWsProvider,
  extractNodeSearchText,
  type BoardSnapshot,
  type CanvasEdge,
  type CanvasNode,
  type CanvasStroke,
  type ConnectionStatus,
  type MiniAppKind,
  type NodeType,
  type PeerAwarenessState,
} from "@velocanvas/sync";
import { SpatialWorkerClient } from "../workers/spatial-client";
import { buildTemplatePayload, type TemplateId } from "../canvas/templates";

const USER_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fb7185", "#fbbf24", "#f97316"];

function getOrCreateLocalUser(): { id: string; name: string; color: string } {
  if (typeof window === "undefined") {
    return { id: "ssr", name: "Guest", color: "#38bdf8" };
  }
  const saved = window.localStorage.getItem("velocanvas_user");
  if (saved) {
    try {
      return JSON.parse(saved) as { id: string; name: string; color: string };
    } catch {
      // fall through
    }
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  const user = {
    id: crypto.randomUUID(),
    name: `Explorer-${suffix}`,
    color: USER_COLORS[suffix % USER_COLORS.length]!,
  };
  window.localStorage.setItem("velocanvas_user", JSON.stringify(user));
  return user;
}

function createStarterBoard(doc: VeloCanvasDoc): void {
  const now = Date.now();
  const frameId = "frame-welcome";
  const mdId = "node-architecture";
  const stickyId = "node-localfirst";
  const checklistId = "node-checklist-starter";
  const miniAppId = "node-workflow-starter";
  const kanbanId = "node-roadmap";

  doc.upsertNodesBatch(
    [
      {
        id: frameId,
        type: "frame",
        x: -60,
        y: -60,
        width: 1320,
        height: 700,
        zIndex: 0,
        title: "01 — VeloCanvas v3 Overview",
        color: "#1e293b",
        tags: ["overview", "presentation"],
        order: 0,
        aspectRatio: "16:9",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: mdId,
        type: "markdown",
        x: 20,
        y: 20,
        width: 340,
        height: 260,
        zIndex: 2,
        title: "VeloCanvas OS v3",
        color: "#111827",
        tags: ["crdt", "wasm", "architecture"],
        markdown: [
          "# VeloCanvas v3",
          "Rust/WASM speed + local-first multiplayer.",
          "",
          "- [x] Rust DAG Auto-Organize (arrow & label aware)",
          "- [x] Embedded Workflows & Mini-Apps (`W`)",
          "- [x] Animated Arrows (Flow, Pulse, Spark)",
          "- [ ] Invite friends using **Share**!",
          "",
          "> Click any task to open full details & subtasks.",
        ].join("\n"),
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: stickyId,
        type: "sticky",
        x: 470,
        y: 20,
        width: 240,
        height: 195,
        zIndex: 3,
        title: "Pro Tips",
        color: "#fde047",
        tags: ["offline", "sync"],
        text: "Press W for Mini-Apps, A for Arrows, T for Task Mode, Shift+N for a New Window, or hit Organize for Rust DAG layout!",
        createdAt: now + 2,
        updatedAt: now + 2,
      },
      {
        id: checklistId,
        type: "checklist",
        x: 20,
        y: 320,
        width: 340,
        height: 280,
        zIndex: 4,
        title: "Quick-Start Cross-List",
        color: "#111827",
        tags: ["tasks", "checklist"],
        items: [
          {
            id: "cl-1",
            text: "Click me to inspect notes, due date & subtasks",
            done: false,
            priority: "high",
            notes: "Every task in Cross-Lists, Kanban, and Task Mode opens this full detail modal.",
            dueDate: "2026-12-20",
            assignee: "You",
            subtasks: [
              { id: "sub-1", text: "Check off a subtask", done: true },
              { id: "sub-2", text: "Add a custom tag", done: false },
            ],
            tags: ["onboarding"],
          },
          { id: "cl-2", text: "Click an arrow to try Pulse / Spark animations", done: false, priority: "med" },
          { id: "cl-3", text: "Open a Template in a New Window", done: false, priority: "low" },
          { id: "cl-4", text: "Rust/WASM spatial R-Tree active", done: true, priority: "low" },
        ],
        createdAt: now + 3,
        updatedAt: now + 3,
      },
      {
        id: miniAppId,
        type: "miniapp",
        x: 470,
        y: 255,
        width: 320,
        height: 345,
        zIndex: 5,
        title: "Workflow & Calculator",
        color: "#111827",
        tags: ["miniapp", "workflow"],
        appKind: "workflow",
        state: {
          steps: [
            { id: "wf-1", label: "Index cards in Rust R-Tree", kind: "trigger", detail: "0.09ms viewport cull", enabled: true },
            { id: "wf-2", label: "Route orthogonal arrows", kind: "action", detail: "Label-aware spacing", enabled: true },
            { id: "wf-3", label: "Sync CRDT delta to peers", kind: "notify", detail: "Zero-conflict Yjs sync", enabled: true },
          ],
          lastLog: "",
          expr: "",
          result: "0",
          history: [],
          durationSec: 1500,
          sessions: 0,
          count: 3,
          target: 10,
          category: "length",
          value: "10",
        },
        createdAt: now + 4,
        updatedAt: now + 4,
      },
      {
        id: kanbanId,
        type: "kanban",
        x: 870,
        y: 20,
        width: 350,
        height: 310,
        zIndex: 6,
        title: "Sprint Board",
        color: "#111827",
        tags: ["kanban", "tasks"],
        columns: [
          {
            id: "col-todo",
            title: "Next",
            cards: [
              {
                id: "c1",
                title: "Test Mobile Companion view",
                done: false,
                priority: "high",
                notes: "Open on your phone or switch from the More menu.",
              },
            ],
          },
          {
            id: "col-done",
            title: "Shipped",
            cards: [{ id: "c2", title: "60 FPS Rust DAG & R-Tree", done: true, priority: "low" }],
          },
        ],
        createdAt: now + 5,
        updatedAt: now + 5,
      },
    ],
    "seed"
  );

  doc.upsertEdge(
    {
      id: "edge-1",
      fromNodeId: mdId,
      toNodeId: stickyId,
      fromSide: "right",
      toSide: "left",
      label: "CRDT Sync",
      color: "#38bdf8",
      dashed: false,
      animated: true,
      animationStyle: "flow",
      style: "orthogonal",
      arrowHead: "end",
      strokeWidth: 2,
    },
    "seed"
  );
  doc.upsertEdge(
    {
      id: "edge-2",
      fromNodeId: checklistId,
      toNodeId: miniAppId,
      fromSide: "right",
      toSide: "left",
      label: "triggers workflow",
      color: "#a78bfa",
      dashed: false,
      animated: true,
      animationStyle: "pulse",
      style: "curved",
      arrowHead: "end",
      strokeWidth: 2,
    },
    "seed"
  );
  doc.upsertEdge(
    {
      id: "edge-3",
      fromNodeId: miniAppId,
      toNodeId: kanbanId,
      fromSide: "right",
      toSide: "left",
      label: "ships to",
      color: "#34d399",
      dashed: false,
      animated: true,
      animationStyle: "spark",
      style: "curved",
      arrowHead: "end",
      strokeWidth: 2,
    },
    "seed"
  );
}

export function useWorkspace(roomId: string, initialTemplate?: TemplateId | null) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot>({
    roomId,
    nodes: [],
    edges: [],
    strokes: [],
  });
  const [status, setStatus] = useState<ConnectionStatus>("offline");
  const [peers, setPeers] = useState<PeerAwarenessState[]>([]);
  const [workerBackend, setWorkerBackend] = useState<"rust-wasm" | "ts-fallback">("ts-fallback");
  const [ready, setReady] = useState(false);
  const [localUser, setLocalUser] = useState(() => getOrCreateLocalUser());

  const docRef = useRef<VeloCanvasDoc | null>(null);
  const providerRef = useRef<VeloCanvasWsProvider | null>(null);
  const workerRef = useRef<SpatialWorkerClient | null>(null);
  const indexedFingerprintsRef = useRef<Map<string, string>>(new Map());

  const syncServerHttp =
    process.env.NEXT_PUBLIC_SYNC_HTTP_URL ?? "http://localhost:4444";
  const syncServerWs =
    process.env.NEXT_PUBLIC_SYNC_WS_URL ?? "ws://localhost:4444";

  const blobStore = useMemo(
    () => new ContentAddressedBlobStore(syncServerHttp),
    [syncServerHttp]
  );

  useEffect(() => {
    const crdtDoc = new VeloCanvasDoc(roomId);
    docRef.current = crdtDoc;

    const spatial = new SpatialWorkerClient();
    workerRef.current = spatial;

    const idb = new IndexedDBPersistence(roomId, crdtDoc.doc);
    let provider: VeloCanvasWsProvider | null = null;
    let cancelled = false;
    indexedFingerprintsRef.current.clear();

    const syncSpatialIndex = async (snap: BoardSnapshot) => {
      await spatial.bulkLoad(
        snap.nodes.map((n) => ({
          id: n.id,
          min_x: n.x,
          min_y: n.y,
          max_x: n.x + n.width,
          max_y: n.y + n.height,
          z_index: n.zIndex,
        }))
      );

      const activeIds = new Set<string>();
      for (const n of snap.nodes) {
        activeIds.add(n.id);
        const body = extractNodeSearchText(n);
        const fingerprint = `${n.title}|${n.tags.join(",")}|${body}`;
        if (indexedFingerprintsRef.current.get(n.id) !== fingerprint) {
          indexedFingerprintsRef.current.set(n.id, fingerprint);
          await spatial.indexDocument({
            id: n.id,
            title: n.title,
            body,
            tags: n.tags,
          });
        }
      }
      for (const oldId of Array.from(indexedFingerprintsRef.current.keys())) {
        if (!activeIds.has(oldId)) {
          indexedFingerprintsRef.current.delete(oldId);
          await spatial.removeDocument(oldId);
        }
      }
    };

    const unsubscribe = crdtDoc.subscribe((snap) => {
      setSnapshot(snap);
      void syncSpatialIndex(snap);
    });

    async function boot() {
      const backend = await spatial.init();
      if (!cancelled) setWorkerBackend(backend);

      await idb.load();
      if (cancelled) return;

      // Seed brand-new empty rooms:
      // 1. If opened with ?template=<id>, hydrate that exact template
      // 2. If roomId starts with blank- or e2e-, keep clean blank canvas
      // 3. Otherwise, seed the starter overview board
      if (crdtDoc.nodesMap.size === 0) {
        if (initialTemplate) {
          const { nodes, edges } = buildTemplatePayload(initialTemplate, 40, 40, 2, 0);
          crdtDoc.upsertNodesBatch(nodes, "seed");
          for (const edge of edges) crdtDoc.upsertEdge(edge, "seed");
        } else if (!roomId.startsWith("e2e-") && !roomId.startsWith("blank-")) {
          createStarterBoard(crdtDoc);
        }
      }

      const initialSnap = crdtDoc.getSnapshot();
      setSnapshot(initialSnap);
      await syncSpatialIndex(initialSnap);

      const user = getOrCreateLocalUser();
      if (!cancelled) setLocalUser(user);

      provider = new VeloCanvasWsProvider({
        wsUrl: syncServerWs,
        roomId,
        doc: crdtDoc.doc,
        user,
        onStatusChange: (s) => !cancelled && setStatus(s),
        onPeersChange: (p) => !cancelled && setPeers(p),
      });
      providerRef.current = provider;
      if (!cancelled) setReady(true);
    }

    void boot();

    return () => {
      cancelled = true;
      unsubscribe();
      provider?.destroy();
      void idb.destroy();
      spatial.destroy();
      crdtDoc.destroy();
    };
  }, [roomId, initialTemplate, syncServerWs]);

  const updateUserName = useCallback((name: string) => {
    setLocalUser((prev) => {
      const updated = { ...prev, name };
      if (typeof window !== "undefined") {
        window.localStorage.setItem("velocanvas_user", JSON.stringify(updated));
      }
      providerRef.current?.updateUser(updated);
      return updated;
    });
  }, []);

  const createNode = useCallback(
    (type: NodeType, x: number, y: number, miniAppKind: MiniAppKind = "workflow"): CanvasNode => {
      const doc = docRef.current!;
      const now = Date.now();
      const id = `node-${crypto.randomUUID().slice(0, 8)}`;
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);

      let node: CanvasNode;
      switch (type) {
        case "sticky":
          node = {
            id,
            type: "sticky",
            x,
            y,
            width: 240,
            height: 195,
            zIndex: maxZ + 1,
            title: "Sticky Note",
            color: "#fde047",
            tags: ["note"],
            text: "",
            fontSize: "md",
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "markdown":
          node = {
            id,
            type: "markdown",
            x,
            y,
            width: 340,
            height: 260,
            zIndex: maxZ + 1,
            title: "Markdown Doc",
            color: "#111827",
            tags: ["doc"],
            markdown: "# Untitled Note\n\n- [ ] Capture key ideas",
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "checklist":
          node = {
            id,
            type: "checklist",
            x,
            y,
            width: 310,
            height: 290,
            zIndex: maxZ + 1,
            title: "Cross-List",
            color: "#111827",
            tags: ["tasks", "checklist"],
            items: [
              { id: crypto.randomUUID(), text: "First task to cross off", done: false, priority: "med" },
            ],
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "miniapp":
          node = {
            id,
            type: "miniapp",
            x,
            y,
            width: 310,
            height: 350,
            zIndex: maxZ + 1,
            title:
              miniAppKind === "calculator"
                ? "Calculator"
                : miniAppKind === "timer"
                  ? "Focus Timer"
                  : miniAppKind === "converter"
                    ? "Unit Converter"
                    : miniAppKind === "counter"
                      ? "Goal Counter"
                      : "Workflow Runner",
            color: "#111827",
            tags: ["miniapp", miniAppKind],
            appKind: miniAppKind,
            state: {
              steps: [
                { id: crypto.randomUUID().slice(0, 8), label: "Collect inputs", kind: "trigger", detail: "Watch board updates", enabled: true },
                { id: crypto.randomUUID().slice(0, 8), label: "Process & validate", kind: "condition", detail: "Verify data integrity", enabled: true },
                { id: crypto.randomUUID().slice(0, 8), label: "Publish output", kind: "notify", detail: "Sync to connected cards", enabled: true },
              ],
              lastLog: "",
              expr: "",
              result: "0",
              history: [],
              durationSec: 1500,
              sessions: 0,
              count: 0,
              target: 10,
              category: "length",
              value: "1",
            },
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "pdf":
          node = {
            id,
            type: "pdf",
            x,
            y,
            width: 360,
            height: 440,
            zIndex: maxZ + 1,
            title: "PDF Card",
            color: "#111827",
            tags: ["pdf"],
            blobHash: "",
            fileName: "No file selected",
            pageCount: 1,
            currentPage: 1,
            extractedText: "",
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "video":
          node = {
            id,
            type: "video",
            x,
            y,
            width: 360,
            height: 300,
            zIndex: maxZ + 1,
            title: "Video Card",
            color: "#111827",
            tags: ["video"],
            fileName: "No video selected",
            bookmarks: [],
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "code":
          node = {
            id,
            type: "code",
            x,
            y,
            width: 360,
            height: 260,
            zIndex: maxZ + 1,
            title: "Code Cell",
            color: "#0d1117",
            tags: ["code"],
            language: "javascript",
            code: "console.log('Hello from VeloCanvas!');",
            lastOutput: "",
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "kanban":
          node = {
            id,
            type: "kanban",
            x,
            y,
            width: 480,
            height: 290,
            zIndex: maxZ + 1,
            title: "Kanban Board",
            color: "#111827",
            tags: ["kanban"],
            columns: [
              { id: "todo", title: "To Do", cards: [] },
              { id: "doing", title: "In Progress", cards: [] },
              { id: "done", title: "Done", cards: [] },
            ],
            createdAt: now,
            updatedAt: now,
          };
          break;
        case "frame": {
          const frameCount = snapshot.nodes.filter((n) => n.type === "frame").length;
          node = {
            id,
            type: "frame",
            x,
            y,
            width: 960,
            height: 540,
            zIndex: 0,
            title: `Frame ${frameCount + 1}`,
            color: "#1e293b",
            tags: ["frame"],
            order: frameCount,
            aspectRatio: "16:9",
            createdAt: now,
            updatedAt: now,
          };
          break;
        }
      }

      doc.upsertNode(node);
      return node;
    },
    [snapshot.nodes]
  );

  const upsertNodesBatch = useCallback((nodes: CanvasNode[]) => {
    if (nodes.length === 0) return;
    docRef.current?.upsertNodesBatch(nodes, "local");
  }, []);

  const patchNode = useCallback((id: string, patch: Partial<CanvasNode>) => {
    docRef.current?.patchNode(id, patch);
  }, []);

  const patchNodesPositions = useCallback((updates: { id: string; x: number; y: number }[]) => {
    const doc = docRef.current;
    if (!doc || updates.length === 0) return;
    const batch: CanvasNode[] = [];
    for (const u of updates) {
      const current = doc.nodesMap.get(u.id);
      if (current) {
        batch.push({ ...current, x: u.x, y: u.y });
      }
    }
    if (batch.length > 0) doc.upsertNodesBatch(batch, "local");
  }, []);

  const duplicateNodes = useCallback(
    (ids: string[]): string[] => {
      const doc = docRef.current;
      if (!doc || ids.length === 0) return [];
      const now = Date.now();
      let maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const clones: CanvasNode[] = [];
      for (const id of ids) {
        const orig = doc.nodesMap.get(id);
        if (!orig) continue;
        maxZ += 1;
        const cloned = structuredClone(orig);
        cloned.id = `node-${crypto.randomUUID().slice(0, 8)}`;
        cloned.x += 36;
        cloned.y += 36;
        cloned.zIndex = orig.type === "frame" ? 0 : maxZ;
        cloned.createdAt = now;
        cloned.updatedAt = now;
        clones.push(cloned);
      }
      if (clones.length > 0) doc.upsertNodesBatch(clones, "local");
      return clones.map((c) => c.id);
    },
    [snapshot.nodes]
  );

  const deleteNodes = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    docRef.current?.deleteNodes(ids);
  }, []);

  const upsertEdge = useCallback((edge: CanvasEdge) => {
    docRef.current?.upsertEdge(edge);
  }, []);

  const deleteEdge = useCallback((id: string) => {
    docRef.current?.deleteEdge(id);
  }, []);

  const addStroke = useCallback((stroke: CanvasStroke) => {
    docRef.current?.addStroke(stroke);
  }, []);

  const undo = useCallback(() => docRef.current?.undo(), []);
  const redo = useCallback(() => docRef.current?.redo(), []);

  /** Stress-test helper: seeds 10,000 synthetic nodes into the spatial index & CRDT */
  const spawnTenThousandStressNodes = useCallback(() => {
    const doc = docRef.current;
    if (!doc) return;
    const now = Date.now();
    const palette = ["#fde047", "#38bdf8", "#a78bfa", "#34d399", "#fb7185", "#fb923c"];
    const batch: CanvasNode[] = [];
    for (let i = 0; i < 10_000; i++) {
      const col = i % 100;
      const row = Math.floor(i / 100);
      batch.push({
        id: `stress-${i}`,
        type: "sticky",
        x: 1600 + col * 300,
        y: row * 220,
        width: 240,
        height: 170,
        zIndex: i + 10,
        title: `Cluster Node #${i + 1}`,
        color: palette[i % palette.length]!,
        tags: ["stress-test", `row-${row}`],
        text: `Synthetic node ${i + 1} for 60 FPS Rust/WASM R-tree viewport culling benchmark.`,
        createdAt: now,
        updatedAt: now,
      });
    }
    doc.upsertNodesBatch(batch, "local");
  }, []);

  return {
    ready,
    snapshot,
    localUser,
    updateUserName,
    status,
    peers,
    workerBackend,
    blobStore,
    spatialWorker: workerRef,
    provider: providerRef,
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
  };
}
