"use client";

import React from "react";
import { Check, Info, Minus, X } from "lucide-react";

export interface CompetitorMatrixDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface MatrixRow {
  capability: string;
  velocanvas: "yes" | "partial";
  miro: "yes" | "partial" | "no";
  notion: "yes" | "partial" | "no";
  gong: "yes" | "partial" | "no";
  note: string;
}

const MATRIX_ROWS: readonly MatrixRow[] = [
  {
    capability: "Local-first offline Rust/WASM 60 FPS canvas",
    velocanvas: "yes",
    miro: "no",
    notion: "no",
    gong: "no",
    note: "Runs offline from SW precache including /m mobile PWA.",
  },
  {
    capability: "Private 2nd-screen call cues (zero bot)",
    velocanvas: "yes",
    miro: "no",
    notion: "no",
    gong: "partial",
    note: "Gong uses visible recording bots; VeloCanvas runs private local cues.",
  },
  {
    capability: "100% EU hosting + self-host air-gapped option",
    velocanvas: "yes",
    miro: "partial",
    notion: "partial",
    gong: "partial",
    note: "VeloCanvas fra1/ams + Docker --profile local-ai (Ollama/Whisper).",
  },
  {
    capability: "Live Focus Mode + procedural soundscapes",
    velocanvas: "yes",
    miro: "no",
    notion: "no",
    gong: "no",
    note: "Built for ADHD & deep work with zero external audio assets.",
  },
  {
    capability: "Largest third-party app marketplace",
    velocanvas: "partial",
    miro: "yes",
    notion: "yes",
    gong: "yes",
    note: "Honest trade-off: incumbents have bigger ecosystems; we cover core EU tools.",
  },
  {
    capability: "Enterprise relational database views at scale",
    velocanvas: "partial",
    miro: "partial",
    notion: "yes",
    gong: "no",
    note: "Honest trade-off: Notion still leads complex nested wiki databases.",
  },
];

function StatusBadge({ value }: { value: "yes" | "partial" | "no" }) {
  if (value === "yes") {
    return (
      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: "var(--vc-success)" }}>
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Yes
      </span>
    );
  }
  if (value === "partial") {
    return (
      <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--vc-warning)" }}>
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" style={{ color: "var(--vc-text-muted)" }}>
      <X className="h-3.5 w-3.5" aria-hidden="true" />
      No
    </span>
  );
}

export function CompetitorMatrixDrawer({ open, onClose }: CompetitorMatrixDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close competitor comparison drawer"
        onClick={onClose}
        className="fixed inset-0 h-full w-full cursor-default bg-black/60"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="competitor-matrix-title"
        className="relative z-10 max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border p-5 shadow-2xl sm:rounded-2xl sm:p-6"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-border-strong)",
          color: "var(--vc-text)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="competitor-matrix-title" className="text-lg font-bold">
              Honest Comparison: VeloCanvas vs. Miro / Notion / Gong
            </h2>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              We highlight both our spatial moats and where incumbents still lead.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="min-h-[36px] min-w-[36px] rounded-lg border p-2 hover:opacity-80"
            style={{ borderColor: "var(--vc-border)" }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border" style={{ borderColor: "var(--vc-border)" }}>
          <table className="w-full text-left text-xs">
            <thead className="border-b" style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}>
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Capability</th>
                <th className="px-3 py-2.5 font-semibold">VeloCanvas</th>
                <th className="px-3 py-2.5 font-semibold">Miro</th>
                <th className="px-3 py-2.5 font-semibold">Notion</th>
                <th className="px-3 py-2.5 font-semibold">Gong</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map((row) => (
                <tr key={row.capability} className="border-b last:border-b-0" style={{ borderColor: "var(--vc-border)" }}>
                  <td className="px-3.5 py-3">
                    <div className="font-semibold">{row.capability}</div>
                    <div className="mt-0.5 text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
                      {row.note}
                    </div>
                  </td>
                  <td className="px-3 py-3"><StatusBadge value={row.velocanvas} /></td>
                  <td className="px-3 py-3"><StatusBadge value={row.miro} /></td>
                  <td className="px-3 py-3"><StatusBadge value={row.notion} /></td>
                  <td className="px-3 py-3"><StatusBadge value={row.gong} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
