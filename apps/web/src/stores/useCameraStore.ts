import { create } from "zustand";
import type { CameraState } from "../workers/engine-types";

export interface ViewportSize {
  width: number;
  height: number;
}

export const DEFAULT_CAMERA: CameraState = { x: -120, y: -120, zoom: 1 };
export const DEFAULT_VIEWPORT_SIZE: ViewportSize = { width: 1280, height: 800 };

export interface CameraStoreState {
  camera: CameraState;
  viewportSize: ViewportSize;
  followingPeerId: number | null;
  setCamera: (next: CameraState | ((prev: CameraState) => CameraState)) => void;
  setViewportSize: (size: ViewportSize) => void;
  setFollowingPeerId: (peerId: number | null) => void;
  resetCamera: () => void;
}

export const useCameraStore = create<CameraStoreState>((set) => ({
  camera: { ...DEFAULT_CAMERA },
  viewportSize: { ...DEFAULT_VIEWPORT_SIZE },
  followingPeerId: null,
  setCamera: (next) =>
    set((state) => {
      const resolved = typeof next === "function" ? next(state.camera) : next;
      if (
        !Number.isFinite(resolved.x) ||
        !Number.isFinite(resolved.y) ||
        !Number.isFinite(resolved.zoom)
      ) {
        return state;
      }
      const zoom = Math.min(4.0, Math.max(0.05, resolved.zoom));
      return { camera: { x: resolved.x, y: resolved.y, zoom } };
    }),
  setViewportSize: (viewportSize) =>
    set((state) => {
      const width = Math.max(1, viewportSize.width);
      const height = Math.max(1, viewportSize.height);
      if (state.viewportSize.width === width && state.viewportSize.height === height) {
        return state;
      }
      return { viewportSize: { width, height } };
    }),
  setFollowingPeerId: (followingPeerId) => set({ followingPeerId }),
  resetCamera: () => set({ camera: { ...DEFAULT_CAMERA }, followingPeerId: null }),
}));
