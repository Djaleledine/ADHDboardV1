"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BoardVariable,
  CanvasEdge,
  CanvasNode,
  ChartNodeData,
  EdgeTransferBinding,
  MiniAppNodeData,
  SliderParam,
  TableNodeData,
  TransferMode,
  VeloCanvasDoc,
} from "@velocanvas/sync";
import {
  applyTransferBetweenNodes,
  buildEdgeBindingId,
  evaluateFormulaLocal,
  syncBinding,
  variablesToNumericMap,
} from "../dataflow/adapters";
import { formatNumberCompact, makeDiagnostic, sanitizeVariableName } from "../dataflow/errors";
import type {
  EdgeBindingErrorEntry,
  TransferExecutionResult,
  TransferRequest,
} from "../dataflow/types";
import type {
  DataFlowNode,
  LayoutEdgeInput,
  LayoutNodeInput,
  SpatialWorkerClient,
} from "../workers/spatial-client";

const DEBOUNCE_MS = 120;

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
  return node.type !== "frame" && node.type !== "pdf" && node.type !== "video" && node.type !== "image";
}

function collectBindingErrors(edges: CanvasEdge[]): EdgeBindingErrorEntry[] {
  const out: EdgeBindingErrorEntry[] = [];
  for (const edge of edges) {
    if (!edge.bindings || edge.bindings.length === 0) continue;
    for (const binding of edge.bindings) {
      if (binding.error) {
        out.push({
          edgeId: edge.id,
          bindingId: binding.id,
          targetNodeId: edge.toNodeId,
          diagnostic: binding.error,
        });
      }
    }
  }
  return out;
}

function hasAnyIdentifier(expr: string, names: ReadonlySet<string>): boolean {
  if (!expr || names.size === 0) return false;
  const matches = expr.match(/[a-zA-Z_][a-zA-Z0-9_]*/g);
  if (!matches) return false;
  return matches.some((m) => names.has(m));
}

function recomputeVariableDrivenNodes(
  doc: VeloCanvasDoc,
  nodes: CanvasNode[],
  variables: Record<string, BoardVariable>,
  edges: CanvasEdge[] = []
): number {
  const numVars = variablesToNumericMap(variables);
  const varNameSet = new Set(Object.keys(numVars));
  if (varNameSet.size === 0) return 0;

  let updated = 0;

  // Pass 1: Re-evaluate calculator & table formula nodes first so any derived variables
  // (e.g. ROI Calculator -> roi_total -> KPI Chart) cascade in a single pass.
  for (const node of nodes) {
    if (node.locked) continue;

    // 1. Table formula columns referencing board variables
    if (node.type === "table") {
      const formulaCols = node.columns.filter((c) => c.kind === "formula" && c.formula?.trim());
      if (formulaCols.length === 0) continue;
      let changed = false;
      const nextRows = node.rows.map((row) => {
        // Expose numeric row cell values by sanitized column name alongside board variables
        const rowVars: Record<string, number> = { ...numVars };
        for (const col of node.columns) {
          if (col.kind === "formula") continue;
          const rawVal = row.cells[col.id];
          if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
            rowVars[sanitizeVariableName(col.name)] = rawVal;
          }
        }
        let rowChanged = false;
        const nextCells = { ...row.cells };
        for (const fCol of formulaCols) {
          const outcome = evaluateFormulaLocal(fCol.formula!, rowVars);
          const nextVal = outcome.ok ? outcome.value : outcome.formatted;
          if (nextCells[fCol.id] !== nextVal) {
            nextCells[fCol.id] = nextVal;
            rowChanged = true;
          }
        }
        if (rowChanged) {
          changed = true;
          return { ...row, cells: nextCells };
        }
        return row;
      });
      if (changed) {
        doc.patchNode(node.id, { rows: nextRows } as Partial<TableNodeData>, "dataflow");
        updated += 1;
      }
      continue;
    }

    // 2. Calculator expressions referencing board variables
    if (node.type === "miniapp" && node.appKind === "calculator") {
      const st = node.state ?? {};
      const expr = typeof st.expr === "string" ? st.expr.trim() : "";
      if (!expr || !hasAnyIdentifier(expr, varNameSet)) continue;
      const outcome = evaluateFormulaLocal(expr, numVars);
      const nextResult = outcome.formatted;
      if (String(st.result ?? "") !== nextResult) {
        doc.patchNode(
          node.id,
          {
            state: {
              ...st,
              result: nextResult,
              lastError: outcome.ok ? undefined : outcome.diagnostic,
            },
          } as Partial<MiniAppNodeData>,
          "dataflow"
        );
        updated += 1;
      }
      // Propagate derived calculator output to any outgoing named-variable bindings (e.g. roi_total)
      if (outcome.ok && Number.isFinite(outcome.value) && edges.length > 0) {
        for (const edge of edges) {
          if (edge.fromNodeId !== node.id || !edge.bindings) continue;
          for (const binding of edge.bindings) {
            if (binding.paused || !binding.variableName) continue;
            const outVarName = sanitizeVariableName(binding.variableName);
            if (numVars[outVarName] !== outcome.value) {
              numVars[outVarName] = outcome.value;
              varNameSet.add(outVarName);
              const existingOut = variables[outVarName];
              doc.setVariable(
                {
                  name: outVarName,
                  value: outcome.value,
                  unit: existingOut?.unit,
                  sourceNodeId: node.id,
                  sourceSelector: binding.sourceSelector,
                  updatedAt: Date.now(),
                },
                "dataflow"
              );
            }
          }
        }
      }
      continue;
    }
  }

  // Pass 2: Sync chart series points and slider params to updated variables
  for (const node of nodes) {
    if (node.locked) continue;

    // 3. Chart series points bound to variableName
    if (node.type === "chart") {
      let changed = false;
      const nextSeries = node.series.map((pt) => {
        if (!pt.variableName) return pt;
        const boundVal = numVars[pt.variableName];
        if (boundVal === undefined || pt.value === boundVal) return pt;
        changed = true;
        return { ...pt, value: boundVal };
      });
      if (changed) {
        doc.patchNode(node.id, { series: nextSeries } as Partial<ChartNodeData>, "dataflow");
        updated += 1;
      }
      continue;
    }

    // 4. Slider mini-app params synchronized to matching board variables
    if (node.type === "miniapp" && node.appKind === "slider") {
      const st = node.state ?? {};
      if (!Array.isArray(st.params)) continue;
      let changed = false;
      const nextParams = (st.params as SliderParam[]).map((param) => {
        const boundVal = numVars[param.name];
        if (boundVal === undefined) return param;
        const clamped = Math.min(param.max, Math.max(param.min, boundVal));
        if (param.value === clamped) return param;
        changed = true;
        return { ...param, value: clamped };
      });
      if (changed) {
        doc.patchNode(
          node.id,
          { state: { ...st, params: nextParams } } as Partial<MiniAppNodeData>,
          "dataflow"
        );
        updated += 1;
      }
    }
  }
  return updated;
}

export interface AutoDataFlowResult {
  runNow: (changedNodeIds?: string[]) => Promise<number>;
  cycleNodeIds: string[];
  bindingErrors: EdgeBindingErrorEntry[];
  executeTransfer: (req: TransferRequest) => TransferExecutionResult;
  updateVariable: (name: string, value: number, writerNodeId?: string) => void;
  unlinkBinding: (edgeId: string, bindingId: string) => void;
  toggleBindingMode: (edgeId: string, bindingId: string, nextMode?: TransferMode) => void;
}

/**
 * 120 ms debounced automatic Data-Flow engine combining:
 * 1. Legacy Rust/WASM `propagateDataFlow` for bare numeric edges without `bindings`.
 * 2. Universal `EdgeTransferBinding` propagation + `BoardVariable` two-way sync outward
 *    from `delta.upsertedIds` with visited-set oscillation guards.
 * 3. Live formula re-evaluation for `table`, `calculator`, `chart`, and `slider` cards.
 *
 * Ignores deltas emitted with origin `"dataflow"` or `"remote-readonly"` to prevent feedback loops.
 */
export function useAutoDataFlow(
  doc: VeloCanvasDoc | null,
  worker: SpatialWorkerClient | null,
  enabled: boolean,
  onCycleDetected?: (cycleNodeIds: string[]) => void
): AutoDataFlowResult {
  const [cycleNodeIds, setCycleNodeIds] = useState<string[]>([]);
  const [bindingErrors, setBindingErrors] = useState<EdgeBindingErrorEntry[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runningRef = useRef(false);
  const pendingChangedIdsRef = useRef<Set<string>>(new Set());
  const onCycleRef = useRef(onCycleDetected);
  const lastCycleKeyRef = useRef("");
  const lastErrKeyRef = useRef("");
  onCycleRef.current = onCycleDetected;

  const publishErrors = useCallback((edges: CanvasEdge[]) => {
    const errs = collectBindingErrors(edges);
    const key = errs.map((e) => `${e.edgeId}:${e.bindingId}:${e.diagnostic.code}:${e.diagnostic.message}`).join("|");
    if (key !== lastErrKeyRef.current) {
      lastErrKeyRef.current = key;
      setBindingErrors(errs);
    }
  }, []);

  const runNow = useCallback(
    async (explicitChangedIds?: string[]): Promise<number> => {
      if (!enabled || !doc || !worker || runningRef.current) return 0;
      runningRef.current = true;
      try {
        const snap = doc.getSnapshot();
        const variables: Record<string, BoardVariable> = snap.variables ?? doc.getVariables();
        const seedIds = new Set<string>(explicitChangedIds ?? Array.from(pendingChangedIdsRef.current));
        pendingChangedIdsRef.current.clear();

        let updatedCount = 0;

        // Track cycle nodes via Rust topological sort when edges exist
        let cycleSet = new Set<string>();
        if (snap.edges.length > 0) {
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
          cycleSet = new Set<string>(topo?.has_cycle ? topo.cycle_node_ids : []);
          const cycleList = Array.from(cycleSet).sort();
          const cycleKey = cycleList.join(",");
          if (cycleKey !== lastCycleKeyRef.current) {
            lastCycleKeyRef.current = cycleKey;
            setCycleNodeIds(cycleList);
            if (cycleList.length > 0) {
              onCycleRef.current?.(cycleList);
            }
          }

          // 1. Legacy Rust propagateDataFlow ONLY for bare numeric edges without explicit bindings
          const bareEdges = snap.edges.filter((e) => !e.bindings || e.bindings.length === 0);
          const safeNodes = snap.nodes.filter((n) => !cycleSet.has(n.id));
          const safeBareEdges: LayoutEdgeInput[] = bareEdges
            .filter((e) => !cycleSet.has(e.fromNodeId) && !cycleSet.has(e.toNodeId))
            .map((e) => ({
              from_id: e.fromNodeId,
              to_id: e.toNodeId,
              label: e.label ?? "",
            }));

          if (safeBareEdges.length > 0) {
            const dfNodes = safeNodes.map(toDataFlowNode);
            const updates = await worker.propagateDataFlow(dfNodes, safeBareEdges);
            if (updates && updates.length > 0) {
              const byId = new Map(safeNodes.map((n) => [n.id, n]));
              for (const u of updates) {
                if (cycleSet.has(u.id)) continue;
                const target = byId.get(u.id);
                if (!target || target.type !== "miniapp" || target.locked) continue;
                const st = target.state ?? {};

                if (target.appKind === "counter") {
                  const prevCount = Number(st.count ?? 0);
                  if (prevCount !== u.value) {
                    doc.patchNode(target.id, { state: { ...st, count: u.value } }, "dataflow");
                    updatedCount += 1;
                    seedIds.add(target.id);
                  }
                } else if (target.appKind === "calculator") {
                  const prevResult = String(st.result ?? "");
                  if (prevResult !== u.formatted) {
                    doc.patchNode(
                      target.id,
                      { state: { ...st, result: u.formatted } },
                      "dataflow"
                    );
                    updatedCount += 1;
                    seedIds.add(target.id);
                  }
                }
              }
            }
          }

          // 2. Bound edges BFS outward from changed nodes (visited-set prevents two-way oscillation!)
          const boundEdges = snap.edges.filter((e) => e.bindings && e.bindings.length > 0);
          if (boundEdges.length > 0) {
            const queue: string[] =
              seedIds.size > 0
                ? Array.from(seedIds)
                : boundEdges.map((e) => e.fromNodeId);
            const visited = new Set<string>(queue);
            const processedBindings = new Set<string>();
            const currentVars: Record<string, BoardVariable> = { ...variables };

            while (queue.length > 0) {
              const activeNodeId = queue.shift()!;
              for (const edge of boundEdges) {
                if (!edge.bindings || edge.bindings.length === 0) continue;
                if (edge.fromNodeId !== activeNodeId && edge.toNodeId !== activeNodeId) continue;

                // Refresh edge from doc snapshot to avoid overwriting concurrent binding edits
                const liveEdge = doc.getSnapshot().edges.find((e) => e.id === edge.id) ?? edge;
                for (const binding of liveEdge.bindings ?? []) {
                  const visitKey = `${edge.id}:${binding.id}`;
                  if (processedBindings.has(visitKey)) continue;
                  if (binding.mode === "one-way" && activeNodeId !== edge.fromNodeId) continue;
                  processedBindings.add(visitKey);

                  // Check for cycle on opposing one-way bindings
                  if (
                    binding.mode === "one-way" &&
                    cycleSet.has(edge.fromNodeId) &&
                    cycleSet.has(edge.toNodeId)
                  ) {
                    const diag = makeDiagnostic("CYCLE_DETECTED", {
                      sourceLabel: doc.getNode(edge.fromNodeId)?.title || edge.fromNodeId,
                      targetLabel: doc.getNode(edge.toNodeId)?.title || edge.toNodeId,
                    });
                    const nextBindings = (liveEdge.bindings ?? []).map((b) =>
                      b.id === binding.id ? { ...b, error: diag } : b
                    );
                    doc.patchEdge(edge.id, { bindings: nextBindings }, "dataflow");
                    continue;
                  }

                  const result = syncBinding(doc, liveEdge, binding, activeNodeId, currentVars);
                  if (result.applied) {
                    updatedCount += result.writtenNodeIds.length;
                    if (result.variableUpdated) {
                      const updatedVar = doc.getVariables()[result.variableUpdated];
                      if (updatedVar) currentVars[result.variableUpdated] = updatedVar;
                    }
                    for (const nextId of result.writtenNodeIds) {
                      if (!visited.has(nextId)) {
                        visited.add(nextId);
                        queue.push(nextId);
                      }
                    }
                  }
                }
              }
            }
          }
        } else if (lastCycleKeyRef.current !== "") {
          lastCycleKeyRef.current = "";
          setCycleNodeIds([]);
        }

        // 3. Re-evaluate table formulas, variable-referencing calculators, charts, and sliders
        const latestSnap = doc.getSnapshot();
        const latestVars = latestSnap.variables ?? doc.getVariables();
        updatedCount += recomputeVariableDrivenNodes(
          doc,
          latestSnap.nodes,
          latestVars,
          latestSnap.edges
        );

        publishErrors(latestSnap.edges);
        return updatedCount;
      } catch {
        return 0;
      } finally {
        runningRef.current = false;
      }
    },
    [doc, worker, enabled, publishErrors]
  );

  const executeTransfer = useCallback(
    (req: TransferRequest): TransferExecutionResult => {
      if (!doc || !enabled) {
        return { appliedCount: 0, createdBindings: 0, errors: [] };
      }

      const snap = doc.getSnapshot();
      const sourceNode = doc.getNode(req.selection.nodeId);
      if (!sourceNode) {
        return {
          appliedCount: 0,
          createdBindings: 0,
          errors: [],
        };
      }

      const variables = snap.variables ?? doc.getVariables();
      const cleanVarName = req.variableName ? sanitizeVariableName(req.variableName) : undefined;
      let appliedCount = 0;
      let createdBindings = 0;
      const errors: TransferExecutionResult["errors"] = [];

      for (const edgeId of req.targetEdgeIds) {
        const edge = snap.edges.find((e) => e.id === edgeId);
        if (!edge) continue;
        const targetNode = doc.getNode(edge.toNodeId);
        if (!targetNode) continue;

        const bindingId = buildEdgeBindingId();
        const applyResult = applyTransferBetweenNodes(
          sourceNode,
          targetNode,
          {
            mode: req.mode,
            selection: req.selection,
            bindingId,
            edgeId: edge.id,
            variableName: cleanVarName,
            isSync: false,
            direction: "source-to-target",
          },
          variables
        );

        if (applyResult.error) {
          errors.push({
            edgeId: edge.id,
            targetNodeId: targetNode.id,
            diagnostic: applyResult.error,
          });
          continue;
        }

        if (applyResult.targetPatch && Object.keys(applyResult.targetPatch).length > 0) {
          doc.patchNode(targetNode.id, applyResult.targetPatch, "local");
          appliedCount += 1;
        }
        if (applyResult.sourcePatch && Object.keys(applyResult.sourcePatch).length > 0) {
          doc.patchNode(sourceNode.id, applyResult.sourcePatch, "local");
        }
        if (applyResult.variableUpdate) {
          doc.setVariable(applyResult.variableUpdate, "local");
        }

        if (req.mode === "one-way" || req.mode === "two-way") {
          const newBinding: EdgeTransferBinding = {
            id: bindingId,
            sourceSelector: {
              kind: req.selection.kind,
              itemId: req.selection.itemId,
              columnId: req.selection.columnId,
              rowId: req.selection.rowId,
              field: req.selection.field,
              variableName: cleanVarName,
              label: req.selection.label,
            },
            targetSelector: {
              kind: req.selection.kind,
              itemId: applyResult.peerItemId,
              variableName: cleanVarName,
              label: targetNode.title || targetNode.type,
            },
            payloadKind: req.selection.kind,
            mode: req.mode,
            variableName: cleanVarName,
            lastSyncedAt: Date.now(),
            lastWriterNodeId: sourceNode.id,
          };

          const existingBindings = edge.bindings ?? [];
          const edgePatch: Partial<CanvasEdge> = {
            bindings: [...existingBindings, newBinding],
          };
          if (req.mode === "two-way") {
            edgePatch.arrowHead = "both";
          } else if (!edge.arrowHead) {
            edgePatch.arrowHead = "end";
          }
          if (cleanVarName && !edge.label) {
            edgePatch.label = `{{${cleanVarName}}}`;
          }
          doc.patchEdge(edge.id, edgePatch, "local");
          createdBindings += 1;
        }
      }

      // Immediately recompute variable-driven formula cards after transfer
      const refreshed = doc.getSnapshot();
      recomputeVariableDrivenNodes(
        doc,
        refreshed.nodes,
        refreshed.variables ?? doc.getVariables(),
        refreshed.edges
      );
      publishErrors(doc.getSnapshot().edges);

      return { appliedCount, createdBindings, errors };
    },
    [doc, enabled, publishErrors]
  );

  const updateVariable = useCallback(
    (name: string, value: number, writerNodeId?: string) => {
      if (!doc || !enabled || !Number.isFinite(value)) return;
      const cleanName = sanitizeVariableName(name);
      const vars = doc.getVariables();
      const existing = vars[cleanName];
      const nextVar: BoardVariable = {
        name: cleanName,
        value,
        unit: existing?.unit,
        sourceNodeId: writerNodeId ?? existing?.sourceNodeId ?? "",
        sourceSelector: existing?.sourceSelector ?? {
          kind: "variable",
          variableName: cleanName,
          label: cleanName,
        },
        updatedAt: Date.now(),
      };
      doc.setVariable(nextVar, "local");

      const snap = doc.getSnapshot();
      const nextVars: Record<string, BoardVariable> = {
        ...vars,
        [cleanName]: nextVar,
      };
      const formatted = formatNumberCompact(value);

      // Push updates outward to two-way linked source/target cards & variable bindings
      for (const edge of snap.edges) {
        if (!edge.bindings || edge.bindings.length === 0) continue;
        for (const binding of edge.bindings) {
          if (binding.variableName !== cleanName || binding.paused) continue;
          const peerIds: string[] = [];
          if (binding.mode === "two-way" && edge.fromNodeId !== writerNodeId) {
            peerIds.push(edge.fromNodeId);
          }
          if (edge.toNodeId !== writerNodeId) {
            peerIds.push(edge.toNodeId);
          }
          for (const peerId of peerIds) {
            const peer = doc.getNode(peerId);
            if (!peer || peer.locked) continue;
            if (peer.type === "miniapp") {
              const st = { ...(peer.state ?? {}) };
              if (peer.appKind === "counter") {
                st.count = value;
                doc.patchNode(peer.id, { state: st }, "dataflow");
              } else if (peer.appKind === "calculator") {
                // Only overwrite bare calculator result when it has no formula referencing variables;
                // formula calculators are recomputed cleanly by recomputeVariableDrivenNodes below.
                const hasFormula = typeof st.expr === "string" && st.expr.trim().length > 0;
                if (!hasFormula) {
                  st.result = formatted;
                  doc.patchNode(peer.id, { state: st }, "dataflow");
                }
              } else if (peer.appKind === "slider" && Array.isArray(st.params)) {
                st.params = (st.params as SliderParam[]).map((p) =>
                  p.name === cleanName
                    ? { ...p, value: Math.min(p.max, Math.max(p.min, value)) }
                    : p
                );
                doc.patchNode(peer.id, { state: st }, "dataflow");
              }
            } else if (peer.type === "chart") {
              const series = peer.series.map((pt) =>
                pt.variableName === cleanName ? { ...pt, value } : pt
              );
              doc.patchNode(peer.id, { series } as Partial<ChartNodeData>, "dataflow");
            }
          }
        }
      }

      const freshSnap = doc.getSnapshot();
      recomputeVariableDrivenNodes(doc, freshSnap.nodes, nextVars, freshSnap.edges);
    },
    [doc, enabled]
  );

  const unlinkBinding = useCallback(
    (edgeId: string, bindingId: string) => {
      if (!doc || !enabled) return;
      const edge = doc.getSnapshot().edges.find((e) => e.id === edgeId);
      if (!edge) return;
      const remaining = (edge.bindings ?? []).filter((b) => b.id !== bindingId);
      const hasTwoWay = remaining.some((b) => b.mode === "two-way");
      const patch: Partial<CanvasEdge> = { bindings: remaining };
      if (!hasTwoWay && edge.arrowHead === "both") {
        patch.arrowHead = "end";
      }
      doc.patchEdge(edge.id, patch, "local");
      publishErrors(doc.getSnapshot().edges);
    },
    [doc, enabled, publishErrors]
  );

  const toggleBindingMode = useCallback(
    (edgeId: string, bindingId: string, nextMode?: TransferMode) => {
      if (!doc || !enabled) return;
      const edge = doc.getSnapshot().edges.find((e) => e.id === edgeId);
      if (!edge || !edge.bindings) return;
      const updated = edge.bindings.map((b) => {
        if (b.id !== bindingId) return b;
        const resolved: TransferMode =
          nextMode ?? (b.mode === "two-way" ? "one-way" : "two-way");
        return { ...b, mode: resolved, error: undefined };
      });
      const hasTwoWay = updated.some((b) => b.mode === "two-way");
      doc.patchEdge(
        edge.id,
        {
          bindings: updated,
          arrowHead: hasTwoWay ? "both" : "end",
        },
        "local"
      );
      publishErrors(doc.getSnapshot().edges);
    },
    [doc, enabled, publishErrors]
  );

  useEffect(() => {
    if (!enabled || !doc || !worker) return;

    const unsubscribe = doc.subscribeDelta((delta) => {
      if (
        delta.origin === "dataflow" ||
        delta.origin === "remote-readonly" ||
        delta.origin === "layout-measure"
      ) {
        return;
      }

      const relevantUpserts = delta.upsertedIds.filter((id) => isDataFlowRelevant(doc.getNode(id)));
      const relevant =
        delta.edgesChanged ||
        delta.variablesChanged ||
        relevantUpserts.length > 0;
      if (!relevant) return;

      for (const id of relevantUpserts) {
        pendingChangedIdsRef.current.add(id);
      }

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

  return {
    runNow,
    cycleNodeIds,
    bindingErrors,
    executeTransfer,
    updateVariable,
    unlinkBinding,
    toggleBindingMode,
  };
}
