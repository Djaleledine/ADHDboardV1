import { create } from "zustand";

export type UiPanelId =
  | "add-card"
  | "menu"
  | "share"
  | "search"
  | "comments"
  | "variables"
  | "inspector"
  | "insights"
  | "time-travel"
  | "templates"
  | "stencils"
  | "ink"
  | null;

interface EscapeEntry {
  id: string;
  priority: number;
  close: () => void;
}

interface UiOverlayState {
  activePanel: UiPanelId;
  escapeStack: EscapeEntry[];
  openPanel: (panel: Exclude<UiPanelId, null>) => void;
  closePanel: (panel?: Exclude<UiPanelId, null>) => void;
  togglePanel: (panel: Exclude<UiPanelId, null>) => void;
  pushEscape: (entry: EscapeEntry) => void;
  removeEscape: (id: string) => void;
  closeTopmost: () => boolean;
}

export const useUiOverlayStore = create<UiOverlayState>((set, get) => ({
  activePanel: null,
  escapeStack: [],
  openPanel: (panel) => set({ activePanel: panel }),
  closePanel: (panel) =>
    set((state) => {
      if (!panel || state.activePanel === panel) {
        return { activePanel: null };
      }
      return state;
    }),
  togglePanel: (panel) =>
    set((state) => ({
      activePanel: state.activePanel === panel ? null : panel,
    })),
  pushEscape: (entry) =>
    set((state) => ({
      escapeStack: [...state.escapeStack.filter((e) => e.id !== entry.id), entry],
    })),
  removeEscape: (id) =>
    set((state) => ({
      escapeStack: state.escapeStack.filter((e) => e.id !== id),
    })),
  closeTopmost: () => {
    const stack = get().escapeStack;
    if (stack.length > 0) {
      const sorted = [...stack].sort((a, b) => b.priority - a.priority);
      const top = sorted[0];
      if (top) {
        top.close();
        return true;
      }
    }
    if (get().activePanel !== null) {
      set({ activePanel: null });
      return true;
    }
    return false;
  },
}));
