/**
 * Dual-Track Zero-Jump Scroll Engine math utilities.
 * Provides frame-rate-independent exponential damping with fast-scroll lag clamping
 * so rapid flicks/scrollbar drags morph directly to the destination chapter in <= 320ms
 * without replaying skipped chapters in slow motion.
 */

export const MAX_SCROLL_LAG = 1.15;
export const SCROLL_SNAP_EPSILON = 0.0004;

/**
 * Frame-rate-independent exponential damp with fast-scroll lag clamping.
 */
export function advanceScrollVisual(
  current: number,
  target: number,
  dtSeconds: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return target;

  const clampedDt = Math.max(0, Math.min(dtSeconds, 0.05));
  const delta = target - current;

  if (Math.abs(delta) < SCROLL_SNAP_EPSILON) return target;

  // Fast-scroll envelope: never fall more than 1.15 chapters behind target
  let base = current;
  if (Math.abs(delta) > MAX_SCROLL_LAG) {
    base = target - Math.sign(delta) * MAX_SCROLL_LAG;
  }

  // Adaptive stiffness: snappier catch-up on fast jumps, silkier on slow scroll
  const remaining = Math.abs(target - base);
  const lambda = remaining > 0.6 ? 14.5 : 8.5;
  const factor = 1 - Math.exp(-lambda * clampedDt);
  const next = base + (target - base) * factor;

  // Prevent floating-point drift past epsilon
  if (Math.abs(target - next) < SCROLL_SNAP_EPSILON) return target;
  return next;
}

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function cubicInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Per-cube staggered morph wave so lattices ripple organically between formations.
 */
export function staggeredMorphFactor(t: number, waveDelay01: number): number {
  const local = clamp01(t * 1.35 - waveDelay01 * 0.35);
  return smoothstep01(local);
}
