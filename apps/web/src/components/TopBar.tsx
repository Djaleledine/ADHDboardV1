"use client";

import React, { useState } from "react";
import type { CompanySegment, ConnectionStatus, PeerAwarenessState } from "@velocanvas/sync";
import {
  Activity,
  AppWindow,
  Brain,
  Briefcase,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  GitCommitHorizontal,
  History,
  Layers,
  LayoutTemplate,
  Lock,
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
  Video,
  Volume2,
  VolumeX,
  Wand2,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { BOARD_TEMPLATES, type TemplateId } from "../canvas/templates";
import { useModeStore, type WorkspaceMode } from "../stores/useModeStore";

const COMPANY_SEGMENT_OPTIONS: { id: CompanySegment; label: string }[] = [
  { id: "sales", label: "Sales" },
  { id: "engineering", label: "Engineering" },
  { id: "product_ops", label: "Product/Ops" },
  { id: "agencies", label: "Agencies" },
  { id: "regulated_enterprise", label: "Enterprise" },
];

export interface TopBarProps {
  roomId: string;
  localUser: { id: string; name: string; color: string };
  status: ConnectionStatus;
  peers: PeerAwarenessState[];
  openTaskCount: number;
  taskModeOpen: boolean;
  readOnly?: boolean;
  mode?: WorkspaceMode;
  lowPower?: boolean;
  companySegment?: CompanySegment;
  xpHudEnabled?: boolean;
  onSelectMode?: (mode: WorkspaceMode) => void;
  onToggleLowPower?: () => void;
  onSelectCompanySegment?: (segment: CompanySegment) => void;
  onOpenShare?: () => void;
  onOpenMeeting?: () => void;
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
  readOnly = false,
  mode: modeProp,
  lowPower: lowPowerProp,
  companySegment: segmentProp,
  xpHudEnabled: xpHudProp,
  onSelectMode,
  onToggleLowPower,
  onSelectCompanySegment,
  onOpenShare,
  onOpenMeeting,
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
  soundEnabled: soundProp,
  onToggleSound,
  level = 1,
  totalXp = 0,
  onOpenQuests,
}: TopBarProps) {
  const storeMode = useModeStore((s) => s.mode);
  const storeLowPower = useModeStore((s) => s.lowPower);
  const storeSegment = useModeStore((s) => s.companySegment);
  const storeXpHudEnabled = useModeStore((s) => s.xpHudEnabled);
  const storeSoundEnabled = useModeStore((s) => s.soundEnabled);
  const setStoreMode = useModeStore((s) => s.setMode);
  const setStoreLowPower = useModeStore((s) => s.setLowPower);
  const setStoreSegment = useModeStore((s) => s.setCompanySegment);

  const activeMode = modeProp ?? storeMode;
  const isLowPower = lowPowerProp ?? storeLowPower;
  const activeSegment = segmentProp ?? storeSegment;
  const isXpHudEnabled = xpHudProp ?? storeXpHudEnabled;
  const isSoundEnabled = soundProp ?? storeSoundEnabled;

  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(localUser.name);
  const [openMenu, setOpenMenu] = useState<"none" | "templates" | "control">("none");

  const closeMenus = () => setOpenMenu("none");

  const handleModeChange = (next: WorkspaceMode) => {
    if (onSelectMode) {
      onSelectMode(next);
    } else {
      setStoreMode(next);
    }
    if (next === "focus" && onToggleHyperfocus && !hyperfocusActive) {
      onToggleHyperfocus();
    } else if (next !== "focus" && onToggleHyperfocus && hyperfocusActive) {
      onToggleHyperfocus();
    }
    if (next === "meeting" && onOpenMeeting) {
      onOpenMeeting();
    }
  };

  const handleToggleLowPower = () => {
    if (onToggleLowPower) {
      onToggleLowPower();
    } else {
      setStoreLowPower(!isLowPower);
    }
  };

  const handleSelectSegment = (seg: CompanySegment) => {
    if (onSelectCompanySegment) {
      onSelectCompanySegment(seg);
    } else {
      setStoreSegment(seg);
    }
  };

  const handleShare = async () => {
    if (onOpenShare) {
      onOpenShare();
      return;
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this workspace link:", window.location.href);
    }
  };

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && !readOnly) onUpdateUserName(trimmed);
    setEditingName(false);
  };

  const isCorporate = activeMode === "corporate";
  const showXpBadge = activeMode === "focus" && isXpHudEnabled && Boolean(onOpenQuests);

  return (
    <>
      {openMenu !== "none" && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30"
          onPointerDown={(e) => {
            e.stopPropagation();
            closeMenus();
          }}
        />
      )}

      <header
        role="banner"
        aria-label="VeloCanvas Workspace Bar"
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-3 left-3 right-3 z-40 flex items-center justify-between gap-2 pointer-events-none flex-wrap"
      >
        {/* Zone 1 (Left): VeloCanvas Brand, Sync, Read-Only Badge & Tasks */}
        <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          <span className="text-sm font-bold tracking-tight os-text-primary select-none">
            Velo<span className="text-sky-400">Canvas</span>
          </span>

          <span
            data-sync-status={status}
            aria-label={`Sync status: ${status}`}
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

          {readOnly && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"
              title="You have read-only viewer access to this board"
            >
              <Lock className="w-2.5 h-2.5" />
              Read-Only
            </span>
          )}

          <div className="w-px h-4 bg-slate-700/70 os-divider" />

          <button
            type="button"
            onClick={onToggleTaskMode}
            aria-pressed={taskModeOpen}
            aria-label="Toggle Task Mode drawer"
            title="Toggle Task Mode (T)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all ${
              taskModeOpen
                ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
                : "os-surface-btn bg-slate-800/80 hover:bg-slate-700 text-emerald-300"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tasks</span>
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

        {/* Zone 2 (Center): 4-Mode Toggle (3 Modes + Orthogonal Low-Power), Search & Boards */}
        <div className="pointer-events-auto flex items-center gap-1.5 px-2 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          <div
            role="group"
            aria-label="Workspace mode"
            className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-950/60 border border-slate-800/80"
          >
            {(
              [
                { id: "corporate", label: "Clean", title: "Corporate Clean Mode", icon: Briefcase },
                { id: "focus", label: "Focus", title: "Focus / ADHD Mode", icon: Brain },
                { id: "meeting", label: "Meeting", title: "Meeting Co-Pilot Mode", icon: Video },
              ] as const
            ).map(({ id, label, title, icon: Icon }) => {
              const active = activeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`mode-${id}`}
                  aria-pressed={active}
                  aria-label={title}
                  title={`${title} (Cmd+Shift+M)`}
                  onClick={() => handleModeChange(id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    active
                      ? id === "focus"
                        ? "bg-violet-500 text-slate-950"
                        : id === "meeting"
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-sky-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="toggle-low-power"
            aria-pressed={isLowPower}
            aria-label="Toggle Low-Power mode"
            title="Low-Power Mode (caps DPR to 1.0, disables blur & heavy animations)"
            onClick={handleToggleLowPower}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
              isLowPower
                ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                : "bg-slate-800/70 border-slate-700/60 text-slate-400 hover:text-white"
            }`}
          >
            <Zap className="w-3 h-3" />
            <span className="hidden xl:inline">Low-Power</span>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Open Spotlight Search and Command Palette"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden sm:inline text-[10px] font-mono px-1 py-0.5 rounded bg-slate-950/70 text-slate-400">
              ⌘K
            </kbd>
          </button>

          {/* Templates & Company-Type Tab Selector Popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "templates"}
              aria-haspopup="menu"
              aria-label="Templates and workspace profiles"
              onClick={() => setOpenMenu((m) => (m === "templates" ? "none" : "templates"))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-colors ${
                openMenu === "templates"
                  ? "bg-sky-500 text-slate-950"
                  : "os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-slate-200"
              }`}
              title="Open templates or switch company profile"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden md:inline">Templates</span>
            </button>

            {openMenu === "templates" && (
              <div
                role="menu"
                aria-label="Templates and company profiles"
                className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-80 z-50 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-2 space-y-2 vc-animate-pop"
              >
                <div className="px-1.5 pt-1 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                    Company Profile
                  </div>
                  <div role="tablist" aria-label="Company segment" className="flex flex-wrap gap-1">
                    {COMPANY_SEGMENT_OPTIONS.map((seg) => {
                      const active = activeSegment === seg.id;
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSelectSegment(seg.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                            active
                              ? "bg-sky-500/20 border-sky-400 text-sky-300"
                              : "bg-slate-900/70 border-slate-700 text-slate-400 hover:text-white"
                          }`}
                        >
                          {seg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenus();
                    onOpenNewWindow();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-semibold text-sky-400 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <AppWindow className="w-3.5 h-3.5" />
                    New Blank Workspace
                  </span>
                  <span className="text-[10px] font-mono opacity-80">Shift+N</span>
                </button>

                <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted flex items-center justify-between">
                  <span>Starter Templates</span>
                  <span className="text-violet-400">Open / Insert</span>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-0.5">
                  {BOARD_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex items-center gap-1.5 rounded-xl hover:bg-slate-500/15 transition-colors pr-1.5"
                    >
                      <button
                        type="button"
                        role="menuitem"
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
                        disabled={readOnly}
                        onClick={() => {
                          if (readOnly) return;
                          closeMenus();
                          onInsertTemplateHere(tpl.id);
                        }}
                        aria-label={`Insert ${tpl.name} into current board`}
                        title={readOnly ? "Read-only mode" : `Insert ${tpl.name} into current board`}
                        className="p-1.5 rounded-lg os-surface-btn bg-slate-800/80 hover:bg-sky-500/20 text-slate-400 hover:text-sky-400 disabled:opacity-40 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Zone 3 (Right): Opt-In XP Badge (Focus mode only), Peers, Meeting, Share & Control Center */}
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl">
          {showXpBadge && onOpenQuests && (
            <button
              type="button"
              onClick={onOpenQuests}
              aria-label="Open WASM Focus XP HUD"
              title="WASM Focus Engine XP & Achievements"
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
                    aria-pressed={isFollowing}
                    aria-label={
                      isFollowing
                        ? `Stop following ${peer.user.name}`
                        : `Follow ${peer.user.name}`
                    }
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
            onClick={() => {
              if (onOpenMeeting) {
                onOpenMeeting();
              } else {
                handleModeChange("meeting");
              }
            }}
            aria-label="Open Meeting Co-Pilot"
            title="Start or open Meeting Co-Pilot"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors border ${
              activeMode === "meeting"
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Meeting</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share workspace"
            title="Share workspace or manage read-only links"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors ${
              copied
                ? "bg-emerald-500 text-slate-950"
                : "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30"
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? "Copied!" : "Share"}</span>
          </button>

          {/* VeloCanvas Control Center */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "control"}
              aria-haspopup="menu"
              aria-label="Workspace control center"
              onClick={() => setOpenMenu((m) => (m === "control" ? "none" : "control"))}
              title="VeloCanvas Control Center"
              className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                openMenu === "control"
                  ? "bg-sky-500 text-slate-950"
                  : "os-surface-btn bg-slate-800/85 hover:bg-slate-700 text-slate-200"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {openCommentCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-sky-400" aria-hidden="true" />
              )}
            </button>

            {openMenu === "control" && (
              <div
                role="menu"
                aria-label="VeloCanvas control menu"
                className="absolute right-0 top-full mt-2.5 w-76 sm:w-80 z-50 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-3 space-y-3 vc-animate-pop max-h-[82vh] overflow-y-auto"
              >
                {/* Profile & Room Identity */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/40">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                      Active Workspace
                    </div>
                    <div className="text-xs font-mono os-text-primary truncate">{roomId}</div>
                  </div>
                  {editingName && !readOnly ? (
                    <input
                      autoFocus
                      type="text"
                      aria-label="Display name"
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
                      disabled={readOnly}
                      aria-label="Rename display name"
                      onClick={() => {
                        if (readOnly) return;
                        setNameDraft(localUser.name);
                        setEditingName(true);
                      }}
                      title={readOnly ? "Read-only mode" : "Click to rename your cursor"}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full os-surface-btn bg-slate-800/80 hover:bg-slate-700 text-[11px] os-text-primary disabled:opacity-60 shrink-0"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: localUser.color }}
                      />
                      <span className="max-w-[90px] truncate">{localUser.name}</span>
                    </button>
                  )}
                </div>

                {/* Quick Toggles Grid */}
                <div className="grid grid-cols-2 gap-1.5">
                  {onToggleTheme && (
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      aria-pressed={theme === "light"}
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

                  {!isCorporate && onToggleSound && (
                    <button
                      type="button"
                      onClick={onToggleSound}
                      aria-pressed={isSoundEnabled}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary transition-colors"
                    >
                      {isSoundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 os-text-muted shrink-0" />
                      )}
                      <span className="truncate">SFX: {isSoundEnabled ? "ON" : "OFF"}</span>
                    </button>
                  )}

                  {onToggleAutoShapeInk && (
                    <button
                      type="button"
                      disabled={readOnly}
                      aria-pressed={Boolean(autoShapeInk)}
                      onClick={onToggleAutoShapeInk}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary disabled:opacity-40 transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">Auto-Shape: {autoShapeInk ? "ON" : "OFF"}</span>
                    </button>
                  )}

                  {onToggleStylusOnlyInk && (
                    <button
                      type="button"
                      disabled={readOnly}
                      aria-pressed={Boolean(stylusOnlyInk)}
                      onClick={onToggleStylusOnlyInk}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700/80 text-xs font-medium os-text-primary disabled:opacity-40 transition-colors"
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
                    disabled={readOnly}
                    onClick={onUndo}
                    aria-label="Undo"
                    title="Undo (Cmd/Ctrl+Z)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700 text-[10px] os-text-primary disabled:opacity-40"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={onRedo}
                    aria-label="Redo"
                    title="Redo (Cmd/Ctrl+Shift+Z)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn bg-slate-800/75 hover:bg-slate-700 text-[10px] os-text-primary disabled:opacity-40"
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
                    aria-label="Zoom to fit"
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
                    aria-label="Start presentation"
                    title="Present Frames (Cmd/Ctrl+Enter)"
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10px]"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Present
                  </button>
                </div>

                {/* Rust/WASM Engine & Collaboration */}
                <div className="space-y-0.5">
                  <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                    WASM Engine &amp; Collaboration
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={readOnly}
                    onClick={() => {
                      closeMenus();
                      onAutoOrganizeBoard();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-slate-500/15 disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Auto-Organize DAG (WASM)
                  </button>
                  {onResolveOverlaps && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={readOnly}
                      onClick={() => {
                        closeMenus();
                        onResolveOverlaps();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-slate-500/15 disabled:opacity-40"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Resolve Overlaps (WASM)
                    </button>
                  )}
                  {onPropagateDataFlow && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={readOnly}
                      onClick={() => {
                        closeMenus();
                        onPropagateDataFlow();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-emerald-400 hover:bg-slate-500/15 disabled:opacity-40"
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5" />
                      Run Live Data-Flow (WASM)
                    </button>
                  )}
                  {onOpenInsights && (
                    <button
                      type="button"
                      role="menuitem"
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
                      role="menuitem"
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
                      role="menuitem"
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
                      role="menuitem"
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
                      role="menuitem"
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
                      role="menuitem"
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
                      role="menuitem"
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
                    role="menuitem"
                    disabled={readOnly}
                    onClick={() => {
                      closeMenus();
                      onImportJson();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15 disabled:opacity-40"
                  >
                    <Upload className="w-3.5 h-3.5 text-sky-400" />
                    Import Backup (.json)
                  </button>
                  {onCopyViewOnlyLink && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMenus();
                        onCopyViewOnlyLink();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-400" />
                      Share Read-Only Link
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenus();
                      onSwitchToMobile();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    Mobile Companion Studio
                  </button>
                  {!isCorporate && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={readOnly}
                      onClick={() => {
                        closeMenus();
                        onSpawnStressTest();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-amber-500/15 disabled:opacity-40"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Spawn 10k Stress Test (WASM)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
