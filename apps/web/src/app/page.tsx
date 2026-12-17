"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Blocks,
  Clock,
  Cpu,
  ExternalLink,
  Layers,
  Shuffle,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import { BOARD_TEMPLATES, type TemplateId } from "../canvas/templates";

interface RecentRoom {
  roomId: string;
  visitedAt: number;
}

export default function HomePage() {
  const router = useRouter();
  const [roomName, setRoomName] = useState("adhd-focus");
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("velocanvas_recent_rooms");
      if (raw) {
        const parsed = JSON.parse(raw) as RecentRoom[];
        if (Array.isArray(parsed)) setRecentRooms(parsed.slice(0, 6));
      }
    } catch {
      // ignore
    }
  }, []);

  const openRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const slug = roomName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-") || "adhd-focus";
    router.push(`/room/${encodeURIComponent(slug)}`);
  };

  const openRandomRoom = () => {
    const slug = `board-${crypto.randomUUID().slice(0, 6)}`;
    router.push(`/room/${encodeURIComponent(slug)}`);
  };

  const launchTemplate = (tplId: TemplateId) => {
    const slug = `${tplId}-${crypto.randomUUID().slice(0, 5)}`;
    window.open(
      `/room/${encodeURIComponent(slug)}?template=${encodeURIComponent(tplId)}`,
      "_blank",
      "noopener"
    );
  };

  return (
    <main className="min-h-screen w-full flex flex-col items-center justify-center px-6 py-12 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.16),_transparent_55%)]">
      <div className="max-w-4xl w-full space-y-10">
        {/* Hero */}
        <div className="text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-medium">
            <Cpu className="w-3.5 h-3.5" />
            ADHDboardV1 · Rust-First WASM Engine · Offline PWA & Hyperfocus Studio
          </div>

          <h1 className="text-5xl sm:text-6xl font-extrabold tracking-tight text-white">
            ADHD<span className="text-sky-400">board</span><span className="text-violet-400">V1</span>
          </h1>

          <p className="text-slate-400 text-base max-w-2xl mx-auto leading-relaxed">
            Built for fast brains: Rust-first 60 FPS infinite canvas, 1-click Hyperfocus Pomodoro mode, voice-to-card mobile capture, live data-flow arrows, Time-Travel checkpoints, and true offline PWA sync.
          </p>

          <form onSubmit={openRoom} className="flex flex-wrap items-center justify-center gap-2.5 max-w-lg mx-auto pt-2">
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Enter room name..."
              className="flex-1 min-w-[200px] rounded-xl bg-slate-900 border border-slate-700 px-4 py-3 text-sm text-white outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              Launch
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={openRandomRoom}
              title="Create a fresh random room"
              className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-sm transition-colors"
            >
              <Shuffle className="w-4 h-4 text-violet-400" />
            </button>
          </form>
        </div>

        {/* Recent Rooms */}
        {recentRooms.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              Recent Workspaces
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {recentRooms.map((r) => (
                <button
                  key={r.roomId}
                  type="button"
                  onClick={() => router.push(`/room/${encodeURIComponent(r.roomId)}`)}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/40 text-left transition-all"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{r.roomId}</div>
                    <div className="text-[10px] text-slate-500">
                      {new Date(r.visitedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Template Launcher Gallery */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              Launch a Template in a New Window
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {BOARD_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => launchTemplate(tpl.id)}
                className="group p-4 rounded-2xl bg-slate-900/85 hover:bg-slate-900 border border-slate-800 hover:border-violet-500/50 text-left transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white group-hover:text-violet-300 transition-colors">
                    {tpl.name}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-violet-400 shrink-0" />
                </div>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{tpl.description}</p>
              </button>
            ))}
          </div>
        </section>

        {/* Core Pillars */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
          {[
            { icon: Layers, title: "Rust/WASM Speed", desc: "R-Tree culling, DAG layout & magnetic guides" },
            { icon: Blocks, title: "Workflows & Apps", desc: "Pipeline runner, calculator, timer & more" },
            { icon: Users, title: "CRDT Multiplayer", desc: "Live cursors, animated arrows & offline sync" },
            { icon: Smartphone, title: "Mobile Companion", desc: "Dedicated phone UI for tasks & workflows" },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
              <Icon className="w-4 h-4 text-sky-400 mb-2" />
              <div className="text-xs font-semibold text-white">{title}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{desc}</div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
