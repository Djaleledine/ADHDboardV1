"use client";

import { useCallback } from "react";
import type { CanvasNode, NodeType } from "@velocanvas/sync";
import {
  alignNodes,
  autoArrangeGrid,
  distributeNodes,
  type AlignMode,
  type DistributeAxis,
} from "./organize";

export interface UseCanvasActionsOptions {
  readOnly: boolean;
  nodes: readonly CanvasNode[];
  selectedIds: ReadonlySet<string>;
  createNode: (type: NodeType, worldX: number, worldY: number) => CanvasNode | null;
  patchNode: (id: string, patch: Partial<CanvasNode>) => void;
  patchNodesPositions: (updates: Array<{ id: string; x: number; y: number }>) => void;
  duplicateNodes: (ids: string[]) => string[];
  deleteNodes: (ids: string[]) => void;
  selectNode: (id: string, additive?: boolean) => void;
  selectMultiple: (ids: string[]) => void;
  clearSelection: () => void;
  onAutoOrganize?: () => void | Promise<void>;
  onNotify?: (message: string) => void;
}

/**
 * Reusable canvas node CRUD, alignment, distribution, duplicate, lock/color,
 * auto-organize, and selection actions hook honoring `readOnly` strictly.
 */
export function useCanvasActions({
  readOnly,
  nodes,
  selectedIds,
  createNode,
  patchNode,
  patchNodesPositions,
  duplicateNodes,
  deleteNodes,
  selectNode,
  selectMultiple,
  clearSelection,
  onAutoOrganize,
  onNotify,
}: UseCanvasActionsOptions) {
  const getSelectedNodes = useCallback(
    () => nodes.filter((n) => selectedIds.has(n.id)),
    [nodes, selectedIds]
  );

  const createAt = useCallback(
    (type: NodeType, x: number, y: number): CanvasNode | null => {
      if (readOnly) return null;
      const created = createNode(type, x, y);
      if (created) {
        selectNode(created.id, false);
      }
      return created;
    },
    [readOnly, createNode, selectNode]
  );

  const duplicateSelected = useCallback((): string[] => {
    if (readOnly || selectedIds.size === 0) return [];
    const clonedIds = duplicateNodes(Array.from(selectedIds));
    if (clonedIds.length > 0) {
      selectMultiple(clonedIds);
      onNotify?.(`Duplicated ${clonedIds.length} card${clonedIds.length > 1 ? "s" : ""}`);
    }
    return clonedIds;
  }, [readOnly, selectedIds, duplicateNodes, selectMultiple, onNotify]);

  const deleteSelected = useCallback(() => {
    if (readOnly || selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    deleteNodes(ids);
    clearSelection();
    onNotify?.(`Deleted ${ids.length} card${ids.length > 1 ? "s" : ""}`);
  }, [readOnly, selectedIds, deleteNodes, clearSelection, onNotify]);

  const setSelectedColor = useCallback(
    (color: string) => {
      if (readOnly || selectedIds.size === 0) return;
      for (const id of selectedIds) {
        patchNode(id, { color });
      }
    },
    [readOnly, selectedIds, patchNode]
  );

  const toggleSelectedLock = useCallback(() => {
    if (readOnly) return;
    const selected = getSelectedNodes();
    if (selected.length === 0) return;
    const nextLocked = !selected.every((n) => Boolean(n.locked));
    for (const node of selected) {
      patchNode(node.id, { locked: nextLocked });
    }
  }, [readOnly, getSelectedNodes, patchNode]);

  const alignSelected = useCallback(
    (mode: AlignMode) => {
      if (readOnly) return;
      const selected = getSelectedNodes();
      if (selected.length < 2) return;
      const updates = alignNodes(selected, mode);
      if (updates.length > 0) {
        patchNodesPositions(updates);
      }
    },
    [readOnly, getSelectedNodes, patchNodesPositions]
  );

  const distributeSelected = useCallback(
    (axis: DistributeAxis) => {
      if (readOnly) return;
      const selected = getSelectedNodes();
      if (selected.length < 3) return;
      const updates = distributeNodes(selected, axis);
      if (updates.length > 0) {
        patchNodesPositions(updates);
      }
    },
    [readOnly, getSelectedNodes, patchNodesPositions]
  );

  const autoOrganizeSelectedOrAll = useCallback(() => {
    if (readOnly) return;
    if (onAutoOrganize) {
      void onAutoOrganize();
      return;
    }
    const target = selectedIds.size >= 2 ? getSelectedNodes() : nodes.slice();
    if (target.length < 2) return;
    const updates = autoArrangeGrid(target);
    if (updates.length > 0) {
      patchNodesPositions(updates);
      onNotify?.(`Organized ${updates.length} cards`);
    }
  }, [readOnly, onAutoOrganize, selectedIds.size, getSelectedNodes, nodes, patchNodesPositions, onNotify]);

  return {
    createAt,
    duplicateSelected,
    deleteSelected,
    setSelectedColor,
    toggleSelectedLock,
    alignSelected,
    distributeSelected,
    autoOrganizeSelectedOrAll,
    selectNode,
    selectMultiple,
    clearSelection,
  };
}
