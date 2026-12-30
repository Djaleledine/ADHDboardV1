"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sparkles, Sun } from "lucide-react";
import {
  applyThemeClass,
  readInitialTheme,
  useModeStore,
  type ThemeMode,
} from "../stores/useModeStore";

export interface ThemeToggleProps {
  variant?: "icon" | "pill";
  className?: string;
}

const THEME_CYCLE: readonly ThemeMode[] = ["dark", "light", "amoled"];

const THEME_META: Record<
  ThemeMode,
  {
    label: string;
    nextLabel: string;
    Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  }
> = {
  dark: { label: "Dark", nextLabel: "Light", Icon: Moon },
  light: { label: "Light", nextLabel: "AMOLED", Icon: Sun },
  amoled: { label: "AMOLED", nextLabel: "Dark", Icon: Sparkles },
};

export function ThemeToggle({ variant = "icon", className = "" }: ThemeToggleProps) {
  const theme = useModeStore((s) => s.theme);
  const setTheme = useModeStore((s) => s.setTheme);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readInitialTheme();
    applyThemeClass(initial);
    if (useModeStore.getState().theme !== initial) {
      useModeStore.setState({ theme: initial });
    }
    setMounted(true);
  }, []);

  const activeTheme: ThemeMode = mounted ? theme : "dark";

  const handleCycle = () => {
    const idx = THEME_CYCLE.indexOf(activeTheme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]!;
    setTheme(next);
  };

  if (variant === "pill") {
    return (
      <div
        role="group"
        aria-label="Theme selector"
        className={`inline-flex items-center gap-0.5 rounded-full border p-0.5 ${className}`}
        style={{
          backgroundColor: "var(--vc-surface-elevated)",
          borderColor: "var(--vc-border)",
        }}
      >
        {THEME_CYCLE.map((mode) => {
          const { label, Icon } = THEME_META[mode];
          const isActive = activeTheme === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode)}
              aria-pressed={isActive}
              aria-label={`Switch theme to ${label}`}
              title={`${label} theme`}
              className="inline-flex min-h-[32px] sm:min-h-[28px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2"
              style={
                isActive
                  ? {
                      backgroundColor: "var(--vc-accent)",
                      color: "var(--vc-accent-contrast)",
                    }
                  : {
                      color: "var(--vc-text-muted)",
                    }
              }
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const { label, nextLabel, Icon } = THEME_META[activeTheme];
  const ariaLabel = `Theme: ${label}. Click to switch to ${nextLabel}.`;

  return (
    <button
      type="button"
      onClick={handleCycle}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`inline-flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 ${className}`}
      style={{
        backgroundColor: "var(--vc-surface-elevated)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text)",
      }}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
