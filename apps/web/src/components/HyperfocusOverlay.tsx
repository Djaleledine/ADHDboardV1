"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Brain,
  Crosshair,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { playOsSound } from "../canvas/sfx";
import {
  FocusSoundscapeEngine,
  type SoundscapeMode,
} from "../lib/audio/focus-soundscapes";

export interface HyperfocusOverlayProps {
  active: boolean;
  focusTitle: string | null;
  locked?: boolean;
  xpHudEnabled?: boolean;
  onToggleLockTarget?: () => void;
  onCenterTarget?: () => void;
  onToggleXpHud?: (enabled: boolean) => void;
  onSessionComplete?: () => void;
  onExit: () => void;
}

const DEFAULT_DURATION_SEC = 25 * 60;

const SOUNDSCAPE_OPTIONS: ReadonlyArray<{ id: SoundscapeMode; label: string }> = [
  { id: "off", label: "Off" },
  { id: "brown", label: "Brown" },
  { id: "pink", label: "Pink" },
  { id: "rain", label: "Rain" },
];

export function HyperfocusOverlay({
  active,
  focusTitle,
  locked = false,
  xpHudEnabled = false,
  onToggleLockTarget,
  onCenterTarget,
  onToggleXpHud,
  onSessionComplete,
  onExit,
}: HyperfocusOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_DURATION_SEC);
  const [running, setRunning] = useState(true);
  const [completedBanner, setCompletedBanner] = useState(false);
  const [soundMode, setSoundMode] = useState<SoundscapeMode>("off");
  const [soundVolume, setSoundVolume] = useState(0.4);
  const alertedRef = useRef(false);
  const soundEngineRef = useRef<FocusSoundscapeEngine | null>(null);

  useEffect(() => {
    soundEngineRef.current = new FocusSoundscapeEngine();
    return () => {
      soundEngineRef.current?.dispose();
      soundEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active) {
      soundEngineRef.current?.stop();
      setSoundMode("off");
      setCompletedBanner(false);
      alertedRef.current = false;
      return;
    }
    if (!running) return;

    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setCompletedBanner(true);
          if (!alertedRef.current) {
            alertedRef.current = true;
            playOsSound("levelup", true);
            if (
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              try {
                new Notification("VeloCanvas Focus Complete", {
                  body: focusTitle
                    ? `Completed 25m session on "${focusTitle}".`
                    : "Your focus sprint is complete. Take a short break!",
                });
              } catch {
                // Ignore notification errors in restricted contexts
              }
            }
            onSessionComplete?.();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, running, focusTitle, onSessionComplete]);

  const handleSelectSound = useCallback((next: SoundscapeMode) => {
    setSoundMode(next);
    soundEngineRef.current?.setMode(next);
  }, []);

  const handleVolumeChange = useCallback((next: number) => {
    setSoundVolume(next);
    soundEngineRef.current?.setVolume(next);
  }, []);

  if (!active) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const handleReset = () => {
    setSecondsLeft(DEFAULT_DURATION_SEC);
    setRunning(false);
    setCompletedBanner(false);
    alertedRef.current = false;
  };

  return (
    <div
      role="region"
      aria-label="Focus mode controls"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-violet-500/40 bg-slate-950/95 backdrop-blur-xl shadow-2xl text-slate-100 max-w-[95vw] flex-wrap justify-center"
    >
      <div className="flex items-center gap-2">
        <Brain className="w-4 h-4 text-violet-400" aria-hidden="true" />
        <span className="text-xs font-bold text-violet-300">FOCUS</span>
      </div>

      <span
        className="text-xs text-slate-300 max-w-[180px] truncate border-l border-slate-800 pl-2.5"
        title={focusTitle ?? "Single-task mode"}
      >
        {focusTitle ?? "Select a card to lock focus"}
      </span>

      {onCenterTarget && (
        <button
          type="button"
          onClick={onCenterTarget}
          aria-label="Center camera on focused card"
          title="Center on focused card"
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      {onToggleLockTarget && (
        <button
          type="button"
          onClick={onToggleLockTarget}
          aria-pressed={locked}
          aria-label={locked ? "Unlock focus target card" : "Lock focus target card"}
          title={locked ? "Unlock to switch focus card" : "Lock on selected card"}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
            locked
              ? "bg-violet-500/25 text-violet-200 border border-violet-400/40"
              : "bg-slate-800 hover:bg-slate-700 text-slate-300"
          }`}
        >
          {locked ? (
            <Lock className="w-3 h-3" aria-hidden="true" />
          ) : (
            <Unlock className="w-3 h-3" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{locked ? "Locked" : "Lock"}</span>
        </button>
      )}

      <div className="flex items-center gap-1.5 border-l border-slate-800 pl-2.5">
        <span
          aria-live={completedBanner ? "assertive" : "off"}
          className={`font-mono text-sm font-bold ${
            completedBanner ? "text-amber-300" : "text-emerald-400"
          }`}
        >
          {completedBanner ? "00:00 Done!" : `${mins}:${secs}`}
        </span>
        <button
          type="button"
          aria-label={running ? "Pause focus timer" : "Resume focus timer"}
          onClick={() => {
            if (secondsLeft === 0) {
              setSecondsLeft(DEFAULT_DURATION_SEC);
              setCompletedBanner(false);
              alertedRef.current = false;
            }
            setRunning((r) => !r);
          }}
          title={running ? "Pause sprint" : "Resume sprint"}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          {running ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label="Reset 25 minute timer"
          onClick={handleReset}
          title="Reset 25m timer"
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Zero-asset procedural Focus Soundscape controls */}
      <div
        role="group"
        aria-label="Focus soundscape"
        className="flex items-center gap-1 border-l border-slate-800 pl-2.5"
      >
        {soundMode === "off" ? (
          <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
        )}
        <div className="flex items-center gap-0.5 rounded-lg bg-slate-900 border border-slate-800 p-0.5">
          {SOUNDSCAPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={soundMode === opt.id}
              onClick={() => handleSelectSound(opt.id)}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                soundMode === opt.id
                  ? "bg-sky-500/25 text-sky-200 border border-sky-400/40"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={soundVolume}
          onChange={(e) => handleVolumeChange(Number(e.target.value))}
          aria-label="Soundscape volume"
          title={`Soundscape volume: ${Math.round(soundVolume * 100)}%`}
          className="w-16 accent-sky-400 cursor-pointer"
        />
      </div>

      {onToggleXpHud && (
        <button
          type="button"
          aria-pressed={xpHudEnabled}
          aria-label="Toggle optional WASM XP HUD"
          title="Opt-in WASM Focus XP HUD"
          onClick={() => onToggleXpHud(!xpHudEnabled)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
            xpHudEnabled
              ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
              : "bg-slate-800/80 border-slate-700 text-slate-400 hover:text-white"
          }`}
        >
          <Trophy className="w-3 h-3" aria-hidden="true" />
          <span className="hidden sm:inline">XP HUD</span>
        </button>
      )}

      <button
        type="button"
        onClick={onExit}
        aria-label="Exit Focus Mode"
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 text-xs font-semibold"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
        Exit
      </button>
    </div>
  );
}
