"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { projectTesseract, TESSERACT_EDGES } from "./engine/math4d";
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
 * SSR-first 4D Tesseract crest rendered immediately on Frame 1 (LCP < 0.8s, CLS = 0).
 * Asynchronously mounts the Three.js WebGL2 TesseractEngine and fades it in cleanly.
 * Also serves as the crisp zero-GPU fallback when WebGL is unavailable, context is lost,
 * reduced motion is active, or Low-Power Mode is enabled.
 */
export function TesseractCanvasHost({
  scrollProgress,
  activeChapter,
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

  // Compute deterministic static SVG 4D projection per chapter for Frame 1 & Tier-0 fallback
  const svgLines = useMemo(() => {
    const ch = Math.max(0, Math.min(6, activeChapter));
    const verts = projectTesseract(0.45 + ch * 0.42, 0.3 + ch * 0.28, ch * 0.18, 3.2, 118);
    return {
      verts,
      edges: TESSERACT_EDGES.map(([a, b]) => ({
        a: verts[a]!,
        b: verts[b]!,
        w: (verts[a]!.wNorm + verts[b]!.wNorm) * 0.5,
      })),
    };
  }, [activeChapter]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

      {/* SSR-first Inline SVG 4D Tesseract Blueprint Crest (instant LCP + Tier 0 fallback) */}
      <div
        className={`vc-4d-svg-fallback transition-opacity duration-700 ${
          webglReady && !fallbackActive ? "opacity-0" : "opacity-100"
        }`}
      >
        <svg
          viewBox="-160 -160 320 320"
          className="h-full w-full max-h-[380px] max-w-[380px] lg:max-h-[480px] lg:max-w-[480px]"
          fill="none"
        >
          {svgLines.edges.map((edge, idx) => (
            <line
              key={idx}
              x1={edge.a.x}
              y1={edge.a.y}
              x2={edge.b.x}
              y2={edge.b.y}
              stroke="var(--vc-accent)"
              strokeWidth={1 + edge.w * 1.4}
              strokeOpacity={0.22 + edge.w * 0.58}
              strokeLinecap="round"
            />
          ))}
          {svgLines.verts.map((v, idx) => (
            <circle
              key={idx}
              cx={v.x}
              cy={v.y}
              r={2.5 + v.wNorm * 2.5}
              fill="var(--vc-accent)"
              fillOpacity={0.45 + v.wNorm * 0.5}
            />
          ))}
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
