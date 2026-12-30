"use client";

import React, { useState } from "react";
import type { CompanySegment, ConnectionStatus, PeerAwarenessState } from "@velocanvas/sync";
import {
  Activity,
  AppWindow,
  Check,
  CheckSquare,
  ExternalLink,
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
  Sparkles,
  Sun,
  Undo2,
  Video,
  Volume2,
  VolumeX,
  Wand2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { BOARD_TEMPLATES, type TemplateId } from "../canvas/templates";
import { useModeStore, type WorkspaceMode } from "../stores/useModeStore";
import { PairMobileModal } from "./companion/PairMobileModal";
import { ThemeToggle } from "./ThemeToggle";
import { AccountMenuButton } from "./auth/AccountMenuButton";
import { BrandHeader } from "./topbar/BrandHeader";
import { ExportShareMenu } from "./topbar/ExportShareMenu";
import { ModeSwitcherBar } from "./topbar/ModeSwitcherBar";
import { PeerPresenceBar } from "./topbar/PeerPresenceBar";

const COMPANY_SEGMENT_OPTIONS: { id: CompanySegment; label: string }[] = [
  { id: "sales", label: "Sales" },
  { id: "engineering", label: "Engineering" },
  { id: "product_ops", label: "Product/Ops" },
  { id: "agencies", label: "Agencies" },
  { id: "regulated_enterprise", label: "Enterprise" },
];

export interface TopBarProps {
  roomId: string;
  boardId?: string;
  brandName?: string;
  brandLogoUrl?: string;
  brandAccentColor?: string;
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
  onOpenCommandPalette?: () => void;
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
  onOpenImportModal?: () => void;
  onExportSlides?: () => void;
  onBringEveryoneToMe?: () => void;
  onToggleWorkshopTimer?: () => void;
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
  variableCount?: number;
  variableDrawerOpen?: boolean;
  onToggleVariablesDrawer?: () => void;
  onOpenTimeTravel?: () => void;
  onPropagateDataFlow?: () => void;
  autoShapeInk?: boolean;
  onToggleAutoShapeInk?: () => void;
  stylusOnlyInk?: boolean;
  onToggleStylusOnlyInk?: () => void;
  onCopyViewOnlyLink?: () => void;
  theme?: "dark" | "light" | "amoled";
  onToggleTheme?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  level?: number;
  totalXp?: number;
  onOpenQuests?: () => void;
  headerRef?: React.RefObject<HTMLElement | null>;
}

export function TopBar({
  roomId,
  boardId,
  brandName,
  brandLogoUrl,
  brandAccentColor,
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
  onOpenCommandPalette,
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
  onOpenImportModal,
  onExportSlides,
  onBringEveryoneToMe,
  onToggleWorkshopTimer,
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
  variableCount = 0,
  variableDrawerOpen = false,
  onToggleVariablesDrawer,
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
  headerRef,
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
  const [pairModalOpen, setPairModalOpen] = useState(false);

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
        <button
          type="button"
          aria-label="Close open menu"
          tabIndex={-1}
          className="fixed inset-0 z-[var(--vc-z-popover-backdrop)] cursor-default bg-transparent border-0 p-0"
          onClick={(e) => {
            e.stopPropagation();
            closeMenus();
          }}
        />
      )}

      <header
        ref={headerRef}
        role="banner"
        aria-label="VeloCanvas Workspace Bar"
        onPointerDown={(e) => e.stopPropagation()}
        className={`fixed top-3 left-3 right-3 ${
          openMenu !== "none" ? "z-[var(--vc-z-popover)]" : "z-[var(--vc-z-hud)]"
        } flex items-center justify-between gap-1.5 pointer-events-none flex-wrap lg:flex-nowrap`}
      >
        {/* Zone 1 (Left): Brand, Sync, Read-Only Badge & Tasks */}
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl shrink-0">
          <BrandHeader
            brandName={brandName}
            brandLogoUrl={brandLogoUrl}
            brandAccentColor={brandAccentColor}
          />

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

          <div className="w-px h-4 os-divider" />

          <button
            type="button"
            onClick={onToggleTaskMode}
            aria-pressed={taskModeOpen}
            aria-label="Toggle Task Mode drawer"
            title="Toggle Task Mode (T)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all ${
              taskModeOpen
                ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
                : "os-surface-btn hover:bg-[var(--vc-surface-hover)] text-emerald-500 dark:text-emerald-300"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tasks</span>
            {openTaskCount > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 rounded-full ${
                  taskModeOpen ? "bg-slate-950/20 text-slate-950" : "bg-emerald-500/20 text-emerald-500 dark:text-emerald-400"
                }`}
              >
                {openTaskCount}
              </span>
            )}
          </button>
        </div>

        {/* Zone 2 (Center): 4-Mode Toggle (3 Modes + Orthogonal Low-Power), Search & Boards */}
        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl shrink-0">
          <ModeSwitcherBar
            activeMode={activeMode}
            isLowPower={isLowPower}
            onChangeMode={handleModeChange}
            onToggleLowPower={handleToggleLowPower}
          />

          <button
            type="button"
            onClick={onOpenCommandPalette ?? onOpenSearch}
            aria-label="Open Spotlight Search and Command Palette"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl os-surface-btn text-xs os-text-primary transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
            <span className="hidden xl:inline">Search</span>
            <kbd className="hidden sm:inline text-[10px] font-mono px-1 py-0.5 rounded bg-[var(--vc-surface)] border border-[var(--vc-border)] os-text-muted">
              ⌘K
            </kbd>
          </button>

          {onToggleVariablesDrawer && (
            <button
              type="button"
              onClick={onToggleVariablesDrawer}
              aria-pressed={variableDrawerOpen}
              aria-label={`Board variables (${variableCount})`}
              title="Board Variables (fx)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-semibold transition-colors shrink-0 ${
                variableDrawerOpen
                  ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-sm"
                  : "os-surface-btn os-text-primary hover:bg-[var(--vc-surface-hover)]"
              }`}
            >
              <span className="font-mono italic text-[11px] leading-none" aria-hidden="true">
                fx
              </span>
              {variableCount > 0 && (
                <span
                  className={`text-[10px] font-mono px-1.5 rounded-full leading-tight ${
                    variableDrawerOpen
                      ? "bg-slate-950/20 text-[var(--vc-accent-contrast)]"
                      : "bg-[var(--vc-accent)]/20 text-[var(--vc-accent)]"
                  }`}
                >
                  {variableCount}
                </span>
              )}
            </button>
          )}

          {/* Templates & Company-Type Tab Selector Popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "templates"}
              aria-haspopup="menu"
              aria-label="Templates and workspace profiles"
              onClick={() => setOpenMenu((m) => (m === "templates" ? "none" : "templates"))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-medium transition-colors ${
                openMenu === "templates"
                  ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                  : "os-surface-btn os-text-primary"
              }`}
              title="Open templates or switch company profile"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden xl:inline">Templates</span>
            </button>

            {openMenu === "templates" && (
              <div
                role="menu"
                aria-label="Templates and company profiles"
                data-wheel-trap="true"
                className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-80 z-[var(--vc-z-popover)] rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-2 space-y-2 vc-animate-pop"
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
                              ? "bg-sky-500/20 border-sky-400 text-sky-400"
                              : "bg-[var(--vc-surface-elevated)] border-[var(--vc-border)] os-text-muted hover:text-[var(--vc-text)]"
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

                <div
                  data-wheel-trap="true"
                  className="max-h-60 overflow-y-auto overscroll-contain space-y-0.5"
                >
                  {BOARD_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex items-center gap-1.5 rounded-xl hover:bg-[var(--vc-surface-hover)] transition-colors pr-1.5"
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
                        className="p-1.5 rounded-lg os-surface-btn os-text-muted hover:text-[var(--vc-accent)] disabled:opacity-40 shrink-0"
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
        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-xl shrink-0">
          <PeerPresenceBar
            peers={peers}
            followingPeerId={followingPeerId}
            onToggleFollowPeer={onToggleFollowPeer}
            showXpBadge={showXpBadge}
            level={level}
            totalXp={totalXp}
            onOpenQuests={onOpenQuests}
          />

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
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-semibold transition-colors border ${
              activeMode === "meeting"
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 dark:text-emerald-300 border-emerald-500/30"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Meeting</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share workspace"
            title="Share workspace or manage read-only links"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-semibold transition-colors ${
              copied
                ? "bg-emerald-500 text-slate-950"
                : "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-500 dark:text-indigo-400 border border-indigo-500/30"
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">{copied ? "Copied" : "Share"}</span>
          </button>

          <ThemeToggle variant="icon" />
          <AccountMenuButton compact />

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
                  ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                  : "os-surface-btn os-text-primary"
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
                data-wheel-trap="true"
                className="absolute right-0 top-full mt-2.5 w-76 sm:w-80 z-[var(--vc-z-popover)] rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-3 space-y-3 vc-animate-pop max-h-[82vh] overflow-y-auto overscroll-contain"
              >
                {/* Profile & Room Identity */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--vc-border)]">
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
                      className="w-28 bg-[var(--vc-surface)] border border-[var(--vc-accent)] rounded-lg px-2 py-1 text-xs os-text-primary outline-none"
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full os-surface-btn text-[11px] os-text-primary disabled:opacity-60 shrink-0"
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
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn text-xs font-medium os-text-primary transition-colors"
                    >
                      {theme === "dark" || theme === "amoled" ? (
                        <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      )}
                      <span className="truncate">{theme === "light" ? "Dark Mode" : "Light Mode"}</span>
                    </button>
                  )}

                  {!isCorporate && onToggleSound && (
                    <button
                      type="button"
                      onClick={onToggleSound}
                      aria-pressed={isSoundEnabled}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn text-xs font-medium os-text-primary transition-colors"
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
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn text-xs font-medium os-text-primary disabled:opacity-40 transition-colors"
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
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl os-surface-btn text-xs font-medium os-text-primary disabled:opacity-40 transition-colors"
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
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn text-[10px] os-text-primary disabled:opacity-40"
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
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn text-[10px] os-text-primary disabled:opacity-40"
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
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl os-surface-btn text-[10px] os-text-primary"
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
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)] font-semibold text-[10px]"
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
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-[var(--vc-surface-hover)] disabled:opacity-40"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-400 hover:bg-[var(--vc-surface-hover)] disabled:opacity-40"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-emerald-400 hover:bg-[var(--vc-surface-hover)] disabled:opacity-40"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-sky-400 hover:bg-[var(--vc-surface-hover)]"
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
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-violet-400 hover:bg-[var(--vc-surface-hover)]"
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
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-[var(--vc-surface-hover)]"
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

                <ExportShareMenu
                  roomId={roomId}
                  readOnly={readOnly}
                  isCorporate={isCorporate}
                  onClose={closeMenus}
                  onExportMarkdown={onExportMarkdown}
                  onExportSvg={onExportSvg}
                  onExportPng={onExportPng}
                  onExportJson={onExportJson}
                  onImportJson={onImportJson}
                  onOpenImportModal={onOpenImportModal}
                  onExportSlides={onExportSlides}
                  onBringEveryoneToMe={onBringEveryoneToMe}
                  onToggleWorkshopTimer={onToggleWorkshopTimer}
                  onCopyViewOnlyLink={onCopyViewOnlyLink}
                  onPairPhone={() => setPairModalOpen(true)}
                  onSwitchToMobile={onSwitchToMobile}
                  onSpawnStressTest={onSpawnStressTest}
                />
              </div>
            )}
          </div>
        </div>
      </header>

      <PairMobileModal
        open={pairModalOpen}
        boardId={boardId}
        roomId={roomId}
        onClose={() => setPairModalOpen(false)}
      />
    </>
  );
}
