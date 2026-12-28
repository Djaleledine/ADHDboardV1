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
  onCycleMode?: () => void;
  meetingMode?: boolean;
  onSelectCueIndex?: (index: number) => void;
  onStepCue?: (delta: -1 | 1) => void;
  readOnly?: boolean;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handlers.onOpenCommandPalette();
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        handlers.onCycleMode?.();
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

      // Meeting Mode quick-switcher shortcuts (1-9 and ArrowLeft/ArrowRight)
      if (handlers.meetingMode && !mod && !e.altKey) {
        if (/^[1-9]$/.test(e.key) && handlers.onSelectCueIndex) {
          e.preventDefault();
          handlers.onSelectCueIndex(Number(e.key) - 1);
          return;
        }
        if (e.key === "ArrowLeft" && handlers.onStepCue) {
          e.preventDefault();
          handlers.onStepCue(-1);
          return;
        }
        if (e.key === "ArrowRight" && handlers.onStepCue) {
          e.preventDefault();
          handlers.onStepCue(1);
          return;
        }
      }

      if (mod && e.key.toLowerCase() === "z") {
        if (handlers.readOnly) return;
        e.preventDefault();
        if (e.shiftKey) handlers.onRedo();
        else handlers.onUndo();
        return;
      }

      if (mod && e.key.toLowerCase() === "d") {
        if (handlers.readOnly) return;
        e.preventDefault();
        handlers.onDuplicateSelected();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (handlers.readOnly) return;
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

      const selectTool = (tool: ToolMode) => {
        if (handlers.readOnly && tool !== "select" && tool !== "pan") return;
        handlers.onSetTool(tool);
      };

      switch (e.key.toLowerCase()) {
        case "v":
          selectTool("select");
          break;
        case "h":
          selectTool("pan");
          break;
        case "a":
          selectTool("arrow");
          break;
        case "d":
          selectTool("ink");
          break;
        case "s":
          selectTool("sticky");
          break;
        case "m":
          selectTool("markdown");
          break;
        case "l":
          selectTool("checklist");
          break;
        case "w":
          selectTool("miniapp");
          break;
        case "p":
          selectTool("pdf");
          break;
        case "i":
          selectTool("video");
          break;
        case "c":
          selectTool("code");
          break;
        case "k":
          selectTool("kanban");
          break;
        case "f":
          selectTool("frame");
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
