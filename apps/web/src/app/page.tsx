"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { CompanySegment } from "@velocanvas/sync";
import { LandingNav } from "../components/landing/LandingNav";
import { ScrollProgressRail } from "../components/landing/ScrollProgressRail";
import { TesseractCanvasHost } from "../components/landing/TesseractCanvasHost";
import { WorkspaceHubSection } from "../components/landing/WorkspaceHubSection";
import { HeroChapter } from "../components/landing/chapters/HeroChapter";
import { EngineChapter } from "../components/landing/chapters/EngineChapter";
import { ReactiveArrowsChapter } from "../components/landing/chapters/ReactiveArrowsChapter";
import { SuiteShowcaseChapter } from "../components/landing/chapters/SuiteShowcaseChapter";
import { CoPilotFocusChapter } from "../components/landing/chapters/CoPilotFocusChapter";
import { MobileSyncChapter } from "../components/landing/chapters/MobileSyncChapter";
import type { FocusPreviewMode, SuiteSubMode } from "../components/landing/engine/formations";
import { useModeStore } from "../stores/useModeStore";

const TOTAL_CHAPTER_STEPS = 6; // Chapters 0..6

export default function HomePage() {
  const storedSegment = useModeStore((s) => s.companySegment);
  const setCompanySegment = useModeStore((s) => s.setCompanySegment);
  const lowPower = useModeStore((s) => s.lowPower);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [activeSegment, setActiveSegment] = useState<CompanySegment>(storedSegment ?? "sales");
  const [activeChapter, setActiveChapter] = useState(0);
  const [progress01, setProgress01] = useState(0);
  const [paused, setPaused] = useState(false);

  // Interactive 3D-coupled controls
  const [liveSeats, setLiveSeats] = useState(50);
  const [suiteMode, setSuiteMode] = useState<SuiteSubMode>("gantt");
  const [focusMode, setFocusMode] = useState<FocusPreviewMode>("corporate");

  useEffect(() => {
    setActiveSegment(storedSegment);
  }, [storedSegment]);

  // Respect OS prefers-reduced-motion as initial pause default
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) setPaused(true);
    const onChange = (e: MediaQueryListEvent) => setPaused(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const handleSelectSegment = useCallback(
    (segment: CompanySegment) => {
      setActiveSegment(segment);
      setCompanySegment(segment);
    },
    [setCompanySegment]
  );

  // Pure DOM scroll fraction reader sampled directly by the WebGL engine every rAF frame.
  // Works reliably across window, document.scrollingElement, iOS Safari, and pinch-zoom!
  const getScrollTarget = useCallback((): number => {
    if (typeof window === "undefined") return 0;
    const stageEl = stageRef.current;
    if (stageEl) {
      const rect = stageEl.getBoundingClientRect();
      const maxScroll = Math.max(1, stageEl.scrollHeight - window.innerHeight);
      const passed = Math.max(0, -rect.top);
      return Math.max(0, Math.min(1, passed / maxScroll)) * TOTAL_CHAPTER_STEPS;
    }
    const scroller = document.scrollingElement ?? document.documentElement;
    const maxDoc = Math.max(1, scroller.scrollHeight - window.innerHeight);
    return Math.max(0, Math.min(1, (window.scrollY || scroller.scrollTop) / maxDoc)) * TOTAL_CHAPTER_STEPS;
  }, []);

  // Update active chapter indicator & top progress bar cleanly on scroll
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleScroll = () => {
      const chFloat = getScrollTarget();
      const frac01 = chFloat / TOTAL_CHAPTER_STEPS;
      setProgress01(frac01);
      setActiveChapter((prev) => {
        const next = Math.max(0, Math.min(TOTAL_CHAPTER_STEPS, Math.round(chFloat)));
        return prev === next ? prev : next;
      });
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    document.addEventListener("scroll", handleScroll, { passive: true, capture: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    window.visualViewport?.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
      window.visualViewport?.removeEventListener("scroll", handleScroll);
    };
  }, [getScrollTarget]);

  const handleJumpToChapter = useCallback((index: number) => {
    const el = document.getElementById(`chapter-${index}`);
    if (!el) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
  }, []);

  return (
    <main className="vc-hub-scroll vc-landing-root relative min-h-screen w-full bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {/* Persistent Fixed Glass Navigation */}
      <LandingNav
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        activeChapter={activeChapter}
        onJumpToChapter={handleJumpToChapter}
      />

      {/* Top Scroll Progress Bar + Desktop 7-Dot Chapter Rail */}
      <ScrollProgressRail
        progress01={progress01}
        activeChapter={activeChapter}
        onJumpToChapter={handleJumpToChapter}
      />

      {/* Fixed Full-Viewport Morphing Micro-Cube Particle Stage */}
      <TesseractCanvasHost
        getScrollTarget={getScrollTarget}
        liveSeats={liveSeats}
        suiteMode={suiteMode}
        focusMode={focusMode}
        paused={paused}
        lowPower={lowPower}
      />

      {/* Native Document-Flow Scrollytelling Chapters */}
      <div ref={stageRef} className="vc-stage-wrapper relative z-10 w-full">
        <div className="vc-chapters-flow w-full">
          <HeroChapter activeSegment={activeSegment} />
          <EngineChapter />
          <ReactiveArrowsChapter
            liveSeats={liveSeats}
            onLiveSeatsChange={setLiveSeats}
          />
          <SuiteShowcaseChapter
            suiteMode={suiteMode}
            onSuiteModeChange={setSuiteMode}
          />
          <CoPilotFocusChapter
            focusMode={focusMode}
            onFocusModeChange={setFocusMode}
          />
          <MobileSyncChapter />
        </div>

        {/* Chapter 6: Preserved EU Sovereignty & Workspace Launchpad Hub */}
        <WorkspaceHubSection
          activeSegment={activeSegment}
          onSelectSegment={handleSelectSegment}
        />
      </div>
    </main>
  );
}
