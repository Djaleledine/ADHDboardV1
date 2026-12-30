/**
 * Pure mathematical 3D/4D Formation Generators for the morphing cube lattice.
 * Supports 64 (Tier 3 Desktop), 48 (Tier 2 Balanced), and 27 (Tier 1 Mobile) instances.
 * Zero Three.js dependency inside this file so it runs cleanly in Vitest (Node env).
 */

export type ThemeVariant = "dark" | "light" | "amoled";

export type SuiteSubMode =
  | "gantt"
  | "table"
  | "chart"
  | "slider"
  | "mindmap"
  | "decision";

export type FocusPreviewMode = "corporate" | "focus" | "meeting";

export interface CubeTransform {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  /** Hex color string (without alpha) */
  colorHex: string;
  /** Subtle emissive accent strength [0..1] */
  emissive: number;
}

export interface ChapterPalette {
  bgHex: string;
  primary: string;
  secondary: string;
  tertiary: string;
  neutral: string;
  strutHex: string;
  vertexHex: string;
  arrowA: string;
  arrowB: string;
}

export interface FormationContext {
  /** Normalized seats slider value for Chapter 2 (50 -> 100 maps nicely to 0..1) */
  seatsNorm: number;
  /** Active interactive suite chip for Chapter 3 */
  suiteMode: SuiteSubMode;
  /** Active focus mode preview for Chapter 4 */
  focusMode: FocusPreviewMode;
  /** Subtle elapsed time in seconds (0 when paused/reduced motion) */
  time: number;
}

export const CHAPTER_PALETTES_DARK: readonly ChapterPalette[] = [
  // Ch 0: Hero — Royal Cobalt & Cyan
  { bgHex: "#090d16", primary: "#2563eb", secondary: "#38bdf8", tertiary: "#0ea5e9", neutral: "#1e293b", strutHex: "#38bdf8", vertexHex: "#e0f2fe", arrowA: "#38bdf8", arrowB: "#2563eb" },
  // Ch 1: Rust/WASM Engine — Electric Cyan & Slate
  { bgHex: "#08101c", primary: "#0ea5e9", secondary: "#38bdf8", tertiary: "#22d3ee", neutral: "#1e293b", strutHex: "#22d3ee", vertexHex: "#cffafe", arrowA: "#38bdf8", arrowB: "#06b6d4" },
  // Ch 2: Reactive Arrows — Emerald & Warm Gold
  { bgHex: "#071412", primary: "#10b981", secondary: "#f59e0b", tertiary: "#34d399", neutral: "#132a24", strutHex: "#34d399", vertexHex: "#fef3c7", arrowA: "#10b981", arrowB: "#f59e0b" },
  // Ch 3: 6-Card Suite — Amber, Coral & Sky
  { bgHex: "#0e1018", primary: "#f59e0b", secondary: "#fb7185", tertiary: "#38bdf8", neutral: "#1e293b", strutHex: "#fbbf24", vertexHex: "#fff1f2", arrowA: "#f59e0b", arrowB: "#fb7185" },
  // Ch 4: Co-Pilot & Focus — Deep Teal & Mint
  { bgHex: "#071316", primary: "#0d9488", secondary: "#34d399", tertiary: "#5eead4", neutral: "#13252a", strutHex: "#2dd4bf", vertexHex: "#ccfbf1", arrowA: "#14b8a6", arrowB: "#34d399" },
  // Ch 5: Local-First & Mobile Sync — Cobalt & Pearl
  { bgHex: "#090f1d", primary: "#3b82f6", secondary: "#e2e8f0", tertiary: "#38bdf8", neutral: "#1e293b", strutHex: "#60a5fa", vertexHex: "#f8fafc", arrowA: "#38bdf8", arrowB: "#3b82f6" },
  // Ch 6: EU Sovereignty Halo — Sovereign Emerald & Sky
  { bgHex: "#081214", primary: "#047857", secondary: "#0369a1", tertiary: "#10b981", neutral: "#0f2329", strutHex: "#10b981", vertexHex: "#d1fae5", arrowA: "#059669", arrowB: "#0284c7" },
];

export const CHAPTER_PALETTES_LIGHT: readonly ChapterPalette[] = [
  { bgHex: "#f1f5f9", primary: "#0369a1", secondary: "#0284c7", tertiary: "#0ea5e9", neutral: "#cbd5e1", strutHex: "#0369a1", vertexHex: "#0f172a", arrowA: "#0284c7", arrowB: "#0369a1" },
  { bgHex: "#eef4f8", primary: "#0284c7", secondary: "#0891b2", tertiary: "#0369a1", neutral: "#cbd5e1", strutHex: "#0284c7", vertexHex: "#0f172a", arrowA: "#0891b2", arrowB: "#0369a1" },
  { bgHex: "#eff6f3", primary: "#047857", secondary: "#d97706", tertiary: "#059669", neutral: "#cbd5e1", strutHex: "#047857", vertexHex: "#78350f", arrowA: "#047857", arrowB: "#d97706" },
  { bgHex: "#f6f3ee", primary: "#d97706", secondary: "#e11d48", tertiary: "#0369a1", neutral: "#cbd5e1", strutHex: "#b45309", vertexHex: "#1e293b", arrowA: "#d97706", arrowB: "#e11d48" },
  { bgHex: "#eef6f5", primary: "#0f766e", secondary: "#047857", tertiary: "#0d9488", neutral: "#cbd5e1", strutHex: "#0f766e", vertexHex: "#134e4a", arrowA: "#0d9488", arrowB: "#047857" },
  { bgHex: "#eff3f8", primary: "#1d4ed8", secondary: "#475569", tertiary: "#0369a1", neutral: "#cbd5e1", strutHex: "#1d4ed8", vertexHex: "#0f172a", arrowA: "#2563eb", arrowB: "#0369a1" },
  { bgHex: "#eef5f2", primary: "#047857", secondary: "#0369a1", tertiary: "#0f766e", neutral: "#cbd5e1", strutHex: "#047857", vertexHex: "#064e3b", arrowA: "#047857", arrowB: "#0369a1" },
];

export const CHAPTER_PALETTES_AMOLED: readonly ChapterPalette[] = CHAPTER_PALETTES_DARK.map((p) => ({
  ...p,
  bgHex: "#000000",
}));

export function getPaletteForTheme(theme: ThemeVariant, chapterIndex: number): ChapterPalette {
  const idx = Math.max(0, Math.min(6, Math.round(chapterIndex)));
  const list =
    theme === "light"
      ? CHAPTER_PALETTES_LIGHT
      : theme === "amoled"
        ? CHAPTER_PALETTES_AMOLED
        : CHAPTER_PALETTES_DARK;
  return list[idx]!;
}

/** Deterministic pseudo-random wave delay per cube in [0..1] */
export function getWaveDelay(index: number, count: number): number {
  const frac = index / Math.max(1, count - 1);
  const shimmer = (Math.sin(index * 12.9898) * 43758.5453) % 1;
  const jitter = Math.abs(shimmer);
  return Math.max(0, Math.min(1, frac * 0.72 + jitter * 0.28));
}

function makeTransform(
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
  sx: number,
  sy: number,
  sz: number,
  colorHex: string,
  emissive = 0.12
): CubeTransform {
  return { px, py, pz, rx, ry, rz, sx, sy, sz, colorHex, emissive };
}

/**
 * Generates the target transform for cube `i` of `count` in `chapter` (0..6).
 */
export function computeFormationCube(
  chapter: number,
  i: number,
  count: number,
  theme: ThemeVariant,
  ctx: FormationContext
): CubeTransform {
  const pal = getPaletteForTheme(theme, chapter);
  const u = count > 1 ? i / (count - 1) : 0;
  const gridDim = count >= 64 ? 4 : count >= 48 ? 4 : 3;

  switch (chapter) {
    // Ch 0: Hero — Bold 3D Architectural Cube Monolith (stacked rounded cubes)
    case 0: {
      const lx = i % gridDim;
      const ly = Math.floor(i / gridDim) % gridDim;
      const lz = Math.floor(i / (gridDim * gridDim));
      const layers = Math.ceil(count / (gridDim * gridDim));
      const step = count >= 48 ? 0.56 : 0.68;
      const cx = (lx - (gridDim - 1) / 2) * step;
      const cy = (ly - (gridDim - 1) / 2) * step;
      const cz = (lz - (layers - 1) / 2) * step;
      const dist = Math.hypot(cx, cy, cz);
      const pulse = 1 + Math.sin(ctx.time * 1.4 - dist * 1.2) * 0.045;
      const isCorner =
        (lx === 0 || lx === gridDim - 1) &&
        (ly === 0 || ly === gridDim - 1) &&
        (lz === 0 || lz === layers - 1);
      const size = step * 0.84;
      const col = isCorner
        ? pal.secondary
        : (lx + ly + lz) % 3 === 0
          ? pal.primary
          : (lx + ly) % 2 === 0
            ? pal.tertiary
            : pal.neutral;
      return makeTransform(
        cx * pulse,
        cy * pulse,
        cz * pulse,
        0,
        0,
        0,
        size,
        size,
        size,
        col,
        isCorner ? 0.55 : 0.16
      );
    }

    // Ch 1: Unfolded 8x8 Isometric Spatial Grid (Rust/WASM R-Tree pulses)
    case 1: {
      const cols = count >= 64 ? 8 : count >= 48 ? 8 : 6;
      const rows = Math.ceil(count / cols);
      const gx = i % cols;
      const gz = Math.floor(i / cols);
      const spacing = count >= 48 ? 0.46 : 0.56;
      const px = (gx - (cols - 1) / 2) * spacing;
      const pz = (gz - (rows - 1) / 2) * spacing;
      const sweep = Math.sin(ctx.time * 2.2 - gx * 0.55 - gz * 0.45);
      const isHit = sweep > 0.65;
      const py = isHit ? 0.22 + (sweep - 0.65) * 0.55 : Math.sin(gx * 0.7 + gz * 0.5) * 0.08;
      const h = isHit ? 0.34 : 0.13;
      return makeTransform(
        px,
        py - 0.15,
        pz,
        -0.18,
        0.06,
        0,
        spacing * 0.74,
        h,
        spacing * 0.74,
        isHit ? pal.secondary : i % 4 === 0 ? pal.primary : pal.neutral,
        isHit ? 0.62 : 0.08
      );
    }

    // Ch 2: 3-Cluster 3D Data-Flow Pipeline (Input Stack -> Formula Prism -> Live Chart Bars)
    case 2: {
      const cluster = i % 3; // 0 = left inputs, 1 = center prism, 2 = right live bars
      const localIdx = Math.floor(i / 3);
      const clusterCount = Math.ceil(count / 3);
      const seatsScale = 0.62 + ctx.seatsNorm * 1.15; // reacts LIVE to seats 50->100 slider!

      if (cluster === 0) {
        // Left: Input slider stack
        const col = localIdx % 2;
        const row = Math.floor(localIdx / 2);
        const rows = Math.ceil(clusterCount / 2);
        const py = (row - (rows - 1) / 2) * 0.26;
        const fillBoost = row / Math.max(1, rows) <= ctx.seatsNorm * 0.7 + 0.25;
        return makeTransform(
          -1.62 + col * 0.28,
          py,
          (col - 0.5) * 0.2,
          0,
          0.25,
          0,
          fillBoost ? 0.44 : 0.28,
          0.16,
          0.22,
          fillBoost ? pal.primary : pal.neutral,
          fillBoost ? 0.35 : 0.08
        );
      }
      if (cluster === 1) {
        // Center: Formula prism ring
        const angle = (localIdx / Math.max(1, clusterCount)) * Math.PI * 2 + ctx.time * 0.45;
        const radius = 0.54;
        return makeTransform(
          Math.cos(angle) * radius * 0.45,
          Math.sin(angle) * radius,
          Math.sin(angle * 2) * 0.28,
          angle,
          angle * 0.5,
          0.25,
          0.2,
          0.2,
          0.2,
          pal.secondary,
          0.45
        );
      }
      // Right: Live 3D ROI Bar Chart that grows with `seats` slider!
      const barIdx = localIdx % 5;
      const tier = Math.floor(localIdx / 5);
      const baseHeights = [0.6, 0.85, 1.15, 0.95, 1.4];
      const barHeight = (baseHeights[barIdx]! * seatsScale) * (0.72 + tier * 0.14);
      const px = 1.05 + (barIdx - 2) * 0.34;
      const pz = (tier - 1) * 0.28;
      return makeTransform(
        px,
        -0.95 + barHeight * 0.5,
        pz,
        0,
        -0.18,
        0,
        0.24,
        Math.max(0.24, barHeight),
        0.22,
        barIdx === 4 ? pal.secondary : pal.primary,
        barIdx === 4 ? 0.5 : 0.26
      );
    }

    // Ch 3: Full 6-Card Operational Suite (morphs cleanly by suiteMode chip)
    case 3: {
      return computeSuiteFormation(ctx.suiteMode, i, count, pal, ctx.time);
    }

    // Ch 4: Live Meeting Co-Pilot & Focus Mode (acoustic core + peripheral dimming)
    case 4: {
      const isCore = i < Math.min(16, Math.round(count * 0.3));
      if (isCore) {
        const coreCount = Math.min(16, Math.round(count * 0.3));
        const a = (i / Math.max(1, coreCount)) * Math.PI * 2 + ctx.time * 0.55;
        const pulse =
          ctx.focusMode === "meeting"
            ? 0.65 + Math.sin(ctx.time * 3.8 + i * 0.9) * 0.32
            : ctx.focusMode === "focus"
              ? 0.78 + Math.sin(ctx.time * 1.4 + i * 0.4) * 0.1
              : 0.72;
        return makeTransform(
          Math.cos(a) * 0.68,
          Math.sin(a * 2) * 0.36 * pulse,
          Math.sin(a) * 0.68,
          a * 0.3,
          a,
          0,
          0.22,
          0.22 + (ctx.focusMode === "meeting" ? pulse * 0.26 : 0.08),
          0.22,
          i % 2 === 0 ? pal.primary : pal.secondary,
          ctx.focusMode === "focus" ? 0.62 : 0.42
        );
      }
      // Outer peripheral cubes: calm drift & compact dimming in Focus mode
      const outerIdx = i - Math.min(16, Math.round(count * 0.3));
      const outerCount = Math.max(1, count - Math.min(16, Math.round(count * 0.3)));
      const phi = Math.acos(1 - (2 * (outerIdx + 0.5)) / outerCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * outerIdx + ctx.time * 0.12;
      const radius = ctx.focusMode === "focus" ? 2.55 : ctx.focusMode === "meeting" ? 2.05 : 1.75;
      const scale = ctx.focusMode === "focus" ? 0.095 : 0.155;
      return makeTransform(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi) * 0.72,
        radius * Math.sin(phi) * Math.sin(theta),
        phi,
        theta,
        0,
        scale,
        scale,
        scale,
        pal.neutral,
        ctx.focusMode === "focus" ? 0.02 : 0.08
      );
    }

    // Ch 5: Split Twin-Stage Sync (Desktop Board Monolith left <-> Mobile Companion Slab right)
    case 5: {
      const streamCount = Math.min(8, Math.floor(count * 0.14));
      if (i < streamCount) {
        // Streaming CRDT delta cubes travelling between desktop & mobile
        const phase = (ctx.time * 0.65 + i / Math.max(1, streamCount)) % 1;
        const dir = i % 2 === 0 ? 1 : -1;
        const x = dir > 0 ? -0.55 + phase * 1.65 : 1.1 - phase * 1.65;
        const y = Math.sin(phase * Math.PI) * (dir > 0 ? 0.42 : -0.35);
        return makeTransform(
          x,
          y,
          Math.cos(phase * Math.PI) * 0.18,
          phase * Math.PI,
          phase * Math.PI,
          0,
          0.11,
          0.11,
          0.11,
          i % 2 === 0 ? pal.tertiary : pal.secondary,
          0.75
        );
      }
      const remIdx = i - streamCount;
      const remCount = count - streamCount;
      const desktopQuota = Math.round(remCount * 0.68);
      if (remIdx < desktopQuota) {
        // Left: wide Desktop Board Monolith
        const cols = 6;
        const rows = Math.ceil(desktopQuota / cols);
        const gx = remIdx % cols;
        const gy = Math.floor(remIdx / cols);
        return makeTransform(
          -1.15 + (gx - (cols - 1) / 2) * 0.28,
          (gy - (rows - 1) / 2) * 0.24,
          0.08,
          0,
          0.22,
          0,
          0.23,
          0.18,
          0.12,
          gy === 0 ? pal.primary : remIdx % 5 === 0 ? pal.tertiary : pal.neutral,
          remIdx % 5 === 0 ? 0.35 : 0.12
        );
      }
      // Right: sleek vertical Mobile Companion Slab
      const mIdx = remIdx - desktopQuota;
      const mCols = 2;
      const mRows = Math.ceil((remCount - desktopQuota) / mCols);
      const mx = mIdx % mCols;
      const my = Math.floor(mIdx / mCols);
      return makeTransform(
        1.42 + (mx - 0.5) * 0.28,
        (my - (mRows - 1) / 2) * 0.24,
        0.12,
        0,
        -0.28,
        0,
        0.24,
        0.18,
        0.14,
        my === mRows - 1 ? pal.secondary : pal.primary,
        my === mRows - 1 ? 0.48 : 0.22
      );
    }

    // Ch 6: EU Sovereignty Architectural Halo (serene wide ring behind Workspace Hub)
    default: {
      const a = u * Math.PI * 2 + ctx.time * 0.08;
      const ringRadius = 2.6 + (i % 3) * 0.35;
      const yOffset = Math.sin(a * 3 + i * 0.2) * 0.42;
      return makeTransform(
        Math.cos(a) * ringRadius,
        yOffset,
        Math.sin(a) * ringRadius * 0.45 - 0.6,
        a * 0.15,
        -a,
        0.1,
        0.22,
        0.22,
        0.22,
        i % 3 === 0 ? pal.primary : i % 2 === 0 ? pal.secondary : pal.neutral,
        0.18
      );
    }
  }
}

function computeSuiteFormation(
  mode: SuiteSubMode,
  i: number,
  count: number,
  pal: ChapterPalette,
  time: number
): CubeTransform {
  const u = count > 1 ? i / (count - 1) : 0;

  switch (mode) {
    case "gantt": {
      const lanes = 8;
      const lane = i % lanes;
      const seg = Math.floor(i / lanes);
      const segsPerLane = Math.ceil(count / lanes);
      const laneStart = -1.25 + (lane % 4) * 0.38;
      const barSpan = 0.5 + (seg % 3) * 0.22;
      const px = laneStart + (seg / Math.max(1, segsPerLane)) * 1.9;
      const py = (lane - (lanes - 1) / 2) * 0.28;
      return makeTransform(
        px,
        py,
        (seg % 2) * 0.14,
        0,
        -0.14,
        0,
        barSpan,
        0.16,
        0.18,
        lane % 3 === 0 ? pal.primary : lane % 3 === 1 ? pal.secondary : pal.tertiary,
        lane === 2 ? 0.46 : 0.18
      );
    }

    case "table": {
      const cols = count >= 48 ? 8 : 6;
      const rows = Math.ceil(count / cols);
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      const isHeader = cy === rows - 1;
      return makeTransform(
        (cx - (cols - 1) / 2) * 0.38,
        (cy - (rows - 1) / 2) * 0.26,
        isHeader ? 0.22 : 0,
        0,
        0.1,
        0,
        0.32,
        0.18,
        isHeader ? 0.22 : 0.12,
        isHeader ? pal.tertiary : cx === 0 ? pal.primary : pal.neutral,
        isHeader ? 0.42 : 0.1
      );
    }

    case "chart": {
      const bars = Math.min(12, Math.max(6, Math.floor(count / 4)));
      const b = i % bars;
      const depth = Math.floor(i / bars);
      const wave = 0.4 + Math.abs(Math.sin(b * 0.65 + 0.4)) * 1.45;
      return makeTransform(
        (b - (bars - 1) / 2) * 0.28,
        -0.85 + wave * 0.5 + depth * 0.05,
        (depth - 1.5) * 0.28,
        0,
        0.15,
        0,
        0.2,
        wave,
        0.2,
        b % 3 === 0 ? pal.primary : b % 3 === 1 ? pal.secondary : pal.tertiary,
        b % 3 === 1 ? 0.4 : 0.18
      );
    }

    case "slider": {
      const tracks = 6;
      const tIdx = i % tracks;
      const seg = Math.floor(i / tracks);
      const perTrack = Math.ceil(count / tracks);
      const py = (tIdx - (tracks - 1) / 2) * 0.36;
      const ratio = seg / Math.max(1, perTrack - 1);
      const knobAt = 0.3 + 0.45 * (0.5 + 0.5 * Math.sin(tIdx * 1.2 + time * 0.8));
      const isKnob = Math.abs(ratio - knobAt) < 0.1;
      return makeTransform(
        (ratio - 0.5) * 2.5,
        py,
        isKnob ? 0.24 : 0,
        0,
        0,
        0,
        isKnob ? 0.28 : 0.18,
        isKnob ? 0.28 : 0.1,
        isKnob ? 0.28 : 0.1,
        isKnob ? pal.secondary : ratio < knobAt ? pal.primary : pal.neutral,
        isKnob ? 0.68 : 0.1
      );
    }

    case "mindmap": {
      if (i === 0) {
        return makeTransform(0, 0, 0, 0.2, time * 0.3, 0, 0.44, 0.44, 0.44, pal.primary, 0.62);
      }
      const ring = i < count * 0.35 ? 1 : 2;
      const a = u * Math.PI * 2 * (ring === 1 ? 2 : 5) + time * (ring === 1 ? 0.22 : -0.1);
      const r = ring === 1 ? 0.98 : 1.78;
      return makeTransform(
        Math.cos(a) * r,
        Math.sin(a * 1.5) * 0.72,
        Math.sin(a) * r * 0.65,
        a,
        a * 0.5,
        0,
        ring === 1 ? 0.24 : 0.15,
        ring === 1 ? 0.24 : 0.15,
        ring === 1 ? 0.24 : 0.15,
        ring === 1 ? pal.secondary : pal.tertiary,
        ring === 1 ? 0.4 : 0.22
      );
    }

    case "decision": {
      // Octahedral diamond / Decision Gate prism
      const phi = Math.acos(1 - 2 * u);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const rawX = Math.sin(phi) * Math.cos(theta);
      const rawY = Math.cos(phi);
      const rawZ = Math.sin(phi) * Math.sin(theta);
      // L1 normalization pulls sphere into crisp diamond octahedron!
      const l1 = Math.max(0.25, Math.abs(rawX) + Math.abs(rawY) + Math.abs(rawZ));
      const scale = 1.48 / l1;
      return makeTransform(
        rawX * scale,
        rawY * scale,
        rawZ * scale,
        Math.PI / 4,
        Math.PI / 4 + time * 0.18,
        0,
        0.2,
        0.2,
        0.2,
        Math.abs(rawY) > 0.65 ? pal.primary : Math.abs(rawX) > 0.5 ? pal.secondary : pal.tertiary,
        Math.abs(rawY) > 0.65 ? 0.56 : 0.22
      );
    }
  }
}
