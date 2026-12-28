import type { CallCueRule, CanvasNode, ChecklistItem, ChecklistNodeData, MarkdownNodeData } from "@velocanvas/sync";
import { formatCallTime } from "./call-clock";
import type { TranscriptChunk } from "./transcript-sources";

const ACTION_PATTERNS: RegExp[] = [
  /\baction item\b/i,
  /\bfollow[- ]?up\b/i,
  /\bnext step\b/i,
  /\bwe['’]?ll send\b/i,
  /\bi['’]?ll send\b/i,
  /\bwill share\b/i,
  /\btodo\b/i,
  /\bdeliverable\b/i,
  /\bowner\b/i,
  /\bby (monday|tuesday|wednesday|thursday|friday|eod|end of (day|week))\b/i,
];

function makeId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

/**
 * Generates post-call action item checklist and call summary Markdown cards
 * from captured transcript chunks and fired cue rules.
 */
export function buildPostCallActionCards(
  transcripts: TranscriptChunk[],
  firedRules: CallCueRule[],
  originX: number,
  originY: number,
  baseZ: number
): CanvasNode[] {
  const now = Date.now();
  const seenText = new Set<string>();
  const actionItems: ChecklistItem[] = [];

  for (const chunk of transcripts) {
    if (!chunk.isFinal) continue;
    const text = chunk.text.trim();
    if (!text) continue;
    const normalizedKey = text.toLowerCase();
    if (seenText.has(normalizedKey)) continue;

    if (ACTION_PATTERNS.some((re) => re.test(text))) {
      seenText.add(normalizedKey);
      const stamp = chunk.elapsedSec !== undefined ? `[${formatCallTime(chunk.elapsedSec)}] ` : "";
      actionItems.push({
        id: makeId("act"),
        text: `${stamp}${chunk.speaker}: ${text}`,
        done: false,
        priority: "med",
      });
    }
  }

  if (actionItems.length === 0) {
    actionItems.push({
      id: makeId("act"),
      text: "Send recap notes and confirm next meeting date",
      done: false,
      priority: "med",
    });
  }

  const checklistNode: ChecklistNodeData = {
    id: makeId("call-actions"),
    type: "checklist",
    x: Math.round(originX),
    y: Math.round(originY),
    width: 340,
    height: 320,
    zIndex: baseZ + 1,
    title: "Post-Call Action Items",
    color: "#0f172a",
    tags: ["meeting", "action-items"],
    items: actionItems,
    createdAt: now,
    updatedAt: now,
  };

  const ruleLines =
    firedRules.length > 0
      ? firedRules.map((r) => `- **${r.label}** (${r.triggerType})`).join("\n")
      : "- _No automated cue rules fired during this call._";

  const recentExcerpts = transcripts
    .filter((c) => c.isFinal)
    .slice(-12)
    .map((c) => {
      const stamp = c.elapsedSec !== undefined ? `\`${formatCallTime(c.elapsedSec)}\` ` : "";
      return `- ${stamp}**${c.speaker}:** ${c.text}`;
    })
    .join("\n");

  const summaryNode: MarkdownNodeData = {
    id: makeId("call-summary"),
    type: "markdown",
    x: Math.round(originX + 380),
    y: Math.round(originY),
    width: 380,
    height: 320,
    zIndex: baseZ + 2,
    title: "Call Summary",
    color: "#0f172a",
    tags: ["meeting", "summary"],
    markdown: [
      `## Call Recap`,
      ``,
      `- **Transcript segments:** ${transcripts.filter((c) => c.isFinal).length}`,
      `- **Action items detected:** ${actionItems.length}`,
      ``,
      `### Cues Triggered`,
      ruleLines,
      ``,
      `### Recent Transcript Highlights`,
      recentExcerpts || "- _No transcript lines recorded._",
    ].join("\n"),
    createdAt: now + 1,
    updatedAt: now + 1,
  };

  return [checklistNode, summaryNode];
}
