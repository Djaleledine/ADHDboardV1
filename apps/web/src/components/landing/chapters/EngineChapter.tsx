"use client";

import React from "react";
import { Cpu, Gauge, HardDrive, Layers } from "lucide-react";

const TELEMETRY = [
  { icon: Cpu, value: "< 0.1 ms", label: "R-Tree spatial queries" },
  { icon: Gauge, value: "60 fps", label: "On 4 GB RAM laptops" },
  { icon: Layers, value: "10,000+", label: "Nodes culled live" },
  { icon: HardDrive, value: "0 ms", label: "Cloud lag (local-first)" },
] as const;

export function EngineChapter() {
  return (
    <section
      id="chapter-1"
      data-chapter="1"
      aria-labelledby="engine-heading"
      className="vc-chapter"
    >
      <div className="vc-chapter-card">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--vc-accent)]">
          01 · Rust / WebAssembly Core
        </p>

        <h2 id="engine-heading" className="vc-chapter-title">
          Unfolded Infinite Space, Compiled to Rust
        </h2>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed">
          Every board runs on a zero-allocation Rust/WASM spatial engine. R-Tree frustum culling, DAG auto-layout, and cue matching execute right inside your browser so pan and zoom stay locked at 60&nbsp;fps—even with thousands of live cards.
        </p>

        <dl className="grid grid-cols-2 gap-3 pt-2">
          {TELEMETRY.map(({ icon: Icon, value, label }) => (
            <div
              key={label}
              className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5"
            >
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 text-[var(--vc-accent)] shrink-0" aria-hidden="true" />
                <dt className="sr-only">{label}</dt>
                <dd className="text-lg font-bold tracking-tight text-[var(--vc-text)]">{value}</dd>
              </div>
              <p className="mt-1 text-xs text-[var(--vc-text-muted)]">{label}</p>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
