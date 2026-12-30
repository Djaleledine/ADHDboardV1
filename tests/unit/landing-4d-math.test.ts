import { describe, expect, it } from "vitest";
import {
  projectTesseract,
  rotate4DAndProject,
  TESSERACT_EDGES,
  TESSERACT_VERTICES,
} from "../../apps/web/src/components/landing/engine/math4d";
import {
  advanceScrollVisual,
  MAX_SCROLL_LAG,
  staggeredMorphFactor,
} from "../../apps/web/src/components/landing/engine/scrollDamp";
import {
  computeFormationCube,
  getPaletteForTheme,
  type SuiteSubMode,
} from "../../apps/web/src/components/landing/engine/formations";

describe("Landing 4D Tesseract math", () => {
  it("constructs exact 16 vertices and 32 edges (Hamming distance 1)", () => {
    expect(TESSERACT_VERTICES).toHaveLength(16);
    expect(TESSERACT_EDGES).toHaveLength(32);

    for (const [a, b] of TESSERACT_EDGES) {
      const va = TESSERACT_VERTICES[a]!;
      const vb = TESSERACT_VERTICES[b]!;
      let diffs = 0;
      if (va.x !== vb.x) diffs++;
      if (va.y !== vb.y) diffs++;
      if (va.z !== vb.z) diffs++;
      if (va.w !== vb.w) diffs++;
      expect(diffs).toBe(1);
    }
  });

  it("projects all 16 vertices across extreme angles with zero NaN or Infinity", () => {
    const angles = [0, 0.5, Math.PI / 2, Math.PI, 2.7, -4.1, 100.3];
    for (const a of angles) {
      const projected = projectTesseract(a, a * 0.7, a * 0.3);
      expect(projected).toHaveLength(16);
      for (const p of projected) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
        expect(p.wNorm).toBeGreaterThanOrEqual(0);
        expect(p.wNorm).toBeLessThanOrEqual(1);
      }
    }

    // Even degenerate camera distance is guarded against division by zero
    const guarded = rotate4DAndProject({ x: 1, y: 1, z: 1, w: 1 }, 0, 0, 0, 0.5, 1.5);
    expect(Number.isFinite(guarded.x)).toBe(true);
  });
});

describe("Dual-track zero-jump scroll damping", () => {
  it("clamps fast-scroll lag to MAX_SCROLL_LAG and converges from 0 -> 6 in <= 350ms", () => {
    let visual = 0;
    const target = 6;
    const dt = 1 / 60; // 60 fps

    // First frame immediately clamps lag envelope so it never replays skipped chapters
    const afterOne = advanceScrollVisual(visual, target, dt, false);
    expect(target - afterOne).toBeLessThan(MAX_SCROLL_LAG);

    visual = afterOne;
    for (let frame = 1; frame < 21; frame++) {
      // 21 frames @ 60fps = 350ms
      visual = advanceScrollVisual(visual, target, dt, false);
    }
    expect(Math.abs(target - visual)).toBeLessThan(0.08);
    expect(visual).toBeLessThanOrEqual(target);
  });

  it("snaps immediately in reduced-motion mode", () => {
    expect(advanceScrollVisual(0, 5.5, 0.016, true)).toBe(5.5);
    expect(advanceScrollVisual(5.5, 0, 0.016, true)).toBe(0);
  });

  it("produces monotonic staggered morph curves within [0..1]", () => {
    expect(staggeredMorphFactor(0, 0)).toBe(0);
    expect(staggeredMorphFactor(0, 1)).toBe(0);
    expect(staggeredMorphFactor(1, 0)).toBe(1);
    expect(staggeredMorphFactor(1, 1)).toBe(1);
    const early = staggeredMorphFactor(0.35, 0.1);
    const late = staggeredMorphFactor(0.35, 0.9);
    expect(early).toBeGreaterThan(late);
  });
});

describe("3D/4D morphing cube formations", () => {
  const ctx = { seatsNorm: 0.5, suiteMode: "gantt" as SuiteSubMode, focusMode: "corporate" as const, time: 0 };

  it("produces finite transforms for all 7 chapters and all themes", () => {
    for (const theme of ["dark", "light", "amoled"] as const) {
      for (let ch = 0; ch <= 6; ch++) {
        const pal = getPaletteForTheme(theme, ch);
        expect(pal.primary).toMatch(/^#[0-9a-f]{6}$/i);
        for (const count of [120, 168, 240]) {
          const sample = computeFormationCube(ch, Math.floor(count / 2), count, theme, ctx);
          expect(Number.isFinite(sample.px)).toBe(true);
          expect(Number.isFinite(sample.py)).toBe(true);
          expect(Number.isFinite(sample.pz)).toBe(true);
          expect(sample.sx).toBeGreaterThan(0);
          expect(sample.sy).toBeGreaterThan(0);
          expect(sample.sz).toBeGreaterThan(0);
        }
      }
    }
  });

  it("scales Chapter 2 chart bars up when live seatsNorm increases from 0 -> 1", () => {
    // Particles with (i % 10) >= 5 form the right-side rising ROI bar chart
    const barAt50 = computeFormationCube(2, 117, 240, "dark", { ...ctx, seatsNorm: 0 });
    const barAt100 = computeFormationCube(2, 117, 240, "dark", { ...ctx, seatsNorm: 1 });
    expect(barAt100.py).toBeGreaterThan(barAt50.py);
  });
});
