/**
 * Zero-dependency GSAP-inspired spring & cubic-bezier animation engine for 60 FPS canvas transitions.
 * Used for smooth node glides during Rust Auto-Organize, staggered entrances, and camera sweeps.
 */

export type EasingFn = (t: number) => number;

export const Easings = {
  easeOutExpo: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  easeInOutQuint: (t: number) =>
    t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2,
  easeOutBack: (t: number) => {
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutCubic: (t: number) => 1 - Math.pow(1 - t, 3),
};

export interface NodeGlideTarget {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

/**
 * Smoothly animates a batch of nodes from their starting coordinates to target coordinates
 * with GSAP-style staggered exponential easing, calling `onFrame` at 60 FPS.
 * Returns a cancel function.
 */
export function animateNodesToPositions(
  targets: NodeGlideTarget[],
  onFrame: (positions: { id: string; x: number; y: number }[]) => void,
  options?: {
    durationMs?: number;
    staggerMs?: number;
    easing?: EasingFn;
    onComplete?: () => void;
  }
): () => void {
  if (targets.length === 0) {
    options?.onComplete?.();
    return () => {};
  }

  const duration = options?.durationMs ?? 520;
  const stagger = Math.min(options?.staggerMs ?? 18, 220 / Math.max(1, targets.length));
  const ease = options?.easing ?? Easings.easeOutExpo;
  const totalTime = duration + stagger * (targets.length - 1);
  const start = performance.now();
  let rafId: number | null = null;
  let cancelled = false;

  const step = (now: number) => {
    if (cancelled) return;
    const elapsed = now - start;
    const framePositions: { id: string; x: number; y: number }[] = [];

    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i]!;
      const localElapsed = Math.max(0, elapsed - i * stagger);
      const rawT = Math.min(1, localElapsed / duration);
      const k = ease(rawT);
      framePositions.push({
        id: tgt.id,
        x: tgt.fromX + (tgt.toX - tgt.fromX) * k,
        y: tgt.fromY + (tgt.toY - tgt.fromY) * k,
      });
    }

    onFrame(framePositions);

    if (elapsed < totalTime) {
      rafId = requestAnimationFrame(step);
    } else {
      // Snap cleanly to final integer coordinates
      onFrame(targets.map((t) => ({ id: t.id, x: t.toX, y: t.toY })));
      options?.onComplete?.();
    }
  };

  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}
