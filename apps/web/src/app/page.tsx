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
  const [scrollProgress, setScrollProgress] = useState(0); // 0..6 continuous
  const [activeChapter, setActiveChapter] = useState(0); // 0..6 discrete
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

  // Dual-Track Zero-Jump Scroll Engine:
  // Async-loads GSAP + ScrollTrigger with ignoreMobileResize & limitCallbacks,
  // with a pure passive native scroll fallback so navigation always stays at 0ms lag.
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || typeof window === "undefined") return;

    let cleanupGsap: (() => void) | null = null;
    let disposed = false;

    const updateFromFraction = (frac01: number) => {
      const clamped01 = Math.max(0, Math.min(1, frac01));
      const chapterFloat = clamped01 * TOTAL_CHAPTER_STEPS;
      setScrollProgress(chapterFloat);
      setActiveChapter((prev) => {
        const next = Math.max(0, Math.min(TOTAL_CHAPTER_STEPS, Math.round(chapterFloat)));
        return prev === next ? prev : next;
      });
    };

    const handleNativeScroll = () => {
      const rect = stageEl.getBoundingClientRect();
      const maxScroll = Math.max(1, stageEl.scrollHeight - window.innerHeight);
      const passed = Math.max(0, -rect.top);
      updateFromFraction(passed / maxScroll);
    };

    // Always attach passive native listener immediately for instant 0ms DOM response
    handleNativeScroll();
    window.addEventListener("scroll", handleNativeScroll, { passive: true });
    window.addEventListener("resize", handleNativeScroll, { passive: true });

    const initGsap = async () => {
      try {
        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (disposed || !stageRef.current) return;
        gsap.registerPlugin(ScrollTrigger);
        ScrollTrigger.config({ ignoreMobileResize: true, limitCallbacks: true });

        const st = ScrollTrigger.create({
          trigger: stageRef.current,
          start: "top top",
          end: "bottom bottom",
          scrub: false,
          fastScrollEnd: true,
          onUpdate: (self) => updateFromFraction(self.progress),
        });

        cleanupGsap = () => st.kill();
      } catch {
        // Native passive scroll listener remains active cleanly.
      }
    };

    void initGsap();

    return () => {
      disposed = true;
      window.removeEventListener("scroll", handleNativeScroll);
      window.removeEventListener("resize", handleNativeScroll);
      cleanupGsap?.();
    };
  }, []);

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

      {/* Native CSS Scroll-Driven Top Bar + Desktop 7-Dot Chapter Rail */}
      <ScrollProgressRail
        progress01={scrollProgress / TOTAL_CHAPTER_STEPS}
        activeChapter={activeChapter}
        onJumpToChapter={handleJumpToChapter}
      />

      {/* Single Sticky 3D/4D Stage + Native Document-Flow Scrollytelling Chapters */}
      <div ref={stageRef} className="vc-stage-wrapper relative w-full">
        {/* Sticky Full-Viewport 4D WebGL/SVG Stage (svh prevents mobile URL-bar jump) */}
        <TesseractCanvasHost
          scrollProgress={scrollProgress}
          activeChapter={activeChapter}
          liveSeats={liveSeats}
          suiteMode={suiteMode}
          focusMode={focusMode}
          paused={paused}
          lowPower={lowPower}
        />

        {/* Native Flow Chapters (0..5) gliding cleanly over / beside the sticky 4D stage */}
        <div className="vc-chapters-flow relative z-10 w-full">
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
