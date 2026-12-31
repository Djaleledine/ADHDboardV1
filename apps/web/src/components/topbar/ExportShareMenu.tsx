"use client";

import React from "react";
import { Download, Eye, FileUp, Presentation, QrCode, Smartphone, Timer, Upload, Users, Zap } from "lucide-react";

export interface ExportShareMenuProps {
  roomId: string;
  readOnly: boolean;
  isCorporate: boolean;
  showDevTools?: boolean;
  onClose: () => void;
  onExportMarkdown: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onOpenImportModal?: () => void;
  onExportSlides?: () => void;
  onBringEveryoneToMe?: () => void;
  onToggleWorkshopTimer?: () => void;
  onCopyViewOnlyLink?: () => void;
  onPairPhone: () => void;
  onSwitchToMobile: () => void;
  onSpawnStressTest: () => void;
}

export function ExportShareMenu({
  roomId,
  readOnly,
  isCorporate,
  showDevTools = false,
  onClose,
  onExportMarkdown,
  onExportSvg,
  onExportPng,
  onExportJson,
  onImportJson,
  onOpenImportModal,
  onExportSlides,
  onBringEveryoneToMe,
  onToggleWorkshopTimer,
  onCopyViewOnlyLink,
  onPairPhone,
  onSwitchToMobile,
  onSpawnStressTest,
}: ExportShareMenuProps) {
  const handleOpenMobileApp = () => {
    onClose();
    if (typeof document !== "undefined") {
      document.cookie = "vc_device_pref=mobile; Path=/; Max-Age=2592000; SameSite=Lax";
    }
    if (typeof window !== "undefined") {
      window.location.assign(`/m/room/${encodeURIComponent(roomId)}`);
    }
  };

  return (
    <div className="space-y-0.5 pt-2 border-t border-slate-700/40">
      <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
        Export, Share &amp; Companion
      </div>
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onExportMarkdown();
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Download className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
          Markdown
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onExportSvg();
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          Vector SVG
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onExportPng();
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Download className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
          Hi-DPI PNG
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onExportJson();
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
          Backup JSON
        </button>
      </div>
      {onExportSlides && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onExportSlides();
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Presentation className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
          Export Slides (Deck)
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        disabled={readOnly}
        onClick={() => {
          onClose();
          onImportJson();
        }}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15 disabled:opacity-40"
      >
        <Upload className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
        Import Backup (.json)
      </button>
      {onOpenImportModal && (
        <button
          type="button"
          role="menuitem"
          disabled={readOnly}
          onClick={() => {
            onClose();
            onOpenImportModal();
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15 disabled:opacity-40"
        >
          <FileUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          Import Miro / Excalidraw / Mermaid
        </button>
      )}
      {(onBringEveryoneToMe || onToggleWorkshopTimer) && (
        <div className="pt-1.5 mt-1 border-t border-slate-700/40 space-y-0.5">
          <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Workshop Toolkit
          </div>
          {onBringEveryoneToMe && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onBringEveryoneToMe();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
            >
              <Users className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              Bring Everyone to Me
            </button>
          )}
          {onToggleWorkshopTimer && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onToggleWorkshopTimer();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
            >
              <Timer className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              Facilitator Timer
            </button>
          )}
        </div>
      )}
      {onCopyViewOnlyLink && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onCopyViewOnlyLink();
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
        >
          <Eye className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
          Share Read-Only Link
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onPairPhone();
        }}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--vc-accent)] hover:bg-sky-500/15"
      >
        <QrCode className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
        Pair Phone (QR)
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenMobileApp}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--vc-success)] hover:bg-emerald-500/15"
      >
        <Smartphone className="w-3.5 h-3.5 text-[var(--vc-success)]" aria-hidden="true" />
        Mobile App (/m)
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onSwitchToMobile();
        }}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs os-text-primary hover:bg-slate-500/15"
      >
        <Smartphone className="w-3.5 h-3.5 os-text-muted" aria-hidden="true" />
        Compact Preview Mode
      </button>
      {showDevTools && !isCorporate && (
        <button
          type="button"
          role="menuitem"
          disabled={readOnly}
          onClick={() => {
            onClose();
            onSpawnStressTest();
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--vc-warning)] hover:bg-amber-500/15 disabled:opacity-40"
        >
          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
          Add 10,000 test cards
        </button>
      )}
    </div>
  );
}
