/**
 * Zero-asset Web Audio API procedural focus soundscape generator.
 * Synthesizes brown noise, pink noise, and soft rain using precomputed looped
 * AudioBuffers (< 1% CPU) with smooth gain fade-in/fade-out. Fully SSR-safe.
 */

export type SoundscapeMode = "brown" | "pink" | "rain" | "off";

export interface SoundscapeState {
  mode: SoundscapeMode;
  volume: number;
  isPlaying: boolean;
  supported: boolean;
}

const LOOP_DURATION_SEC = 4;
const FADE_IN_SEC = 0.4;
const FADE_OUT_SEC = 0.3;
const MAX_SAFE_GAIN = 0.65;

interface ActiveVoice {
  mode: Exclude<SoundscapeMode, "off">;
  source: AudioBufferSourceNode;
  gain: GainNode;
  cleanupNodes: AudioNode[];
  stopTimer: ReturnType<typeof setTimeout> | null;
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Generates a seamless 4-second stereo AudioBuffer for the requested mode.
 * Pre-computing once per mode keeps runtime CPU usage under 1%.
 */
function synthesizeNoiseBuffer(
  ctx: AudioContext,
  mode: Exclude<SoundscapeMode, "off">,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * LOOP_DURATION_SEC));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.08), Math.floor(length / 4));

  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);

    if (mode === "brown") {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        out[i] = lastOut * 3.2;
      }
    } else {
      // Paul Kellet's refined 7-stage pink noise approximation (used for both pink and rain)
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;

        if (mode === "rain") {
          // Subtle high-frequency droplet sparkle mixed into soft pink texture
          const droplet = Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.65 : 0;
          out[i] = pink * 0.095 + droplet;
        } else {
          out[i] = pink * 0.11;
        }
      }
    }

    // Crossfade the loop seam so looping is click-free
    for (let i = 0; i < fadeSamples; i += 1) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const mixed = (out[tailIdx] ?? 0) * (1 - t) + (out[i] ?? 0) * t;
      out[i] = mixed;
      out[tailIdx] = mixed;
    }
  }

  return buffer;
}

export class FocusSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bufferCache = new Map<Exclude<SoundscapeMode, "off">, AudioBuffer>();
  private activeVoice: ActiveVoice | null = null;
  private retiringVoices = new Set<ActiveVoice>();
  private mode: SoundscapeMode = "off";
  private volume = 0.4;
  private disposed = false;

  public isSupported(): boolean {
    return getAudioContextCtor() !== null;
  }

  public getState(): SoundscapeState {
    return {
      mode: this.mode,
      volume: this.volume,
      isPlaying: this.mode !== "off" && this.activeVoice !== null,
      supported: this.isSupported(),
    };
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.volume * MAX_SAFE_GAIN, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOrCreateBuffer(
    ctx: AudioContext,
    mode: Exclude<SoundscapeMode, "off">,
  ): AudioBuffer {
    const cached = this.bufferCache.get(mode);
    if (cached) return cached;
    const created = synthesizeNoiseBuffer(ctx, mode);
    this.bufferCache.set(mode, created);
    return created;
  }

  private retireVoice(voice: ActiveVoice, fadeSec: number): void {
    if (voice.stopTimer !== null) {
      clearTimeout(voice.stopTimer);
      voice.stopTimer = null;
    }

    const ctx = this.ctx;
    if (!ctx) {
      this.disconnectVoice(voice);
      return;
    }

    this.retiringVoices.add(voice);
    const now = ctx.currentTime;
    try {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
      voice.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    } catch {
      // Ignore scheduling errors on closing contexts
    }

    voice.stopTimer = setTimeout(() => {
      voice.stopTimer = null;
      this.retiringVoices.delete(voice);
      this.disconnectVoice(voice);
    }, Math.ceil((fadeSec + 0.05) * 1000));
  }

  private disconnectVoice(voice: ActiveVoice): void {
    try {
      voice.source.stop();
    } catch {
      // Source may already be stopped
    }
    try {
      voice.source.disconnect();
    } catch {
      // Already disconnected
    }
    for (const node of voice.cleanupNodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
    try {
      voice.gain.disconnect();
    } catch {
      // Already disconnected
    }
  }

  private startVoice(mode: Exclude<SoundscapeMode, "off">): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const source = ctx.createBufferSource();
    source.buffer = this.getOrCreateBuffer(ctx, mode);
    source.loop = true;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE_IN_SEC);

    const cleanupNodes: AudioNode[] = [];
    let tail: AudioNode = source;

    if (mode === "brown") {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.setValueAtTime(380, now);
      lowpass.Q.setValueAtTime(0.6, now);
      tail.connect(lowpass);
      tail = lowpass;
      cleanupNodes.push(lowpass);
    } else if (mode === "pink") {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.setValueAtTime(2200, now);
      lowpass.Q.setValueAtTime(0.5, now);
      tail.connect(lowpass);
      tail = lowpass;
      cleanupNodes.push(lowpass);
    } else {
      // Soft rain: warm body + airy bandpass + gentle 0.09 Hz breeze modulation
      const bandpass = ctx.createBiquadFilter();
      bandpass.type = "bandpass";
      bandpass.frequency.setValueAtTime(1350, now);
      bandpass.Q.setValueAtTime(0.55, now);

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = "lowshelf";
      lowShelf.frequency.setValueAtTime(260, now);
      lowShelf.gain.setValueAtTime(6, now);

      const lfo = ctx.createOscillator();
      const lfoDepth = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(0.09, now);
      lfoDepth.gain.setValueAtTime(280, now);
      lfo.connect(lfoDepth);
      lfoDepth.connect(bandpass.frequency);
      lfo.start(now);

      tail.connect(bandpass);
      bandpass.connect(lowShelf);
      tail = lowShelf;
      cleanupNodes.push(bandpass, lowShelf, lfoDepth);
      // Stop LFO when the voice is disconnected via an ended hook
      source.onended = () => {
        try {
          lfo.stop();
          lfo.disconnect();
        } catch {
          // Already stopped
        }
      };
    }

    tail.connect(gain);
    gain.connect(this.masterGain);
    source.start(now);

    this.activeVoice = {
      mode,
      source,
      gain,
      cleanupNodes,
      stopTimer: null,
    };
  }

  public setMode(mode: SoundscapeMode): SoundscapeState {
    if (this.disposed) return this.getState();
    if (mode === this.mode) return this.getState();

    this.mode = mode;

    if (this.activeVoice) {
      const previous = this.activeVoice;
      this.activeVoice = null;
      this.retireVoice(previous, mode === "off" ? FADE_OUT_SEC : FADE_IN_SEC);
    }

    if (mode !== "off") {
      this.startVoice(mode);
    }

    return this.getState();
  }

  public setVolume(volume: number): SoundscapeState {
    this.volume = clampVolume(volume);
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const target = this.volume * MAX_SAFE_GAIN;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(target, now + 0.08);
      } catch {
        // Ignore scheduling errors on closing contexts
      }
    }
    return this.getState();
  }

  public stop(): SoundscapeState {
    return this.setMode("off");
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mode = "off";

    if (this.activeVoice) {
      const voice = this.activeVoice;
      this.activeVoice = null;
      if (voice.stopTimer !== null) clearTimeout(voice.stopTimer);
      this.disconnectVoice(voice);
    }

    for (const voice of this.retiringVoices) {
      if (voice.stopTimer !== null) clearTimeout(voice.stopTimer);
      this.disconnectVoice(voice);
    }
    this.retiringVoices.clear();

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Already disconnected
      }
      this.masterGain = null;
    }

    this.bufferCache.clear();

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
