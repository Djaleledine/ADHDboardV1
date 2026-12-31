"use client";

import { useEffect, useState } from "react";

/**
 * Formats keyboard shortcut labels safely for SSR and desktop platforms.
 * Returns a neutral label (`Ctrl`) on SSR/Windows/Linux and switches to `⌘` on macOS after mount.
 */
export function formatShortcut(combo: string, isMac: boolean): string {
  if (isMac) {
    return combo
      .replace(/CmdOrCtrl\+/gi, "⌘")
      .replace(/Ctrl\+/gi, "⌘")
      .replace(/Shift\+/gi, "⇧")
      .replace(/Alt\+/gi, "⌥");
  }
  return combo
    .replace(/CmdOrCtrl\+/gi, "Ctrl+")
    .replace(/Cmd\+/gi, "Ctrl+")
    .replace(/⌘/g, "Ctrl ");
}

export function useShortcutLabel(combo: string): string {
  const [label, setLabel] = useState(() => formatShortcut(combo, false));

  useEffect(() => {
    const platform =
      (typeof navigator !== "undefined" &&
        ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
          ?.platform ||
          navigator.platform ||
          navigator.userAgent)) ||
      "";
    const isMac = /mac/i.test(platform);
    setLabel(formatShortcut(combo, isMac));
  }, [combo]);

  return label;
}
