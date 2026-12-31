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
import { SiteHeader } from "../components/SiteHeader";
import { HeroLiveBoard } from "../components/marketing/HeroLiveBoard";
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
    <div className="vc-hub-scroll min-h-screen w-full bg-[var(--vc-bg)] text-[var(--vc-text)]">
      <SiteHeader active="home" />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 space-y-16">
        {/* Hero: Pitch + Live Working Board */}
        <section id="how-it-works" className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-6 items-end">
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05] text-[var(--vc-text)]">
              Change one number.
              <br />
              The whole deal updates.
            </h1>

            <div className="space-y-4">
              <p className="text-[16px] leading-relaxed text-[var(--vc-text-muted)] max-w-md">
                A shared board where your price, plan, and to-do list stay connected. Move a slider while you talk and your client sees every total change with it.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/signup"
                  className="inline-flex items-center justify-center rounded-xl px-5 min-h-[44px] text-[14px] font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--vc-accent)",
                    color: "var(--vc-accent-contrast)",
                  }}
                >
                  Start free
                </Link>
                <Link
                  href="/room/sandbox-deal?template=connected-live-workflow"
                  className="inline-flex items-center justify-center rounded-xl border px-5 min-h-[44px] text-[14px] font-semibold transition-colors hover:bg-[var(--vc-surface-hover)]"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border-strong)",
                    color: "var(--vc-text)",
                  }}
                >
                  Open this board
                </Link>
              </div>
              <p className="text-[13px] text-[var(--vc-text-muted)]">
                Free for up to 3 people. Hosted in the EU.
              </p>
            </div>
          </div>

          <HeroLiveBoard />
        </section>

        {/* Templates (Below the fold, keeps 5 accessible company-type tabs) */}
        <section id="templates" aria-labelledby="company-tabs-heading" className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
              <Building2 className="w-4 h-4 text-[var(--vc-accent)]" aria-hidden="true" />
              <h2 id="company-tabs-heading">Templates</h2>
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
                  className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl border text-[13px] font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--vc-accent)",
                    borderColor: "var(--vc-accent)",
                    color: "var(--vc-accent-contrast)",
                  }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Try scenario
                </Link>
                <button
                  type="button"
                  onClick={openInstantSandbox}
                  className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl border text-[13px] font-semibold transition-colors hover:bg-[var(--vc-surface-hover)]"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border-strong)",
                    color: "var(--vc-text)",
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Start blank board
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
      </main>
    </div>
  );
}
