"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import type {
  BoardVariable,
  CanvasEdge,
  CanvasNode,
  EdgeTransferBinding,
  TransferMode,
} from "@velocanvas/sync";
import type {
  DataSelection,
  EdgeBindingErrorEntry,
  TransferExecutionResult,
  TransferRequest,
} from "../../dataflow/types";

export interface OutgoingEdgeInfo {
  edge: CanvasEdge;
  targetNode: CanvasNode;
}

export interface NodeBindingInfo {
  edge: CanvasEdge;
  binding: EdgeTransferBinding;
  direction: "outgoing" | "incoming";
  peerNode?: CanvasNode;
}

export interface TransferContextValue {
  activeSelection: DataSelection | null;
  anchor: { x: number; y: number } | null;
  openSendViaArrow: (selection: DataSelection, anchor?: { x: number; y: number }) => void;
  closeSendPopover: () => void;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  variables: Record<string, BoardVariable>;
  updateVariable: (name: string, value: number, writerNodeId?: string) => void;
  deleteVariable?: (name: string) => void;
  outgoingEdgesFor: (nodeId: string) => OutgoingEdgeInfo[];
  getNodeBindings: (nodeId: string) => NodeBindingInfo[];
  getNodeErrors: (nodeId: string) => EdgeBindingErrorEntry[];
  executeTransfer: (req: TransferRequest) => TransferExecutionResult;
  unlinkBinding: (edgeId: string, bindingId: string) => void;
  toggleBindingMode: (edgeId: string, bindingId: string, nextMode?: TransferMode) => void;
  onRequestDrawArrow?: (fromNodeId: string) => void;
  readOnly?: boolean;
}

const DEFAULT_TRANSFER_CONTEXT: TransferContextValue = {
  activeSelection: null,
  anchor: null,
  openSendViaArrow: () => undefined,
  closeSendPopover: () => undefined,
  nodes: [],
  edges: [],
  variables: {},
  updateVariable: () => undefined,
  outgoingEdgesFor: () => [],
  getNodeBindings: () => [],
  getNodeErrors: () => [],
  executeTransfer: () => ({ appliedCount: 0, createdBindings: 0, errors: [] }),
  unlinkBinding: () => undefined,
  toggleBindingMode: () => undefined,
  readOnly: true,
};

const TransferContext = createContext<TransferContextValue>(DEFAULT_TRANSFER_CONTEXT);

export interface TransferProviderProps {
  children: React.ReactNode;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  variables: Record<string, BoardVariable>;
  bindingErrors?: EdgeBindingErrorEntry[];
  executeTransfer: (req: TransferRequest) => TransferExecutionResult;
  updateVariable: (name: string, value: number, writerNodeId?: string) => void;
  deleteVariable?: (name: string) => void;
  unlinkBinding: (edgeId: string, bindingId: string) => void;
  toggleBindingMode: (edgeId: string, bindingId: string, nextMode?: TransferMode) => void;
  onRequestDrawArrow?: (fromNodeId: string) => void;
  readOnly?: boolean;
}

/**
 * Provides board-wide reactive arrow transfer state, named variables, and actions
 * to all interactive card components and data-flow popovers.
 */
export function TransferProvider({
  children,
  nodes,
  edges,
  variables,
  bindingErrors = [],
  executeTransfer,
  updateVariable,
  deleteVariable,
  unlinkBinding,
  toggleBindingMode,
  onRequestDrawArrow,
  readOnly = false,
}: TransferProviderProps) {
  const [activeSelection, setActiveSelection] = useState<DataSelection | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);

  const openSendViaArrow = useCallback(
    (selection: DataSelection, nextAnchor?: { x: number; y: number }) => {
      if (readOnly) return;
      setActiveSelection(selection);
      setAnchor(nextAnchor ?? null);
    },
    [readOnly]
  );

  const closeSendPopover = useCallback(() => {
    setActiveSelection(null);
    setAnchor(null);
  }, []);

  const nodeById = useMemo(() => {
    const map = new Map<string, CanvasNode>();
    for (const node of nodes) {
      map.set(node.id, node);
    }
    return map;
  }, [nodes]);

  const outgoingEdgesFor = useCallback(
    (nodeId: string): OutgoingEdgeInfo[] => {
      const out: OutgoingEdgeInfo[] = [];
      for (const edge of edges) {
        if (edge.fromNodeId !== nodeId) continue;
        const targetNode = nodeById.get(edge.toNodeId);
        if (!targetNode) continue;
        out.push({ edge, targetNode });
      }
      return out;
    },
    [edges, nodeById]
  );

  const getNodeBindings = useCallback(
    (nodeId: string): NodeBindingInfo[] => {
      const out: NodeBindingInfo[] = [];
      for (const edge of edges) {
        if (!edge.bindings || edge.bindings.length === 0) continue;
        if (edge.fromNodeId !== nodeId && edge.toNodeId !== nodeId) continue;
        const direction: "outgoing" | "incoming" =
          edge.fromNodeId === nodeId ? "outgoing" : "incoming";
        const peerId = direction === "outgoing" ? edge.toNodeId : edge.fromNodeId;
        const peerNode = nodeById.get(peerId);
        for (const binding of edge.bindings) {
          out.push({ edge, binding, direction, peerNode });
        }
      }
      return out;
    },
    [edges, nodeById]
  );

  const getNodeErrors = useCallback(
    (nodeId: string): EdgeBindingErrorEntry[] => {
      const out: EdgeBindingErrorEntry[] = [];
      for (const entry of bindingErrors) {
        if (entry.targetNodeId === nodeId) {
          out.push(entry);
          continue;
        }
        const edge = edges.find((e) => e.id === entry.edgeId);
        if (edge && edge.fromNodeId === nodeId) {
          out.push(entry);
        }
      }
      return out;
    },
    [bindingErrors, edges]
  );

  const value = useMemo<TransferContextValue>(
    () => ({
      activeSelection,
      anchor,
      openSendViaArrow,
      closeSendPopover,
      nodes,
      edges,
      variables,
      updateVariable,
      deleteVariable,
      outgoingEdgesFor,
      getNodeBindings,
      getNodeErrors,
      executeTransfer,
      unlinkBinding,
      toggleBindingMode,
      onRequestDrawArrow,
      readOnly,
    }),
    [
      activeSelection,
      anchor,
      openSendViaArrow,
      closeSendPopover,
      nodes,
      edges,
      variables,
      updateVariable,
      deleteVariable,
      outgoingEdgesFor,
      getNodeBindings,
      getNodeErrors,
      executeTransfer,
      unlinkBinding,
      toggleBindingMode,
      onRequestDrawArrow,
      readOnly,
    ]
  );

  return <TransferContext.Provider value={value}>{children}</TransferContext.Provider>;
}

export function useTransfer(): TransferContextValue {
  return useContext(TransferContext);
}
