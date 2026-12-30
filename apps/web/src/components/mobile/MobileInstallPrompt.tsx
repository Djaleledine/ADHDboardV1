"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, PlusSquare, Share, X } from "lucide-react";
import { MobileBottomSheet } from "./MobileBottomSheet";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "vc_mobile_install_dismissed";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const matchStandalone = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return matchStandalone || iosStandalone;
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

export interface MobileInstallPromptProps {
  /** Render compact inline button mode (e.g. inside header) */
  compact?: boolean;
  /** Controlled open trigger from header button */
  forceShowIosSheet?: boolean;
  onDismissIosSheet?: () => void;
}

/**
 * Install prompt for Android Chrome (`beforeinstallprompt` 1-tap install) and
 * iOS Safari (guided "Tap Share -> Add to Home Screen" sheet).
 * Automatically hides when already running in standalone installed PWA mode.
 */
export function MobileInstallPrompt({
  compact = false,
  forceShowIosSheet = false,
  onDismissIosSheet,
}: MobileInstallPromptProps) {
  const [mounted, setMounted] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosSheetOpen, setIosSheetOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStandalone(isStandaloneMode());
    setIos(isIosSafari());
    try {
      setDismissed(window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1");
    } catch {
      // Ignore storage access errors in restricted private browsing
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setStandalone(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (forceShowIosSheet) setIosSheetOpen(true);
  }, [forceShowIosSheet]);

  const handleInstallClick = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") {
        setStandalone(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setIosSheetOpen(true);
  }, [deferredPrompt]);

  const handleDismiss = useCallback(() => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleCloseSheet = useCallback(() => {
    setIosSheetOpen(false);
    onDismissIosSheet?.();
  }, [onDismissIosSheet]);

  if (!mounted || standalone) return null;

  const canOfferInstall = deferredPrompt !== null || ios;

  if (compact) {
    if (!canOfferInstall && !forceShowIosSheet) return null;
    return (
      <>
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          aria-label="Install VeloCanvas app"
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)] text-xs font-semibold hover:bg-[var(--vc-surface-hover)] shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>

        <MobileBottomSheet
          open={iosSheetOpen}
          title="Install VeloCanvas"
          subtitle="Offline Rust/WASM board on your home screen"
          onClose={handleCloseSheet}
        >
          <IosInstallSteps />
        </MobileBottomSheet>
      </>
    );
  }

  if (dismissed || !canOfferInstall) return null;

  return (
    <>
      <div className="mx-3 my-2 flex items-center justify-between gap-2 rounded-[var(--vc-radius-lg)] border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]">
        <div className="min-w-0">
          <div className="font-semibold truncate">Install VeloCanvas App</div>
          <div className="text-[11px] text-[var(--vc-text-muted)] truncate">
            {deferredPrompt
              ? "Fast offline access & OS share target"
              : "Add to Home Screen for full-screen mode"}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[var(--vc-radius-md)] text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <MobileBottomSheet
        open={iosSheetOpen}
        title="Add VeloCanvas to Home Screen"
        subtitle="Zero app-store download • Full offline Rust/WASM engine"
        onClose={handleCloseSheet}
      >
        <IosInstallSteps />
      </MobileBottomSheet>
    </>
  );
}

function IosInstallSteps() {
  return (
    <ol className="space-y-3 text-sm">
      <li className="flex items-start gap-3 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]">
          <Share className="w-4 h-4" />
        </span>
        <div>
          <div className="font-semibold">1. Tap the Share button</div>
          <p className="text-xs text-[var(--vc-text-muted)] mt-0.5">
            Find the Share icon in Safari&apos;s bottom toolbar (or top bar on iPadOS).
          </p>
        </div>
      </li>
      <li className="flex items-start gap-3 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]">
          <PlusSquare className="w-4 h-4" />
        </span>
        <div>
          <div className="font-semibold">2. Tap &ldquo;Add to Home Screen&rdquo;</div>
          <p className="text-xs text-[var(--vc-text-muted)] mt-0.5">
            Scroll the share sheet and confirm &ldquo;Add&rdquo; in the top-right corner.
          </p>
        </div>
      </li>
    </ol>
  );
}
