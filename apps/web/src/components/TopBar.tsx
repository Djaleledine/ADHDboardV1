"use client";

import React, { useState } from "react";
import type { ConnectionStatus, PeerAwarenessState } from "@velocanvas/sync";
import {
  Activity,
  AppWindow,
  Brain,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  GitCommitHorizontal,
  History,
  Layers,
  LayoutTemplate,
  Maximize2,
  MessageSquare,
  Moon,
  PenTool,
  Play,
  Plus,
  Redo2,
  Search,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trophy,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { BOARD_TEMPLATES, type TemplateId } from "../canvas/templates";

interface TopBarProps {
  roomId: string;
  localUser: { id: string; name: string; color: string };
  status: ConnectionStatus;
  peers: PeerAwarenessState[];
  openTaskCount: number;
  taskModeOpen: boolean;
  onUpdateUserName: (name: string) => void;
  onOpenSearch: () => void;
  onToggleTaskMode: () => void;
  onOpenNewWindow: () => void;
  onOpenTemplateInNewWindow: (id: TemplateId) => void;
  onInsertTemplateHere: (id: TemplateId) => void;
  onAutoOrganizeBoard: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomToFit: () => void;
  onStartPresentation: () => void;
  onExportMarkdown: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onSpawnStressTest: () => void;
  onOpenInsights?: () => void;
  onResolveOverlaps?: () => void;
  onSwitchToMobile: () => void;
  followingPeerId?: number | null;
  onToggleFollowPeer?: (clientId: number) => void;
  hyperfocusActive?: boolean;
  onToggleHyperfocus?: () => void;
  openCommentCount?: number;
  onToggleComments?: () => void;
  onOpenTimeTravel?: () => void;
  onPropagateDataFlow?: () => void;
  autoShapeInk?: boolean;
  onToggleAutoShapeInk?: () => void;
  stylusOnlyInk?: boolean;
  onToggleStylusOnlyInk?: () => void;
  onCopyViewOnlyLink?: () => void;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  level?: number;
  totalXp?: number;
  onOpenQuests?: () => void;
}

export function TopBar({
  roomId,
  localUser,
  status,
  peers,
  openTaskCount,
  taskModeOpen,
  onUpdateUserName,
  onOpenSearch,
  onToggleTaskMode,
  onOpenNewWindow,
  onOpenTemplateInNewWindow,
  onInsertTemplateHere,
  onAutoOrganizeBoard,
  onUndo,
  onRedo,
  onZoomToFit,
  onStartPresentation,
  onExportMarkdown,
  onExportSvg,
  onExportPng,
  onExportJson,
  onImportJson,
  onSpawnStressTest,
  onOpenInsights,
  onResolveOverlaps,
  onSwitchToMobile,
  followingPeerId,
  onToggleFollowPeer,
  hyperfocusActive,
  onToggleHyperfocus,
  openCommentCount = 0,
  onToggleComments,
  onOpenTimeTravel,
  onPropagateDataFlow,
  autoShapeInk,
  onToggleAutoShapeInk,
  stylusOnlyInk,
  onToggleStylusOnlyInk,
  onCopyViewOnlyLink,
  theme = "dark",
  onToggleTheme,
  soundEnabled = true,
  onToggleSound,
  level = 1,
  totalXp = 0,
  onOpenQuests,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(localUser.name);
  const [openMenu, setOpenMenu] = useState<"none" | "templates" | "control">("none");

  const closeMenus = () => setOpenMenu("none");

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this room link to invite friends:", window.location.href);
    }
  };

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed) onUpdateUserName(trimmed);
    setEditingName(false);
  };

  return (
    <>
      {/* Click-outside backdrop for active OS popovers */}
      {openMenu !== "none" && (
        <div
          className="fixed inset-0 z-30"
          onPointerDown={(e) => {
            e.stopPropagation();
            closeMenus();
          }}
        />
      )}

      <header
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-3 left-3 right-3 z-40 flex items-center justify-between gap-3 pointer-events-none"
      >
        {/* Zone 1 (Left): Brand, Live Sync & Tasks */}
        <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          <span className="text-sm font-bold tracking-tight os-text-primary select-none">
            ADHD<span className="text-sky-400">board</span>
            <span className="text-violet-400">V1</span>
          </span>

          <span
            data-sync-status={status}
            title={`Room: ${roomId} (${status})`}
            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
              status === "connected"
                ? "bg-emerald-500/15 text-emerald-400"
                : status === "connecting"
                  ? "bg-amber-500/15 text-amber-400"
                  : "bg-slate-500/15 os-text-muted"
            }`}
          >
            {status === "connected" ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            <span className="hidden sm:inline">
              {status === "connected" ? "Live" : status === "connecting" ? "Syncing" : "Local"}
            </span>
          </span>

          <div className="w-px h-4 bg-slate-700/70 os-divider" />

          <button
            type="button"
            onClick={onToggleTaskMode}
            title="Toggle Task Mode (T)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all ${
              taskModeOpen
                ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
                : "os-surface-btn bg-slate-800/80 hover:bg-slate-700 text-emerald-300"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Tasks</span>
            {openTaskCount > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 rounded-full ${
                  taskModeOpen ? "bg-slate-950/20 text-slate-950" : "bg-emerald-500/20 text-emerald-400"
                }`}
              >
                {openTaskCount}
              </span>
            )}
          </button>
        </div>

        {/* Zone 2 (Center): Spotlight Search, Focus Mode & Templates/Windows */}
        <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-xl os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Spotlight</span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/70 text-slate-400">
              ⌘K
            </kbd>
          </button>

          {onToggleHyperfocus && (
            <button
              type="button"
              onClick={onToggleHyperfocus}
              title="ADHD Hyperfocus Mode (Zen + 25m Timer)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors ${
                hyperfocusActive
                  ? "bg-violet-500 text-slate-950 shadow-md shadow-violet-500/25"
                  : "bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30"
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Focus</span>
            </button>
          )}

          {/* Templates & New Window Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "templates" ? "none" : "templates"))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-colors ${
                openMenu === "templates"
                  ? "bg-sky-500 text-slate-950"
                  : "os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-slate-200"
              }`}
              title="Open templates or a new board window"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden md:inline">Boards</span>
            </button>

            {openMenu === "templates" && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-80 z-50 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-2 space-y-1 vc-animate-pop">
                <button
                  type="button"
                  onClick={() => {
                    closeMenus();
                    onOpenNewWindow();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-semibold text-sky-400 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <AppWindow className="w-3.5 h-3.5" />
                    New Blank Window
                  </span>
                  <span className="text-[10px] font-mono opacity-80">Shift+N</span>
                </button>

                <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider os-text-muted flex items-center justify-between">
                  <span>Starter Templates</span>
                  <span className="text-violet-400">New Window / Insert</span>
                </div>

                {BOARD_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center gap-1.5 rounded-xl hover:bg-slate-500/15 transition-colors pr-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenTemplateInNewWindow(tpl.id);
                      }}
                      className="flex-1 text-left px-2.5 py-2"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold os-text-primary">
                        <span>{tpl.name}</span>
                        <ExternalLink className="w-3 h-3 text-violet-400" />
                      </div>
                      <div className="text-[11px] os-text-muted leading-snug mt-0.5">
                        {tpl.description}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onInsertTemplateHere(tpl.id);
                      }}
                      title={`Insert ${tpl.name} into current board`}
                      className="p-1.5 rounded-lg os-surface-btn bg-slate-800/80 hover:bg-sky-500/20 text-slate-400 hover:text-sky-400 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Zone 3 (Right): Quest XP, Peers, Share & Spatial OS Control Center */}
        <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          {onOpenQuests && (
            <button
              type="button"
              onClick={onOpenQuests}
              title="ADHDboardV1 Level, XP & Achievements"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 text-xs font-bold transition-transform hover:scale-105"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Lv.{level}</span>
              <span className="hidden lg:inline font-mono text-[10px] opacity-80">{totalXp} XP</span>
            </button>
          )}

          {peers.length > 0 && (
            <div className="flex items-center -space-x-1.5 pr-1.5 border-r border-slate-700/60">
              {peers.slice(0, 4).map((peer) => {
                const isFollowing = followingPeerId === peer.clientId;
                return (
                  <button
                    key={peer.clientId}
                    type="button"
                    onClick={() => onToggleFollowPeer?.(peer.clientId)}
                    title={
                      isFollowing
                        ? `Stop following ${peer.user.name}`
                        : `Follow ${peer.user.name}'s viewport`
                    }
                    style={{ backgroundColor: peer.user.color }}
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-slate-950 border-2 transition-transform hover:scale-110 ${
                      isFollowing ? "border-violet-400 ring-2 ring-violet-400/70" : "border-slate-900"
                    }`}
                  >
                    {peer.user.name.slice(0, 2).toUpperCase()}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleShare()}
            title="Copy room link to invite friends"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors ${
              copied
                ? "bg-emerald-500 text-slate-950"
                : "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30"
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? "Copied!" : "Share"}</span>
          </button>

          {/* Spatial OS Control Center */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "control" ? "none" : "control"))}
              title="Spatial OS Control Center (Theme, Sound, Rust Engine, Exports)"
              className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                openMenu === "control"
                  ? "bg-sky-500 text-slate-950"
                  : "os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-slate-200"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {openCommentCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-sky-400" />
              )}
            </button>

            {openMenu === "control" && (
              <div className="absolute right-0 top-full mt-2.5 w-76 sm:w-80 z-50 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-3 space-y-3 vc-animate-pop max-h-[82vh] overflow-y-auto">
                {/* Profile & Room Identity */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/40">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                      Active Workspace
                    </div>
                    <div className="text-xs font-mono os-text-primary truncate">{roomId}</div>
                  </div>
                  {editingName ? (
                    <input
                      autoFocus
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={commitName}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitName();
                        if (e.key === "Escape") setEditingName(false);
                      }}
                      className="w-28 bg-slate-950/90 border border-sky-400 rounded-lg px-2 py-1 text-xs text-white outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(localUser.name);
                        setEditingName(true);
                      }}
                      title="Click to rename your cursor"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full os-surface-btn bg-slate-800/80 hover:bg-slate-700 text-[11px] os-text-primary shrink-0"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: localUser.color }}
                      />
                      <span className="max-w-[90px] truncate">{localUser.name}</span>
                    </button>
                  )}
                </div>

                {/* Quick OS Toggles Grid (2x2) */}
                <div className="grid grid-cols-2 gap-1.5">
                  {onToggleTheme && (
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary transition-colors"
                    >
                      {theme === "dark" ? (
                        <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      )}
                      <span className="truncate">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
                    </button>
                  )}

                  {onToggleSound && (
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary transition-colors"
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 os-text-muted shrink-0" />
                      )}
                      <span className="truncate">SFX: {soundEnabled ? "ON" : "OFF"}</span>
                    </button>
                  )}

                  {onToggleAutoShapeInk && (
                    <button
                      type="button"
                      onClick={onToggleAutoShapeInk}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">Auto-Shape: {autoShapeInk ? "ON" : "OFF"}</span>
                    </button>
                  )}

                  {onToggleStylusOnlyInk && (
                    <button
                      type="button"
                      onClick={onToggleStylusOnlyInk}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary transition-colors"
                    >
                      <PenTool className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">Palm Reject: {stylusOnlyInk ? "ON" : "OFF"}</span>
                    </button>
                  )}
                </div>

                {/* Quick Controls Row: Undo, Redo, Fit, Present */}
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={onUndo}
                    title="Undo (Cmd/Ctrl+Z)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700 text-[10px] os-text-primary"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={onRedo}
                    title="Redo (Cmd/Ctrl+Shift+Z)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700 text-[10px] os-text-primary"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                    Redo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onZoomToFit();
                    }}
                    title="Zoom to Fit (Shift+1)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700 text-[10px] os-text-primary"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onStartPresentation();
                    }}
                    title="Present Frames (Cmd/Ctrl+Enter)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10px]"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Present
                  </button>
                </div>

                {/* Rust Spatial Engine & Collaboration */}
                <div className="space-y-0.5">
                  <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                    Rust Engine &amp; Collaboration
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onAutoOrganizeBoard();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-slate-500/15"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Auto-Organize DAG (Rust)
                  </button>
                  {onResolveOverlaps && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onResolveOverlaps();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-slate-500/15"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Resolve Overlaps (Rust)
                    </button>
                  )}
                  {onPropagateDataFlow && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onPropagateDataFlow();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-emerald-400 hover:bg-slate-500/15"
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5" />
                      Run Live Data-Flow (Rust)
                    </button>
                  )}
                  {onOpenInsights && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenInsights();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-sky-400 hover:bg-slate-500/15"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Board Insights &amp; Bottlenecks
                    </button>
                  )}
                  {onOpenTimeTravel && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenTimeTravel();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-violet-400 hover:bg-slate-500/15"
                    >
                      <History className="w-3.5 h-3.5" />
                      Time-Travel Checkpoints
                    </button>
                  )}
                  {onToggleComments && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onToggleComments();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <span className="inline-flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                        Comments &amp; @mentions
                      </span>
                      {openCommentCount > 0 && (
                        <span className="text-[10px] font-mono px-1.5 rounded bg-sky-500/20 text-sky-400">
                          {openCommentCount}
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Files, Sharing & Companion */}
                <div className="space-y-0.5 pt-2 border-t border-slate-700/40">
                  <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                    Export, Share &amp; Companion
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onExportMarkdown();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-400" />
                      Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onExportSvg();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                      Vector SVG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onExportPng();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Download className="w-3.5 h-3.5 text-violet-400" />
                      Hi-DPI PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onExportJson();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                      Backup JSON
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onImportJson();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                  >
                    <Upload className="w-3.5 h-3.5 text-sky-400" />
                    Import Backup (.json)
                  </button>
                  {onCopyViewOnlyLink && (
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onCopyViewOnlyLink();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-400" />
                      Copy View-Only Link
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onSwitchToMobile();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    Mobile Companion Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus();
                      onSpawnStressTest();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-amber-500/15"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Spawn 10k Stress Test (Rust)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
