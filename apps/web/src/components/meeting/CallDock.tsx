"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CallCueRule, CanvasNode } from "@velocanvas/sync";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Languages,
  ListPlus,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Play,
  Radio,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { CallClock, formatCallTime } from "../../meeting/call-clock";
import {
  createCallTransport,
  shouldUpgradeToSfu,
  type CallProviderKind,
  type CallTransport,
  type SignalBridge,
} from "../../meeting/call-transport";
import {
  ExtensionCaptionSource,
  StreamingSttSource,
  WebSpeechMicSource,
  type StreamingSttProvider,
  type TranscriptSource,
  type TranscriptSourceKind,
  type TranscriptSourceStatus,
} from "../../meeting/transcript-sources";
import { buildPostCallActionCards } from "../../meeting/action-cards";
import {
  TalkTimeCoach,
  type SpeakerRole,
  type TalkTimeSnapshot,
} from "../../meeting/talk-time-coach";
import {
  BilingualCaptionQueue,
  CAPTION_LOCALE_LABELS,
  SUPPORTED_CAPTION_LOCALES,
  type BilingualCaptionEntry,
  type CaptionLocale,
} from "../../meeting/bilingual-captions";
import {
  HybridCueCoordinator,
  type HybridCueMatch,
} from "../../meeting/semantic-intent-engine";
import type { CueMatchResult } from "../../workers/engine-types";
import type { SpatialWorkerClient } from "../../workers/spatial-client";
import {
  useMeetingStore,
  type CallProviderKind as StoreCallProviderKind,
} from "../../stores/useMeetingStore";
import { useModeStore } from "../../stores/useModeStore";
import { CueRuleEditorModal } from "./CueRuleEditorModal";
import { AiCueDeckModal } from "./AiCueDeckModal";
import { DryRunSimulatorModal } from "./DryRunSimulatorModal";

export interface CallDockProps {
  boardId: string;
  nodes: CanvasNode[];
  onFlyToNode?: (nodeId: string) => void;
  onSpawnActionCards?: (cards: CanvasNode[], rules?: CallCueRule[]) => void | Promise<void>;
  onSaveTeamRule?: (rule: CallCueRule) => void | Promise<void>;
  onDeleteTeamRule?: (ruleId: string) => void | Promise<void>;
  onSavePrivateRule?: (rule: CallCueRule) => void | Promise<void>;
  onDeletePrivateRule?: (ruleId: string) => void | Promise<void>;
  spatialWorker?: SpatialWorkerClient | null;
  wsProvider?: SignalBridge | null;
  localUserId?: string;
  localUserName?: string;
}

const PROVIDER_LABELS: Record<StoreCallProviderKind, string> = {
  p2p: "Built-in Huddle",
  zoom: "Zoom",
  livekit: "LiveKit SFU",
  extension: "Meet / Teams Bridge",
};

const INITIAL_TALK_SNAPSHOT: TalkTimeSnapshot = {
  presenterMs: 0,
  prospectMs: 0,
  otherMs: 0,
  totalMs: 0,
  presenterRatio: 0,
  prospectRatio: 0,
  presenterTurns: 0,
  prospectTurns: 0,
  longestPresenterStreakMs: 0,
  agendaDriftSec: 0,
  nudge: {
    kind: "balanced",
    message: "Great pacing — conversation is balanced.",
  },
};

function toTransportProvider(provider: StoreCallProviderKind): CallProviderKind {
  return provider === "extension" ? "caption-bridge" : provider;
}

function classifySpeakerRole(speaker: string | undefined, localUserName: string): SpeakerRole {
  const normalized = (speaker ?? "").trim().toLowerCase();
  const localNorm = localUserName.trim().toLowerCase();
  if (!normalized || normalized === "you" || normalized === "presenter" || (localNorm && normalized === localNorm)) {
    return "presenter";
  }
  return "prospect";
}

function toCueMatchResult(match: HybridCueMatch): CueMatchResult {
  return {
    rule_id: match.ruleId,
    target_node_id: match.targetNodeId,
    label: match.label,
    reason: match.reason,
    score: match.confidence,
    matched_phrase: match.matchedPhrase ?? null,
    triggered_at_ms: match.triggeredAt,
  };
}

/**
 * Collapsible Meeting Co-Pilot Call Dock managing call timer, transport switching
 * (P2P / Zoom / LiveKit / Caption Bridge), transcript sources (Mic / Extension Nonce /
 * Streaming STT / Dry-Run), Private Pop-Out HUD, AI Deck Builder, Rule Editor, and
 * Post-Call Action Card spawning.
 */
export function CallDock({
  boardId,
  nodes,
  onFlyToNode,
  onSpawnActionCards,
  onSaveTeamRule,
  onDeleteTeamRule,
  onSavePrivateRule,
  onDeletePrivateRule,
  spatialWorker,
  wsProvider,
  localUserId = "local-user",
  localUserName = "Presenter",
}: CallDockProps) {
  const mode = useModeStore((s) => s.mode);

  const callActive = useMeetingStore((s) => s.callActive);
  const callProvider = useMeetingStore((s) => s.callProvider);
  const elapsedSec = useMeetingStore((s) => s.elapsedSec);
  const muted = useMeetingStore((s) => s.muted);
  const popoutOpen = useMeetingStore((s) => s.popoutOpen);
  const rules = useMeetingStore((s) => s.rules);
  const privateRules = useMeetingStore((s) => s.privateRules);
  const liveTranscript = useMeetingStore((s) => s.liveTranscript);
  const startCall = useMeetingStore((s) => s.startCall);
  const endCall = useMeetingStore((s) => s.endCall);
  const tickElapsed = useMeetingStore((s) => s.tickElapsed);
  const setCallProvider = useMeetingStore((s) => s.setCallProvider);
  const setMuted = useMeetingStore((s) => s.setMuted);
  const setPopoutOpen = useMeetingStore((s) => s.setPopoutOpen);
  const handleCueMatches = useMeetingStore((s) => s.handleCueMatches);
  const appendTranscript = useMeetingStore((s) => s.appendTranscript);

  const [collapsed, setCollapsed] = useState(false);
  const [sourceKind, setSourceKind] = useState<TranscriptSourceKind>("mic");
  const [sttUrl, setSttUrl] = useState("");
  const [sttProvider, setSttProvider] = useState<StreamingSttProvider>("deepgram");
  const [sttKey, setSttKey] = useState("");
  const [sourceStatus, setSourceStatus] = useState<TranscriptSourceStatus>({ state: "idle" });
  const [pairingNonce, setPairingNonce] = useState<string>("");
  const [participantCount, setParticipantCount] = useState(1);
  const [callError, setCallError] = useState<string | null>(null);
  const [copiedNonce, setCopiedNonce] = useState(false);
  const [talkSnapshot, setTalkSnapshot] = useState<TalkTimeSnapshot>(INITIAL_TALK_SNAPSHOT);
  const [captionLocale, setCaptionLocale] = useState<CaptionLocale>("en");
  const [latestCaption, setLatestCaption] = useState<BilingualCaptionEntry | null>(null);
  const [aiConsentGranted, setAiConsentGranted] = useState(false);

  const [ruleEditorOpen, setRuleEditorOpen] = useState(false);
  const [aiDeckOpen, setAiDeckOpen] = useState(false);
  const [dryRunOpen, setDryRunOpen] = useState(false);

  const clockRef = useRef<CallClock | null>(null);
  const transportRef = useRef<CallTransport | null>(null);
  const sourceRef = useRef<TranscriptSource | null>(null);
  const zoomContainerRef = useRef<HTMLDivElement | null>(null);
  const talkCoachRef = useRef<TalkTimeCoach | null>(null);
  const captionQueueRef = useRef<BilingualCaptionQueue | null>(null);
  const hybridCueRef = useRef<HybridCueCoordinator | null>(null);
  const lastChunkTsRef = useRef<number | null>(null);

  const allRules = useMemo(
    () => [...rules, ...privateRules].filter((r) => r.enabled),
    [rules, privateRules]
  );

  // Lazily create local Co-Pilot helper engines after mount (SSR- and StrictMode-safe).
  useEffect(() => {
    talkCoachRef.current = new TalkTimeCoach();
    captionQueueRef.current = new BilingualCaptionQueue({
      targetLocale: "en",
      aiConsentGranted: false,
    });
    hybridCueRef.current = new HybridCueCoordinator({
      aiConsentGranted: false,
    });
    return () => {
      hybridCueRef.current?.cancelInFlight();
      talkCoachRef.current = null;
      captionQueueRef.current = null;
      hybridCueRef.current = null;
    };
  }, []);

  // Sync enabled rules into Rust/WASM cue engine and HybridCueCoordinator whenever rules change.
  useEffect(() => {
    hybridCueRef.current?.setRules(allRules);
    if (mode !== "meeting" || !spatialWorker) return;
    const payload = allRules.map((r) => ({
      id: r.id,
      target_node_id: r.targetNodeId,
      label: r.label,
      trigger_type: r.triggerType,
      phrases: r.phrases,
      synonyms: r.synonyms,
      trigger_at_sec: r.triggerAtSec,
      priority: r.priority,
      cooldown_ms: r.cooldownMs,
      enabled: r.enabled,
    }));
    void spatialWorker.loadCueRules(payload).catch(() => undefined);
  }, [mode, spatialWorker, allRules]);

  // Keep optional AI consent and caption locale strictly synchronized after mount.
  useEffect(() => {
    captionQueueRef.current?.setAiConsent(aiConsentGranted);
    captionQueueRef.current?.setTargetLocale(captionLocale);
    hybridCueRef.current?.setAiConsent(aiConsentGranted);
  }, [aiConsentGranted, captionLocale]);

  // Manage deterministic 1 Hz CallClock tied to `callActive`.
  useEffect(() => {
    if (!callActive) {
      clockRef.current?.pause();
      return;
    }
    if (!clockRef.current) {
      clockRef.current = new CallClock();
    }
    const clock = clockRef.current;
    const unsub = clock.subscribe((sec) => {
      tickElapsed(sec);
      if (spatialWorker && sec > 0) {
        void spatialWorker
          .tickCueClock(sec, Date.now())
          .then((matches) => {
            if (Array.isArray(matches) && matches.length > 0) {
              handleCueMatches(matches);
            }
          })
          .catch(() => undefined);
      }
    });
    clock.start();
    return () => {
      unsub();
      clock.pause();
    };
  }, [callActive, tickElapsed, spatialWorker, handleCueMatches]);

  // Clean up media transports, transcript sources, and in-flight semantic requests on unmount.
  useEffect(() => {
    return () => {
      void sourceRef.current?.stop();
      void transportRef.current?.leave();
      clockRef.current?.destroy();
      hybridCueRef.current?.cancelInFlight();
    };
  }, []);

  const stopTranscriptSource = useCallback(async () => {
    if (sourceRef.current) {
      await sourceRef.current.stop();
      sourceRef.current = null;
    }
    setSourceStatus({ state: "stopped" });
  }, []);

  const handleSelectCaptionLocale = useCallback((next: CaptionLocale) => {
    setCaptionLocale(next);
    captionQueueRef.current?.setTargetLocale(next);
  }, []);

  const startTranscriptSource = useCallback(
    async (kind: TranscriptSourceKind) => {
      await stopTranscriptSource();
      if (kind === "simulator") {
        setDryRunOpen(true);
        return;
      }

      let source: TranscriptSource;
      if (kind === "mic") {
        source = new WebSpeechMicSource({ speakerName: localUserName });
      } else if (kind === "extension-caption") {
        const ext = new ExtensionCaptionSource({
          pairingNonce: pairingNonce || undefined,
        });
        setPairingNonce(ext.getPairingNonce());
        source = ext;
      } else {
        source = new StreamingSttSource({
          endpointUrl: sttUrl,
          provider: sttProvider,
          apiKey: sttKey || undefined,
        });
      }

      source.onStatus((status) => {
        setSourceStatus(status);
        if (status.pairingNonce) {
          setPairingNonce(status.pairingNonce);
        }
      });

      source.onChunk((chunk) => {
        const currentElapsed = clockRef.current?.getElapsedSec() ?? 0;
        appendTranscript({
          speaker: chunk.speaker,
          text: chunk.text,
          isFinal: chunk.isFinal,
          elapsedSec: chunk.elapsedSec ?? currentElapsed,
          timestampMs: chunk.tsMs,
        });

        const trimmed = chunk.text.trim();
        if (trimmed) {
          // 1. Local Talk-Time Coach (100% browser memory, zero bot)
          if (chunk.isFinal && talkCoachRef.current) {
            const words = trimmed.split(/\s+/).filter(Boolean).length;
            const prevTs = lastChunkTsRef.current;
            const rawDelta = prevTs !== null ? chunk.tsMs - prevTs : words * 380;
            const durationMs = Math.min(15_000, Math.max(1_200, rawDelta > 0 ? rawDelta : words * 380));
            lastChunkTsRef.current = chunk.tsMs;
            talkCoachRef.current.recordSegment({
              speaker: classifySpeakerRole(chunk.speaker, localUserName),
              durationMs,
              wordCount: words,
              timestampMs: chunk.tsMs,
            });
            setTalkSnapshot(talkCoachRef.current.getSnapshot());
          }

          // 2. Bilingual Caption Queue (keeps source intact; translates only with AI consent)
          if (captionQueueRef.current) {
            void captionQueueRef.current
              .push({
                id: chunk.id,
                speaker: chunk.speaker,
                sourceText: trimmed,
                sourceLocale: "en",
                isFinal: chunk.isFinal,
                timestampMs: chunk.tsMs,
              })
              .then((entry) => {
                if (entry) setLatestCaption(entry);
              })
              .catch(() => undefined);
          }

          // 3. Instant Rust/WASM exact & synonym matcher
          if (spatialWorker) {
            void spatialWorker
              .matchTranscriptChunk(trimmed, chunk.tsMs)
              .then((matches) => {
                if (Array.isArray(matches) && matches.length > 0) {
                  handleCueMatches(matches);
                }
              })
              .catch(() => undefined);
          }

          // 4. Optional semantic intent coordinator (strictly gated by aiConsentGranted)
          if (hybridCueRef.current) {
            const chunkInput = {
              text: trimmed,
              speaker: chunk.speaker,
              timestampMs: chunk.tsMs,
            };
            if (aiConsentGranted) {
              void hybridCueRef.current
                .processChunk(chunkInput, chunk.tsMs)
                .then((hits) => {
                  const relevant = spatialWorker
                    ? hits.filter((h) => h.source === "semantic-ai")
                    : hits;
                  if (relevant.length > 0) {
                    handleCueMatches(relevant.map(toCueMatchResult));
                  }
                })
                .catch(() => undefined);
            } else {
              // Keep rolling window synced without issuing any network/AI call.
              const instant = hybridCueRef.current.evaluateInstant(chunkInput, chunk.tsMs);
              if (!spatialWorker && instant.length > 0) {
                handleCueMatches(instant.map(toCueMatchResult));
              }
            }
          }
        }
      });

      sourceRef.current = source;
      await source.start();
    },
    [
      stopTranscriptSource,
      localUserName,
      pairingNonce,
      sttUrl,
      sttProvider,
      sttKey,
      appendTranscript,
      spatialWorker,
      handleCueMatches,
      aiConsentGranted,
    ]
  );

  const handleJoinCall = async () => {
    setCallError(null);
    try {
      const transport = await createCallTransport(toTransportProvider(callProvider), {
        localUserId,
        localUserName,
        signalBridge: wsProvider ?? undefined,
        container: zoomContainerRef.current,
      });
      transport.onStateChange((snap) => {
        setParticipantCount(Math.max(1, snap.participants.length));
        setMuted(snap.muted);
        if (snap.state === "error" && snap.error) {
          setCallError(snap.error);
        }
      });
      transportRef.current = transport;
      await transport.join(boardId, undefined, {
        container: zoomContainerRef.current,
        displayName: localUserName,
      });
      startCall(callProvider);
    } catch (err) {
      setCallError(err instanceof Error ? err.message : "Could not start call transport.");
    }
  };

  const handleLeaveCall = async () => {
    await stopTranscriptSource();
    if (transportRef.current) {
      await transportRef.current.leave();
      transportRef.current = null;
    }
    clockRef.current?.reset();
    talkCoachRef.current?.reset();
    captionQueueRef.current?.clear();
    hybridCueRef.current?.reset();
    lastChunkTsRef.current = null;
    setTalkSnapshot(INITIAL_TALK_SNAPSHOT);
    setLatestCaption(null);
    endCall();
    setParticipantCount(1);
  };

  const handleToggleMute = async () => {
    if (transportRef.current) {
      const nextMuted = await transportRef.current.toggleMute();
      setMuted(nextMuted);
    } else {
      setMuted(!muted);
    }
  };

  const handleSpawnActionCards = async () => {
    if (!onSpawnActionCards) return;
    const baseZ = nodes.reduce((max, n) => Math.max(max, n.zIndex), 1);
    const cards = buildPostCallActionCards(
      liveTranscript.map((line, i) => ({
        id: line.id || `t-${line.timestampMs}-${i}`,
        speaker: line.speaker ?? "Speaker",
        text: line.text,
        isFinal: line.isFinal,
        tsMs: line.timestampMs,
        elapsedSec: line.elapsedSec,
        source: sourceKind,
      })),
      allRules,
      160,
      160,
      baseZ
    );
    await onSpawnActionCards(cards);
  };

  const copyPairingNonce = async () => {
    if (!pairingNonce) return;
    try {
      await navigator.clipboard.writeText(pairingNonce);
      setCopiedNonce(true);
      setTimeout(() => setCopiedNonce(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  if (mode !== "meeting") return null;

  const sfuRecommended = callProvider === "p2p" && shouldUpgradeToSfu(participantCount);
  const presenterPct = Math.round(talkSnapshot.presenterRatio * 100);
  const prospectPct = Math.round(talkSnapshot.prospectRatio * 100);
  const talkRatioLabel =
    talkSnapshot.totalMs > 0 ? `${presenterPct}% / ${prospectPct}%` : "Local";
  const showTalkNudge =
    talkSnapshot.totalMs > 0 && talkSnapshot.nudge.kind !== "balanced";

  return (
    <>
      <section
        aria-label="Meeting Co-Pilot Call Dock"
        data-testid="call-dock"
        data-wheel-trap="true"
        onPointerDown={(e) => e.stopPropagation()}
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border-strong)" }}
        className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] right-3 z-[var(--vc-z-hud-dock)] w-[min(420px,calc(100vw-1.5rem))] rounded-2xl border shadow-2xl pointer-events-auto"
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] rounded-t-2xl">
          <span className="text-[13px] font-medium text-[var(--vc-text-muted)]">
            Only you can see this
          </span>
        </div>
        {/* Top Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                callActive ? "bg-emerald-400" : "bg-[var(--vc-text-muted)]"
              }`}
              aria-hidden="true"
            />
            <span
              className="font-mono text-xs font-bold os-text-primary tabular-nums"
              aria-label={`Call elapsed time ${formatCallTime(elapsedSec)}`}
            >
              {formatCallTime(elapsedSec)}
            </span>

            <label htmlFor="call-provider-select" className="sr-only">
              Call transport provider
            </label>
            <select
              id="call-provider-select"
              value={callProvider}
              disabled={callActive}
              onChange={(e) => setCallProvider(e.target.value as StoreCallProviderKind)}
              className="rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] px-2 py-1 text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
            >
              {(Object.keys(PROVIDER_LABELS) as StoreCallProviderKind[]).map((p) => (
                <option key={p} value={p}>
                  {PROVIDER_LABELS[p]}
                </option>
              ))}
            </select>

            <span className="inline-flex items-center gap-1 text-[11px] os-text-muted px-1.5">
              <Users className="w-3 h-3 os-text-muted" aria-hidden="true" />
              {participantCount}
            </span>

            <span
              data-testid="talk-time-ratio-pill"
              title="100% local Presenter / Prospect talk-time ratio (zero meeting bot)"
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-mono font-semibold ${
                showTalkNudge
                  ? "bg-amber-500/15 border-amber-400/50 text-[var(--vc-warning)]"
                  : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
              }`}
            >
              <span>Talk:</span>
              <span>{talkRatioLabel}</span>
            </span>

            {!callActive ? (
              <button
                type="button"
                onClick={() => void handleJoinCall()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold"
              >
                <Phone className="w-3 h-3" aria-hidden="true" />
                Start Call
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleToggleMute()}
                  aria-pressed={muted}
                  aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                  className={`p-1.5 rounded-lg border text-[11px] ${
                    muted
                      ? "bg-rose-500/20 border-rose-400/50 text-[var(--vc-danger)]"
                      : "os-surface-btn"
                  }`}
                >
                  {muted ? (
                    <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLeaveCall()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold"
                >
                  <PhoneOff className="w-3 h-3" aria-hidden="true" />
                  Leave
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPopoutOpen(!popoutOpen)}
              aria-pressed={popoutOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                popoutOpen
                  ? "bg-rose-500/20 border-rose-400/60 text-rose-400"
                  : "os-surface-btn"
              }`}
              title="Open private cues window (hidden from screen share)"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              Private cues
            </button>

            <button
              type="button"
              onClick={() => setAiDeckOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg os-surface-btn border text-[11px] font-semibold text-[var(--vc-accent)]"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              AI Deck
            </button>

            <button
              type="button"
              onClick={() => setRuleEditorOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg os-surface-btn border text-[11px] font-semibold os-text-primary"
            >
              <Settings2 className="w-3 h-3" aria-hidden="true" />
              Rules ({allRules.length})
            </button>

            <button
              type="button"
              onClick={() => setDryRunOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg os-surface-btn border text-[11px] font-semibold os-text-primary"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              Test cue
            </button>

            <button
              type="button"
              onClick={() => void handleSpawnActionCards()}
              disabled={!onSpawnActionCards}
              className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] rounded-lg os-surface-btn disabled:opacity-40 border text-[13px] font-medium text-[var(--vc-success)]"
              title="Create post-call action checklist and summary cards on the board"
            >
              <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Make tasks from this call
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand call controls" : "Collapse call controls"}
              className="p-1.5 rounded-lg os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
            >
              {collapsed ? (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Transcript Source & Provider Panel */}
        {!collapsed && (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--vc-border)] space-y-2 max-h-[45vh] overflow-y-auto overscroll-contain">
            {callError && (
              <div
                role="alert"
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[13px] text-[var(--vc-danger)]"
              >
                {callError}
              </div>
            )}

            {sfuRecommended && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[13px] text-[var(--vc-warning)]"
              >
                <span>
                  {participantCount} participants in P2P mesh — switching to LiveKit SFU is recommended for smooth audio.
                </span>
                <button
                  type="button"
                  onClick={() => setCallProvider("livekit")}
                  className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold shrink-0"
                >
                  Switch
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="inline-flex items-center gap-1 text-[var(--vc-text-muted)] font-medium">
                <Radio className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
                Audio:
              </span>
              {(
                [
                  { id: "mic", label: "Mic" },
                  { id: "extension-caption", label: "Captions" },
                  { id: "stt-stream", label: "Live text" },
                  { id: "simulator", label: "Test call" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sourceKind === opt.id}
                  onClick={() => setSourceKind(opt.id)}
                  style={
                    sourceKind === opt.id
                      ? {
                          backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                          borderColor: "color-mix(in srgb, var(--vc-accent) 55%, transparent)",
                        }
                      : undefined
                  }
                  className={`px-2 py-1 rounded-lg border font-medium transition-colors ${
                    sourceKind === opt.id
                      ? "text-[var(--vc-accent)]"
                      : "os-surface-btn os-text-muted"
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() =>
                  sourceStatus.state === "listening" || sourceStatus.state === "paired"
                    ? void stopTranscriptSource()
                    : void startTranscriptSource(sourceKind)
                }
                className={`ml-auto px-2.5 py-1 rounded-lg font-semibold ${
                  sourceStatus.state === "listening" || sourceStatus.state === "paired"
                    ? "bg-rose-500/20 border border-rose-400/50 text-[var(--vc-danger)]"
                    : "bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)]"
                }`}
              >
                {sourceStatus.state === "listening" || sourceStatus.state === "paired"
                  ? "Stop Listening"
                  : "Start Listening"}
              </button>
            </div>

            {sourceKind === "extension-caption" && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] rounded-xl px-3 py-2">
                <span className="os-text-muted">Pairing code:</span>
                <code className="font-mono font-bold text-[var(--vc-accent)] tracking-widest px-2 py-0.5 rounded bg-[var(--vc-surface)] border border-[var(--vc-border)]">
                  {pairingNonce || "Click Start"}
                </code>
                {pairingNonce && (
                  <button
                    type="button"
                    onClick={() => void copyPairingNonce()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded os-surface-btn border"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    {copiedNonce ? "Copied" : "Copy"}
                  </button>
                )}
                <span className="os-text-muted ml-auto">
                  Paste in VeloCanvas Chrome Caption Bridge popup
                </span>
              </div>
            )}

            {sourceKind === "stt-stream" && (
              <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_1fr] gap-2">
                <select
                  aria-label="Streaming STT provider"
                  value={sttProvider}
                  onChange={(e) => setSttProvider(e.target.value as StreamingSttProvider)}
                  className="rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] px-2 py-1.5 text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)]"
                >
                  <option value="deepgram">Deepgram</option>
                  <option value="openai-realtime">OpenAI Realtime</option>
                  <option value="whisper-server">Self-Hosted Whisper</option>
                </select>
                <input
                  type="url"
                  value={sttUrl}
                  onChange={(e) => setSttUrl(e.target.value)}
                  placeholder="wss://api.deepgram.com/v1/listen or http://localhost:8080/transcribe"
                  aria-label="Streaming STT endpoint URL"
                  className="rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] px-2.5 py-1.5 text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)]"
                />
                <input
                  type="password"
                  autoComplete="off"
                  value={sttKey}
                  onChange={(e) => setSttKey(e.target.value)}
                  placeholder="Optional BYOK API key"
                  aria-label="Optional STT API key"
                  className="rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] px-2.5 py-1.5 text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)]"
                />
              </div>
            )}

            {sourceStatus.message && (
              <div
                role={sourceStatus.state === "error" ? "alert" : "status"}
                className={`text-[11px] ${
                  sourceStatus.state === "error" ? "text-[var(--vc-danger)]" : "os-text-muted"
                }`}
              >
                {sourceStatus.message}
              </div>
            )}

            {showTalkNudge && (
              <div
                role="status"
                data-testid="talk-time-nudge-banner"
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-[11px] text-[var(--vc-warning)]"
              >
                <span>{talkSnapshot.nudge.message}</span>
                <span className="shrink-0 text-[10px] font-mono opacity-80">
                  Local Coach
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--vc-border)] text-[11px]">
              <div
                role="group"
                aria-label="Caption language switcher"
                className="flex flex-wrap items-center gap-1"
              >
                <span className="inline-flex items-center gap-1 os-text-muted font-semibold mr-0.5">
                  <Languages className="w-3 h-3 text-[var(--vc-accent)]" aria-hidden="true" />
                  Captions:
                </span>
                {SUPPORTED_CAPTION_LOCALES.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    aria-pressed={captionLocale === loc}
                    title={CAPTION_LOCALE_LABELS[loc]}
                    onClick={() => handleSelectCaptionLocale(loc)}
                    style={
                      captionLocale === loc
                        ? {
                            backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                            borderColor: "color-mix(in srgb, var(--vc-accent) 55%, transparent)",
                          }
                        : undefined
                    }
                    className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase transition-colors ${
                      captionLocale === loc
                        ? "text-[var(--vc-accent)]"
                        : "os-surface-btn os-text-muted"
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>

              <label
                className="inline-flex items-center gap-1.5 text-[10px] os-text-muted cursor-pointer"
                title="Opt-in GDPR / EU AI Act Art. 50 consent for throttled semantic intent cue matching alongside the instant Rust matcher"
              >
                <input
                  type="checkbox"
                  checked={aiConsentGranted}
                  onChange={(e) => setAiConsentGranted(e.target.checked)}
                  className="rounded border-[var(--vc-border-strong)] accent-sky-500"
                />
                <ShieldCheck
                  className={`w-3 h-3 ${aiConsentGranted ? "text-emerald-400" : "os-text-muted"}`}
                  aria-hidden="true"
                />
                <span>EU AI Semantic Cues (opt-in)</span>
              </label>
            </div>

            {latestCaption && (
              <div
                data-testid="live-bilingual-caption-bar"
                className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-[11px]"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--vc-accent)]">{latestCaption.speaker}:</span>{" "}
                  <span className="os-text-primary">
                    {latestCaption.translatedText ?? latestCaption.sourceText}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[9px] uppercase os-text-muted">
                  {latestCaption.targetLocale}
                  {latestCaption.aiGenerated ? " · AI" : ""}
                </span>
              </div>
            )}

            {/* Mount container for Zoom Meeting SDK Component View */}
            {callProvider === "zoom" && (
              <div
                ref={zoomContainerRef}
                data-testid="zoom-mount-container"
                className="min-h-[180px] rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] flex items-center justify-center text-xs os-text-muted"
              >
                {!callActive && "Zoom Component View mounts here when you start the call."}
              </div>
            )}
          </div>
        )}
      </section>

      <CueRuleEditorModal
        open={ruleEditorOpen}
        onClose={() => setRuleEditorOpen(false)}
        nodes={nodes}
        onSaveTeamRule={onSaveTeamRule}
        onDeleteTeamRule={onDeleteTeamRule}
        onSavePrivateRule={onSavePrivateRule}
        onDeletePrivateRule={onDeletePrivateRule}
      />

      <AiCueDeckModal
        open={aiDeckOpen}
        onClose={() => setAiDeckOpen(false)}
        existingNodes={nodes}
        onInsertDeck={onSpawnActionCards}
        onSaveTeamRule={onSaveTeamRule}
      />

      <DryRunSimulatorModal
        open={dryRunOpen}
        onClose={() => setDryRunOpen(false)}
        spatialWorker={spatialWorker}
        onFlyToNode={onFlyToNode}
      />
    </>
  );
}
