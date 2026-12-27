import { create } from "zustand";
import type { CompanySegment } from "@velocanvas/sync";

export type { CompanySegment };

export type WorkspaceMode = "corporate" | "focus" | "meeting";

export type ThemeMode = "dark" | "light";

export const PREFS_STORAGE_KEY = "velocanvas_prefs";

const MODE_ORDER: readonly WorkspaceMode[] = ["corporate", "focus", "meeting"];
const VALID_MODES = new Set<string>(MODE_ORDER);
const VALID_SEGMENTS = new Set<string>([
  "sales",
  "engineering",
  "product_ops",
  "agencies",
  "regulated_enterprise",
]);

interface PersistedPrefs {
  mode?: WorkspaceMode;
  companySegment?: CompanySegment;
  lowPower?: boolean;
  lowPowerBannerDismissed?: boolean;
  xpHudEnabled?: boolean;
  soundEnabled?: boolean;
  theme?: ThemeMode;
}

export interface HardwareInfo {
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

export function detectLowPowerHardware(nav?: HardwareInfo): boolean {
  const info: HardwareInfo =
    nav ??
    (typeof navigator !== "undefined"
      ? {
          hardwareConcurrency: navigator.hardwareConcurrency,
          deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
        }
      : {});
  const weakCpu = info.hardwareConcurrency !== undefined && info.hardwareConcurrency <= 4;
  const lowRam = info.deviceMemory !== undefined && info.deviceMemory <= 4;
  return weakCpu || lowRam;
}

function applyLowPowerClass(enabled: boolean): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  document.documentElement.classList.toggle("low-power", enabled);
}

function applyThemeClass(theme: ThemeMode): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  document.documentElement.classList.remove("dark", "light");
  document.documentElement.classList.add(theme);
}

function readPersistedPrefs(): PersistedPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const prefs: PersistedPrefs = {};
    if (typeof parsed.mode === "string" && VALID_MODES.has(parsed.mode)) {
      prefs.mode = parsed.mode as WorkspaceMode;
    }
    if (typeof parsed.companySegment === "string" && VALID_SEGMENTS.has(parsed.companySegment)) {
      prefs.companySegment = parsed.companySegment as CompanySegment;
    }
    if (typeof parsed.lowPower === "boolean") {
      prefs.lowPower = parsed.lowPower;
    }
    if (typeof parsed.lowPowerBannerDismissed === "boolean") {
      prefs.lowPowerBannerDismissed = parsed.lowPowerBannerDismissed;
    }
    if (typeof parsed.xpHudEnabled === "boolean") {
      prefs.xpHudEnabled = parsed.xpHudEnabled;
    }
    if (typeof parsed.soundEnabled === "boolean") {
      prefs.soundEnabled = parsed.soundEnabled;
    }
    if (parsed.theme === "dark" || parsed.theme === "light") {
      prefs.theme = parsed.theme;
    }
    return prefs;
  } catch {
    return {};
  }
}

function writePersistedPrefs(state: {
  mode: WorkspaceMode;
  companySegment: CompanySegment;
  lowPower: boolean;
  lowPowerBannerDismissed: boolean;
  xpHudEnabled: boolean;
  soundEnabled: boolean;
  theme: ThemeMode;
}): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedPrefs = {
      mode: state.mode,
      companySegment: state.companySegment,
      lowPower: state.lowPower,
      lowPowerBannerDismissed: state.lowPowerBannerDismissed,
      xpHudEnabled: state.xpHudEnabled,
      soundEnabled: state.soundEnabled,
      theme: state.theme,
    };
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export interface ModeStoreState {
  mode: WorkspaceMode;
  companySegment: CompanySegment;
  lowPower: boolean;
  autoDetectedLowPower: boolean;
  lowPowerBannerDismissed: boolean;
  focusTargetNodeId: string | null;
  xpHudEnabled: boolean;
  soundEnabled: boolean;
  theme: ThemeMode;
  slowSinceMs: number | null;
  setMode: (mode: WorkspaceMode) => void;
  cycleMode: () => void;
  setCompanySegment: (segment: CompanySegment) => void;
  setLowPower: (enabled: boolean) => void;
  dismissLowPowerBanner: () => void;
  detectHardwareLowPower: (nav?: HardwareInfo) => boolean;
  reportRollingFrameTime: (ms: number, nowMs?: number) => void;
  setFocusTargetNodeId: (nodeId: string | null) => void;
  setXpHudEnabled: (enabled: boolean) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  hydratePrefs: () => void;
  getDprCap: () => number;
  getMaxMountedDomNodes: () => number;
}

export const useModeStore = create<ModeStoreState>((set, get) => ({
  mode: "corporate",
  companySegment: "sales",
  lowPower: false,
  autoDetectedLowPower: false,
  lowPowerBannerDismissed: false,
  focusTargetNodeId: null,
  xpHudEnabled: false,
  soundEnabled: false,
  theme: "dark",
  slowSinceMs: null,

  setMode: (mode) => {
    set({ mode });
    writePersistedPrefs(get());
  },

  cycleMode: () => {
    const idx = MODE_ORDER.indexOf(get().mode);
    const nextMode = MODE_ORDER[(idx + 1) % MODE_ORDER.length]!;
    set({ mode: nextMode });
    writePersistedPrefs(get());
  },

  setCompanySegment: (companySegment) => {
    set({ companySegment });
    writePersistedPrefs(get());
  },

  setLowPower: (enabled) => {
    applyLowPowerClass(enabled);
    set({ lowPower: enabled, slowSinceMs: null });
    writePersistedPrefs(get());
  },

  dismissLowPowerBanner: () => {
    set({ lowPowerBannerDismissed: true });
    writePersistedPrefs(get());
  },

  detectHardwareLowPower: (nav) => {
    const isLow = detectLowPowerHardware(nav);
    if (isLow) {
      const persisted = readPersistedPrefs();
      // Only auto-enable if the user has not explicitly persisted lowPower: false
      if (persisted.lowPower === undefined) {
        applyLowPowerClass(true);
        set({ lowPower: true, autoDetectedLowPower: true });
        writePersistedPrefs(get());
      }
    }
    return isLow;
  },

  reportRollingFrameTime: (ms, nowMs = typeof performance !== "undefined" ? performance.now() : Date.now()) => {
    const state = get();
    if (state.lowPower || state.lowPowerBannerDismissed) return;
    if (!Number.isFinite(ms) || ms <= 20) {
      if (state.slowSinceMs !== null) {
        set({ slowSinceMs: null });
      }
      return;
    }
    if (state.slowSinceMs === null) {
      set({ slowSinceMs: nowMs });
      return;
    }
    if (nowMs - state.slowSinceMs >= 3000) {
      applyLowPowerClass(true);
      set({ lowPower: true, autoDetectedLowPower: true, slowSinceMs: null });
      writePersistedPrefs(get());
    }
  },

  setFocusTargetNodeId: (focusTargetNodeId) => set({ focusTargetNodeId }),

  setXpHudEnabled: (xpHudEnabled) => {
    set({ xpHudEnabled });
    writePersistedPrefs(get());
  },

  setSoundEnabled: (soundEnabled) => {
    set({ soundEnabled });
    writePersistedPrefs(get());
  },

  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
    writePersistedPrefs(get());
  },

  hydratePrefs: () => {
    const prefs = readPersistedPrefs();
    const current = get();
    const nextTheme = prefs.theme ?? current.theme;
    const nextLowPower = prefs.lowPower ?? current.lowPower;
    applyThemeClass(nextTheme);
    applyLowPowerClass(nextLowPower);
    set({
      mode: prefs.mode ?? current.mode,
      companySegment: prefs.companySegment ?? current.companySegment,
      lowPower: nextLowPower,
      lowPowerBannerDismissed: prefs.lowPowerBannerDismissed ?? current.lowPowerBannerDismissed,
      xpHudEnabled: prefs.xpHudEnabled ?? current.xpHudEnabled,
      soundEnabled: prefs.soundEnabled ?? current.soundEnabled,
      theme: nextTheme,
    });
  },

  getDprCap: () => {
    if (get().lowPower) return 1.0;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    return Math.min(dpr, 2);
  },

  getMaxMountedDomNodes: () => (get().lowPower ? 40 : 120),
}));
