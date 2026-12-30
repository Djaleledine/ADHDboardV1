"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Play, Shuffle } from "lucide-react";
import type { CompanySegment } from "@velocanvas/sync";

export interface HeroChapterProps {
  activeSegment: CompanySegment;
}

export function HeroChapter({ activeSegment }: HeroChapterProps) {
  const router = useRouter();
  const [roomName, setRoomName] = useState("team-workspace");

  const openRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const slug =
      roomName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-") || "team-workspace";
    router.push(
      `/room/${encodeURIComponent(slug)}?segment=${encodeURIComponent(activeSegment)}`
    );
  };

  const openInstantSandbox = () => {
    const rand =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID().slice(0, 6)
        : Math.random().toString(36).slice(2, 8);
    router.push(
      `/room/${encodeURIComponent(`sandbox-${rand}`)}?segment=${encodeURIComponent(activeSegment)}`
    );
  };

  return (
    <section
      id="chapter-0"
      data-chapter="0"
      aria-labelledby="hero-heading"
      className="vc-chapter vc-chapter-hero"
    >
      <div className="vc-chapter-card vc-chapter-card--hero">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--vc-accent)]">
          VeloCanvas Spatial Workspace OS
        </p>

        <h1 id="hero-heading" className="vc-hero-title">
          Think in Dimensions, Not Tabs
        </h1>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed max-w-[46ch]">
          A local-first visual workspace powered by a compiled Rust/WASM engine, reactive data-flow arrows, and a live Meeting Co-Pilot—built to stay silky at 60&nbsp;fps on 4&nbsp;GB laptops and mobile.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition-colors hover:bg-emerald-300"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Watch Live Demo
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] px-5 py-3 text-sm font-semibold text-[var(--vc-text)] transition-colors hover:bg-[var(--vc-surface-hover)]"
          >
            Start Free EU Workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <form
          onSubmit={openRoom}
          className="flex flex-wrap items-center gap-2 pt-2 max-w-lg"
          aria-label="Open or create a workspace room"
        >
          <label htmlFor="vc-room-input" className="sr-only">
            Workspace room name
          </label>
          <input
            id="vc-room-input"
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Enter workspace room slug…"
            className="min-w-[180px] flex-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3.5 py-2.5 text-sm text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
          >
            Launch
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={openInstantSandbox}
            title="Open an instant local-only sandbox room (zero sign-in required)"
            aria-label="Open instant local sandbox room"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2.5 text-sm font-medium text-[var(--vc-text)] transition-colors hover:bg-[var(--vc-surface-hover)]"
          >
            <Shuffle className="h-4 w-4 text-[var(--vc-accent)]" aria-hidden="true" />
            <span className="hidden sm:inline">Sandbox</span>
          </button>
        </form>
      </div>
    </section>
  );
}
