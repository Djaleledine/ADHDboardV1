"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CompanySegment } from "@velocanvas/sync";
import {
  ArrowRight,
  Blocks,
  Briefcase,
  Building2,
  Clock,
  Code2,
  Cpu,
  ExternalLink,
  Layers,
  Mic,
  Palette,
  Play,
  ShieldCheck,
  Shuffle,
  Smartphone,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  BOARD_TEMPLATES,
  COMPANY_PROFILES,
  getCompanyProfile,
  type CompanyProfile,
  type TemplateId,
} from "../canvas/templates";
import { ThemeToggle } from "../components/ThemeToggle";
import { AccountMenuButton } from "../components/auth/AccountMenuButton";
import { useModeStore } from "../stores/useModeStore";

interface RecentRoom {
  roomId: string;
  visitedAt: number;
}

const SEGMENT_ICONS: Record<CompanySegment, React.ComponentType<{ className?: string }>> = {
  sales: Briefcase,
  engineering: Code2,
  product_ops: Layers,
  agencies: Palette,
  regulated_enterprise: ShieldCheck,
};

const MODE_LABELS: Record<string, string> = {
  corporate: "Corporate Clean",
  focus: "Focus Mode",
  meeting: "Meeting Co-Pilot",
};

export default function HomePage() {
  const router = useRouter();
  const storedSegment = useModeStore((s) => s.companySegment);
  const setCompanySegment = useModeStore((s) => s.setCompanySegment);

  const [activeSegment, setActiveSegment] = useState<CompanySegment>(storedSegment ?? "sales");
  const [roomName, setRoomName] = useState("team-workspace");
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([]);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActiveSegment(storedSegment);
  }, [storedSegment]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("velocanvas_recent_rooms");
      if (raw) {
        const parsed = JSON.parse(raw) as RecentRoom[];
        if (Array.isArray(parsed)) setRecentRooms(parsed.slice(0, 6));
      }
    } catch {
      // Ignore unavailable or malformed localStorage entries.
    }
  }, []);

  const profiles: CompanyProfile[] = COMPANY_PROFILES;
  const currentProfile: CompanyProfile = useMemo(
    () => getCompanyProfile(activeSegment),
    [activeSegment]
  );

  const curatedTemplates = useMemo(() => {
    const byId = new Map(BOARD_TEMPLATES.map((t) => [t.id, t]));
    return currentProfile.templateIds
      .map((id) => byId.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
  }, [currentProfile]);

  const selectSegment = (segment: CompanySegment, focusIndex?: number) => {
    setActiveSegment(segment);
    setCompanySegment(segment);
    if (typeof focusIndex === "number") {
      tabRefs.current[focusIndex]?.focus();
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const count = profiles.length;
    if (count === 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % count;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + count) % count;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = count - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = profiles[nextIdx];
      if (target) {
        selectSegment(target.id, nextIdx);
      }
    }
  };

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

  const launchTemplate = (tplId: TemplateId) => {
    const rand =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID().slice(0, 5)
        : Math.random().toString(36).slice(2, 7);
    const slug = `${tplId}-${rand}`;
    router.push(
      `/room/${encodeURIComponent(slug)}?segment=${encodeURIComponent(
        activeSegment
      )}&template=${encodeURIComponent(tplId)}`
    );
  };

  const demoScenarioSlug: string =
    activeSegment === "agencies"
      ? "agency"
      : activeSegment === "regulated_enterprise"
        ? "enterprise"
        : activeSegment;

  return (
    <main className="vc-hub-scroll min-h-screen w-full flex flex-col items-center px-5 sm:px-8 py-6 sm:py-10 bg-[var(--vc-bg)] text-[var(--vc-text)] bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.14),_transparent_58%)]">
      <div className="max-w-5xl w-full space-y-10">
        {/* Top Nav */}
        <nav aria-label="Primary navigation" className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[var(--vc-text)]">
            <Sparkles className="w-4 h-4 text-[var(--vc-accent)]" aria-hidden="true" />
            VeloCanvas
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <Link
              href="/m"
              onClick={() => {
                document.cookie = "vc_device_pref=mobile; Path=/; Max-Age=2592000; SameSite=Lax";
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3 py-1.5 text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
            >
              <Smartphone className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
              Mobile App
            </Link>
            <Link href="/pricing" className="px-2.5 py-1.5 text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]">
              Pricing
            </Link>
            <Link href="/dashboard" className="px-2.5 py-1.5 text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]">
              Dashboard
            </Link>
            <ThemeToggle />
            <AccountMenuButton />
            <Link
              href="/signup"
              className="rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
            >
              Sign Up
            </Link>
          </div>
        </nav>

        {/* Hero */}
        <header className="text-center space-y-5 pt-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/30 text-[var(--vc-accent)] text-xs font-medium">
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            VeloCanvas · Rust/WASM Spatial Engine · Local-First CRDT &amp; Meeting Co-Pilot
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-[var(--vc-text)]">
            Velo<span className="text-[var(--vc-accent)]">Canvas</span>
          </h1>

          <p className="text-[var(--vc-text-muted)] text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
            A fast, local-first visual workspace built for teams that think live. Switch seamlessly between Corporate Clean, Focus, and Live Meeting Co-Pilot modes—powered by a compiled Rust/WASM engine that runs smoothly even on 4&nbsp;GB laptops.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition-colors"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Watch Interactive Live Demo
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)] px-5 py-3 text-sm font-semibold text-[var(--vc-text)] transition-colors"
            >
              Start Free EU Workspace
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          <form
            onSubmit={openRoom}
            className="flex flex-wrap items-center justify-center gap-2.5 max-w-xl mx-auto pt-2"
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
              className="flex-1 min-w-[200px] rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] px-4 py-3 text-sm text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              Launch Workspace
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={openInstantSandbox}
              title="Open an instant local-only sandbox room (zero sign-in required)"
              aria-label="Open instant local sandbox room"
              className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] text-[var(--vc-text)] text-sm transition-colors"
            >
              <Shuffle className="w-4 h-4 text-[var(--vc-accent)]" aria-hidden="true" />
              <span className="hidden sm:inline">Instant Sandbox</span>
            </button>
          </form>
        </header>

        {/* 5 Company-Type Tabs (WCAG 2.1 AA tablist) */}
        <section aria-labelledby="company-tabs-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
              <Building2 className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
              <h2 id="company-tabs-heading">Choose Your Workspace Profile</h2>
            </div>
            <span className="text-[11px] text-[var(--vc-text-muted)]">
              Use arrow keys to switch profiles
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Company type workspace presets"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {profiles.map((profile, idx) => {
              const Icon = SEGMENT_ICONS[profile.id] ?? Layers;
              const isSelected = profile.id === activeSegment;
              return (
                <button
                  key={profile.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`segment-tab-${profile.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`segment-panel-${profile.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => selectSegment(profile.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    isSelected
                      ? "bg-sky-500/15 border-[var(--vc-accent)] text-[var(--vc-text)]"
                      : "bg-[var(--vc-surface)] border-[var(--vc-border)] text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${isSelected ? "text-[var(--vc-accent)]" : "text-[var(--vc-text-muted)]"}`}
                  />
                  <span>{profile.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Company-Type Tab Panel */}
          <div
            id={`segment-panel-${currentProfile.id}`}
            role="tabpanel"
            aria-labelledby={`segment-tab-${currentProfile.id}`}
            tabIndex={0}
            className="rounded-2xl bg-[var(--vc-surface)] border border-[var(--vc-border)] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-[var(--vc-text)]">{currentProfile.label}</h3>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-[11px] font-medium text-[var(--vc-accent)]">
                    Recommended: {MODE_LABELS[currentProfile.recommendedMode] ?? currentProfile.recommendedMode}
                  </span>
                </div>
                <p className="text-sm text-[var(--vc-text-muted)] max-w-2xl leading-relaxed">
                  {currentProfile.tagline}
                </p>
                {currentProfile.policyNotice && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-300/90 pt-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{currentProfile.policyNotice}</span>
                  </p>
                )}
              </div>

              <div className="shrink-0 flex flex-wrap items-center gap-2">
                <Link
                  href={`/demo?scenario=${encodeURIComponent(demoScenarioSlug)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-700 dark:text-emerald-200 text-xs font-semibold transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Play Live Scenario
                </Link>
                <button
                  type="button"
                  onClick={openInstantSandbox}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-700 dark:text-sky-200 text-xs font-semibold transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Start Blank {currentProfile.shortLabel} Board
                </button>
              </div>
            </div>

            {/* Curated Templates for Active Segment */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
                Curated Templates
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {curatedTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => launchTemplate(tpl.id)}
                    className="group p-4 rounded-xl bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-left transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--vc-text)] group-hover:text-[var(--vc-accent)] transition-colors">
                        {tpl.name}
                      </span>
                      <ExternalLink
                        className="w-3.5 h-3.5 text-[var(--vc-text-muted)] group-hover:text-[var(--vc-accent)] shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-xs text-[var(--vc-text-muted)] mt-1.5 leading-relaxed">
                      {tpl.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Starter Meeting Cue Pack Preview */}
            {currentProfile.starterCuePack && currentProfile.starterCuePack.length > 0 && (
              <div className="space-y-2.5 pt-1 border-t border-[var(--vc-border)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
                  <Zap className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  Starter Meeting Cue Pack
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {currentProfile.starterCuePack.map((cue, idx) => (
                    <div
                      key={`${currentProfile.id}-cue-${idx}`}
                      className="p-3 rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--vc-text)] truncate">
                          {cue.label}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--vc-surface)] border border-[var(--vc-border)] text-[var(--vc-text-muted)] shrink-0">
                          {cue.triggerType === "time"
                            ? "Timer"
                            : cue.triggerType === "both"
                              ? "Keyword + Timer"
                              : "Keyword"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--vc-text-muted)] truncate">
                        {cue.phrases.length > 0
                          ? `Triggers: ${cue.phrases.slice(0, 3).map((p) => `"${p}"`).join(", ")}`
                          : cue.triggerAtSec !== null
                            ? `Fires at ${Math.floor(cue.triggerAtSec / 60)}:${String(cue.triggerAtSec % 60).padStart(2, "0")}`
                            : "Ready for custom trigger"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Recent Workspaces */}
        {recentRooms.length > 0 && (
          <section aria-labelledby="recent-workspaces-heading" className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
              <Clock className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
              <h2 id="recent-workspaces-heading">Recent Workspaces</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {recentRooms.map((r) => (
                <button
                  key={r.roomId}
                  type="button"
                  onClick={() => router.push(`/room/${encodeURIComponent(r.roomId)}`)}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--vc-text)] truncate">{r.roomId}</div>
                    <div className="text-[10px] text-[var(--vc-text-muted)]">
                      {new Date(r.visitedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--vc-text-muted)] shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Core Pillars */}
        <section
          aria-label="Platform capabilities"
          className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left"
        >
          {[
            {
              icon: Layers,
              title: "Rust/WASM Engine",
              desc: "R-Tree culling, DAG auto-layout, and <0.1 ms cue matching",
            },
            {
              icon: Mic,
              title: "Live Meeting Co-Pilot",
              desc: "Private Pop-Out HUD, Quick Switcher, and Meet/Teams bridge",
            },
            {
              icon: Blocks,
              title: "Local-First CRDT Sync",
              desc: "Works offline in IndexedDB with role-enforced server sync",
            },
            {
              icon: ShieldCheck,
              title: "Self-Host Ready",
              desc: "Zero CDN dependencies, Low-Power Mode, BYOK AI & STT",
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="p-3.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)]"
            >
              <Icon className="w-4 h-4 text-[var(--vc-accent)] mb-2" aria-hidden="true" />
              <div className="text-xs font-semibold text-[var(--vc-text)]">{title}</div>
              <div className="text-[11px] text-[var(--vc-text-muted)] mt-0.5 leading-relaxed">{desc}</div>
            </div>
          ))}
        </section>

        {/* EU Footer */}
        <footer className="border-t border-[var(--vc-border)] pt-6 pb-2 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-[var(--vc-text-muted)]">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            <span>VeloCanvas EU · Hosted in Frankfurt (fra1) &amp; Amsterdam (ams)</span>
          </div>
          <nav aria-label="Legal and EU compliance" className="flex flex-wrap justify-center gap-x-4 gap-y-1.5">
            <Link href="/trust" className="hover:text-[var(--vc-text)]">Trust Center</Link>
            <Link href="/pricing" className="hover:text-[var(--vc-text)]">Pricing</Link>
            <Link href="/accessibility" className="hover:text-[var(--vc-text)]">Accessibility</Link>
            <Link href="/legal/privacy" className="hover:text-[var(--vc-text)]">Privacy</Link>
            <Link href="/legal/terms" className="hover:text-[var(--vc-text)]">Terms</Link>
            <Link href="/legal/dpa" className="hover:text-[var(--vc-text)]">DPA</Link>
            <Link href="/legal/mentions-legales" className="hover:text-[var(--vc-text)]">Mentions légales</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
