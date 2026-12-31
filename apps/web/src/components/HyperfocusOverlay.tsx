"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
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

  const [soundsOpen, setSoundsOpen] = useState(false);
  const soundsContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!soundsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setSoundsOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!soundsContainerRef.current?.contains(e.target as Node)) {
        setSoundsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [soundsOpen]);

  if (!active) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div
      role="region"
      aria-label="Focus mode controls"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)] flex items-center gap-2 px-3 py-2 rounded-2xl border border-[var(--vc-border-strong)] os-popover backdrop-blur-xl shadow-2xl os-text-primary max-w-[95vw]"
    >
      <span
        aria-live={completedBanner ? "assertive" : "off"}
        className={`font-mono text-[15px] font-bold px-2 ${
          completedBanner ? "text-[var(--vc-warning)]" : "text-[var(--vc-text)]"
        }`}
      >
        {completedBanner ? "00:00" : `${mins}:${secs}`}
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
        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl os-surface-btn os-text-primary text-[13px] font-medium"
      >
        {running ? (
          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{running ? "Pause" : "Start"}</span>
      </button>

      {onCenterTarget && (
        <button
          type="button"
          onClick={onCenterTarget}
          aria-label="Next card"
          title="Next card (Right arrow)"
          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl os-surface-btn os-text-primary text-[13px] font-medium"
        >
          <span>Next card</span>
        </button>
      )}

      <div ref={soundsContainerRef} className="relative">
        <button
          type="button"
          aria-expanded={soundsOpen}
          aria-label="Focus sounds"
          onClick={() => setSoundsOpen((o) => !o)}
          style={
            soundMode !== "off"
              ? {
                  backgroundColor: "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                  borderColor: "var(--vc-accent)",
                  color: "var(--vc-accent)",
                }
              : undefined
          }
          className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border transition-colors ${
            soundMode !== "off" ? "" : "os-surface-btn os-text-muted"
          }`}
          title="Background sounds"
        >
          {soundMode === "off" ? (
            <VolumeX className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
        {soundsOpen && (
          <div
            role="dialog"
            aria-label="Focus soundscape"
            className="absolute bottom-12 right-0 w-56 p-3 rounded-2xl border border-[var(--vc-border-strong)] os-popover shadow-2xl space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {SOUNDSCAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={soundMode === opt.id}
                  onClick={() => handleSelectSound(opt.id)}
                  className={`px-2 py-1.5 min-h-[36px] rounded-lg text-[13px] font-medium border transition-colors ${
                    soundMode === opt.id
                      ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] border-[var(--vc-accent)]"
                      : "os-surface-btn os-text-muted"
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
              style={{ accentColor: "var(--vc-accent)" }}
              className="w-full cursor-pointer"
            />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onExit}
        aria-label="Done with Focus Mode"
        className="inline-flex items-center gap-1.5 px-4 min-h-[36px] rounded-xl bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)] text-[13px] font-semibold"
      >
        Done
      </button>
    </div>
  );
}
