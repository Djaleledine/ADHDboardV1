import type { ExtractedCaptionEntry } from "./dom-utils";
import { queryAllFirstMatch, queryFirst, startCaptionObserver } from "./dom-utils";

// Isolated selector arrays for Microsoft Teams live captions (web v1 & v2).
const TEAMS_CONTAINER_SELECTORS = [
  '[data-tid="closed-captions-renderer"]',
  '[data-tid="closed-caption-v2-virtual-list-content"]',
  '[data-tid="live-captions-panel"]',
  '[data-tid="caption-message-list"]',
  '[aria-label*="live captions" i]',
  '[aria-label*="captions" i][role="region"]',
  '[role="region"][aria-live="polite"]',
  '[aria-live="polite"]',
] as const;

const TEAMS_ENTRY_SELECTORS = [
  '[data-tid="closed-caption-message"]',
  '[data-tid="closed-caption-v2-window-wrapper"]',
  '[data-tid="caption-item"]',
  ".ui-chat__item",
  '[role="listitem"]',
] as const;

const TEAMS_SPEAKER_SELECTORS = [
  '[data-tid="author"]',
  '[data-tid="caption-author"]',
  '[data-tid="closed-caption-author"]',
  ".fui-ChatMessage__author",
] as const;

const TEAMS_TEXT_SELECTORS = [
  '[data-tid="closed-caption-text"]',
  '[data-tid="caption-text"]',
  ".fui-ChatMessage__body",
  '[dir="auto"]',
] as const;

// Common Teams status announcements to exclude from aria-live fallback scanning.
const TEAMS_UI_NOISE_RE =
  /^(live captions (started|stopped|are on|are off)|.+ (muted|unmuted|joined|left) (the )?(meeting|call)|you raised your hand|recording (has )?(started|stopped)|transcription (has )?(started|stopped))/i;

function isLikelyTeamsCaptionContainer(el: Element): boolean {
  const tid = el.getAttribute("data-tid") ?? "";
  if (tid.includes("caption")) {
    return true;
  }
  const ariaLabel = el.getAttribute("aria-label") ?? "";
  if (/caption|subtitle|live transcript/i.test(ariaLabel)) {
    return true;
  }
  return queryFirst(el, TEAMS_ENTRY_SELECTORS) !== null;
}

function findTeamsCaptionContainer(): Element | null {
  for (const selector of TEAMS_CONTAINER_SELECTORS) {
    try {
      const candidates = document.querySelectorAll(selector);
      for (const el of Array.from(candidates)) {
        if (isLikelyTeamsCaptionContainer(el)) {
          return el;
        }
      }
    } catch {
      // Ignore unsupported selectors.
    }
  }
  return null;
}

function readTeamsEntry(entry: Element): ExtractedCaptionEntry | null {
  const speakerEl = queryFirst(entry, TEAMS_SPEAKER_SELECTORS);
  const speaker = speakerEl?.textContent?.trim() || "Speaker";

  const textEls = queryAllFirstMatch(entry, TEAMS_TEXT_SELECTORS);
  let text = "";
  if (textEls.length > 0) {
    // Filter out the speaker node when a generic selector like [dir="auto"] matches both.
    const filtered = textEls.filter((el) => el !== speakerEl && !speakerEl?.contains(el));
    text = filtered
      .map((el) => el.textContent ?? "")
      .join(" ")
      .trim();
  }

  if (!text) {
    const raw = entry.textContent?.trim() ?? "";
    if (speakerEl && raw.startsWith(speaker)) {
      text = raw.slice(speaker.length).trim();
    } else {
      text = raw;
    }
  }

  if (!text || TEAMS_UI_NOISE_RE.test(text)) {
    return null;
  }

  return {
    element: entry,
    speaker,
    text,
  };
}

function extractTeamsEntries(container: Element): ExtractedCaptionEntry[] {
  const entryElements = queryAllFirstMatch(container, TEAMS_ENTRY_SELECTORS);
  if (entryElements.length > 0) {
    const entries: ExtractedCaptionEntry[] = [];
    for (const el of entryElements) {
      const parsed = readTeamsEntry(el);
      if (parsed) {
        entries.push(parsed);
      }
    }
    return entries;
  }

  // Safe fallback for aria-live regions without recognized item wrappers.
  const fallbackText = container.textContent?.trim() ?? "";
  if (!fallbackText || fallbackText.length < 2 || TEAMS_UI_NOISE_RE.test(fallbackText)) {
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
  platform: "teams",
  debounceMs: 120,
  findContainer: findTeamsCaptionContainer,
  extractEntries: extractTeamsEntries,
});
