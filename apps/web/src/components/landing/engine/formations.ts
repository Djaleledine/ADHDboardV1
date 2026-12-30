/**
 * Pure mathematical 3D Formation Generators for the morphing micro-cube particle cloud.
 * Supports 240 (Tier 3 Desktop), 168 (Tier 2 Balanced), 120 (Tier 1 Mobile), and smaller test counts.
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
  // Ch 0: Hero — Electric Cobalt & Glacial Cyan
  { bgHex: "#090d16", primary: "#3b82f6", secondary: "#38bdf8", tertiary: "#67e8f9", neutral: "#1e3a5f", strutHex: "#38bdf8", vertexHex: "#e0f2fe", arrowA: "#38bdf8", arrowB: "#2563eb" },
  // Ch 1: Rust/WASM Engine — Cyan & Bright Aqua
  { bgHex: "#08101c", primary: "#0ea5e9", secondary: "#22d3ee", tertiary: "#7dd3fc", neutral: "#163047", strutHex: "#22d3ee", vertexHex: "#cffafe", arrowA: "#38bdf8", arrowB: "#06b6d4" },
  // Ch 2: Reactive Arrows — Emerald & Warm Gold
  { bgHex: "#071412", primary: "#10b981", secondary: "#f59e0b", tertiary: "#34d399", neutral: "#14382f", strutHex: "#34d399", vertexHex: "#fef3c7", arrowA: "#10b981", arrowB: "#f59e0b" },
  // Ch 3: 6-Card Suite — Amber, Coral & Sky
  { bgHex: "#0e1018", primary: "#f59e0b", secondary: "#fb7185", tertiary: "#38bdf8", neutral: "#2a2e3f", strutHex: "#fbbf24", vertexHex: "#fff1f2", arrowA: "#f59e0b", arrowB: "#fb7185" },
  // Ch 4: Co-Pilot & Focus — Teal & Luminous Mint
  { bgHex: "#071316", primary: "#14b8a6", secondary: "#34d399", tertiary: "#5eead4", neutral: "#163038", strutHex: "#2dd4bf", vertexHex: "#ccfbf1", arrowA: "#14b8a6", arrowB: "#34d399" },
  // Ch 5: Local-First & Mobile Sync — Cobalt & Pearl
  { bgHex: "#090f1d", primary: "#3b82f6", secondary: "#e2e8f0", tertiary: "#38bdf8", neutral: "#1e2e4f", strutHex: "#60a5fa", vertexHex: "#f8fafc", arrowA: "#38bdf8", arrowB: "#3b82f6" },
  // Ch 6: EU Sovereignty Halo — Emerald & Sky
  { bgHex: "#081214", primary: "#10b981", secondary: "#0ea5e9", tertiary: "#34d399", neutral: "#123034", strutHex: "#10b981", vertexHex: "#d1fae5", arrowA: "#059669", arrowB: "#0284c7" },
];

export const CHAPTER_PALETTES_LIGHT: readonly ChapterPalette[] = [
  { bgHex: "#f1f5f9", primary: "#0284c7", secondary: "#0369a1", tertiary: "#0ea5e9", neutral: "#94a3b8", strutHex: "#0369a1", vertexHex: "#0f172a", arrowA: "#0284c7", arrowB: "#0369a1" },
  { bgHex: "#eef4f8", primary: "#0284c7", secondary: "#0891b2", tertiary: "#0369a1", neutral: "#94a3b8", strutHex: "#0284c7", vertexHex: "#0f172a", arrowA: "#0891b2", arrowB: "#0369a1" },
  { bgHex: "#eff6f3", primary: "#059669", secondary: "#d97706", tertiary: "#047857", neutral: "#94a3b8", strutHex: "#047857", vertexHex: "#78350f", arrowA: "#047857", arrowB: "#d97706" },
  { bgHex: "#f6f3ee", primary: "#d97706", secondary: "#e11d48", tertiary: "#0284c7", neutral: "#94a3b8", strutHex: "#b45309", vertexHex: "#1e293b", arrowA: "#d97706", arrowB: "#e11d48" },
  { bgHex: "#eef6f5", primary: "#0d9488", secondary: "#059669", tertiary: "#0f766e", neutral: "#94a3b8", strutHex: "#0f766e", vertexHex: "#134e4a", arrowA: "#0d9488", arrowB: "#047857" },
  { bgHex: "#eff3f8", primary: "#2563eb", secondary: "#475569", tertiary: "#0284c7", neutral: "#94a3b8", strutHex: "#1d4ed8", vertexHex: "#0f172a", arrowA: "#2563eb", arrowB: "#0369a1" },
  { bgHex: "#eef5f2", primary: "#047857", secondary: "#0284c7", tertiary: "#0d9488", neutral: "#94a3b8", strutHex: "#047857", vertexHex: "#064e3b", arrowA: "#047857", arrowB: "#0369a1" },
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

/** Deterministic pseudo-random wave delay per particle in [0..1] */
export function getWaveDelay(index: number, count: number): number {
  const frac = index / Math.max(1, count - 1);
  const shimmer = (Math.sin(index * 12.9898) * 43758.5453) % 1;
  const jitter = Math.abs(shimmer);
  return Math.max(0, Math.min(1, frac * 0.65 + jitter * 0.35));
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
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
  emissive = 0.22
): CubeTransform {
  return { px, py, pz, rx, ry, rz, sx, sy, sz, colorHex, emissive };
}

/**
 * Generates the target transform for micro-cube particle `i` of `count` in `chapter` (0..6).
 * Every formation produces a small, crisp, unmistakable floating particle sculpture!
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
  // Tiny crisp particle sizing scaled softly for denser vs sparser devices
  const pSize = count >= 180 ? 0.115 : count >= 110 ? 0.13 : 0.16;

  switch (chapter) {
    // Ch 0: Hero — Hollow Glowing 3D Particle Cube + Tilted Orbital Ring
    case 0: {
      const ringCount = Math.max(12, Math.floor(count * 0.28));
      if (i < ringCount) {
        // Orbiting particle ring around the hero cube
        const a = (i / ringCount) * Math.PI * 2 + ctx.time * 0.38;
        const r = 1.92 + Math.sin(a * 3 + ctx.time) * 0.08;
        const tilt = 0.42;
        const rx0 = Math.cos(a) * r;
        const rz0 = Math.sin(a) * r;
        return makeTransform(
          rx0,
          rz0 * Math.sin(tilt),
          rz0 * Math.cos(tilt),
          a,
          a * 0.5,
          0,
          pSize * 0.72,
          pSize * 0.72,
          pSize * 0.72,
          i % 3 === 0 ? pal.tertiary : pal.secondary,
          0.6
        );
      }

      // Hollow surface cube shell distributed evenly on all 6 faces
      const bodyIdx = i - ringCount;
      const bodyCount = Math.max(1, count - ringCount);
      const face = bodyIdx % 6;
      const inFace = Math.floor(bodyIdx / 6);
      const perFace = Math.max(1, Math.ceil(bodyCount / 6));
      const side = Math.max(2, Math.ceil(Math.sqrt(perFace)));
      const gu = side > 1 ? (inFace % side) / (side - 1) : 0.5;
      const gv = side > 1 ? Math.floor(inFace / side) / (side - 1) : 0.5;
      const a = (gu - 0.5) * 2.0;
      const b = (gv - 0.5) * 2.0;
      const half = 1.02 + Math.sin(ctx.time * 1.6 + i * 0.17) * 0.04;

      let px = 0;
      let py = 0;
      let pz = 0;
      if (face === 0) { px = a * half; py = b * half; pz = half; }
      else if (face === 1) { px = a * half; py = b * half; pz = -half; }
      else if (face === 2) { px = half; py = a * half; pz = b * half; }
      else if (face === 3) { px = -half; py = a * half; pz = b * half; }
      else if (face === 4) { px = a * half; py = half; pz = b * half; }
      else { px = a * half; py = -half; pz = b * half; }

      const isEdge = Math.abs(a) > 0.78 || Math.abs(b) > 0.78;
      const s = isEdge ? pSize * 1.1 : pSize * 0.78;
      return makeTransform(
        px,
        py,
        pz,
        ctx.time * 0.35 + face,
        ctx.time * 0.25,
        0,
        s,
        s,
        s,
        isEdge ? pal.secondary : bodyIdx % 3 === 0 ? pal.primary : pal.tertiary,
        isEdge ? 0.55 : 0.22
      );
    }

    // Ch 1: Rust/WASM Engine — Flowing 3D Isometric Wave Matrix (R-Tree pulse crest)
    case 1: {
      const cols = Math.max(6, Math.round(Math.sqrt(count * 1.25)));
      const rows = Math.ceil(count / cols);
      const gx = i % cols;
      const gz = Math.floor(i / cols);
      const span = 3.2;
      const px = (cols > 1 ? gx / (cols - 1) - 0.5 : 0) * span;
      const pz = (rows > 1 ? gz / (rows - 1) - 0.5 : 0) * (span * 0.85);
      const wave =
        Math.sin(px * 1.65 - ctx.time * 2.1) * 0.42 +
        Math.cos(pz * 1.9 + ctx.time * 1.4) * 0.28;
      const isCrest = wave > 0.35;
      const s = isCrest ? pSize * 1.25 : pSize * 0.82;
      return makeTransform(
        px,
        wave - 0.1,
        pz,
        wave * 0.35,
        ctx.time * 0.2,
        0,
        s,
        isCrest ? s * 1.65 : s,
        s,
        isCrest ? pal.tertiary : wave > 0 ? pal.secondary : pal.primary,
        isCrest ? 0.68 : 0.22
      );
    }

    // Ch 2: Reactive Data Pipeline — Input Cluster -> Spinning Prism -> Live 3D Particle Bars
    case 2: {
      const seatsScale = 0.58 + ctx.seatsNorm * 1.22; // reacts LIVE to seats 50->100 slider!
      const group = i % 10;

      // Left cluster (30%): compact input slider dot stack
      if (group < 3) {
        const local = Math.floor(i / 10);
        const totalLocal = Math.max(1, Math.ceil((count * 3) / 10));
        const col = local % 3;
        const row = Math.floor(local / 3);
        const rows = Math.max(1, Math.ceil(totalLocal / 3));
        const filled = row / rows <= ctx.seatsNorm * 0.65 + 0.32;
        return makeTransform(
          -1.55 + (col - 1) * 0.22,
          (row - (rows - 1) / 2) * 0.2,
          (col - 1) * 0.12,
          0,
          ctx.time * 0.5,
          0,
          filled ? pSize * 1.05 : pSize * 0.68,
          filled ? pSize * 1.05 : pSize * 0.68,
          filled ? pSize * 1.05 : pSize * 0.68,
          filled ? pal.primary : pal.neutral,
          filled ? 0.48 : 0.1
        );
      }

      // Center core (20%): spinning diamond formula prism
      if (group < 5) {
        const a = u * Math.PI * 6 + ctx.time * 1.1;
        const r = 0.44 + Math.sin(a * 2) * 0.14;
        return makeTransform(
          Math.cos(a) * r * 0.55 - 0.1,
          Math.sin(a) * r * 1.15,
          Math.sin(a * 2) * 0.32,
          a,
          a * 0.7,
          0,
          pSize * 0.9,
          pSize * 0.9,
          pSize * 0.9,
          pal.secondary,
          0.62
        );
      }

      // Right (50%): crisp rising 3D particle bar chart growing live with `seats`!
      const barIdx = i % 5;
      const rank = Math.floor(i / 5);
      const maxPerBar = Math.max(1, Math.ceil(count / 10));
      const baseHeights = [0.55, 0.85, 1.2, 0.95, 1.5];
      const barH = baseHeights[barIdx]! * seatsScale;
      const yRatio = (rank % maxPerBar) / Math.max(1, maxPerBar - 1);
      const px = 0.65 + barIdx * 0.32;
      const py = -1.05 + yRatio * barH;
      const pz = (hash01(i * 3.1) - 0.5) * 0.24;
      return makeTransform(
        px,
        py,
        pz,
        0,
        ctx.time * 0.3,
        0,
        pSize * 1.08,
        pSize * 1.02,
        pSize * 1.08,
        barIdx === 4 || yRatio > 0.82 ? pal.secondary : pal.primary,
        yRatio > 0.82 ? 0.62 : 0.28
      );
    }

    // Ch 3: Full 6-Card Operational Suite — recognizable particle silhouettes
    case 3: {
      return computeSuiteFormation(ctx.suiteMode, i, count, pal, ctx.time, pSize);
    }

    // Ch 4: Live Meeting Co-Pilot & Focus Mode — Pulsing Audio Equalizer Torus Ring
    case 4: {
      const isRing = i < Math.floor(count * 0.68);
      if (isRing) {
        const ringN = Math.max(1, Math.floor(count * 0.68));
        const theta = (i / ringN) * Math.PI * 2 + ctx.time * 0.32;
        const tube = (i % 5) * ((Math.PI * 2) / 5) + ctx.time * 0.9;
        const wave =
          ctx.focusMode === "meeting"
            ? Math.sin(theta * 8 + ctx.time * 4.2) * 0.22
            : ctx.focusMode === "focus"
              ? Math.sin(theta * 3 + ctx.time * 1.2) * 0.06
              : Math.sin(theta * 4 + ctx.time * 1.5) * 0.1;
        const R = 1.28 + wave;
        const r = ctx.focusMode === "meeting" ? 0.26 : 0.19;
        return makeTransform(
          (R + r * Math.cos(tube)) * Math.cos(theta),
          (R + r * Math.cos(tube)) * Math.sin(theta),
          r * Math.sin(tube),
          theta,
          tube,
          0,
          pSize * (ctx.focusMode === "meeting" ? 1.08 : 0.92),
          pSize * (ctx.focusMode === "meeting" ? 1.08 : 0.92),
          pSize * 0.92,
          i % 2 === 0 ? pal.primary : pal.secondary,
          ctx.focusMode === "focus" ? 0.72 : 0.45
        );
      }

      // Soft outer ambient dust halo (pulls outward & shrinks smoothly in Focus Mode!)
      const phi = Math.acos(1 - 2 * u);
      const ang = Math.PI * (1 + Math.sqrt(5)) * i + ctx.time * 0.08;
      const radius = ctx.focusMode === "focus" ? 2.85 : ctx.focusMode === "meeting" ? 2.25 : 1.95;
      const s = ctx.focusMode === "focus" ? pSize * 0.45 : pSize * 0.65;
      return makeTransform(
        radius * Math.sin(phi) * Math.cos(ang),
        radius * Math.cos(phi) * 0.8,
        radius * Math.sin(phi) * Math.sin(ang),
        phi,
        ang,
        0,
        s,
        s,
        s,
        pal.neutral,
        ctx.focusMode === "focus" ? 0.04 : 0.14
      );
    }

    // Ch 5: Split Twin-Stage Sync — Desktop Screen Left <-> Mobile Phone Right + Streaming Particles
    case 5: {
      const streamCount = Math.max(12, Math.floor(count * 0.18));
      if (i < streamCount) {
        const phase = (ctx.time * 0.55 + i / streamCount) % 1;
        const dir = i % 2 === 0 ? 1 : -1;
        const x = dir > 0 ? -0.35 + phase * 1.45 : 1.1 - phase * 1.45;
        const y = Math.sin(phase * Math.PI) * (dir > 0 ? 0.58 : -0.48);
        return makeTransform(
          x,
          y,
          Math.cos(phase * Math.PI) * 0.25,
          phase * Math.PI * 2,
          phase * Math.PI,
          0,
          pSize * 0.88,
          pSize * 0.88,
          pSize * 0.88,
          i % 2 === 0 ? pal.tertiary : pal.secondary,
          0.78
        );
      }

      const remIdx = i - streamCount;
      const remCount = Math.max(1, count - streamCount);
      const desktopQuota = Math.round(remCount * 0.66);

      if (remIdx < desktopQuota) {
        // Left: sleek wide Desktop Board panel
        const cols = Math.max(6, Math.round(Math.sqrt(desktopQuota * 1.6)));
        const rows = Math.ceil(desktopQuota / cols);
        const gx = remIdx % cols;
        const gy = Math.floor(remIdx / cols);
        const isBorder = gx === 0 || gx === cols - 1 || gy === 0 || gy === rows - 1;
        return makeTransform(
          -1.08 + (cols > 1 ? gx / (cols - 1) - 0.5 : 0) * 1.55,
          (rows > 1 ? gy / (rows - 1) - 0.5 : 0) * 1.05,
          isBorder ? 0.08 : 0,
          0,
          0.22,
          0,
          isBorder ? pSize * 0.95 : pSize * 0.68,
          isBorder ? pSize * 0.95 : pSize * 0.68,
          pSize * 0.68,
          isBorder ? pal.primary : remIdx % 5 === 0 ? pal.tertiary : pal.neutral,
          isBorder ? 0.42 : 0.16
        );
      }

      // Right: sleek vertical Mobile Companion slab
      const mIdx = remIdx - desktopQuota;
      const mCount = Math.max(1, remCount - desktopQuota);
      const mCols = 4;
      const mRows = Math.max(2, Math.ceil(mCount / mCols));
      const mx = mIdx % mCols;
      const my = Math.floor(mIdx / mCols);
      const isBorder = mx === 0 || mx === mCols - 1 || my === 0 || my === mRows - 1;
      return makeTransform(
        1.42 + (mx / (mCols - 1) - 0.5) * 0.68,
        (my / (mRows - 1) - 0.5) * 1.32,
        isBorder ? 0.1 : 0,
        0,
        -0.28,
        0,
        isBorder ? pSize * 0.95 : pSize * 0.65,
        isBorder ? pSize * 0.95 : pSize * 0.65,
        pSize * 0.72,
        isBorder ? pal.secondary : pal.primary,
        isBorder ? 0.55 : 0.24
      );
    }

    // Ch 6: EU Sovereignty Hub — Serene Orbital Double-Ring Galaxy Halo
    default: {
      const band = i % 2;
      const a = u * Math.PI * 2 * (band === 0 ? 1 : 2) + ctx.time * (band === 0 ? 0.1 : -0.07);
      const r = 2.25 + (band === 0 ? 0 : 0.55) + Math.sin(a * 3 + i * 0.15) * 0.18;
      const y = Math.sin(a * 2 + band * Math.PI) * 0.55;
      return makeTransform(
        Math.cos(a) * r,
        y,
        Math.sin(a) * r * 0.45 - 0.3,
        a * 0.25,
        -a,
        0.1,
        pSize * 0.85,
        pSize * 0.85,
        pSize * 0.85,
        band === 0 ? pal.primary : pal.secondary,
        0.28
      );
    }
  }
}

function computeSuiteFormation(
  mode: SuiteSubMode,
  i: number,
  count: number,
  pal: ChapterPalette,
  time: number,
  pSize: number
): CubeTransform {
  const u = count > 1 ? i / (count - 1) : 0;

  switch (mode) {
    case "gantt": {
      const lanes = 7;
      const lane = i % lanes;
      const seg = Math.floor(i / lanes);
      const segsPerLane = Math.max(1, Math.ceil(count / lanes));
      const frac = segsPerLane > 1 ? seg / (segsPerLane - 1) : 0;
      const laneStart = -1.45 + (lane % 4) * 0.42;
      const span = 1.15 + (lane % 3) * 0.32;
      return makeTransform(
        laneStart + frac * span,
        (lane - (lanes - 1) / 2) * 0.3,
        Math.sin(time * 0.8 + lane) * 0.08,
        0,
        0,
        0,
        pSize * 1.12,
        pSize * 0.85,
        pSize * 0.85,
        lane % 3 === 0 ? pal.primary : lane % 3 === 1 ? pal.secondary : pal.tertiary,
        0.38
      );
    }

    case "table": {
      const cols = Math.max(6, Math.round(Math.sqrt(count * 1.3)));
      const rows = Math.ceil(count / cols);
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      const isHeader = cy === rows - 1;
      return makeTransform(
        (cols > 1 ? cx / (cols - 1) - 0.5 : 0) * 2.8,
        (rows > 1 ? cy / (rows - 1) - 0.5 : 0) * 1.85,
        isHeader ? 0.18 : 0,
        0,
        0,
        0,
        pSize * 1.05,
        pSize * 0.78,
        pSize * 0.65,
        isHeader ? pal.tertiary : cx === 0 ? pal.primary : pal.neutral,
        isHeader ? 0.52 : 0.18
      );
    }

    case "chart": {
      const bars = 8;
      const b = i % bars;
      const rank = Math.floor(i / bars);
      const perBar = Math.max(1, Math.ceil(count / bars));
      const h = 0.55 + Math.abs(Math.sin(b * 0.8 + 0.5)) * 1.65;
      const ratio = perBar > 1 ? rank / (perBar - 1) : 0;
      return makeTransform(
        (b - (bars - 1) / 2) * 0.36,
        -1.05 + ratio * h,
        0,
        0,
        0.15,
        0,
        pSize * 1.2,
        pSize * 0.9,
        pSize * 1.15,
        ratio > 0.75 ? pal.secondary : b % 2 === 0 ? pal.primary : pal.tertiary,
        ratio > 0.75 ? 0.6 : 0.25
      );
    }

    case "slider": {
      const tracks = 5;
      const tIdx = i % tracks;
      const seg = Math.floor(i / tracks);
      const perTrack = Math.max(1, Math.ceil(count / tracks));
      const ratio = perTrack > 1 ? seg / (perTrack - 1) : 0;
      const py = (tIdx - (tracks - 1) / 2) * 0.44;
      const knobAt = 0.28 + 0.44 * (0.5 + 0.5 * Math.sin(tIdx * 1.4 + time * 0.9));
      const isKnob = Math.abs(ratio - knobAt) < 0.09;
      return makeTransform(
        (ratio - 0.5) * 2.65,
        py,
        isKnob ? 0.22 : 0,
        0,
        0,
        0,
        isKnob ? pSize * 1.65 : pSize * 0.72,
        isKnob ? pSize * 1.65 : pSize * 0.58,
        isKnob ? pSize * 1.65 : pSize * 0.58,
        isKnob ? pal.secondary : ratio < knobAt ? pal.primary : pal.neutral,
        isKnob ? 0.78 : 0.16
      );
    }

    case "mindmap": {
      if (i < Math.max(4, Math.floor(count * 0.08))) {
        const a = (i / Math.max(4, Math.floor(count * 0.08))) * Math.PI * 2 + time * 0.6;
        return makeTransform(
          Math.cos(a) * 0.22,
          Math.sin(a) * 0.22,
          0,
          a,
          a,
          0,
          pSize * 1.3,
          pSize * 1.3,
          pSize * 1.3,
          pal.primary,
          0.7
        );
      }
      const arm = i % 5;
      const aBase = (arm / 5) * Math.PI * 2 + time * 0.16;
      const dist = 0.45 + ((i * 0.17) % 1.45);
      const wobble = Math.sin(dist * 3.5 + time) * 0.18;
      return makeTransform(
        Math.cos(aBase + wobble * 0.4) * dist,
        Math.sin(aBase + wobble * 0.4) * dist,
        wobble,
        aBase,
        time * 0.4,
        0,
        pSize * 0.9,
        pSize * 0.9,
        pSize * 0.9,
        dist > 1.35 ? pal.secondary : pal.tertiary,
        dist > 1.35 ? 0.62 : 0.3
      );
    }

    case "decision": {
      // Crisp hollow 3D Octahedral Diamond particle shell
      const phi = Math.acos(1 - 2 * u);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + time * 0.2;
      const rawX = Math.sin(phi) * Math.cos(theta);
      const rawY = Math.cos(phi);
      const rawZ = Math.sin(phi) * Math.sin(theta);
      const l1 = Math.max(0.25, Math.abs(rawX) + Math.abs(rawY) + Math.abs(rawZ));
      const scale = 1.62 / l1;
      const isPeak = Math.abs(rawY) > 0.72;
      return makeTransform(
        rawX * scale,
        rawY * scale,
        rawZ * scale,
        Math.PI / 4,
        Math.PI / 4 + time * 0.25,
        0,
        isPeak ? pSize * 1.25 : pSize * 0.85,
        isPeak ? pSize * 1.25 : pSize * 0.85,
        isPeak ? pSize * 1.25 : pSize * 0.85,
        isPeak ? pal.secondary : Math.abs(rawX) > 0.5 ? pal.primary : pal.tertiary,
        isPeak ? 0.72 : 0.32
      );
    }
  }
}
