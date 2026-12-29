"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Clock,
  FolderKanban,
  Mic,
  Play,
  PlayCircle,
  QrCode,
  Smartphone,
  Target,
} from "lucide-react";
import { MobileAppShell } from "../../components/mobile/MobileAppShell";

const RECENT_ROOMS_KEY = "velocanvas_recent_rooms";
const MAX_RECENT_DISPLAY = 6;

interface RecentRoom {
  roomId: string;
  visitedAt: number;
}

function formatRoomLabel(roomId: string): string {
  return roomId === "sandbox-local" ? "Local Board" : roomId;
}

function formatVisited(visitedAt: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - visitedAt) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function MobileHomePage() {
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const valid = parsed
        .filter(
          (item): item is RecentRoom =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as RecentRoom).roomId === "string" &&
            typeof (item as RecentRoom).visitedAt === "number",
        )
        .sort((a, b) => b.visitedAt - a.visitedAt)
        .slice(0, MAX_RECENT_DISPLAY);
      setRecentRooms(valid);
    } catch {
      // Ignore unavailable or malformed localStorage entries
    }
  }, []);

  return (
    <MobileAppShell title="VeloCanvas" desktopHref="/">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 pb-8 space-y-4 bg-[var(--vc-bg)] text-[var(--vc-text)]">
        <section className="rounded-[var(--vc-radius-2xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 space-y-3 shadow-[var(--vc-shadow-glass)]">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-accent)]">
              Installable EU Spatial PWA
            </p>
            <h1 className="text-xl font-bold tracking-tight text-[var(--vc-text)]">
              Your mobile workspace &amp; call HUD
            </h1>
            <p className="text-xs text-[var(--vc-text-muted)] leading-relaxed">
              Offline-ready Rust/WASM board, 60s voice capture, Pomodoro focus studio, and instant
              QR pairing with your PC call deck.
            </p>
          </div>
          <Link
            href="/m/demo"
            className="w-full min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm inline-flex items-center justify-center gap-2 px-4 hover:opacity-95 transition-opacity"
          >
            <PlayCircle className="w-5 h-5 shrink-0" />
            <span>Watch Mobile Demo</span>
          </Link>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Link
            href="/m/capture?mode=voice"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <Mic className="w-6 h-6 text-[var(--vc-accent)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--vc-text)]">Voice Dump</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">60s to Mobile Inbox</div>
            </div>
          </Link>

          <Link
            href="/m/capture?mode=camera"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <Camera className="w-6 h-6 text-[var(--vc-warning)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--vc-text)]">Snap Board</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">Auto WebP scan</div>
            </div>
          </Link>

          <Link
            href="/m/focus"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <Target className="w-6 h-6 text-[var(--vc-success)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--vc-text)]">Focus Studio</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">Timer + Soundscapes</div>
            </div>
          </Link>

          <Link
            href="/m/pair"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <QrCode className="w-6 h-6 text-[var(--vc-accent)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--vc-text)]">Pair PC</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">2nd-screen Cue HUD</div>
            </div>
          </Link>
        </div>

        <div className="space-y-2">
          <Link
            href="/m/boards"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <FolderKanban className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--vc-text)]">My Boards</div>
              <div className="text-xs text-[var(--vc-text-muted)]">
                Local offline &amp; synced cloud rooms
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
          </Link>

          <Link
            href="/m/remote"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <Smartphone className="w-5 h-5 text-[var(--vc-success)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--vc-text)]">AMOLED Call Remote</div>
              <div className="text-xs text-[var(--vc-text-muted)]">
                Teleprompter, slides &amp; laser
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
          </Link>

          <Link
            href="/m/room/sandbox-local"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <Play className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--vc-text)]">
                Open Offline Mobile Board
              </div>
              <div className="text-xs text-[var(--vc-text-muted)]">
                Instant local 60 FPS canvas
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--vc-accent)] shrink-0" />
          </Link>
        </div>

        {recentRooms.length > 0 && (
          <section className="space-y-2 pt-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)] px-1 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recent Boards</span>
            </h2>
            <div className="space-y-2">
              {recentRooms.map((room) => (
                <Link
                  key={room.roomId}
                  href={`/m/room/${encodeURIComponent(room.roomId)}`}
                  className="w-full min-h-[52px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate text-[var(--vc-text)]">
                      {formatRoomLabel(room.roomId)}
                    </div>
                    <div className="text-[11px] text-[var(--vc-text-muted)] truncate font-mono">
                      {room.roomId} · {formatVisited(room.visitedAt)}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </MobileAppShell>
  );
}
