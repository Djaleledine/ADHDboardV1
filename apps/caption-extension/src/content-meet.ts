import type { ExtractedCaptionEntry } from "./dom-utils";
import { queryAllFirstMatch, queryFirst, startCaptionObserver } from "./dom-utils";

// Isolated selector arrays for Google Meet live captions (update here if Meet DOM evolves).
const MEET_CONTAINER_SELECTORS = [
  '[role="region"][aria-label*="caption" i]',
  '[aria-label*="Captions" i]',
  ".a4cQT",
  '[jsname="tgaKEf"]',
  '[jsname="YSxPC"]',
  '[role="region"][aria-live="polite"]',
  '[aria-live="polite"]',
] as const;

const MEET_ENTRY_SELECTORS = [
  ".nMcdL",
  ".iOzk7",
  ".TBMuR",
  "[data-sender-name]",
] as const;

const MEET_SPEAKER_SELECTORS = [
  ".NWpY1d",
  ".zs7s8d",
  ".jxFHg",
  "[data-sender-name]",
] as const;

const MEET_TEXT_SELECTORS = [
  ".ygicle",
  ".VbkSUe",
  ".bh44bd",
  ".CNusmb",
  "[data-message-text]",
] as const;

// Common Meet UI announcements to exclude from aria-live fallback scanning.
const MEET_UI_NOISE_RE =
  /^(you turned (on|off) (your )?(microphone|camera|captions)|captions (are )?(on|off)|.+ joined|.+ left|present now|hand raised|language:)/i;

function isLikelyCaptionContainer(el: Element): boolean {
  const ariaLabel = el.getAttribute("aria-label") ?? "";
  if (/caption|subtitle|transcript/i.test(ariaLabel)) {
    return true;
  }
  if (el.matches('.a4cQT, [jsname="tgaKEf"], [jsname="YSxPC"]')) {
    return true;
  }
  // Fallback: aria-live region that contains structured caption entries.
  return queryFirst(el, MEET_ENTRY_SELECTORS) !== null;
}

function findMeetCaptionContainer(): Element | null {
  for (const selector of MEET_CONTAINER_SELECTORS) {
    try {
      const candidates = document.querySelectorAll(selector);
      for (const el of Array.from(candidates)) {
        if (isLikelyCaptionContainer(el)) {
          return el;
        }
      }
    } catch {
      // Ignore unsupported selectors.
    }
  }
  return null;
}

function readSpeakerFromEntry(entry: Element): string {
  const attrName = entry.getAttribute("data-sender-name");
  if (attrName && attrName.trim().length > 0) {
    return attrName.trim();
  }
  const speakerEl = queryFirst(entry, MEET_SPEAKER_SELECTORS);
  if (speakerEl) {
    const nestedAttr = speakerEl.getAttribute("data-sender-name");
    if (nestedAttr && nestedAttr.trim().length > 0) {
      return nestedAttr.trim();
    }
    const text = speakerEl.textContent?.trim();
    if (text) {
      return text;
    }
  }
  return "Speaker";
}

function readTextFromEntry(entry: Element): string {
  const textEls = queryAllFirstMatch(entry, MEET_TEXT_SELECTORS);
  if (textEls.length > 0) {
    return textEls
      .map((el) => el.getAttribute("data-message-text") ?? el.textContent ?? "")
      .join(" ")
      .trim();
  }
  return "";
}

function extractMeetEntries(container: Element): ExtractedCaptionEntry[] {
  const entryElements = queryAllFirstMatch(container, MEET_ENTRY_SELECTORS);
  if (entryElements.length > 0) {
    const entries: ExtractedCaptionEntry[] = [];
    for (const entry of entryElements) {
      const text = readTextFromEntry(entry);
      if (!text || MEET_UI_NOISE_RE.test(text)) {
        continue;
      }
      entries.push({
        element: entry,
        speaker: readSpeakerFromEntry(entry),
        text,
      });
    }
    return entries;
  }

  // Safe fallback for aria-live regions without recognized inner entry classes.
  const fallbackText = container.textContent?.trim() ?? "";
  if (!fallbackText || fallbackText.length < 2 || MEET_UI_NOISE_RE.test(fallbackText)) {
    return [];
  }
  return [
    {
      element: container,
      speaker: "Speaker",
      text: fallbackText,
    },
  ];
}

startCaptionObserver({
  platform: "meet",
  debounceMs: 120,
  findContainer: findMeetCaptionContainer,
  extractEntries: extractMeetEntries,
});
