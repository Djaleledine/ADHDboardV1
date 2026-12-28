import { create } from "zustand";
import type { ToolMode } from "../components/Toolbar";

export interface SelectionStoreState {
  selectedIds: Set<string>;
  selectedEdgeId: string | null;
  activeTool: ToolMode;
  selectNode: (id: string, additive?: boolean) => void;
  selectMultiple: (ids: Iterable<string>) => void;
  clearSelection: () => void;
  setSelectedEdgeId: (edgeId: string | null) => void;
  setActiveTool: (tool: ToolMode) => void;
}

export const useSelectionStore = create<SelectionStoreState>((set) => ({
  selectedIds: new Set<string>(),
  selectedEdgeId: null,
  activeTool: "select",
  selectNode: (id, additive = false) =>
    set((state) => {
      const next = additive ? new Set(state.selectedIds) : new Set<string>();
      if (additive && next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return { selectedIds: next, selectedEdgeId: null };
    }),
  selectMultiple: (ids) =>
    set({ selectedIds: new Set<string>(ids), selectedEdgeId: null }),
  clearSelection: () =>
    set({ selectedIds: new Set<string>(), selectedEdgeId: null }),
  setSelectedEdgeId: (selectedEdgeId) =>
    set((state) =>
      selectedEdgeId
        ? { selectedEdgeId, selectedIds: new Set<string>() }
        : { selectedEdgeId: state.selectedEdgeId === null ? null : null }
    ),
  setActiveTool: (activeTool) => set({ activeTool }),
}));
