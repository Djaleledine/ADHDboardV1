"use client";

import React from "react";
import Link from "next/link";
import { Pause, Play, Smartphone, Sparkles } from "lucide-react";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenuButton } from "../auth/AccountMenuButton";

export interface LandingNavProps {
  paused: boolean;
  onTogglePause: () => void;
  activeChapter: number;
  onJumpToChapter: (index: number) => void;
}

const NAV_CHAPTERS = [
  { id: 1, label: "Engine" },
  { id: 2, label: "Arrows" },
  { id: 3, label: "Suite" },
  { id: 4, label: "Co-Pilot" },
  { id: 5, label: "Mobile" },
  { id: 6, label: "Hub" },
] as const;

export function LandingNav({
  paused,
  onTogglePause,
  activeChapter,
  onJumpToChapter,
}: LandingNavProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-[120] border-b border-[var(--vc-border)] bg-[var(--vc-surface-glass)] backdrop-blur-md">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-[52px] sm:h-[56px] max-w-7xl items-center justify-between gap-2 px-4 sm:px-6"
      >
        <Link
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onJumpToChapter(0);
          }}
          className="inline-flex shrink-0 items-center gap-2 text-sm font-bold tracking-tight text-[var(--vc-text)]"
        >
          <Sparkles className="h-4 w-4 text-[var(--vc-accent)]" aria-hidden="true" />
          <span>VeloCanvas</span>
        </Link>

        {/* Desktop chapter quick-jump links */}
        <div className="hidden lg:flex items-center gap-1" role="navigation" aria-label="Chapter shortcuts">
          {NAV_CHAPTERS.map((ch) => {
            const isActive = activeChapter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onJumpToChapter(ch.id)}
                aria-current={isActive ? "step" : undefined}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-sky-500/15 text-[var(--vc-accent)]"
                    : "text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                }`}
              >
                {ch.label}
              </button>
            );
          })}
        </div>

        {/* Utility actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 text-xs font-medium">
          {/* WCAG 2.2.2 Pause / Resume 3D Motion button */}
          <button
            type="button"
            id="vc-motion-toggle"
            onClick={onTogglePause}
            aria-label={paused ? "Resume 3D motion" : "Pause 3D motion"}
            title={paused ? "Resume 3D motion" : "Pause 3D motion"}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 text-[var(--vc-text-muted)] transition-colors hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
          >
            {paused ? (
              <Play className="h-3.5 w-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{paused ? "Resume" : "Pause"}</span>
          </button>

          <Link
            href="/m"
            onClick={() => {
              document.cookie = "vc_device_pref=mobile; Path=/; Max-Age=2592000; SameSite=Lax";
            }}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 text-[var(--vc-text-muted)] transition-colors hover:text-[var(--vc-text)]"
          >
            <Smartphone className="h-3.5 w-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
            <span>Mobile App</span>
          </Link>

          <Link
            href="/pricing"
            className="hidden md:inline-flex px-2 py-1.5 text-[var(--vc-text-muted)] transition-colors hover:text-[var(--vc-text)]"
          >
            Pricing
          </Link>

          <ThemeToggle />

          <div className="hidden sm:flex">
            <AccountMenuButton />
          </div>

          <Link
            href="/signup"
            className="inline-flex h-9 items-center rounded-lg bg-sky-500 px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
          >
            Sign Up
          </Link>
        </div>
      </nav>
    </header>
  );
}
