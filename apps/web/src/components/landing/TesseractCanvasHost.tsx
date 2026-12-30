"use client";

import React, { useEffect, useRef, useState } from "react";
import type { FocusPreviewMode, SuiteSubMode } from "./engine/formations";
import { detectInitialQualityTier, type QualityTier } from "./engine/qualityTier";
import type { TesseractEngine } from "./engine/TesseractEngine";

export interface TesseractCanvasHostProps {
  scrollProgress: number;
  activeChapter: number;
  liveSeats: number;
  suiteMode: SuiteSubMode;
  focusMode: FocusPreviewMode;
  paused: boolean;
  lowPower: boolean;
}

/**
 * SSR-first 3D Cube Stack crest rendered immediately on Frame 1 (LCP < 0.8s, CLS = 0).
 * Asynchronously mounts the Three.js WebGL2 TesseractEngine and fades it in cleanly.
 * Also serves as the crisp zero-GPU fallback when WebGL is unavailable, context is lost,
 * reduced motion is active, or Low-Power Mode is enabled.
 */
export function TesseractCanvasHost({
  scrollProgress,
  liveSeats,
  suiteMode,
  focusMode,
  paused,
  lowPower,
}: TesseractCanvasHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TesseractEngine | null>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [tier, setTier] = useState<QualityTier>(3);

  // Mount Three.js engine asynchronously after initial paint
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
        // Yield once so SSR hero text & SVG crest paint with zero main-thread blocking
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
        engine.setScrollTarget(scrollProgress);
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
    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // Intentionally mount/unmount only when lowPower toggles
  }, [lowPower]);

  // Imperatively sync dynamic props into engine without recreating WebGL context
  useEffect(() => {
    engineRef.current?.setScrollTarget(scrollProgress);
  }, [scrollProgress]);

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
      {/* Subtle architectural vignette lighting backdrop */}
      <div className="vc-4d-ambient-glow" />

      {/* SSR-first Isometric 3D Cube Stack Crest (instant LCP + Tier 0 fallback) */}
      <div
        className={`vc-4d-svg-fallback transition-opacity duration-500 ${
          webglReady && !fallbackActive ? "opacity-0" : "opacity-100"
        }`}
      >
        <svg
          viewBox="0 0 240 240"
          className="h-full w-full max-h-[260px] max-w-[260px] sm:max-h-[340px] sm:max-w-[340px]"
          fill="none"
        >
          {/* Back-left cube */}
          <g transform="translate(82 96)">
            <polygon points="0,-24 22,-12 0,0 -22,-12" fill="var(--vc-accent)" fillOpacity="0.45" />
            <polygon points="-22,-12 0,0 0,24 -22,12" fill="var(--vc-accent)" fillOpacity="0.22" />
            <polygon points="22,-12 0,0 0,24 22,12" fill="var(--vc-accent)" fillOpacity="0.34" />
          </g>
          {/* Back-right cube */}
          <g transform="translate(158 96)">
            <polygon points="0,-24 22,-12 0,0 -22,-12" fill="#10b981" fillOpacity="0.5" />
            <polygon points="-22,-12 0,0 0,24 -22,12" fill="#10b981" fillOpacity="0.25" />
            <polygon points="22,-12 0,0 0,24 22,12" fill="#10b981" fillOpacity="0.38" />
          </g>
          {/* Center hero cube */}
          <g transform="translate(120 124)">
            <polygon points="0,-32 30,-16 0,0 -30,-16" fill="var(--vc-accent)" fillOpacity="0.88" />
            <polygon points="-30,-16 0,0 0,34 -30,18" fill="#0284c7" fillOpacity="0.72" />
            <polygon points="30,-16 0,0 0,34 30,18" fill="#0369a1" fillOpacity="0.85" />
          </g>
          {/* Top capstone cube */}
          <g transform="translate(120 74)">
            <polygon points="0,-26 24,-13 0,0 -24,-13" fill="#e0f2fe" fillOpacity="0.92" />
            <polygon points="-24,-13 0,0 0,24 -24,11" fill="#38bdf8" fillOpacity="0.78" />
            <polygon points="24,-13 0,0 0,24 24,11" fill="#2563eb" fillOpacity="0.82" />
          </g>
        </svg>
      </div>

      {/* Persistent Three.js WebGL2 Canvas */}
      {!lowPower && (
        <canvas
          id="vc-4d-canvas"
          ref={canvasRef}
          aria-hidden="true"
          tabIndex={-1}
          className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${
            webglReady && !fallbackActive ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
