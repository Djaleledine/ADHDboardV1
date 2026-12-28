"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasNode, VeloCanvasDoc } from "@velocanvas/sync";
import type {
  DataFlowNode,
  LayoutEdgeInput,
  LayoutNodeInput,
  SpatialWorkerClient,
} from "../workers/spatial-client";

const DEBOUNCE_MS = 150;

function toDataFlowNode(n: CanvasNode): DataFlowNode {
  if (n.type === "checklist") {
    const total = n.items.length;
    const done = n.items.filter((i) => i.done).length;
    return {
      id: n.id,
      kind: "checklist",
      value: total === 0 ? 0 : Math.round((done / total) * 100),
    };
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
}

function isDataFlowRelevant(node: CanvasNode | undefined): boolean {
  if (!node) return false;
  if (node.type === "checklist") return true;
  if (node.type === "miniapp" && (node.appKind === "counter" || node.appKind === "calculator")) {
    return true;
  }
  return false;
}

export interface AutoDataFlowResult {
  runNow: () => Promise<number>;
  cycleNodeIds: string[];
}

/**
 * 150 ms debounced automatic Rust `propagateDataFlow` hook with `topologicalSortBoard` cycle guard.
 * Ignores deltas emitted with origin `"dataflow"` or `"remote-readonly"` to prevent feedback loops.
 */
export function useAutoDataFlow(
  doc: VeloCanvasDoc | null,
  worker: SpatialWorkerClient | null,
  enabled: boolean,
  onCycleDetected?: (cycleNodeIds: string[]) => void
): AutoDataFlowResult {
  const [cycleNodeIds, setCycleNodeIds] = useState<string[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runningRef = useRef(false);
  const onCycleRef = useRef(onCycleDetected);
  const lastCycleKeyRef = useRef("");
  onCycleRef.current = onCycleDetected;

  const runNow = useCallback(async (): Promise<number> => {
    if (!enabled || !doc || !worker || runningRef.current) return 0;
    runningRef.current = true;
    try {
      const snap = doc.getSnapshot();
      if (snap.edges.length === 0) {
        if (lastCycleKeyRef.current !== "") {
          lastCycleKeyRef.current = "";
          setCycleNodeIds([]);
        }
        return 0;
      }

      const layoutNodes: LayoutNodeInput[] = snap.nodes.map((n) => ({
        id: n.id,
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.collapsed ? 38 : n.height,
      }));
      const layoutEdges: LayoutEdgeInput[] = snap.edges.map((e) => ({
        from_id: e.fromNodeId,
        to_id: e.toNodeId,
        label: e.label ?? "",
      }));

      const topo = await worker.topologicalSortBoard(layoutNodes, layoutEdges);
      const cycleSet = new Set<string>(topo?.has_cycle ? topo.cycle_node_ids : []);
      const cycleList = Array.from(cycleSet).sort();
      const cycleKey = cycleList.join(",");
      if (cycleKey !== lastCycleKeyRef.current) {
        lastCycleKeyRef.current = cycleKey;
        setCycleNodeIds(cycleList);
        if (cycleList.length > 0) {
          onCycleRef.current?.(cycleList);
        }
      }

      const safeNodes = snap.nodes.filter((n) => !cycleSet.has(n.id));
      const safeEdges = layoutEdges.filter(
        (e) => !cycleSet.has(e.from_id) && !cycleSet.has(e.to_id)
      );
      if (safeEdges.length === 0) return 0;

      const dfNodes = safeNodes.map(toDataFlowNode);
      const updates = await worker.propagateDataFlow(dfNodes, safeEdges);
      if (!updates || updates.length === 0) return 0;

      const byId = new Map(safeNodes.map((n) => [n.id, n]));
      let updatedCount = 0;

      for (const u of updates) {
        if (cycleSet.has(u.id)) continue;
        const target = byId.get(u.id);
        if (!target || target.type !== "miniapp") continue;
        const st = target.state ?? {};

        if (target.appKind === "counter") {
          const prevCount = Number(st.count ?? 0);
          if (prevCount !== u.value) {
            doc.patchNode(target.id, { state: { ...st, count: u.value } }, "dataflow");
            updatedCount += 1;
          }
        } else if (target.appKind === "calculator") {
          const prevResult = String(st.result ?? "");
          if (prevResult !== u.formatted) {
            doc.patchNode(target.id, { state: { ...st, result: u.formatted } }, "dataflow");
            updatedCount += 1;
          }
        }
      }

      return updatedCount;
    } catch {
      return 0;
    } finally {
      runningRef.current = false;
    }
  }, [doc, worker, enabled]);

  useEffect(() => {
    if (!enabled || !doc || !worker) return;

    const unsubscribe = doc.subscribeDelta((delta) => {
      if (delta.origin === "dataflow" || delta.origin === "remote-readonly") {
        return;
      }

      const relevant =
        delta.edgesChanged ||
        delta.upsertedIds.some((id) => isDataFlowRelevant(doc.getNode(id)));
      if (!relevant) return;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void runNow();
      }, DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [doc, worker, enabled, runNow]);

  return { runNow, cycleNodeIds };
}
