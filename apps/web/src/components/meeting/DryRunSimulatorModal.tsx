"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CallCueRule } from "@velocanvas/sync";
import { Clock, Play, RotateCcw, Send, X, Zap } from "lucide-react";
import { formatCallTime } from "../../meeting/call-clock";
import type { SpatialWorkerClient } from "../../workers/spatial-client";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useMeetingStore } from "../../stores/useMeetingStore";

export interface DryRunSimulatorModalProps {
  open: boolean;
  onClose: () => void;
  spatialWorker?: SpatialWorkerClient | null;
  onFlyToNode?: (nodeId: string) => void;
}

interface SimulatorLogEntry {
  id: string;
  input: string;
  elapsedSec: number;
  matches: Array<{ ruleId: string; label: string; reason: string; matchedPhrase?: string }>;
}

const SAMPLE_PHRASES = [
  "Can you walk us through enterprise pricing and volume discounts?",
  "We need SOC 2 Type II documentation for our security review.",
  "What does your onboarding timeline look like?",
  "Next step: let's follow up by Friday with a mutual action plan.",
];

/**
 * Interactive pre-call simulator allowing presenters to type mock spoken phrases
 * or scrub the call clock (`0..3600s`) and verify Rust `cue_engine` triggers live.
 */
export function DryRunSimulatorModal({
  open,
  onClose,
  spatialWorker,
  onFlyToNode,
}: DryRunSimulatorModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, containerRef, onClose);

  const rules = useMeetingStore((s) => s.rules);
  const privateRules = useMeetingStore((s) => s.privateRules);
  const elapsedSec = useMeetingStore((s) => s.elapsedSec);
  const tickElapsed = useMeetingStore((s) => s.tickElapsed);
  const handleCueMatches = useMeetingStore((s) => s.handleCueMatches);
  const appendTranscript = useMeetingStore((s) => s.appendTranscript);

  const [phrase, setPhrase] = useState("");
  const [speaker, setSpeaker] = useState("Prospect (Sim)");
  const [scrubSec, setScrubSec] = useState(elapsedSec);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<SimulatorLogEntry[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);

  const allRules: CallCueRule[] = useMemo(
    () => [...rules, ...privateRules].filter((r) => r.enabled),
    [rules, privateRules]
  );

  useEffect(() => {
    if (!open || !spatialWorker) return;
    const workerRules = allRules.map((r) => ({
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
    void spatialWorker.loadCueRules(workerRules).catch((err) => {
      setLastError(err instanceof Error ? err.message : "Failed to load rules into WASM cue engine.");
    });
  }, [open, spatialWorker, allRules]);

  const runPhrase = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setRunning(true);
      setLastError(null);
      try {
        const nowMs = Date.now();
        appendTranscript({
          speaker,
          text: cleaned,
          isFinal: true,
          elapsedSec: scrubSec,
          timestampMs: nowMs,
        });

        let matches: SimulatorLogEntry["matches"] = [];
        if (spatialWorker) {
          const raw = await spatialWorker.matchTranscriptChunk(cleaned, nowMs);
          if (Array.isArray(raw) && raw.length > 0) {
            handleCueMatches(raw);
            matches = raw.map((m) => ({
              ruleId: m.rule_id,
              label: m.label,
              reason: m.reason,
              matchedPhrase: m.matched_phrase ?? undefined,
            }));
            const top = raw[0];
            if (top?.target_node_id && onFlyToNode) {
              onFlyToNode(top.target_node_id);
            }
          }
        } else {
          setLastError("Rust/WASM Cue Engine worker is not initialized.");
        }

        setLogs((prev) => [
          {
            id: `sim-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
            input: cleaned,
            elapsedSec: scrubSec,
            matches,
          },
          ...prev.slice(0, 19),
        ]);
        setPhrase("");
      } catch (err) {
        setLastError(err instanceof Error ? err.message : "Cue matching failed.");
      } finally {
        setRunning(false);
      }
    },
    [spatialWorker, speaker, scrubSec, appendTranscript, handleCueMatches, onFlyToNode]
  );

  const handleScrub = async (nextSec: number) => {
    const prev = scrubSec;
    setScrubSec(nextSec);
    tickElapsed(nextSec);
    setLastError(null);

    if (!spatialWorker) return;
    try {
      if (nextSec < prev) {
        await spatialWorker.resetCueEngine();
      }
      const raw = await spatialWorker.tickCueClock(nextSec, Date.now());
      if (Array.isArray(raw) && raw.length > 0) {
        handleCueMatches(raw);
        setLogs((p) => [
          {
            id: `clk-${Date.now()}-${nextSec}`,
            input: `[Clock scrubbed to ${formatCallTime(nextSec)}]`,
            elapsedSec: nextSec,
            matches: raw.map((m) => ({
              ruleId: m.rule_id,
              label: m.label,
              reason: m.reason,
              matchedPhrase: m.matched_phrase ?? undefined,
            })),
          },
          ...p.slice(0, 19),
        ]);
      }
    } catch (err) {
      setLastError(err instanceof Error ? err.message : "Clock tick failed.");
    }
  };

  const handleReset = async () => {
    setScrubSec(0);
    tickElapsed(0);
    setLogs([]);
    setLastError(null);
    if (spatialWorker) {
      await spatialWorker.resetCueEngine().catch(() => undefined);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dry-run-title"
        className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <header className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Play className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 id="dry-run-title" className="text-sm font-bold text-white">
                Dry-Run Cue Simulator
              </h2>
              <p className="text-[11px] text-slate-400">
                Test Rust/WASM cue matching across {allRules.length} active rule
                {allRules.length === 1 ? "" : "s"} before joining the call
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dry-run simulator"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="p-5 space-y-4 overflow-y-auto">
          {lastError && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200"
            >
              {lastError}
            </div>
          )}

          {/* Call Clock Scrubber */}
          <section className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="sim-clock-slider"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"
              >
                <Clock className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                Call Clock Scrub: <span className="font-mono text-sky-300">{formatCallTime(scrubSec)}</span>
              </label>
              <button
                type="button"
                onClick={() => void handleReset()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset Engine
              </button>
            </div>
            <input
              id="sim-clock-slider"
              type="range"
              min={0}
              max={3600}
              step={5}
              value={scrubSec}
              onChange={(e) => void handleScrub(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>00:00</span>
              <span>15:00</span>
              <span>30:00</span>
              <span>60:00</span>
            </div>
          </section>

          {/* Mock Spoken Sentence Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runPhrase(phrase);
            }}
            className="space-y-2"
          >
            <div className="flex items-center gap-2">
              <label htmlFor="sim-speaker" className="sr-only">
                Speaker label
              </label>
              <input
                id="sim-speaker"
                type="text"
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
                className="w-36 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 outline-none focus:border-sky-400"
              />
              <label htmlFor="sim-phrase" className="sr-only">
                Mock spoken phrase
              </label>
              <input
                id="sim-phrase"
                type="text"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                placeholder="Type a sentence a prospect might say…"
                className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={running || !phrase.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                Test
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PHRASES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => void runPhrase(sample)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white truncate max-w-full"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>

          {/* Match Log */}
          <section className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Simulation Log
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-xl">
                Inject a phrase or scrub the clock to observe live cue matches.
              </p>
            ) : (
              <ul className="space-y-2 max-h-[220px] overflow-y-auto">
                {logs.map((entry) => (
                  <li
                    key={entry.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-slate-300">
                      <span className="truncate">{entry.input}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {formatCallTime(entry.elapsedSec)}
                      </span>
                    </div>
                    {entry.matches.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No cue matched.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {entry.matches.map((m) => (
                          <span
                            key={`${entry.id}-${m.ruleId}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-medium"
                          >
                            <Zap className="w-3 h-3 text-amber-400" aria-hidden="true" />
                            {m.label}
                            {m.matchedPhrase ? ` ("${m.matchedPhrase}")` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
