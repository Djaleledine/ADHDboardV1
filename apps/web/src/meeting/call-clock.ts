/**
 * Deterministic Call Clock emitting 1 Hz elapsed-second ticks for Rust `tickCueClock`.
 * Supports start, pause, reset, and arbitrary scrubbing (e.g. Dry-Run Simulator).
 */
export class CallClock {
  private elapsedSec = 0;
  private running = false;
  private startedAtMs: number | null = null;
  private baseElapsedSec = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(elapsedSec: number) => void>();
  private readonly nowFn: () => number;
  private readonly tickMs: number;

  constructor(options?: { nowFn?: () => number; tickMs?: number }) {
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.tickMs = options?.tickMs ?? 1000;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getElapsedSec(): number {
    if (!this.running || this.startedAtMs === null) {
      return this.elapsedSec;
    }
    const deltaSec = Math.max(0, Math.floor((this.nowFn() - this.startedAtMs) / 1000));
    return this.baseElapsedSec + deltaSec;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.baseElapsedSec = this.elapsedSec;
    this.startedAtMs = this.nowFn();
    this.emit(this.elapsedSec);
    this.timer = setInterval(() => {
      const next = this.getElapsedSec();
      if (next !== this.elapsedSec) {
        this.elapsedSec = next;
        this.emit(next);
      }
    }, this.tickMs);
  }

  public pause(): void {
    if (!this.running) return;
    this.elapsedSec = this.getElapsedSec();
    this.baseElapsedSec = this.elapsedSec;
    this.startedAtMs = null;
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.emit(this.elapsedSec);
  }

  public reset(): void {
    const wasRunning = this.running;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.elapsedSec = 0;
    this.baseElapsedSec = 0;
    this.startedAtMs = null;
    this.emit(0);
    if (wasRunning) {
      this.start();
    }
  }

  /**
   * Jumps the call clock to a specific second (clamped to `>= 0`).
   * Returns `{ previousSec, nextSec, scrubbedBackward }` so callers can reset
   * the Rust cue timer wheel when scrubbing backward.
   */
  public scrubTo(targetSec: number): {
    previousSec: number;
    nextSec: number;
    scrubbedBackward: boolean;
  } {
    const previousSec = this.getElapsedSec();
    const nextSec = Number.isFinite(targetSec) ? Math.max(0, Math.floor(targetSec)) : 0;
    this.elapsedSec = nextSec;
    this.baseElapsedSec = nextSec;
    if (this.running) {
      this.startedAtMs = this.nowFn();
    }
    this.emit(nextSec);
    return {
      previousSec,
      nextSec,
      scrubbedBackward: nextSec < previousSec,
    };
  }

  public subscribe(cb: (elapsedSec: number) => void): () => void {
    this.listeners.add(cb);
    cb(this.getElapsedSec());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public destroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.startedAtMs = null;
    this.listeners.clear();
  }

  private emit(sec: number): void {
    for (const cb of this.listeners) {
      cb(sec);
    }
  }
}

export function formatCallTime(totalSec: number): string {
  const safe = Number.isFinite(totalSec) ? Math.max(0, Math.floor(totalSec)) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseMmSsToSeconds(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(":");
  if (parts.length === 1) {
    const n = Number(parts[0]);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }
  if (parts.length === 2) {
    const mm = Number(parts[0]);
    const ss = Number(parts[1]);
    if (!Number.isFinite(mm) || !Number.isFinite(ss) || mm < 0 || ss < 0 || ss >= 60) {
      return null;
    }
    return Math.floor(mm) * 60 + Math.floor(ss);
  }
  if (parts.length === 3) {
    const hh = Number(parts[0]);
    const mm = Number(parts[1]);
    const ss = Number(parts[2]);
    if (
      !Number.isFinite(hh) ||
      !Number.isFinite(mm) ||
      !Number.isFinite(ss) ||
      hh < 0 ||
      mm < 0 ||
      mm >= 60 ||
      ss < 0 ||
      ss >= 60
    ) {
      return null;
    }
    return Math.floor(hh) * 3600 + Math.floor(mm) * 60 + Math.floor(ss);
  }
  return null;
}
