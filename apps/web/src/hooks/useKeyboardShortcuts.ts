"use client";

import { useEffect } from "react";
import type { ToolMode } from "../components/Toolbar";

interface KeyboardShortcutHandlers {
  onSetTool: (tool: ToolMode) => void;
  onOpenCommandPalette: () => void;
  onToggleTaskMode: () => void;
  onToggleSnapToGrid: () => void;
  onOpenNewWindow: () => void;
  onDuplicateSelected: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected: () => void;
  onZoomToFit: () => void;
  onResetZoom: () => void;
  onStartPresentation: () => void;
  onEscape: () => void;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handlers.onOpenCommandPalette();
        return;
      }

      if (mod && e.key === "Enter") {
        e.preventDefault();
        handlers.onStartPresentation();
        return;
      }

      if (e.key === "Escape") {
        handlers.onEscape();
        return;
      }

      if (isTyping) return;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handlers.onRedo();
        else handlers.onUndo();
        return;
      }

      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handlers.onDuplicateSelected();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handlers.onDeleteSelected();
        return;
      }

      if (e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handlers.onOpenNewWindow();
        return;
      }

      if (e.shiftKey && (e.code === "Digit1" || e.key === "!")) {
        e.preventDefault();
        handlers.onZoomToFit();
        return;
      }

      if (e.shiftKey && (e.code === "Digit0" || e.key === ")")) {
        e.preventDefault();
        handlers.onResetZoom();
        return;
      }

      switch (e.key.toLowerCase()) {
        case "v":
          handlers.onSetTool("select");
          break;
        case "h":
          handlers.onSetTool("pan");
          break;
        case "a":
          handlers.onSetTool("arrow");
          break;
        case "d":
          handlers.onSetTool("ink");
          break;
        case "s":
          handlers.onSetTool("sticky");
          break;
        case "m":
          handlers.onSetTool("markdown");
          break;
        case "l":
          handlers.onSetTool("checklist");
          break;
        case "w":
          handlers.onSetTool("miniapp");
          break;
        case "p":
          handlers.onSetTool("pdf");
          break;
        case "i":
          handlers.onSetTool("video");
          break;
        case "c":
          handlers.onSetTool("code");
          break;
        case "k":
          handlers.onSetTool("kanban");
          break;
        case "f":
          handlers.onSetTool("frame");
          break;
        case "t":
          handlers.onToggleTaskMode();
          break;
        case "g":
          handlers.onToggleSnapToGrid();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlers]);
}
