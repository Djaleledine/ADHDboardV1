/**
 * Adaptive 4-tier quality governor for the VeloCanvas 3D/4D landing stage.
 * - Tier 3 (Ultra): Desktop discrete / Apple Silicon (64 cubes, dpr <= 2, physical material)
 * - Tier 2 (Balanced): Integrated laptop / tablet (48 cubes, dpr <= 1.5, standard material)
 * - Tier 1 (Mobile): Phone / 4 GB RAM / <= 4 cores (27 cubes, dpr <= 1.5, simplified)
 * - Tier 0 (Static): Reduced motion, low-power mode, paused, or WebGL unavailable
 */

export type QualityTier = 0 | 1 | 2 | 3;

export interface TierConfig {
  tier: QualityTier;
  cubeCount: number;
  dprCap: number;
  usePhysicalMaterial: boolean;
  showGroundPlane: boolean;
}

const TIER_CONFIGS: Record<QualityTier, TierConfig> = {
  3: { tier: 3, cubeCount: 240, dprCap: 2, usePhysicalMaterial: true, showGroundPlane: false },
  2: { tier: 2, cubeCount: 168, dprCap: 1.5, usePhysicalMaterial: false, showGroundPlane: false },
  1: { tier: 1, cubeCount: 120, dprCap: 1.5, usePhysicalMaterial: false, showGroundPlane: false },
  0: { tier: 0, cubeCount: 0, dprCap: 1, usePhysicalMaterial: false, showGroundPlane: false },
};

export function getTierConfig(tier: QualityTier): TierConfig {
  return TIER_CONFIGS[tier];
}

export function isWebGLAvailable(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function detectInitialQualityTier(opts: {
  reducedMotion: boolean;
  lowPower: boolean;
  width: number;
}): QualityTier {
  if (opts.reducedMotion || opts.lowPower) return 0;
  if (!isWebGLAvailable()) return 0;

  const isMobileViewport = opts.width < 768;
  const isTabletViewport = opts.width >= 768 && opts.width < 1024;

  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : undefined;
  const mem =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;

  if (isMobileViewport || (cores !== undefined && cores <= 4) || (mem !== undefined && mem <= 4)) {
    return 1;
  }
  if (isTabletViewport) return 2;
  return 3;
}

export interface FpsWatchdog {
  recordFrame(deltaMs: number): QualityTier | null;
  reset(): void;
}

/**
 * Monitors rolling frame deltas during active scroll and recommends stepping
 * down one tier if median frame time exceeds 42ms (< 24 fps) for 45 frames.
 */
export function createFpsWatchdog(initialTier: QualityTier): FpsWatchdog {
  let currentTier: QualityTier = initialTier;
  let slowFrames = 0;
  let totalChecked = 0;

  return {
    recordFrame(deltaMs: number): QualityTier | null {
      if (currentTier <= 0) return null;
      if (totalChecked > 240) return null; // Stop watching after stabilization window
      totalChecked++;
      if (deltaMs > 42 && deltaMs < 500) {
        slowFrames++;
        if (slowFrames >= 45) {
          currentTier = (currentTier - 1) as QualityTier;
          slowFrames = 0;
          return currentTier;
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }
      return null;
    },
    reset() {
      slowFrames = 0;
      totalChecked = 0;
    },
  };
}
