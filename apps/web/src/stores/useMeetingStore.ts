import { create } from "zustand";
import type { CallCueRule, CueQueueItem } from "@velocanvas/sync";
import type { CueMatchResult } from "../workers/engine-types";

export type CallProviderKind = "p2p" | "zoom" | "livekit" | "extension";

export interface TranscriptEntry {
  id: string;
  text: string;
  speaker?: string;
  elapsedSec: number;
  timestampMs: number;
  isFinal: boolean;
}

const MAX_TRANSCRIPT_ENTRIES = 400;
const MAX_UP_NEXT_ITEMS = 24;

export interface MeetingStoreState {
  callActive: boolean;
  callProvider: CallProviderKind;
  elapsedSec: number;
  activeCueId: string | null;
  pinnedCueId: string | null;
  autoSwitch: boolean;
  snoozedUntilMs: Record<string, number>;
  upNextQueue: CueQueueItem[];
  rules: CallCueRule[];
  privateRules: CallCueRule[];
  liveTranscript: TranscriptEntry[];
  muted: boolean;
  popoutOpen: boolean;

  startCall: (provider?: CallProviderKind) => void;
  endCall: () => void;
  setCallProvider: (provider: CallProviderKind) => void;
  setMuted: (muted: boolean) => void;
  tickElapsed: (nextSec?: number) => void;
  setRules: (teamRules: CallCueRule[]) => void;
  setPrivateRules: (privateRules: CallCueRule[]) => void;
  upsertRule: (rule: CallCueRule) => void;
  deleteRule: (ruleId: string) => void;
  handleCueMatches: (matches: CueMatchResult[], nowMs?: number) => void;
  selectCue: (ruleId: string | null) => void;
  pinCue: (ruleId: string | null) => void;
  snoozeCue: (ruleId: string, durationMs?: number, nowMs?: number) => void;
  dismissUpNext: (ruleId: string) => void;
  setAutoSwitch: (autoSwitch: boolean) => void;
  appendTranscript: (entry: Omit<TranscriptEntry, "id"> & { id?: string }) => void;
  setPopoutOpen: (open: boolean) => void;
  resetMeeting: () => void;
}

function sortRules(list: CallCueRule[]): CallCueRule[] {
  return [...list].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

function toQueueItem(match: CueMatchResult): CueQueueItem {
  return {
    ruleId: match.rule_id,
    targetNodeId: match.target_node_id,
    label: match.label,
    reason: match.reason,
    score: match.score,
    matchedPhrase: match.matched_phrase ?? undefined,
    triggeredAtMs: match.triggered_at_ms,
  };
}

export const useMeetingStore = create<MeetingStoreState>((set, get) => ({
  callActive: false,
  callProvider: "p2p",
  elapsedSec: 0,
  activeCueId: null,
  pinnedCueId: null,
  autoSwitch: true,
  snoozedUntilMs: {},
  upNextQueue: [],
  rules: [],
  privateRules: [],
  liveTranscript: [],
  muted: false,
  popoutOpen: false,

  startCall: (provider) =>
    set((state) => ({
      callActive: true,
      callProvider: provider ?? state.callProvider,
      elapsedSec: 0,
      snoozedUntilMs: {},
      upNextQueue: [],
    })),

  endCall: () =>
    set({
      callActive: false,
      muted: false,
      popoutOpen: false,
    }),

  setCallProvider: (callProvider) => set({ callProvider }),

  setMuted: (muted) => set({ muted }),

  tickElapsed: (nextSec) =>
    set((state) => ({
      elapsedSec:
        typeof nextSec === "number" && Number.isFinite(nextSec)
          ? Math.max(0, Math.floor(nextSec))
          : state.elapsedSec + 1,
    })),

  setRules: (teamRules) =>
    set({
      rules: sortRules(teamRules.filter((r) => r.visibility === "team")),
    }),

  setPrivateRules: (privateRules) =>
    set({
      privateRules: sortRules(privateRules.filter((r) => r.visibility === "private")),
    }),

  upsertRule: (rule) =>
    set((state) => {
      if (rule.visibility === "private") {
        const nextTeam = state.rules.filter((r) => r.id !== rule.id);
        const nextPrivate = sortRules([
          ...state.privateRules.filter((r) => r.id !== rule.id),
          rule,
        ]);
        return { rules: nextTeam, privateRules: nextPrivate };
      }
      const nextPrivate = state.privateRules.filter((r) => r.id !== rule.id);
      const nextTeam = sortRules([...state.rules.filter((r) => r.id !== rule.id), rule]);
      return { rules: nextTeam, privateRules: nextPrivate };
    }),

  deleteRule: (ruleId) =>
    set((state) => ({
      rules: state.rules.filter((r) => r.id !== ruleId),
      privateRules: state.privateRules.filter((r) => r.id !== ruleId),
      upNextQueue: state.upNextQueue.filter((item) => item.ruleId !== ruleId),
      activeCueId: state.activeCueId === ruleId ? null : state.activeCueId,
      pinnedCueId: state.pinnedCueId === ruleId ? null : state.pinnedCueId,
    })),

  handleCueMatches: (matches, nowMs = Date.now()) => {
    if (matches.length === 0) return;
    const state = get();
    const eligible = matches.filter((m) => {
      const until = state.snoozedUntilMs[m.rule_id];
      return until === undefined || nowMs >= until;
    });
    if (eligible.length === 0) return;

    const sorted = [...eligible].sort((a, b) => b.score - a.score);
    const shouldQueueOnly = state.pinnedCueId !== null || !state.autoSwitch;

    let nextActiveCueId = state.activeCueId;
    const nextQueue = [...state.upNextQueue];

    const enqueue = (item: CueQueueItem) => {
      const existingIdx = nextQueue.findIndex((q) => q.ruleId === item.ruleId);
      if (existingIdx !== -1) {
        nextQueue.splice(existingIdx, 1);
      }
      nextQueue.unshift(item);
    };

    if (shouldQueueOnly) {
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        const match = sorted[i]!;
        if (match.rule_id === state.activeCueId) continue;
        enqueue(toQueueItem(match));
      }
    } else {
      const top = sorted[0]!;
      nextActiveCueId = top.rule_id;
      const topIdx = nextQueue.findIndex((q) => q.ruleId === top.rule_id);
      if (topIdx !== -1) nextQueue.splice(topIdx, 1);
      for (let i = sorted.length - 1; i >= 1; i -= 1) {
        enqueue(toQueueItem(sorted[i]!));
      }
    }

    set({
      activeCueId: nextActiveCueId,
      upNextQueue: nextQueue.slice(0, MAX_UP_NEXT_ITEMS),
    });
  },

  selectCue: (ruleId) =>
    set((state) => ({
      activeCueId: ruleId,
      upNextQueue: ruleId
        ? state.upNextQueue.filter((item) => item.ruleId !== ruleId)
        : state.upNextQueue,
    })),

  pinCue: (ruleId) =>
    set((state) => ({
      pinnedCueId: ruleId,
      activeCueId: ruleId ?? state.activeCueId,
    })),

  snoozeCue: (ruleId, durationMs = 60_000, nowMs = Date.now()) =>
    set((state) => ({
      snoozedUntilMs: {
        ...state.snoozedUntilMs,
        [ruleId]: nowMs + Math.max(1000, durationMs),
      },
      upNextQueue: state.upNextQueue.filter((item) => item.ruleId !== ruleId),
      activeCueId: state.activeCueId === ruleId ? null : state.activeCueId,
      pinnedCueId: state.pinnedCueId === ruleId ? null : state.pinnedCueId,
    })),

  dismissUpNext: (ruleId) =>
    set((state) => ({
      upNextQueue: state.upNextQueue.filter((item) => item.ruleId !== ruleId),
    })),

  setAutoSwitch: (autoSwitch) => set({ autoSwitch }),

  appendTranscript: (entry) =>
    set((state) => {
      const id =
        entry.id ??
        (typeof globalThis.crypto?.randomUUID === "function"
          ? `tr-${globalThis.crypto.randomUUID().slice(0, 8)}`
          : `tr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
      const next: TranscriptEntry = {
        id,
        text: entry.text,
        speaker: entry.speaker,
        elapsedSec: entry.elapsedSec,
        timestampMs: entry.timestampMs,
        isFinal: entry.isFinal,
      };
      const updated = [...state.liveTranscript, next];
      if (updated.length > MAX_TRANSCRIPT_ENTRIES) {
        updated.splice(0, updated.length - MAX_TRANSCRIPT_ENTRIES);
      }
      return { liveTranscript: updated };
    }),

  setPopoutOpen: (popoutOpen) => set({ popoutOpen }),

  resetMeeting: () =>
    set({
      callActive: false,
      elapsedSec: 0,
      activeCueId: null,
      pinnedCueId: null,
      snoozedUntilMs: {},
      upNextQueue: [],
      liveTranscript: [],
      muted: false,
      popoutOpen: false,
    }),
}));
