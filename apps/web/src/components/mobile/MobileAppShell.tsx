"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  Mic,
  Monitor,
  Smartphone,
  Target,
  Wifi,
  WifiOff,
} from "lucide-react";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenuButton } from "../auth/AccountMenuButton";
import { MobileInstallPrompt } from "./MobileInstallPrompt";

export type MobileSyncTone = "synced" | "syncing" | "offline";

export interface MobileAppShellProps {
  title?: string;
  syncStatus?: MobileSyncTone;
  /** Target desktop route when user taps "Desktop View" (e.g. `/room/abc` or `/`) */
  desktopHref?: string;
  /** Optional override instead of navigating via cookie */
  onSwitchToDesktop?: () => void;
  /** Optional active board room id to preserve across bottom tabs */
  roomId?: string;
  /** Optional header right slot */
  headerRight?: React.ReactNode;
  /** Hide install banner on full-bleed views like teleprompter */
  hideInstallBanner?: boolean;
  /** Optional AMOLED black theme hint (used on call teleprompter remote) */
  amoled?: boolean;
  children: React.ReactNode;
}

interface NavTab {
  id: "board" | "capture" | "focus" | "remote";
  label: string;
  href: string;
  match: (pathname: string) => boolean;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

const DESKTOP_PREF_COOKIE = "vc_device_pref=desktop; Path=/; Max-Age=31536000; SameSite=Lax";

function resolveDefaultDesktopHref(pathname: string): string {
  if (pathname.startsWith("/m/room/")) {
    return pathname.slice(2);
  }
  if (pathname === "/m/demo") return "/demo";
  if (pathname === "/m/boards") return "/dashboard";
  return "/";
}

/**
 * Shared mobile PWA application shell:
 * - `100dvh` + `env(safe-area-inset-*)` notch/Dynamic Island/gesture-bar safe
 * - Compact header with ThemeToggle, AccountMenuButton, sync pill, Install CTA & Desktop View override
 * - Semantic `--vc-*` tokens across Light, Dark, and AMOLED themes
 * - 4-tab bottom NavigationBar with >= 44x44px touch targets
 */
export function MobileAppShell({
  title = "VeloCanvas",
  syncStatus,
  desktopHref,
  onSwitchToDesktop,
  roomId,
  headerRight,
  hideInstallBanner = false,
  amoled = false,
  children,
}: MobileAppShellProps) {
  const pathname = usePathname() || "/m";
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const effectiveSync: MobileSyncTone = syncStatus ?? (online ? "synced" : "offline");
  const targetDesktop = desktopHref ?? resolveDefaultDesktopHref(pathname);

  const handleDesktopView = useCallback(() => {
    if (typeof document !== "undefined") {
      document.cookie = DESKTOP_PREF_COOKIE;
    }
    if (onSwitchToDesktop) {
      onSwitchToDesktop();
      return;
    }
    if (typeof window !== "undefined") {
      window.location.assign(targetDesktop);
    }
  }, [onSwitchToDesktop, targetDesktop]);

  const boardHref = roomId ? `/m/room/${encodeURIComponent(roomId)}` : "/m";
  const captureHref = roomId ? `/m/capture?room=${encodeURIComponent(roomId)}` : "/m/capture";
  const focusHref = roomId ? `/m/focus?room=${encodeURIComponent(roomId)}` : "/m/focus";
  const remoteHref = roomId ? `/m/remote?room=${encodeURIComponent(roomId)}` : "/m/remote";

  const tabs: readonly NavTab[] = [
    {
      id: "board",
      label: "Board",
      href: boardHref,
      match: (p) => p === "/m" || p === "/m/boards" || p.startsWith("/m/room/"),
      icon: LayoutGrid,
    },
    {
      id: "capture",
      label: "Capture",
      href: captureHref,
      match: (p) => p.startsWith("/m/capture"),
      icon: Mic,
    },
    {
      id: "focus",
      label: "Focus",
      href: focusHref,
      match: (p) => p.startsWith("/m/focus"),
      icon: Target,
    },
    {
      id: "remote",
      label: "PC Remote",
      href: remoteHref,
      match: (p) => p.startsWith("/m/remote") || p.startsWith("/m/pair"),
      icon: Smartphone,
    },
  ];

  const syncLabel =
    effectiveSync === "synced"
      ? "Synced"
      : effectiveSync === "syncing"
        ? "Syncing"
        : "Offline";
  const syncColor =
    effectiveSync === "synced"
      ? "text-[var(--vc-success)] border-[var(--vc-border)]"
      : effectiveSync === "syncing"
        ? "text-[var(--vc-warning)] border-[var(--vc-border)]"
        : "text-[var(--vc-danger)] border-[var(--vc-danger)]";

  return (
    <div
      className={`vc-mobile-shell flex flex-col w-full overflow-hidden ${
        amoled ? "bg-black text-zinc-50" : "bg-[var(--vc-bg)] text-[var(--vc-text)]"
      }`}
    >
      {/* Compact Safe-Area Top Header (no overflow-hidden so AccountMenu popover renders cleanly) */}
      <header
        className={`relative z-30 shrink-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-[var(--vc-border)] ${
          amoled ? "bg-black" : "bg-[var(--vc-surface)]"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <Link
            href="/m"
            className="text-sm font-bold tracking-tight truncate min-h-[44px] inline-flex items-center text-[var(--vc-text)]"
          >
            {title}
          </Link>
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-1 rounded-full border bg-[var(--vc-surface-elevated)] px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${syncColor}`}
          >
            {effectiveSync === "offline" ? (
              <WifiOff className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Wifi className="w-3 h-3" aria-hidden="true" />
            )}
            <span className="hidden xs:inline sm:inline">{syncLabel}</span>
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {headerRight}
          <MobileInstallPrompt compact />
          <ThemeToggle variant="icon" className="min-h-[44px] min-w-[44px]" />
          <AccountMenuButton compact />
          <button
            type="button"
            onClick={handleDesktopView}
            aria-label="Switch to Desktop View"
            title="Switch to Desktop View"
            className="h-11 w-11 sm:w-auto sm:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-medium text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Desktop</span>
          </button>
        </div>
      </header>

      {!hideInstallBanner && <MobileInstallPrompt />}

      {/* Main Content Region */}
      <main className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
        {children}
      </main>

      {/* Bottom 4-Tab Navigation Bar (>= 44x44px touch targets) */}
      <nav
        aria-label="Mobile workspace navigation"
        className={`relative z-20 shrink-0 grid grid-cols-4 border-t border-[var(--vc-border)] ${
          amoled ? "bg-black" : "bg-[var(--vc-surface)]"
        }`}
      >
        {tabs.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`min-h-[52px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? "text-[var(--vc-accent)]"
                  : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-full">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
