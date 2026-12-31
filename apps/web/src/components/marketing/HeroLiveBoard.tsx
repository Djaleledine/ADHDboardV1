"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { formatCurrencyEUR } from "../../dataflow/errors";

const PRICE_PER_LICENCE = 120;
const MONTHLY_GOAL = 6000;

export function HeroLiveBoard({
  compact = false,
  showChecklist,
}: {
  compact?: boolean;
  showChecklist?: boolean;
}) {
  const renderChecklist = showChecklist ?? !compact;
  const [licences, setLicences] = useState(50);
  const [discount, setDiscount] = useState(15);
  const [pulse, setPulse] = useState(false);
  const didMountRef = useRef(false);
  const [tasks, setTasks] = useState([
    { id: "pack", label: "Send the security pack", when: "Sent", done: true },
    { id: "start", label: "Confirm start date", when: "Today", done: false },
    { id: "sign", label: "Get the order signed", when: "Thursday", done: false },
  ]);

  const gross = licences * PRICE_PER_LICENCE;
  const discountAmount = Math.round(gross * (discount / 100));
  const monthlyQuote = gross - discountAmount;
  const yearlyQuote = monthlyQuote * 12;
  const delta = monthlyQuote - MONTHLY_GOAL;
  const goalPct = Math.max(0, Math.min(100, (monthlyQuote / MONTHLY_GOAL) * 100));
  const approvalNeeded = discount > 20;

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    setPulse(true);
    const id = window.setTimeout(() => setPulse(false), 360);
    return () => window.clearTimeout(id);
  }, [licences, discount]);

  const toggleTask = (id: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  return (
    <div
      className="rounded-3xl border p-4 sm:p-6 shadow-sm"
      style={{
        backgroundColor: "var(--vc-canvas-bg)",
        borderColor: "var(--vc-border-strong)",
      }}
      aria-label="Interactive live deal board"
    >
      {/* Prompt chip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setLicences(80)}
          className="inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-left text-[13px] transition-opacity hover:opacity-90"
          style={{
            backgroundColor: "var(--vc-accent)",
            color: "var(--vc-accent-contrast)",
            borderColor: "var(--vc-accent)",
          }}
        >
          <span>Client asks:</span>
          <strong className="font-semibold">&ldquo;Could we do 80 licences, not 50?&rdquo;</strong>
        </button>
        <span className="text-[13px] font-medium" style={{ color: "var(--vc-text-muted)" }}>
          Drag a slider — every total moves live
        </span>
      </div>

      {/* Connected Cards Grid */}
      <div className={`grid gap-3 items-stretch ${compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr]"}`}>
        {/* Input Card (Yellow) */}
        <div
          className="rounded-2xl border p-4 flex flex-col justify-between gap-4 shadow-sm"
          style={{
            backgroundColor: "var(--vc-input-card)",
            color: "var(--vc-input-card-text)",
            borderColor: "rgba(0,0,0,0.12)",
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold">Deal</span>
            <span className="text-[13px] opacity-75">Drag to change</span>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="flex items-center justify-between text-[14px] font-medium">
                <span>Licences</span>
                <span className="font-bold tabular-nums text-[18px]" data-testid="hero-licences-value">
                  {licences}
                </span>
              </span>
              <input
                type="range"
                min={10}
                max={150}
                step={5}
                value={licences}
                onChange={(e) => setLicences(Number(e.target.value))}
                aria-label="Licences"
                style={{ accentColor: "var(--vc-accent)" }}
                className="w-full h-3 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center justify-between text-[14px] font-medium">
                <span>Discount</span>
                <span className="font-bold tabular-nums text-[18px]">{discount}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={30}
                step={1}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
                aria-label="Discount"
                style={{ accentColor: "var(--vc-accent)" }}
                className="w-full h-3 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Connector Arrow 1 */}
        <div className={`flex items-center justify-center ${compact ? "py-0.5" : "md:px-1"}`}>
          <ArrowDown
            className={`${compact ? "w-5 h-5" : "w-5 h-5 md:hidden"} transition-transform duration-300 ${pulse ? "scale-125" : ""}`}
            style={{ color: "var(--vc-accent)" }}
            aria-hidden="true"
          />
          {!compact && (
            <ArrowRight
              className={`hidden md:block w-5 h-5 transition-transform duration-300 ${pulse ? "scale-125 translate-x-0.5" : ""}`}
              style={{ color: "var(--vc-accent)" }}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Quote Card (White) */}
        <div
          className="rounded-2xl border p-4 flex flex-col justify-between gap-3 shadow-sm transition-colors duration-300"
          style={{
            backgroundColor: pulse ? "var(--vc-input-card)" : "var(--vc-surface)",
            color: pulse ? "var(--vc-input-card-text)" : "var(--vc-text)",
            borderColor: "var(--vc-border-strong)",
          }}
        >
          <span className="text-[14px] font-medium" style={{ opacity: 0.78 }}>
            Quote, per month
          </span>
          <div
            className="text-[44px] sm:text-[50px] leading-none font-bold tabular-nums tracking-tight"
            data-testid="hero-quote-value"
          >
            {formatCurrencyEUR(monthlyQuote)}
          </div>
          <div className="space-y-1 pt-2 border-t text-[13px] tabular-nums" style={{ borderColor: "var(--vc-border)" }}>
            <div className="flex justify-between">
              <span className="opacity-75">
                {licences} licences × {formatCurrencyEUR(PRICE_PER_LICENCE)}
              </span>
              <span>{formatCurrencyEUR(gross)}</span>
            </div>
            <div className="flex justify-between">
              <span className="opacity-75">Discount {discount}%</span>
              <span>−{formatCurrencyEUR(discountAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold pt-1">
              <span>Per year</span>
              <span>{formatCurrencyEUR(yearlyQuote)}</span>
            </div>
          </div>
        </div>

        {/* Connector Arrow 2 */}
        <div className={`flex items-center justify-center ${compact ? "py-0.5" : "md:px-1"}`}>
          <ArrowDown
            className={`${compact ? "w-5 h-5" : "w-5 h-5 md:hidden"} transition-transform duration-300 ${pulse ? "scale-125" : ""}`}
            style={{ color: "var(--vc-accent)" }}
            aria-hidden="true"
          />
          {!compact && (
            <ArrowRight
              className={`hidden md:block w-5 h-5 transition-transform duration-300 ${pulse ? "scale-125 translate-x-0.5" : ""}`}
              style={{ color: "var(--vc-accent)" }}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Goal & Checklist Stack */}
        <div className="flex flex-col gap-3">
          <div
            className="rounded-2xl border p-4 space-y-2.5 shadow-sm"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-text)",
            }}
          >
            <div className="flex items-center justify-between text-[14px] font-medium">
              <span>Monthly goal</span>
              <span className="text-[13px] tabular-nums" style={{ color: "var(--vc-text-muted)" }}>
                Goal {formatCurrencyEUR(MONTHLY_GOAL)}
              </span>
            </div>
            <div
              className="h-3 w-full rounded-full overflow-hidden border"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${goalPct}%`,
                  backgroundColor: delta >= 0 ? "var(--vc-success)" : "var(--vc-accent)",
                }}
              />
            </div>
            <div
              className="text-[13px] font-semibold tabular-nums"
              style={{ color: delta >= 0 ? "var(--vc-success)" : "var(--vc-text-muted)" }}
            >
              {delta >= 0
                ? `${formatCurrencyEUR(delta)} over`
                : `${formatCurrencyEUR(Math.abs(delta))} short`}
            </div>
          </div>

          {renderChecklist && (
            <div
              className="rounded-2xl border p-4 space-y-2 shadow-sm flex-1"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border-strong)",
                color: "var(--vc-text)",
              }}
            >
              <div className="text-[14px] font-medium">Before Thursday</div>
              <div className="space-y-2">
                {tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTask(t.id)}
                    className="w-full flex items-center justify-between gap-2 text-left text-[13px] min-h-[28px]"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border"
                        style={
                          t.done
                            ? {
                                backgroundColor: "#047857",
                                borderColor: "#047857",
                                color: "#ffffff",
                              }
                            : { borderColor: "var(--vc-border-strong)" }
                        }
                      >
                        {t.done && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                      <span className={t.done ? "line-through opacity-60 truncate" : "truncate"}>
                        {t.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                      {t.when}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Mini Cards Row */}
      {!compact && (
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div
            className="rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 shadow-sm"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-text)",
            }}
          >
            <div>
              <div className="text-[14px] font-medium">Discount approval</div>
              <div className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                Your limit is 20%
              </div>
            </div>
            <span
              className="rounded-full px-3 py-1 text-[13px] font-semibold"
              style={{
                backgroundColor: approvalNeeded
                  ? "color-mix(in srgb, var(--vc-warning) 18%, transparent)"
                  : "color-mix(in srgb, var(--vc-success) 16%, transparent)",
                color: approvalNeeded ? "var(--vc-warning)" : "var(--vc-success)",
              }}
            >
              {approvalNeeded ? "Needs review" : "Approved"}
            </span>
          </div>

          <div
            className="rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 shadow-sm"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-text)",
            }}
          >
            <div>
              <div className="text-[14px] font-medium">Getting them started</div>
              <div className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                Set up, training, and go-live
              </div>
            </div>
            <span className="text-[13px] font-semibold" style={{ color: "var(--vc-text)" }}>
              4 weeks
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
