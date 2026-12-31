"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ContentAddressedBlobStore,
  IndexedDBCheckpointStore,
  IndexedDBCuePrivateStore,
  IndexedDBPersistence,
  OfflineSessionQueue,
  VeloCanvasDoc,
  VeloCanvasWsProvider,
  extractNodeSearchText,
  parseTicketClaimsUnsafe,
  type BoardDelta,
  type BoardSnapshot,
  type CallCueRule,
  type CanvasEdge,
  type CanvasNode,
  type CanvasStroke,
  type CompanySegment,
  type ConnectionStatus,
  type MiniAppKind,
  type NodeType,
  type PeerAwarenessState,
} from "@velocanvas/sync";
import {
  NODE_TYPE_IDS,
  SpatialWorkerClient,
  packHexColorRgb,
  type SpatialRect,
} from "../workers/spatial-client";
import {
  buildTemplatePayload,
  getCompanyProfile,
  type TemplateId,
} from "../canvas/templates";
import { DEFAULT_CAMERA, useCameraStore } from "../stores/useCameraStore";

export type BootStage = "wasm" | "storage" | "sync" | "ready";

export interface BootProgressState {
  stage: BootStage;
  progress: number;
  error: string | null;
}

const IDB_LOAD_TIMEOUT_MS = 4_000;
const STARTER_CAMERA_OFFSET_X = 84;

let currentBootProgress: BootProgressState = {
  stage: "wasm",
  progress: 15,
  error: null,
};
const bootProgressListeners = new Set<() => void>();

function publishBootProgress(next: BootProgressState): void {
  if (
    currentBootProgress.stage === next.stage &&
    currentBootProgress.progress === next.progress &&
    currentBootProgress.error === next.error
  ) {
    return;
  }
  currentBootProgress = next;
  for (const listener of bootProgressListeners) {
    listener();
  }
}

export function getBootProgressSnapshot(): BootProgressState {
  return currentBootProgress;
}

export function subscribeBootProgress(listener: () => void): () => void {
  bootProgressListeners.add(listener);
  return () => {
    bootProgressListeners.delete(listener);
  };
}

const USER_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fb7185", "#fbbf24", "#f97316"];

export interface UseWorkspaceOptions {
  ticket?: string;
  shareToken?: string;
  readOnly?: boolean;
  segment?: CompanySegment;
  onAuthError?: (code: number, reason: string) => void;
  onAuthExpired?: () => void;
  onSignal?: (payload: Uint8Array) => void;
}

export interface CompanionSignalEvent {
  kind: string;
  fromId: string;
  toId: string;
  data: Record<string, unknown>;
  receivedAtMs: number;
}

const COMPANION_SIGNAL_KINDS: ReadonlySet<string> = new Set([
  "companion-pair",
  "companion-focus",
  "companion-cue-fire",
  "companion-slide",
  "companion-laser",
  "workshop-timer",
  "workshop-vote",
  "workshop-vote-open",
  "workshop-vote-cast",
  "workshop-bring-all",
]);

function parseCompanionSignal(payload: Uint8Array): CompanionSignalEvent | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.kind !== "string" || !COMPANION_SIGNAL_KINDS.has(obj.kind)) return null;
    const rawData = obj.data;
    const data =
      rawData && typeof rawData === "object" && !Array.isArray(rawData)
        ? (rawData as Record<string, unknown>)
        : {};
    return {
      kind: obj.kind,
      fromId: typeof obj.fromId === "string" ? obj.fromId : "unknown",
      toId: typeof obj.toId === "string" ? obj.toId : "*",
      data,
      receivedAtMs: Date.now(),
    };
  } catch {
    return null;
  }
}

function getOrCreateLocalUser(): { id: string; name: string; color: string } {
  if (typeof window === "undefined") {
    return { id: "ssr", name: "Guest", color: "#38bdf8" };
  }
  const saved = window.localStorage.getItem("velocanvas_user");
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as { id?: string; name?: string; color?: string };
      if (parsed.id && parsed.name && parsed.color) {
        return { id: parsed.id, name: parsed.name, color: parsed.color };
      }
    } catch {
      // fall through
    }
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  const user = {
    id: crypto.randomUUID(),
    name: `Member-${suffix}`,
    color: USER_COLORS[suffix % USER_COLORS.length]!,
  };
  try {
    window.localStorage.setItem("velocanvas_user", JSON.stringify(user));
  } catch {
    // ignore private mode storage errors
  }
  return user;
}

function nodeToSpatialRect(n: CanvasNode): SpatialRect {
  return {
    id: n.id,
    min_x: n.x,
    min_y: n.y,
    max_x: n.x + n.width,
    max_y: n.y + (n.collapsed ? 38 : n.height),
    z_index: n.zIndex,
    node_type_id: NODE_TYPE_IDS[n.type] ?? 0,
    color_packed: packHexColorRgb(n.color, n.type === "sticky" ? 0xfde047 : 0x111827),
  };
}

export function createStarterBoard(doc: VeloCanvasDoc): void {
  const now = Date.now();
  const frameId = "frame-welcome";
  const dealNoteId = "node-overview";
  const stickyId = "node-tips";
  const checklistId = "node-checklist-starter";
  const miniAppId = "node-calc-starter";
  const kanbanId = "node-roadmap";

  doc.setVariable(
    {
      name: "licences",
      value: 50,
      unit: "",
      sourceNodeId: miniAppId,
      sourceSelector: { kind: "number", label: "Licences" },
      updatedAt: now,
    },
    "seed"
  );
  doc.setVariable(
    {
      name: "price_per_seat",
      value: 120,
      unit: "€",
      sourceNodeId: miniAppId,
      sourceSelector: { kind: "number", label: "Price per licence" },
      updatedAt: now,
    },
    "seed"
  );
  doc.setVariable(
    {
      name: "discount",
      value: 0.15,
      unit: "%",
      sourceNodeId: miniAppId,
      sourceSelector: { kind: "number", label: "Discount" },
      updatedAt: now,
    },
    "seed"
  );
  doc.setVariable(
    {
      name: "quote",
      value: 5100,
      unit: "€",
      sourceNodeId: miniAppId,
      sourceSelector: { kind: "number", label: "Quote, per month" },
      updatedAt: now,
    },
    "seed"
  );

  doc.upsertNodesBatch(
    [
      {
        id: frameId,
        type: "frame",
        x: -60,
        y: -60,
        width: 1320,
        height: 750,
        zIndex: 0,
        title: "Spring offer",
        color: "transparent",
        tags: ["deal", "starter"],
        order: 0,
        aspectRatio: "16:9",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: dealNoteId,
        type: "markdown",
        x: 20,
        y: 20,
        width: 340,
        height: 260,
        zIndex: 2,
        title: "Security answers",
        color: "#ffffff",
        tags: ["security", "deal"],
        markdown: [
          "### Where is our data kept?",
          "Frankfurt and Amsterdam, in the EU. Zero ad trackers and zero external CDNs.",
          "",
          "### Are you SOC 2 certified?",
          "Not yet. Send the security pack and offer a short review call.",
          "",
          "- [x] EU hosting in Frankfurt & Amsterdam",
          "- [x] Passkeys & single sign-on ready",
          "- [x] Export everything anytime",
          "- [ ] Share read-only link before signing",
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
        title: "Drag to change",
        color: "#ffe692",
        tags: ["deal", "tips"],
        text: "Change licences or discount and watch the quote and monthly goal update right away. Switch to Focus to present one card, or Call for your private prompter.",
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
        title: "Before Thursday",
        color: "#ffffff",
        tags: ["tasks", "checklist"],
        items: [
          {
            id: "cl-1",
            text: "Send the security pack",
            done: true,
            priority: "high",
            notes: "Include EU residency summary from Frankfurt and Amsterdam.",
            assignee: "You",
            subtasks: [
              { id: "sub-1", text: "Attach DPA PDF", done: true },
              { id: "sub-2", text: "Confirm GDPR contact", done: true },
            ],
            tags: ["security"],
          },
          { id: "cl-2", text: "Confirm start date", done: false, priority: "med" },
          { id: "cl-3", text: "Get the order signed", done: false, priority: "high" },
          { id: "cl-4", text: "Book onboarding kickoff", done: false, priority: "low" },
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
        height: 330,
        zIndex: 5,
        title: "Quote, per month",
        color: "#ffffff",
        tags: ["miniapp", "calculator", "deal"],
        appKind: "calculator",
        state: {
          expr: "licences * price_per_seat * (1 - discount)",
          result: "5100",
          history: ["50 × €120 × 85% = €5,100"],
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
        title: "Getting them started",
        color: "#ffffff",
        tags: ["rollout", "tasks"],
        columns: [
          {
            id: "col-todo",
            title: "Next",
            cards: [
              {
                id: "c1",
                title: "Set up team workspace",
                done: false,
                priority: "high",
                notes: "Invite the sales lead and verify permissions.",
              },
            ],
          },
          {
            id: "col-done",
            title: "Ready",
            cards: [{ id: "c2", title: "Draft quote prepared", done: true, priority: "low" }],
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
      fromNodeId: dealNoteId,
      toNodeId: stickyId,
      fromSide: "right",
      toSide: "left",
      label: "Security notes",
      color: "#1f5fd6",
      dashed: false,
      animated: false,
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
      label: "Updates quote",
      color: "#1f5fd6",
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
      label: "Rollout",
      color: "#047857",
      dashed: false,
      animated: false,
      animationStyle: "spark",
      style: "curved",
      arrowHead: "end",
      strokeWidth: 2,
    },
    "seed"
  );
}

export function useWorkspace(
  roomId: string,
  initialTemplate?: TemplateId | null,
  options: UseWorkspaceOptions = {}
) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot>({
    roomId,
    nodes: [],
    edges: [],
    strokes: [],
  });
  const [teamCueRules, setTeamCueRules] = useState<CallCueRule[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("offline");
  const [peers, setPeers] = useState<PeerAwarenessState[]>([]);
  const [workerBackend] = useState<"rust-wasm">("rust-wasm");
  const [wasmError, setWasmError] = useState<string | null>(null);
  const [bootStage, setBootStage] = useState<BootStage>("wasm");
  const [bootProgress, setBootProgress] = useState<number>(15);
  const [ready, setReady] = useState(false);
  const [localUser, setLocalUser] = useState(() => getOrCreateLocalUser());
  const [lastCompanionSignal, setLastCompanionSignal] = useState<CompanionSignalEvent | null>(null);

  const docRef = useRef<VeloCanvasDoc | null>(null);
  const providerRef = useRef<VeloCanvasWsProvider | null>(null);
  const workerRef = useRef<SpatialWorkerClient | null>(null);
  const localUserRef = useRef(localUser);
  localUserRef.current = localUser;
  const indexedFingerprintsRef = useRef<Map<string, string>>(new Map());
  const signalListenersRef = useRef<Set<(payload: Uint8Array) => void>>(new Set());
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sendTypedSignal = useCallback(
    (kind: string, data?: Record<string, unknown>, toId: string = "*") => {
      const json = JSON.stringify({
        fromId: localUserRef.current.id,
        toId,
        kind,
        ...(data !== undefined ? { data } : {}),
      });
      providerRef.current?.sendSignal(new TextEncoder().encode(json));
    },
    []
  );

  const signalBridge = useMemo(
    () => ({
      sendSignal(payload: Uint8Array) {
        providerRef.current?.sendSignal(payload);
      },
      onSignal(cb: (payload: Uint8Array) => void) {
        signalListenersRef.current.add(cb);
        return () => {
          signalListenersRef.current.delete(cb);
        };
      },
    }),
    []
  );

  const checkpointStore = useMemo(() => new IndexedDBCheckpointStore(), []);
  const privateCueStore = useMemo(() => new IndexedDBCuePrivateStore(), []);
  const offlineQueue = useMemo(() => new OfflineSessionQueue(), []);

  const syncServerHttp =
    process.env.NEXT_PUBLIC_SYNC_HTTP_URL ?? "http://localhost:4444";
  const syncServerWs =
    process.env.NEXT_PUBLIC_SYNC_WS_URL ?? "ws://localhost:4444";

  const ticketRole = useMemo(() => {
    if (!options.ticket) return null;
    return parseTicketClaimsUnsafe(options.ticket)?.role ?? null;
  }, [options.ticket]);

  const readOnly = Boolean(
    options.readOnly || options.shareToken || ticketRole === "viewer"
  );
  const isSandboxMode = !options.ticket && !options.shareToken;

  const blobStore = useMemo(
    () =>
      new ContentAddressedBlobStore(
        syncServerHttp,
        () => optionsRef.current.ticket ?? optionsRef.current.shareToken ?? null
      ),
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
    let wasmReady = false;
    indexedFingerprintsRef.current.clear();

    const fullSpatialSync = async (snap: BoardSnapshot) => {
      if (!wasmReady || cancelled) return;
      await spatial.bulkLoad(snap.nodes.map(nodeToSpatialRect));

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

    const applyIncrementalDiff = async (delta: BoardDelta) => {
      if (!wasmReady || cancelled) return;

      const upserts: SpatialRect[] = [];
      const changedIds = new Set<string>([
        ...delta.upsertedIds,
        ...delta.geometryChangedIds,
      ]);

      for (const id of changedIds) {
        const node = crdtDoc.getNode(id);
        if (!node) continue;
        upserts.push(nodeToSpatialRect(node));
      }

      if (upserts.length > 0 || delta.removedIds.length > 0) {
        await spatial.applySpatialDiff({
          upserts,
          removes: delta.removedIds,
        });
      }

      for (const id of delta.upsertedIds) {
        const node = crdtDoc.getNode(id);
        if (!node) continue;
        const body = extractNodeSearchText(node);
        const fingerprint = `${node.title}|${node.tags.join(",")}|${body}`;
        if (indexedFingerprintsRef.current.get(id) !== fingerprint) {
          indexedFingerprintsRef.current.set(id, fingerprint);
          await spatial.indexDocument({
            id: node.id,
            title: node.title,
            body,
            tags: node.tags,
          });
        }
      }

      for (const id of delta.removedIds) {
        if (indexedFingerprintsRef.current.delete(id)) {
          await spatial.removeDocument(id);
        }
      }
    };

    // Re-sync R-Tree and search index automatically after worker crash/restart
    spatial.onRestart = () => {
      if (cancelled) return;
      indexedFingerprintsRef.current.clear();
      void fullSpatialSync(crdtDoc.getSnapshot());
    };

    let rafId: number | null = null;
    let fallbackTimerId: ReturnType<typeof setTimeout> | null = null;
    let snapshotDirty = false;
    let lastBootError: string | null = null;

    const updateBoot = (stage: BootStage, progress: number, error: string | null = lastBootError) => {
      if (cancelled) return;
      lastBootError = error;
      setBootStage(stage);
      setBootProgress(progress);
      publishBootProgress({ stage, progress, error });
    };

    const flushSnapshot = () => {
      rafId = null;
      fallbackTimerId = null;
      if (cancelled || !snapshotDirty) return;
      snapshotDirty = false;
      setSnapshot(crdtDoc.getSnapshot());
    };

    const scheduleSnapshot = () => {
      snapshotDirty = true;
      if (rafId !== null || fallbackTimerId !== null) return;
      if (typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(flushSnapshot);
      } else {
        fallbackTimerId = setTimeout(flushSnapshot, 16);
      }
    };

    const unsubscribeDelta = crdtDoc.subscribeDelta((delta) => {
      if (cancelled) return;
      scheduleSnapshot();
      void applyIncrementalDiff(delta);
    });

    const unsubscribeCueRules = crdtDoc.subscribeCueRules((rules) => {
      if (!cancelled) setTeamCueRules(rules);
    });

    async function loadStorageWithTimeout(): Promise<void> {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let rejectBlocked: ((reason: Error) => void) | null = null;
      const timeoutOrBlocked = new Promise<void>((_, reject) => {
        rejectBlocked = reject;
        timer = setTimeout(() => {
          reject(new Error(`IndexedDB load timed out after ${IDB_LOAD_TIMEOUT_MS}ms`));
        }, IDB_LOAD_TIMEOUT_MS);
      });

      const maybeHooked = idb as IndexedDBPersistence & { onblocked?: () => void };
      maybeHooked.onblocked = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        rejectBlocked?.(new Error("IndexedDB open was blocked by another tab"));
      };

      const loadPromise = idb.load().catch((err: unknown) => {
        if (!cancelled) {
          console.warn("[useWorkspace] IndexedDB load failed, continuing in memory:", err);
        }
      });

      try {
        await Promise.race([loadPromise, timeoutOrBlocked]);
      } catch (err) {
        if (!cancelled) {
          console.warn("[useWorkspace] IndexedDB fallback active:", err);
        }
      } finally {
        if (timer !== null) {
          clearTimeout(timer);
        }
      }
    }

    async function boot() {
      updateBoot("wasm", 15, null);
      try {
        await spatial.init();
        wasmReady = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load Rust/WASM engine";
        lastBootError = msg;
        if (!cancelled) {
          setWasmError(msg);
        }
      }
      if (cancelled) return;

      updateBoot("storage", 45);
      await loadStorageWithTimeout();
      if (cancelled) return;

      if (crdtDoc.nodesMap.size === 0) {
        if (initialTemplate) {
          const { nodes, edges, variables } = buildTemplatePayload(initialTemplate, 40, 40, 2, 0);
          crdtDoc.upsertNodesBatch(nodes, "seed");
          for (const edge of edges) crdtDoc.upsertEdge(edge, "seed");
          if (variables) {
            for (const v of variables) crdtDoc.setVariable(v, "seed");
          }
        } else if (!roomId.startsWith("e2e-") && !roomId.startsWith("blank-")) {
          createStarterBoard(crdtDoc);
        }

        // Seed segment starter cue rules when a segment is specified on an empty room
        const seg = optionsRef.current.segment;
        if (seg && crdtDoc.getTeamCueRules().length === 0) {
          const profile = getCompanyProfile(seg);
          const firstNode = crdtDoc.getSnapshot().nodes.find((n) => n.type !== "frame");
          if (firstNode) {
            const now = Date.now();
            for (const packItem of profile.starterCuePack) {
              crdtDoc.upsertTeamCueRule(
                {
                  ...packItem,
                  id: `cue-${crypto.randomUUID().slice(0, 8)}`,
                  targetNodeId: firstNode.id,
                  visibility: "team",
                  createdBy: "seed",
                  updatedAt: now,
                },
                "seed"
              );
            }
          }
        }
      }

      // Offset initial starter camera so the left Canvas Tools sidebar never overlaps
      // the starter "01 — VeloCanvas Overview" frame (worldToScreen x = node.x - cam.x).
      if (typeof window !== "undefined" && crdtDoc.nodesMap.has("frame-welcome")) {
        const cam = useCameraStore.getState().camera;
        if (
          cam.x === DEFAULT_CAMERA.x &&
          cam.y === DEFAULT_CAMERA.y &&
          cam.zoom === DEFAULT_CAMERA.zoom
        ) {
          useCameraStore.getState().setCamera({
            x: DEFAULT_CAMERA.x - STARTER_CAMERA_OFFSET_X,
            y: DEFAULT_CAMERA.y,
            zoom: DEFAULT_CAMERA.zoom,
          });
        }
      }

      updateBoot("sync", 75);

      const initialSnap = crdtDoc.getSnapshot();
      setSnapshot(initialSnap);
      setTeamCueRules(crdtDoc.getTeamCueRules());
      if (wasmReady) {
        await fullSpatialSync(initialSnap).catch(() => {
          // Non-blocking graceful fallback if spatial worker fails during sync
        });
      }
      if (cancelled) return;

      const user = getOrCreateLocalUser();
      if (!cancelled) setLocalUser(user);

      const hasTicket = Boolean(optionsRef.current.ticket);
      provider = new VeloCanvasWsProvider({
        wsUrl: syncServerWs,
        roomId,
        doc: crdtDoc.doc,
        user,
        ticket: optionsRef.current.ticket,
        mode: hasTicket ? "sync" : "local-sandbox",
        offlineQueue,
        onStatusChange: (s) => !cancelled && setStatus(s),
        onPeersChange: (p) => !cancelled && setPeers(p),
        onAuthError: (code, reason) => optionsRef.current.onAuthError?.(code, reason),
        onAuthExpired: () => optionsRef.current.onAuthExpired?.(),
        onSignal: (payload) => {
          const parsed = parseCompanionSignal(payload);
          if (parsed && !cancelled) {
            setLastCompanionSignal(parsed);
          }
          optionsRef.current.onSignal?.(payload);
          for (const listener of signalListenersRef.current) {
            listener(payload);
          }
        },
      });
      providerRef.current = provider;
      if (!cancelled) {
        updateBoot("ready", 100);
        setReady(true);
      }
    }

    void boot();

    return () => {
      cancelled = true;
      if (rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (fallbackTimerId !== null) {
        clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }
      unsubscribeDelta();
      unsubscribeCueRules();
      provider?.destroy();
      void idb.destroy();
      spatial.destroy();
      crdtDoc.destroy();
      docRef.current = null;
      providerRef.current = null;
      workerRef.current = null;
    };
  }, [roomId, initialTemplate, syncServerWs, offlineQueue]);

  const updateUserName = useCallback((name: string) => {
    setLocalUser((prev) => {
      const updated = { ...prev, name };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("velocanvas_user", JSON.stringify(updated));
        } catch {
          // ignore
        }
      }
      providerRef.current?.updateUser(updated);
      return updated;
    });
  }, []);

  const createNode = useCallback(
    (type: NodeType, x: number, y: number, miniAppKind: MiniAppKind = "calculator"): CanvasNode | null => {
      if (readOnly) return null;
      const doc = docRef.current;
      if (!doc) return null;
      const now = Date.now();
      const id = `node-${crypto.randomUUID().slice(0, 8)}`;
      const maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);

      let node: CanvasNode;
      switch (type) {
        case "sticky":
          node = {
            id, type: "sticky", x, y, width: 240, height: 195, zIndex: maxZ + 1,
            title: "Sticky Note", color: "#fde047", tags: ["note"], text: "",
            fontSize: "md", createdAt: now, updatedAt: now,
          };
          break;
        case "markdown":
          node = {
            id, type: "markdown", x, y, width: 340, height: 260, zIndex: maxZ + 1,
            title: "Markdown Doc", color: "#111827", tags: ["doc"],
            markdown: "# Untitled Note\n\n- [ ] Capture key ideas",
            createdAt: now, updatedAt: now,
          };
          break;
        case "checklist":
          node = {
            id, type: "checklist", x, y, width: 310, height: 290, zIndex: maxZ + 1,
            title: "Cross-List", color: "#111827", tags: ["tasks", "checklist"],
            items: [
              { id: crypto.randomUUID(), text: "First task to cross off", done: false, priority: "med" },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        case "miniapp": {
          const safeKind: MiniAppKind = miniAppKind === "workflow" ? "calculator" : miniAppKind;
          node = {
            id, type: "miniapp", x, y, width: 310, height: safeKind === "slider" ? 360 : 350, zIndex: maxZ + 1,
            title:
              safeKind === "calculator"
                ? "Calculator"
                : safeKind === "slider"
                  ? "Parameter Slider"
                  : safeKind === "timer"
                    ? "Focus Timer"
                    : safeKind === "converter"
                      ? "Unit Converter"
                      : "Goal Counter",
            color: "#111827", tags: ["miniapp", safeKind], appKind: safeKind,
            state:
              safeKind === "slider"
                ? {
                    params: [
                      {
                        id: `param-${crypto.randomUUID().slice(0, 8)}`,
                        name: "seats",
                        label: "Seats",
                        value: 50,
                        min: 1,
                        max: 500,
                        step: 1,
                        unit: "seats",
                        kind: "slider",
                      },
                      {
                        id: `param-${crypto.randomUUID().slice(0, 8)}`,
                        name: "hourly_rate",
                        label: "Hourly Rate",
                        value: 120,
                        min: 10,
                        max: 500,
                        step: 5,
                        unit: "€/h",
                        kind: "slider",
                      },
                      {
                        id: `param-${crypto.randomUUID().slice(0, 8)}`,
                        name: "discount",
                        label: "Discount",
                        value: 0.15,
                        min: 0,
                        max: 0.6,
                        step: 0.01,
                        unit: "ratio",
                        kind: "slider",
                      },
                    ],
                  }
                : {
                    expr: "", result: "0", history: [],
                    durationSec: 1500, sessions: 0,
                    count: 0, target: 10,
                    category: "length", value: "1",
                  },
            createdAt: now, updatedAt: now,
          };
          break;
        }
        case "pdf":
          node = {
            id, type: "pdf", x, y, width: 360, height: 440, zIndex: maxZ + 1,
            title: "PDF Card", color: "#111827", tags: ["pdf"],
            blobHash: "", fileName: "No file selected", pageCount: 1, currentPage: 1,
            extractedText: "", createdAt: now, updatedAt: now,
          };
          break;
        case "video":
          node = {
            id, type: "video", x, y, width: 360, height: 300, zIndex: maxZ + 1,
            title: "Video Card", color: "#111827", tags: ["video"],
            fileName: "No video selected", bookmarks: [], createdAt: now, updatedAt: now,
          };
          break;
        case "code":
          node = {
            id, type: "code", x, y, width: 360, height: 260, zIndex: maxZ + 1,
            title: "Code Snippet", color: "#0d1117", tags: ["code"],
            language: "javascript",
            code: "console.log('Hello from VeloCanvas!');",
            lastOutput: "", createdAt: now, updatedAt: now,
          };
          break;
        case "kanban":
          node = {
            id, type: "kanban", x, y, width: 480, height: 290, zIndex: maxZ + 1,
            title: "Kanban Board", color: "#111827", tags: ["kanban"],
            columns: [
              { id: "todo", title: "To Do", cards: [] },
              { id: "doing", title: "In Progress", cards: [] },
              { id: "done", title: "Done", cards: [] },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        case "frame": {
          const frameCount = snapshot.nodes.filter((n) => n.type === "frame").length;
          node = {
            id, type: "frame", x, y, width: 960, height: 540, zIndex: 0,
            title: `Frame ${frameCount + 1}`, color: "#1e293b", tags: ["frame"],
            order: frameCount, aspectRatio: "16:9", createdAt: now, updatedAt: now,
          };
          break;
        }
        case "image":
          node = {
            id, type: "image", x, y, width: 360, height: 280, zIndex: maxZ + 1,
            title: "Image", color: "#111827", tags: ["image"],
            src: "", caption: "", markers: [],
            createdAt: now, updatedAt: now,
          };
          break;
        case "gantt": {
          const today = new Date().toISOString().slice(0, 10);
          const plusDays = (d: number) => new Date(now + d * 86_400_000).toISOString().slice(0, 10);
          node = {
            id, type: "gantt", x, y, width: 520, height: 300, zIndex: maxZ + 1,
            title: "Gantt Timeline", color: "#111827", tags: ["gantt", "timeline"],
            zoomScale: "week",
            showDependencies: true,
            tasks: [
              { id: `gt-${crypto.randomUUID().slice(0, 8)}`, title: "Discovery & Scope", startDate: today, endDate: plusDays(5), progress: 100, color: "#34d399" },
              { id: `gt-${crypto.randomUUID().slice(0, 8)}`, title: "Core Build", startDate: plusDays(4), endDate: plusDays(12), progress: 45, color: "#38bdf8" },
              { id: `gt-${crypto.randomUUID().slice(0, 8)}`, title: "Launch Gate", startDate: plusDays(13), endDate: plusDays(13), progress: 0, color: "#fbbf24", milestone: true },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        }
        case "table": {
          const cItem = `col-${crypto.randomUUID().slice(0, 6)}`;
          const cQty = `col-${crypto.randomUUID().slice(0, 6)}`;
          const cPrice = `col-${crypto.randomUUID().slice(0, 6)}`;
          const cTotal = `col-${crypto.randomUUID().slice(0, 6)}`;
          node = {
            id, type: "table", x, y, width: 500, height: 300, zIndex: maxZ + 1,
            title: "Live Table", color: "#111827", tags: ["table", "data"],
            columns: [
              { id: cItem, name: "Item", kind: "text" },
              { id: cQty, name: "Qty", kind: "number", summary: "sum" },
              { id: cPrice, name: "Price", kind: "currency", currencySymbol: "€", summary: "avg" },
              { id: cTotal, name: "Total", kind: "formula", formula: "qty * price", summary: "sum" },
            ],
            rows: [
              { id: `row-${crypto.randomUUID().slice(0, 8)}`, cells: { [cItem]: "Seats License", [cQty]: 50, [cPrice]: 120, [cTotal]: 6000 } },
              { id: `row-${crypto.randomUUID().slice(0, 8)}`, cells: { [cItem]: "Onboarding", [cQty]: 1, [cPrice]: 1500, [cTotal]: 1500 } },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        }
        case "chart":
          node = {
            id, type: "chart", x, y, width: 380, height: 290, zIndex: maxZ + 1,
            title: "Live Chart / KPI", color: "#111827", tags: ["chart", "kpi"],
            chartKind: "bar",
            unit: "€",
            subtitle: "Live bound metrics",
            targetValue: 10000,
            series: [
              { id: `pt-${crypto.randomUUID().slice(0, 8)}`, label: "Q1", value: 4200, color: "#38bdf8" },
              { id: `pt-${crypto.randomUUID().slice(0, 8)}`, label: "Q2", value: 6800, color: "#34d399" },
              { id: `pt-${crypto.randomUUID().slice(0, 8)}`, label: "Q3", value: 5400, color: "#a78bfa" },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        case "mindmap": {
          const rootId = `mm-root-${crypto.randomUUID().slice(0, 6)}`;
          node = {
            id, type: "mindmap", x, y, width: 440, height: 320, zIndex: maxZ + 1,
            title: "Mind-Map", color: "#111827", tags: ["mindmap", "ideas"],
            layout: "right",
            branches: [
              { id: rootId, parentId: null, text: "Central Goal", color: "#38bdf8" },
              { id: `mm-${crypto.randomUUID().slice(0, 6)}`, parentId: rootId, text: "Core Pillar", color: "#a78bfa" },
              { id: `mm-${crypto.randomUUID().slice(0, 6)}`, parentId: rootId, text: "Quick Win", color: "#34d399" },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
        }
        case "decision":
          node = {
            id, type: "decision", x, y, width: 400, height: 340, zIndex: maxZ + 1,
            title: "Decision Gate", color: "#111827", tags: ["decision", "approval"],
            status: "review",
            owner: localUserRef.current.name,
            summary: "Select the best rollout option before greenlighting execution.",
            options: [
              {
                id: `opt-${crypto.randomUUID().slice(0, 6)}`,
                title: "Phased Rollout",
                pros: ["Lower risk", "Fast feedback loop"],
                cons: ["Two-week overlap"],
                score: 8,
              },
              {
                id: `opt-${crypto.randomUUID().slice(0, 6)}`,
                title: "Big-Bang Cutover",
                pros: ["Single launch date"],
                cons: ["Higher blast radius"],
                score: 5,
              },
            ],
            createdAt: now, updatedAt: now,
          };
          break;
      }

      doc.upsertNode(node);
      return node;
    },
    [readOnly, snapshot.nodes]
  );

  const upsertNodesBatch = useCallback(
    (nodes: CanvasNode[]) => {
      if (readOnly || nodes.length === 0) return;
      docRef.current?.upsertNodesBatch(nodes, "local");
    },
    [readOnly]
  );

  const patchNode = useCallback(
    (id: string, patch: Partial<CanvasNode>, origin: string = "local") => {
      if (readOnly) return;
      docRef.current?.patchNode(id, patch, origin);
    },
    [readOnly]
  );

  const patchNodesPositions = useCallback(
    (updates: { id: string; x: number; y: number }[]) => {
      if (readOnly || updates.length === 0) return;
      const doc = docRef.current;
      if (!doc) return;
      const batch: CanvasNode[] = [];
      for (const u of updates) {
        const current = doc.getNode(u.id);
        if (current) {
          batch.push({ ...current, x: u.x, y: u.y });
        }
      }
      if (batch.length > 0) doc.upsertNodesBatch(batch, "local");
    },
    [readOnly]
  );

  const duplicateNodes = useCallback(
    (ids: string[]): string[] => {
      if (readOnly || ids.length === 0) return [];
      const doc = docRef.current;
      if (!doc) return [];
      const now = Date.now();
      let maxZ = snapshot.nodes.reduce((m, n) => Math.max(m, n.zIndex), 1);
      const clones: CanvasNode[] = [];
      for (const id of ids) {
        const orig = doc.getNode(id);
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
    [readOnly, snapshot.nodes]
  );

  const deleteNodes = useCallback(
    (ids: string[]) => {
      if (readOnly || ids.length === 0) return;
      docRef.current?.deleteNodes(ids);
    },
    [readOnly]
  );

  const upsertEdge = useCallback(
    (edge: CanvasEdge) => {
      if (readOnly) return;
      docRef.current?.upsertEdge(edge);
    },
    [readOnly]
  );

  const deleteEdge = useCallback(
    (id: string) => {
      if (readOnly) return;
      docRef.current?.deleteEdge(id);
    },
    [readOnly]
  );

  const addStroke = useCallback(
    (stroke: CanvasStroke) => {
      if (readOnly) return;
      docRef.current?.addStroke(stroke);
    },
    [readOnly]
  );

  const upsertTeamCueRule = useCallback(
    (rule: CallCueRule) => {
      if (readOnly) return;
      docRef.current?.upsertTeamCueRule(rule, "local");
    },
    [readOnly]
  );

  const deleteTeamCueRule = useCallback(
    (ruleId: string) => {
      if (readOnly) return;
      docRef.current?.deleteTeamCueRule(ruleId, "local");
    },
    [readOnly]
  );

  const replaceFromYjsSnapshot = useCallback(
    (bytes: Uint8Array) => {
      if (readOnly) {
        throw new Error("Read-only mode: cannot restore checkpoint");
      }
      docRef.current?.replaceFromYjsSnapshot(bytes, "restore");
    },
    [readOnly]
  );

  const undo = useCallback(() => {
    if (readOnly) return;
    docRef.current?.undo();
  }, [readOnly]);

  const redo = useCallback(() => {
    if (readOnly) return;
    docRef.current?.redo();
  }, [readOnly]);

  const spawnTenThousandStressNodes = useCallback(() => {
    if (readOnly) return;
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
  }, [readOnly]);

  return {
    ready,
    bootStage,
    bootProgress,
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
    crdtDoc: docRef,
    spatialWorker: workerRef,
    provider: providerRef,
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
  };
}
