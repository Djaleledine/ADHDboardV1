export type CaptionPlatform = "meet" | "teams" | "unknown";

export interface TranscriptChunk {
  /** Unique identifier within a session (`<platform>-<seq>`). */
  id: string;
  /** Strictly increasing sequence number emitted by this deduplicator. */
  seq: number;
  /** Normalized speaker label (defaults to "Speaker"). */
  speaker: string;
  /** Incremental delta text safe to feed directly into Rust `cue_engine.rs`. */
  text: string;
  /** Current normalized utterance text observed in the live caption region. */
  fullText: string;
  /** True when flushed as a finalized utterance segment. */
  isFinal: boolean;
  /** Epoch timestamp in milliseconds. */
  tsMs: number;
  /** Meeting platform source. */
  platform: CaptionPlatform;
}

export interface CaptionDeduplicatorOptions {
  platform?: CaptionPlatform;
  /** Maximum number of recent normalized segments kept for duplicate suppression. */
  maxHistory?: number;
  /** Minimum word overlap required to treat a shifted line as a rolling window. */
  minOverlapWords?: number;
  /** Time window (ms) during which identical cross-speaker replays are suppressed. */
  duplicateWindowMs?: number;
}

interface RecentEntry {
  fp: string;
  tsMs: number;
}

// Strip C0/C1 control chars and zero-width formatting characters injected by DOM frameworks.
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g;
const WHITESPACE_RE = /\s+/g;
const WORD_MATCH_TOKEN_RE = /[\p{L}\p{N}]+/gu;

/** Normalize raw DOM caption text into clean single-spaced text without control characters. */
export function sanitizeCaptionText(raw: string): string {
  return raw.replace(CONTROL_CHAR_RE, " ").replace(WHITESPACE_RE, " ").trim();
}

/** Normalize a speaker label, falling back to "Speaker" when empty. */
export function sanitizeSpeaker(raw: string): string {
  const cleaned = sanitizeCaptionText(raw).replace(/[:：]+$/, "").trim();
  return cleaned.length > 0 ? cleaned : "Speaker";
}

/** Tokenize text into lowercase alphanumeric words for duplicate/revision comparison. */
function tokenizeWords(text: string): string[] {
  const matches = text.toLowerCase().match(WORD_MATCH_TOKEN_RE);
  return matches ?? [];
}

/** Split sanitized text into display words preserving original casing and punctuation. */
function splitDisplayWords(text: string): string[] {
  if (!text) {
    return [];
  }
  return text.split(" ").filter((w) => w.length > 0);
}

/** Canonical token string for a single display word. */
function wordKey(displayWord: string): string {
  const tokens = tokenizeWords(displayWord);
  return tokens.join("");
}

/**
 * Deduplicates streaming DOM caption mutations from Google Meet and Microsoft Teams.
 *
 * Emits only newly spoken word deltas with monotonic sequence IDs so downstream
 * Rust cue matching (`cue_engine.rs`) never double-fires on rolling caption updates,
 * punctuation revisions, or DOM flicker.
 */
export class CaptionDeduplicator {
  private readonly platform: CaptionPlatform;
  private readonly maxHistory: number;
  private readonly minOverlapWords: number;
  private readonly duplicateWindowMs: number;

  private seq = 0;
  private activeSpeaker: string | null = null;
  private activeText = "";
  private activeTokens: string[] = [];
  private activeDisplayWords: string[] = [];
  private activeTsMs = 0;
  private finalizedActive = false;

  // Bounded history of recently emitted normalized full utterances to drop re-rendered duplicates.
  private recentFingerprints: RecentEntry[] = [];

  constructor(platformOrOptions: CaptionPlatform | CaptionDeduplicatorOptions = "unknown") {
    if (typeof platformOrOptions === "string") {
      this.platform = platformOrOptions;
      this.maxHistory = 32;
      this.minOverlapWords = 2;
      this.duplicateWindowMs = 15_000;
    } else {
      this.platform = platformOrOptions.platform ?? "unknown";
      this.maxHistory = Math.max(4, platformOrOptions.maxHistory ?? 32);
      this.minOverlapWords = Math.max(1, platformOrOptions.minOverlapWords ?? 2);
      this.duplicateWindowMs = Math.max(0, platformOrOptions.duplicateWindowMs ?? 15_000);
    }
  }

  /**
   * Ingest a live caption snapshot for a speaker.
   * Returns a `TranscriptChunk` containing only the new delta text, or `null` if
   * the mutation is empty, identical, punctuation-only, or a DOM flicker shrink.
   */
  ingest(speaker: string, text: string, tsMs: number): TranscriptChunk | null {
    const cleanSpeaker = sanitizeSpeaker(speaker);
    const cleanText = sanitizeCaptionText(text);
    if (!cleanText) {
      return null;
    }

    const nextTokens = tokenizeWords(cleanText);
    if (nextTokens.length === 0) {
      return null;
    }

    const nextDisplayWords = splitDisplayWords(cleanText);
    const safeTsMs = Number.isFinite(tsMs) ? tsMs : Date.now();
    const fingerprint = `${cleanSpeaker.toLowerCase()}|${nextTokens.join(" ")}`;

    // Same speaker continuing the current utterance.
    if (this.activeSpeaker === cleanSpeaker && !this.finalizedActive) {
      // Exact or punctuation/casing-only duplicate.
      if (this.tokensEqual(this.activeTokens, nextTokens)) {
        // Keep latest punctuated display text without emitting a duplicate chunk.
        this.activeText = cleanText;
        this.activeDisplayWords = nextDisplayWords;
        this.activeTsMs = safeTsMs;
        return null;
      }

      // DOM flicker where a rolling caption momentarily drops trailing words.
      if (this.isTokenPrefix(nextTokens, this.activeTokens)) {
        return null;
      }

      // Standard incremental growth or mid-word completion (e.g., "pri" -> "pricing").
      const deltaWords = this.computeDeltaDisplayWords(
        this.activeDisplayWords,
        nextDisplayWords,
      );

      this.activeText = cleanText;
      this.activeTokens = nextTokens;
      this.activeDisplayWords = nextDisplayWords;
      this.activeTsMs = safeTsMs;

      if (deltaWords.length === 0) {
        return null;
      }

      const deltaText = deltaWords.join(" ").trim();
      if (!deltaText || tokenizeWords(deltaText).length === 0) {
        return null;
      }

      this.rememberFingerprint(fingerprint, safeTsMs);
      return this.createChunk(cleanSpeaker, deltaText, cleanText, false, safeTsMs);
    }

    // Speaker switched or previous utterance was finalized: drop recent stale replay.
    if (this.hasRecentFingerprint(fingerprint, safeTsMs)) {
      return null;
    }

    this.activeSpeaker = cleanSpeaker;
    this.activeText = cleanText;
    this.activeTokens = nextTokens;
    this.activeDisplayWords = nextDisplayWords;
    this.activeTsMs = safeTsMs;
    this.finalizedActive = false;

    this.rememberFingerprint(fingerprint, safeTsMs);
    return this.createChunk(cleanSpeaker, cleanText, cleanText, false, safeTsMs);
  }

  /**
   * Explicitly mark the active utterance as finalized (for example when a caption
   * container hides or goes idle). Returns a final marker chunk if there is an
   * unfinalized utterance; callers should treat `text === ""` as boundary-only.
   */
  finalize(tsMs?: number): TranscriptChunk | null {
    if (!this.activeSpeaker || this.finalizedActive || !this.activeText) {
      return null;
    }
    this.finalizedActive = true;
    const safeTsMs = tsMs !== undefined && Number.isFinite(tsMs) ? tsMs : this.activeTsMs;
    return this.createChunk(this.activeSpeaker, "", this.activeText, true, safeTsMs);
  }

  /** Reset all internal state and sequence counters (e.g. when leaving a meeting). */
  reset(): void {
    this.seq = 0;
    this.activeSpeaker = null;
    this.activeText = "";
    this.activeTokens = [];
    this.activeDisplayWords = [];
    this.activeTsMs = 0;
    this.finalizedActive = false;
    this.recentFingerprints = [];
  }

  getLastSequence(): number {
    return this.seq;
  }

  private createChunk(
    speaker: string,
    text: string,
    fullText: string,
    isFinal: boolean,
    tsMs: number,
  ): TranscriptChunk {
    this.seq += 1;
    return {
      id: `${this.platform}-${this.seq}`,
      seq: this.seq,
      speaker,
      text,
      fullText,
      isFinal,
      tsMs,
      platform: this.platform,
    };
  }

  private computeDeltaDisplayWords(prevWords: string[], nextWords: string[]): string[] {
    if (prevWords.length === 0) {
      return nextWords;
    }

    // 1. Longest common canonical word prefix.
    // Handles both clean appends ("hello" -> "hello world") and mid-word completion
    // ("check pri" -> "check pricing") so complete tokens are always emitted.
    let prefixLen = 0;
    const limit = Math.min(prevWords.length, nextWords.length);
    while (prefixLen < limit && wordKey(prevWords[prefixLen] ?? "") === wordKey(nextWords[prefixLen] ?? "")) {
      prefixLen += 1;
    }

    if (prefixLen > 0) {
      return nextWords.slice(prefixLen);
    }

    // 2. Rolling window left-shift overlap: suffix of prev matches prefix of next.
    // Example: ["alpha", "beta", "gamma"] -> ["beta", "gamma", "delta"] => ["delta"].
    const maxOverlap = Math.min(prevWords.length, nextWords.length);
    const minOverlap = Math.min(this.minOverlapWords, prevWords.length);
    for (let overlap = maxOverlap; overlap >= minOverlap; overlap -= 1) {
      let matched = true;
      for (let i = 0; i < overlap; i += 1) {
        const prevWord = prevWords[prevWords.length - overlap + i] ?? "";
        const nextWord = nextWords[i] ?? "";
        if (wordKey(prevWord) !== wordKey(nextWord)) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return nextWords.slice(overlap);
      }
    }

    // 3. Completely replaced caption line with no prefix or rolling overlap.
    return nextWords;
  }

  private tokensEqual(a: string[], b: string[]): boolean {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }

  private isTokenPrefix(prefix: string[], full: string[]): boolean {
    if (prefix.length > full.length) {
      return false;
    }
    for (let i = 0; i < prefix.length; i++) {
      if (prefix[i] !== full[i]) {
        return false;
      }
    }
    return true;
  }

  private rememberFingerprint(fp: string, tsMs: number): void {
    const existingIdx = this.recentFingerprints.findIndex((entry) => entry.fp === fp);
    if (existingIdx !== -1) {
      this.recentFingerprints.splice(existingIdx, 1);
    }
    this.recentFingerprints.push({ fp, tsMs });
    if (this.recentFingerprints.length > this.maxHistory) {
      this.recentFingerprints.shift();
    }
  }

  private hasRecentFingerprint(fp: string, tsMs: number): boolean {
    if (this.duplicateWindowMs === 0) {
      return false;
    }
    const cutoff = tsMs - this.duplicateWindowMs;
    this.recentFingerprints = this.recentFingerprints.filter((entry) => entry.tsMs >= cutoff);
    return this.recentFingerprints.some((entry) => entry.fp === fp);
  }
}
