"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Layers,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  Tablet,
  X,
  Zap,
} from "lucide-react";

type ThemeMode = "dark" | "light" | "amoled";

interface DevicePreset {
  id: "iphone-15-pro" | "pixel-8a" | "ipad-air" | "desktop";
  label: string;
  width: number;
  height: number;
  safeArea: string;
}

const DEFAULT_DEVICE_PRESET: DevicePreset = {
  id: "desktop",
  label: "Desktop",
  width: 1440,
  height: 900,
  safeArea: "0/0px",
};

const DEVICE_PRESETS: readonly DevicePreset[] = [
  { id: "iphone-15-pro", label: "iPhone 15 Pro", width: 393, height: 852, safeArea: "59/34px" },
  { id: "pixel-8a", label: "Pixel 8a", width: 412, height: 915, safeArea: "32/24px" },
  { id: "ipad-air", label: "iPad Air", width: 820, height: 1180, safeArea: "24/20px" },
  DEFAULT_DEVICE_PRESET,
];

function detectTheme(): ThemeMode {
  if (typeof document === "undefined") return "dark";
  const root = document.documentElement;
  if (root.classList.contains("light")) return "light";
  if (root.classList.contains("amoled")) return "amoled";
  return "dark";
}

function applyTheme(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("light", "amoled", "dark");
  if (mode === "light") {
    root.classList.add("light");
  } else if (mode === "amoled") {
    root.classList.add("dark", "amoled");
  } else {
    root.classList.add("dark");
  }
}

function inferDevicePreset(width: number): DevicePreset["id"] {
  if (width <= 402) return "iphone-15-pro";
  if (width < 640) return "pixel-8a";
  if (width < 1100) return "ipad-air";
  return "desktop";
}

function PresetIcon({ id }: { id: DevicePreset["id"] }) {
  if (id === "desktop") return <Monitor className="w-3 h-3 shrink-0" />;
  if (id === "ipad-air") return <Tablet className="w-3 h-3 shrink-0" />;
  return <Smartphone className="w-3 h-3 shrink-0" />;
}

export function UiDevInspector() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [fps, setFps] = useState(60);
  const [domCount, setDomCount] = useState(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0, dpr: 1 });
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [lowPower, setLowPower] = useState(false);
  const [previewPreset, setPreviewPreset] = useState<DevicePreset["id"]>("desktop");

  const frameCountRef = useRef(0);
  const lastSampleRef = useRef(0);

  // Mount & check ?devui=1 query parameter
  useEffect(() => {
    setMounted(true);
    setTheme(detectTheme());
    setLowPower(document.documentElement.classList.contains("low-power"));

    const width = window.innerWidth;
    setViewport({ width, height: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    setPreviewPreset(inferDevicePreset(width));

    const params = new URLSearchParams(window.location.search);
    if (params.get("devui") === "1") {
      setOpen(true);
    }
  }, []);

  // Global Ctrl+Shift+D toggle
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Sample viewport dimensions while mounted
  useEffect(() => {
    if (!open) return;
    const syncViewport = () => {
      const width = window.innerWidth;
      setViewport({ width, height: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    };
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, [open]);

  // Sample live FPS & DOM node count only while inspector is open
  useEffect(() => {
    if (!open) return;
    frameCountRef.current = 0;
    lastSampleRef.current = performance.now();

    let rafId = 0;
    const tick = (now: number) => {
      frameCountRef.current += 1;
      const elapsed = now - lastSampleRef.current;
      if (elapsed >= 500) {
        const currentFps = Math.round((frameCountRef.current * 1000) / elapsed);
        setFps(currentFps);
        frameCountRef.current = 0;
        lastSampleRef.current = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    const updateDomCount = () => {
      setDomCount(document.getElementsByTagName("*").length);
    };
    updateDomCount();
    const domInterval = window.setInterval(updateDomCount, 1000);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(domInterval);
    };
  }, [open]);

  const handleSelectTheme = useCallback((next: ThemeMode) => {
    applyTheme(next);
    setTheme(next);
  }, []);

  const handleToggleLowPower = useCallback(() => {
    setLowPower((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("low-power", next);
      return next;
    });
  }, []);

  if (!mounted || !open) return null;

  const activePreset =
    DEVICE_PRESETS.find((preset) => preset.id === previewPreset) ?? DEFAULT_DEVICE_PRESET;
  const fpsTone =
    fps >= 50
      ? "text-[var(--vc-success)]"
      : fps >= 30
        ? "text-[var(--vc-warning)]"
        : "text-[var(--vc-danger)]";
  const domTone =
    domCount <= 900
      ? "text-[var(--vc-success)]"
      : domCount <= 1600
        ? "text-[var(--vc-warning)]"
        : "text-[var(--vc-danger)]";

  return (
    <aside
      aria-label="VeloCanvas UI Developer Inspector"
      className="fixed bottom-4 right-4 z-[990] w-[288px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)] shadow-[var(--vc-shadow-popover)] backdrop-blur-md text-xs select-none"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)]">
        <div className="flex items-center gap-1.5 font-semibold tracking-tight">
          <Activity className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
          <span>UI Dev Inspector</span>
          <span className="ml-1 rounded bg-[var(--vc-surface-elevated)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--vc-text-muted)]">
            Ctrl+Shift+D
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={collapsed ? "Expand inspector" : "Collapse inspector"}
            onClick={() => setCollapsed((prev) => !prev)}
            className="rounded p-1 text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            aria-label="Close UI Dev Inspector"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-3">
          {/* Live Telemetry */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)]">
                Frame Rate
              </div>
              <div className={`font-mono text-sm font-semibold ${fpsTone}`}>{fps} FPS</div>
            </div>
            <div className="rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)]">
                <Layers className="w-2.5 h-2.5" />
                <span>DOM Nodes</span>
              </div>
              <div className={`font-mono text-sm font-semibold ${domTone}`}>{domCount}</div>
            </div>
          </div>

          {/* Viewport & Device Preset Preview Badge */}
          <div className="rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)]">
                Viewport
              </span>
              <span className="font-mono text-[11px]">
                {viewport.width}×{viewport.height} @{viewport.dpr.toFixed(1)}x
              </span>
            </div>

            <div className="flex items-center justify-between rounded bg-[var(--vc-surface)] px-2 py-1 border border-[var(--vc-border)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--vc-accent)]">
                <PresetIcon id={activePreset.id} />
                <span>{activePreset.label}</span>
              </span>
              <span className="font-mono text-[10px] text-[var(--vc-text-muted)]">
                {activePreset.width}×{activePreset.height} · SA {activePreset.safeArea}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1">
              {DEVICE_PRESETS.map((preset) => {
                const selected = preset.id === previewPreset;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPreviewPreset(preset.id)}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] border transition-colors ${
                      selected
                        ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold"
                        : "border-[var(--vc-border)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                    }`}
                  >
                    <PresetIcon id={preset.id} />
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme & Low-Power Toggles */}
          <div className="space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)]">
              Theme Mode
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => handleSelectTheme("dark")}
                className={`flex items-center justify-center gap-1 rounded-[var(--vc-radius-sm)] border px-2 py-1.5 text-[11px] ${
                  theme === "dark"
                    ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold"
                    : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTheme("light")}
                className={`flex items-center justify-center gap-1 rounded-[var(--vc-radius-sm)] border px-2 py-1.5 text-[11px] ${
                  theme === "light"
                    ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold"
                    : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTheme("amoled")}
                className={`flex items-center justify-center gap-1 rounded-[var(--vc-radius-sm)] border px-2 py-1.5 text-[11px] ${
                  theme === "amoled"
                    ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold"
                    : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Smartphone className="w-3 h-3" />
                <span>OLED</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleLowPower}
              className={`w-full flex items-center justify-between rounded-[var(--vc-radius-sm)] border px-2.5 py-1.5 text-[11px] transition-colors ${
                lowPower
                  ? "border-[var(--vc-warning)] bg-[var(--vc-surface-elevated)] text-[var(--vc-warning)] font-semibold"
                  : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3 h-3" />
                <span>Low-Power Mode</span>
              </span>
              <span className="font-mono text-[10px]">{lowPower ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
