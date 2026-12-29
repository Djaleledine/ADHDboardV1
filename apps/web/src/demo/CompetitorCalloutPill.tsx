"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";

export interface CompetitorCalloutPillProps {
  label: string;
  vsCompetitors: string;
  detail: string;
  compact?: boolean;
}

export function CompetitorCalloutPill({
  label,
  vsCompetitors,
  detail,
  compact = false,
}: CompetitorCalloutPillProps) {
  return (
    <aside
      aria-label="Why others can't"
      className="rounded-xl border px-3.5 py-2.5 shadow-lg backdrop-blur"
      style={{
        backgroundColor: "var(--vc-surface-glass)",
        borderColor: "var(--vc-accent)",
        color: "var(--vc-text)",
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
          style={{
            backgroundColor: "var(--vc-accent)",
            color: "var(--vc-accent-contrast)",
          }}
        >
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          Why Others Can&apos;t
        </span>
        <span className="text-xs font-bold">{label}</span>
        <span className="text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
          vs. {vsCompetitors.replace(/^vs\.\s*/i, "")}
        </span>
      </div>
      {!compact && (
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          {detail}
        </p>
      )}
    </aside>
  );
}
