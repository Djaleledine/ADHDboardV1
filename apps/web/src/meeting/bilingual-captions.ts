export type CaptionLocale = "en" | "fr" | "de" | "es" | "nl";

export const SUPPORTED_CAPTION_LOCALES: readonly CaptionLocale[] = [
  "en",
  "fr",
  "de",
  "es",
  "nl",
] as const;

export const CAPTION_LOCALE_LABELS: Record<CaptionLocale, string> = {
  en: "English",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  nl: "Nederlands",
};

export function normalizeCaptionLocale(raw?: string | null): CaptionLocale {
  if (!raw) return "en";
  const prefix = raw.trim().toLowerCase().slice(0, 2);
  if (prefix === "fr" || prefix === "de" || prefix === "es" || prefix === "nl") {
    return prefix;
  }
  return "en";
}

export interface BilingualCaptionEntry {
  id: string;
  speaker: string;
  sourceLocale: CaptionLocale;
  targetLocale: CaptionLocale;
  sourceText: string;
  translatedText: string | null;
  timestampMs: number;
  isFinal: boolean;
  /** Marked true when translatedText was produced by an AI translator (EU AI Act Art. 50). */
  aiGenerated: boolean;
}

export type CaptionTranslatorFn = (params: {
  text: string;
  from: CaptionLocale;
  to: CaptionLocale;
}) => Promise<string | null>;

export interface BilingualCaptionQueueOptions {
  targetLocale?: CaptionLocale;
  maxEntries?: number;
  /** Explicit GDPR / EU AI Act consent gate for opt-in machine translation. */
  aiConsentGranted?: boolean;
  translator?: CaptionTranslatorFn;
}

const DEFAULT_MAX_ENTRIES = 120;

/**
 * Bounded side-by-side bilingual caption queue for the Private Call HUD.
 * Keeps original transcript text intact and only translates when opted in with AI consent.
 */
export class BilingualCaptionQueue {
  private targetLocale: CaptionLocale;
  private readonly maxEntries: number;
  private aiConsentGranted: boolean;
  private readonly translator?: CaptionTranslatorFn;
  private entries: BilingualCaptionEntry[] = [];
  private seq = 0;

  constructor(options: BilingualCaptionQueueOptions = {}) {
    this.targetLocale = normalizeCaptionLocale(options.targetLocale ?? "en");
    this.maxEntries = Math.max(10, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.aiConsentGranted = Boolean(options.aiConsentGranted);
    this.translator = options.translator;
  }

  public setTargetLocale(locale: CaptionLocale): void {
    this.targetLocale = normalizeCaptionLocale(locale);
  }

  public setAiConsent(granted: boolean): void {
    this.aiConsentGranted = granted;
  }

  public getEntries(): readonly BilingualCaptionEntry[] {
    return this.entries;
  }

  public clear(): void {
    this.entries = [];
  }

  public async push(input: {
    id?: string;
    speaker?: string;
    sourceText: string;
    sourceLocale: string;
    isFinal?: boolean;
    timestampMs?: number;
  }): Promise<BilingualCaptionEntry | null> {
    const text = input.sourceText.trim();
    if (!text) return null;

    const sourceLocale = normalizeCaptionLocale(input.sourceLocale);
    const targetLocale = this.targetLocale;
    const id = input.id ?? `cap-${Date.now()}-${++this.seq}`;

    let translatedText: string | null = null;
    let aiGenerated = false;

    if (sourceLocale === targetLocale) {
      translatedText = text;
    } else if (this.aiConsentGranted && this.translator && (input.isFinal ?? true)) {
      try {
        const result = await this.translator({
          text,
          from: sourceLocale,
          to: targetLocale,
        });
        if (typeof result === "string" && result.trim()) {
          translatedText = result.trim();
          aiGenerated = true;
        }
      } catch {
        translatedText = null;
      }
    }

    const entry: BilingualCaptionEntry = {
      id,
      speaker: input.speaker?.trim() || "Speaker",
      sourceLocale,
      targetLocale,
      sourceText: text,
      translatedText,
      timestampMs: input.timestampMs ?? Date.now(),
      isFinal: input.isFinal ?? true,
      aiGenerated,
    };

    const existingIdx = this.entries.findIndex((e) => e.id === id);
    if (existingIdx !== -1) {
      this.entries[existingIdx] = entry;
    } else {
      this.entries.push(entry);
      if (this.entries.length > this.maxEntries) {
        this.entries = this.entries.slice(this.entries.length - this.maxEntries);
      }
    }

    return entry;
  }
}
