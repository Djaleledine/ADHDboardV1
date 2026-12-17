/**
 * Zero-dependency Web Audio API micro-sound synthesizer for ADHDboardV1 Spatial OS.
 * Produces gentle, dopamine-friendly tactile audio feedback when sound is enabled.
 */
export type SoundEffect = "xp" | "levelup" | "pop" | "click" | "focus";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playOsSound(effect: SoundEffect, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const tone = (freq: number, startOffset: number, dur: number, vol = 0.06, type: OscillatorType = "sine") => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + dur + 0.02);
  };

  switch (effect) {
    case "click":
      tone(520, 0, 0.05, 0.03, "triangle");
      break;
    case "pop":
      tone(440, 0, 0.07, 0.04, "sine");
      tone(660, 0.04, 0.09, 0.04, "sine");
      break;
    case "xp":
      tone(587.33, 0, 0.1, 0.05, "sine");
      tone(880, 0.06, 0.14, 0.05, "sine");
      break;
    case "focus":
      tone(392, 0, 0.18, 0.05, "sine");
      tone(523.25, 0.12, 0.24, 0.05, "sine");
      break;
    case "levelup":
      tone(523.25, 0, 0.12, 0.06, "triangle");
      tone(659.25, 0.09, 0.12, 0.06, "triangle");
      tone(783.99, 0.18, 0.14, 0.06, "triangle");
      tone(1046.5, 0.28, 0.28, 0.07, "sine");
      break;
  }
}
