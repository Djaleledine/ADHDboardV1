"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CallCueRule, CanvasNode } from "@velocanvas/sync";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  ListPlus,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Play,
  Radio,
  Settings2,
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

function toTransportProvider(provider: StoreCallProviderKind): CallProviderKind {
  return provider === "extension" ? "caption-bridge" : provider;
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

  const [ruleEditorOpen, setRuleEditorOpen] = useState(false);
  const [aiDeckOpen, setAiDeckOpen] = useState(false);
  const [dryRunOpen, setDryRunOpen] = useState(false);

  const clockRef = useRef<CallClock | null>(null);
  const transportRef = useRef<CallTransport | null>(null);
  const sourceRef = useRef<TranscriptSource | null>(null);
  const zoomContainerRef = useRef<HTMLDivElement | null>(null);

  const allRules = useMemo(
    () => [...rules, ...privateRules].filter((r) => r.enabled),
    [rules, privateRules]
  );

  // Sync enabled rules into Rust/WASM cue engine whenever rules change.
  useEffect(() => {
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

  // Clean up media transports and transcript sources on unmount.
  useEffect(() => {
    return () => {
      void sourceRef.current?.stop();
      void transportRef.current?.leave();
      clockRef.current?.destroy();
    };
  }, []);

  const stopTranscriptSource = useCallback(async () => {
    if (sourceRef.current) {
      await sourceRef.current.stop();
      sourceRef.current = null;
    }
    setSourceStatus({ state: "stopped" });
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
        if (spatialWorker && chunk.text.trim()) {
          void spatialWorker
            .matchTranscriptChunk(chunk.text, chunk.tsMs)
            .then((matches) => {
              if (Array.isArray(matches) && matches.length > 0) {
                handleCueMatches(matches);
              }
            })
            .catch(() => undefined);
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

  return (
    <>
      <section
        aria-label="Meeting Co-Pilot Call Dock"
        data-testid="call-dock"
        className="fixed top-14 left-1/2 -translate-x-1/2 z-40 w-[min(920px,calc(100vw-1.5rem))] os-glass rounded-2xl border shadow-xl pointer-events-auto"
      >
        {/* Top Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                callActive ? "bg-emerald-400" : "bg-slate-500"
              }`}
              aria-hidden="true"
            />
            <span
              className="font-mono text-xs font-bold text-white tabular-nums"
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
              className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-sky-400 disabled:opacity-60"
            >
              {(Object.keys(PROVIDER_LABELS) as StoreCallProviderKind[]).map((p) => (
                <option key={p} value={p}>
                  {PROVIDER_LABELS[p]}
                </option>
              ))}
            </select>

            <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 px-1.5">
              <Users className="w-3 h-3 text-slate-400" aria-hidden="true" />
              {participantCount}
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
                      ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                      : "bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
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
                  ? "bg-rose-500/20 border-rose-400/60 text-rose-200"
                  : "bg-slate-900 border-slate-700 text-slate-200 hover:text-white"
              }`}
              title="Open Private Pop-Out Cue HUD (hidden from screen share)"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              Private HUD
            </button>

            <button
              type="button"
              onClick={() => setAiDeckOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-sky-300"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              AI Deck
            </button>

            <button
              type="button"
              onClick={() => setRuleEditorOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200"
            >
              <Settings2 className="w-3 h-3" aria-hidden="true" />
              Rules ({allRules.length})
            </button>

            <button
              type="button"
              onClick={() => setDryRunOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              Dry-Run
            </button>

            <button
              type="button"
              onClick={() => void handleSpawnActionCards()}
              disabled={!onSpawnActionCards}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-[11px] font-semibold text-emerald-300"
              title="Create post-call action checklist and summary cards on the canvas"
            >
              <ListPlus className="w-3 h-3" aria-hidden="true" />
              Spawn Actions
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand call controls" : "Collapse call controls"}
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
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
          <div className="px-3 pb-3 pt-2 border-t border-slate-700/60 space-y-2">
            {callError && (
              <div
                role="alert"
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[11px] text-rose-200"
              >
                {callError}
              </div>
            )}

            {sfuRecommended && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] text-amber-200"
              >
                <span>
                  {participantCount} participants in P2P mesh — switching to LiveKit SFU is recommended for smooth audio.
                </span>
                <button
                  type="button"
                  onClick={() => setCallProvider("livekit")}
                  className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-semibold shrink-0"
                >
                  Switch
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                <Radio className="w-3 h-3 text-sky-400" aria-hidden="true" />
                Transcript Source:
              </span>
              {(
                [
                  { id: "mic", label: "Local Mic" },
                  { id: "extension-caption", label: "Extension Pairing" },
                  { id: "stt-stream", label: "Streaming STT" },
                  { id: "simulator", label: "Dry-Run" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sourceKind === opt.id}
                  onClick={() => setSourceKind(opt.id)}
                  className={`px-2 py-1 rounded-lg border font-medium transition-colors ${
                    sourceKind === opt.id
                      ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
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
                    ? "bg-rose-500/20 border border-rose-400/50 text-rose-200"
                    : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                }`}
              >
                {sourceStatus.state === "listening" || sourceStatus.state === "paired"
                  ? "Stop Listening"
                  : "Start Listening"}
              </button>
            </div>

            {sourceKind === "extension-caption" && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                <span className="text-slate-300">Pairing code:</span>
                <code className="font-mono font-bold text-sky-300 tracking-widest px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                  {pairingNonce || "Click Start"}
                </code>
                {pairingNonce && (
                  <button
                    type="button"
                    onClick={() => void copyPairingNonce()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    {copiedNonce ? "Copied" : "Copy"}
                  </button>
                )}
                <span className="text-slate-400 ml-auto">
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
                  className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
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
                  className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
                />
                <input
                  type="password"
                  autoComplete="off"
                  value={sttKey}
                  onChange={(e) => setSttKey(e.target.value)}
                  placeholder="Optional BYOK API key"
                  aria-label="Optional STT API key"
                  className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
                />
              </div>
            )}

            {sourceStatus.message && (
              <div
                role={sourceStatus.state === "error" ? "alert" : "status"}
                className={`text-[11px] ${
                  sourceStatus.state === "error" ? "text-rose-300" : "text-slate-400"
                }`}
              >
                {sourceStatus.message}
              </div>
            )}

            {/* Mount container for Zoom Meeting SDK Component View */}
            {callProvider === "zoom" && (
              <div
                ref={zoomContainerRef}
                data-testid="zoom-mount-container"
                className="min-h-[180px] rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-xs text-slate-500"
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
