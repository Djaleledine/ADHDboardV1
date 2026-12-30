"use client";

import React, { useEffect, useRef, useState } from "react";
import type { FocusPreviewMode, SuiteSubMode } from "./engine/formations";
import { detectInitialQualityTier, type QualityTier } from "./engine/qualityTier";
import type { TesseractEngine } from "./engine/TesseractEngine";

export interface TesseractCanvasHostProps {
  /** Direct DOM scroll reader called inside rAF (0 React re-renders during scroll) */
  getScrollTarget: () => number;
  liveSeats: number;
  suiteMode: SuiteSubMode;
  focusMode: FocusPreviewMode;
  paused: boolean;
  lowPower: boolean;
}

/**
 * Fixed full-viewport WebGL2 micro-cube particle stage.
 * Always locked to the viewport across iOS Safari, Android Chrome, and Desktop,
 * including native pinch-zoom and momentum scrolling.
 */
export function TesseractCanvasHost({
  getScrollTarget,
  liveSeats,
  suiteMode,
  focusMode,
  paused,
  lowPower,
}: TesseractCanvasHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TesseractEngine | null>(null);
  const getScrollTargetRef = useRef(getScrollTarget);
  getScrollTargetRef.current = getScrollTarget;

  const [webglReady, setWebglReady] = useState(false);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [tier, setTier] = useState<QualityTier>(3);

  useEffect(() => {
    if (lowPower) {
      engineRef.current?.dispose();
      engineRef.current = null;
      setWebglReady(false);
      setFallbackActive(true);
      setTier(0);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const detectedTier = detectInitialQualityTier({
      reducedMotion,
      lowPower,
      width: typeof window !== "undefined" ? window.innerWidth : 1280,
    });
    setTier(detectedTier);

    if (detectedTier === 0) {
      setFallbackActive(true);
      return;
    }

    let cancelled = false;

    const boot = async () => {
      try {
        const sched = globalThis as typeof globalThis & {
          scheduler?: { yield?: () => Promise<void> };
        };
        if (typeof sched.scheduler?.yield === "function") {
          await sched.scheduler.yield();
        } else {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }

        if (cancelled || !canvasRef.current) return;
        const { TesseractEngine: EngineClass } = await import("./engine/TesseractEngine");
        if (cancelled || !canvasRef.current) return;

        const engine = new EngineClass({
          canvas: canvasRef.current,
          initialTier: detectedTier,
          getScrollTarget: () => getScrollTargetRef.current(),
          onTierChange: (next) => setTier(next),
          onContextLost: () => {
            setWebglReady(false);
            setFallbackActive(true);
          },
          onReady: () => {
            if (!cancelled) {
              setWebglReady(true);
              setFallbackActive(false);
            }
          },
        });
        engineRef.current = engine;
        engine.setLiveSeatsValue(liveSeats);
        engine.setSuiteSubMode(suiteMode);
        engine.setFocusModePreview(focusMode);
        engine.setPaused(paused);
      } catch {
        if (!cancelled) {
          setWebglReady(false);
          setFallbackActive(true);
        }
      }
    };

    void boot();

    const handleResize = () => {
      engineRef.current?.resize(window.innerWidth, window.innerHeight);
    };
    const handleScrollWake = () => {
      if (paused || reducedMotion) {
        engineRef.current?.setScrollTarget(getScrollTargetRef.current());
      }
    };
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("scroll", handleScrollWake, { passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScrollWake);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [lowPower]);

  useEffect(() => {
    engineRef.current?.setLiveSeatsValue(liveSeats);
  }, [liveSeats]);

  useEffect(() => {
    engineRef.current?.setSuiteSubMode(suiteMode);
  }, [suiteMode]);

  useEffect(() => {
    engineRef.current?.setFocusModePreview(focusMode);
  }, [focusMode]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  return (
    <div
      className="vc-4d-stage pointer-events-none select-none"
      aria-hidden="true"
      data-quality-tier={tier}
      data-webgl-ready={webglReady ? "true" : "false"}
    >
      <div className="vc-4d-ambient-glow" />

      {/* Crisp SSR-first Isometric Cube Particle Crest (Frame 1 LCP + Tier 0 fallback) */}
      <div
        className={`vc-4d-svg-fallback transition-opacity duration-500 ${
          webglReady && !fallbackActive ? "opacity-0" : "opacity-100"
        }`}
      >
        <svg
          viewBox="0 0 240 240"
          className="h-full w-full max-h-[240px] max-w-[240px] sm:max-h-[320px] sm:max-w-[320px]"
          fill="none"
        >
          <circle cx="120" cy="120" r="76" stroke="var(--vc-accent)" strokeOpacity="0.18" strokeDasharray="4 6" />
          <g transform="translate(86 102)">
            <polygon points="0,-16 14,-8 0,0 -14,-8" fill="var(--vc-accent)" fillOpacity="0.65" />
            <polygon points="-14,-8 0,0 0,16 -14,8" fill="#0284c7" fillOpacity="0.45" />
            <polygon points="14,-8 0,0 0,16 14,8" fill="#0369a1" fillOpacity="0.6" />
          </g>
          <g transform="translate(154 102)">
            <polygon points="0,-16 14,-8 0,0 -14,-8" fill="#34d399" fillOpacity="0.7" />
            <polygon points="-14,-8 0,0 0,16 -14,8" fill="#10b981" fillOpacity="0.45" />
            <polygon points="14,-8 0,0 0,16 14,8" fill="#047857" fillOpacity="0.6" />
          </g>
          <g transform="translate(120 128)">
            <polygon points="0,-20 18,-10 0,0 -18,-10" fill="#7dd3fc" fillOpacity="0.9" />
            <polygon points="-18,-10 0,0 0,20 -18,10" fill="#0284c7" fillOpacity="0.78" />
            <polygon points="18,-10 0,0 0,20 18,10" fill="#0369a1" fillOpacity="0.88" />
          </g>
          <g transform="translate(120 76)">
            <polygon points="0,-15 14,-7 0,0 -14,-7" fill="#e0f2fe" fillOpacity="0.95" />
            <polygon points="-14,-7 0,0 0,15 -14,7" fill="#38bdf8" fillOpacity="0.8" />
            <polygon points="14,-7 0,0 0,15 14,7" fill="#2563eb" fillOpacity="0.85" />
          </g>
        </svg>
      </div>

      {!lowPower && (
        <canvas
          id="vc-4d-canvas"
          ref={canvasRef}
          aria-hidden="true"
          tabIndex={-1}
          className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${
            webglReady && !fallbackActive ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
