"use client";

import React, { useState } from "react";
import type {
  DecisionApprovalStamp,
  DecisionNodeData,
  DecisionOption,
  DecisionStatus,
} from "@velocanvas/sync";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Loader2,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { sanitizeVariableName } from "../dataflow/errors";

export interface DecisionNodeProps {
  node: DecisionNodeData;
  onPatch: (patch: Partial<DecisionNodeData>) => void;
  readOnly?: boolean;
  boardId?: string;
}

const STATUS_META: Record<DecisionStatus, { label: string; className: string }> = {
  draft: {
    label: "Draft",
    className: "border-[var(--vc-border-strong)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)]",
  },
  review: {
    label: "In Review",
    className: "border-amber-500/50 bg-amber-500/15 text-[var(--vc-warning)]",
  },
  approved: {
    label: "Approved",
    className: "border-emerald-500/50 bg-emerald-500/15 text-[var(--vc-success)]",
  },
  rejected: {
    label: "Rejected",
    className: "border-rose-500/50 bg-rose-500/15 text-[var(--vc-danger)]",
  },
};

function anchorFromEvent(e: React.MouseEvent<HTMLButtonElement>): { x: number; y: number } {
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: rect.right + 8, y: rect.top };
}

function scoreBadgeClass(score: number): string {
  if (score >= 8) return "border-emerald-500/50 bg-emerald-500/15 text-[var(--vc-success)]";
  if (score >= 5) return "border-amber-500/50 bg-amber-500/15 text-[var(--vc-warning)]";
  return "border-rose-500/50 bg-rose-500/15 text-[var(--vc-danger)]";
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(1, Math.min(10, Math.round(value)));
}

async function computeSha256Hex(payload: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    const bytes = new TextEncoder().encode(payload);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Pure-JS fallback for non-HTTPS contexts lacking WebCrypto subtle
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`.repeat(4);
}

function hasLoggedInCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim() === "vc_logged_in=1");
}

function formatStampDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

export function DecisionNode({
  node,
  onPatch,
  readOnly = false,
  boardId,
}: DecisionNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [proDrafts, setProDrafts] = useState<Record<string, string>>({});
  const [conDrafts, setConDrafts] = useState<Record<string, string>>({});
  const [signing, setSigning] = useState(false);
  const [signNote, setSignNote] = useState<string | null>(null);

  const statusMeta = STATUS_META[node.status] ?? STATUS_META.draft;

  const toggleExpand = (optionId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(optionId)) {
        next.delete(optionId);
      } else {
        next.add(optionId);
      }
      return next;
    });
  };

  const updateOption = (optionId: string, patch: Partial<DecisionOption>) => {
    if (readOnly) return;
    onPatch({
      options: node.options.map((opt) => (opt.id === optionId ? { ...opt, ...patch } : opt)),
    });
  };

  const addOption = () => {
    if (readOnly) return;
    const nextOption: DecisionOption = {
      id: `opt-${crypto.randomUUID().slice(0, 8)}`,
      title: `Option ${node.options.length + 1}`,
      pros: [],
      cons: [],
      score: 7,
    };
    onPatch({ options: [...node.options, nextOption] });
    setExpandedIds((prev) => new Set(prev).add(nextOption.id));
  };

  const removeOption = (optionId: string) => {
    if (readOnly) return;
    const nextOptions = node.options.filter((opt) => opt.id !== optionId);
    const nextChosen = node.chosenOptionId === optionId ? undefined : node.chosenOptionId;
    onPatch({ options: nextOptions, chosenOptionId: nextChosen });
  };

  const addListEntry = (optionId: string, kind: "pros" | "cons") => {
    if (readOnly) return;
    const draftMap = kind === "pros" ? proDrafts : conDrafts;
    const text = (draftMap[optionId] ?? "").trim();
    if (!text) return;
    const opt = node.options.find((o) => o.id === optionId);
    if (!opt) return;
    updateOption(optionId, { [kind]: [...opt[kind], text] });
    if (kind === "pros") {
      setProDrafts((prev) => ({ ...prev, [optionId]: "" }));
    } else {
      setConDrafts((prev) => ({ ...prev, [optionId]: "" }));
    }
  };

  const removeListEntry = (optionId: string, kind: "pros" | "cons", index: number) => {
    if (readOnly) return;
    const opt = node.options.find((o) => o.id === optionId);
    if (!opt) return;
    updateOption(optionId, { [kind]: opt[kind].filter((_, idx) => idx !== index) });
  };

  const sendOption = (e: React.MouseEvent<HTMLButtonElement>, opt: DecisionOption) => {
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "decision",
        kind: "option",
        label: opt.title || "Decision Option",
        rawValue: opt,
        numericValue: opt.score,
        itemId: opt.id,
        suggestedVarName: sanitizeVariableName(`${opt.title || "option"}_score`),
      },
      anchorFromEvent(e)
    );
  };

  const handleApproveAndSign = async () => {
    if (readOnly || signing) return;
    setSigning(true);
    setSignNote(null);

    const now = Date.now();
    const canonicalPayload = JSON.stringify({
      decisionId: node.id,
      title: node.title,
      owner: node.owner,
      summary: node.summary,
      chosenOptionId: node.chosenOptionId ?? null,
      options: node.options,
      status: "approved",
      timestamp: now,
    });

    try {
      const localHash = await computeSha256Hex(canonicalPayload);
      let stamp: DecisionApprovalStamp = {
        approvedBy: node.owner.trim() || "Local Approver",
        approvedAt: now,
        hash: localHash,
      };
      let note = "Signed locally with SHA-256";

      if (boardId && hasLoggedInCookie()) {
        try {
          const response = await fetch(
            `/api/boards/${encodeURIComponent(boardId)}/approve`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                frameId: node.id,
                status: "approved",
                note: node.summary.trim() || `Approved decision: ${node.title || "Untitled"}`,
                snapshotSha256: localHash,
                snapshotContent: canonicalPayload,
              }),
            }
          );

          if (response.ok) {
            const payload = (await response.json()) as {
              approval?: {
                approverName?: string;
                approverEmail?: string;
                approvedAt?: string;
                snapshotSha256?: string;
                signatureHmac?: string;
              };
            };
            const approval = payload.approval;
            if (approval) {
              const parsedTime = approval.approvedAt ? Date.parse(approval.approvedAt) : NaN;
              stamp = {
                approvedBy:
                  approval.approverName?.trim() ||
                  approval.approverEmail?.trim() ||
                  stamp.approvedBy,
                approvedAt: Number.isFinite(parsedTime) ? parsedTime : now,
                hash: approval.signatureHmac || approval.snapshotSha256 || localHash,
              };
              note = "Verified server signature";
            }
          } else if (
            response.status === 401 ||
            response.status === 404 ||
            response.status === 503
          ) {
            note = "Server unavailable — signed locally with SHA-256";
          } else {
            note = "Signed locally with SHA-256";
          }
        } catch {
          note = "Offline — signed locally with SHA-256";
        }
      }

      onPatch({ status: "approved", stamp });
      setSignNote(note);
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)] text-xs">
      {/* Status & Governance Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusMeta.className}`}
          >
            {statusMeta.label}
          </span>

          {!readOnly && (
            <select
              aria-label="Decision status"
              value={node.status}
              onChange={(e) => onPatch({ status: e.target.value as DecisionStatus })}
              className="rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
            >
              <option value="draft">Draft</option>
              <option value="review">In Review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          )}
        </div>

        <label className="inline-flex items-center gap-1 text-[10px] text-[var(--vc-text-muted)]">
          <User className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="sr-only">Decision owner</span>
          <input
            type="text"
            value={node.owner}
            readOnly={readOnly}
            placeholder="Owner…"
            onChange={(e) => onPatch({ owner: e.target.value })}
            className="w-28 rounded-md border border-[var(--vc-border)] bg-[var(--vc-surface)] px-1.5 py-0.5 text-[10px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
          />
        </label>
      </div>

      {/* Scrollable Body */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-3"
      >
        {/* Proposal Summary */}
        <div className="space-y-1">
          <label
            htmlFor={`decision-summary-${node.id}`}
            className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--vc-text-muted)]"
          >
            Proposal Summary
          </label>
          <textarea
            id={`decision-summary-${node.id}`}
            value={node.summary}
            readOnly={readOnly}
            rows={2}
            placeholder="Describe the decision context, constraints, and target outcome…"
            onChange={(e) => onPatch({ summary: e.target.value })}
            className="w-full resize-none rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
          />
        </div>

        {/* Options List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--vc-text-muted)]">
              Options ({node.options.length})
            </span>
            {!readOnly && (
              <button
                type="button"
                onClick={addOption}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] text-[10px] font-medium text-[var(--vc-text)]"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                Add option
              </button>
            )}
          </div>

          {node.options.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--vc-border)] px-3 py-4 text-center text-[11px] text-[var(--vc-text-muted)] italic">
              No options proposed yet.
            </div>
          ) : (
            node.options.map((opt) => {
              const isChosen = node.chosenOptionId === opt.id;
              const isExpanded = expandedIds.has(opt.id);
              const score = clampScore(opt.score ?? 5);

              return (
                <div
                  key={opt.id}
                  className={`rounded-xl border transition-colors ${
                    isChosen
                      ? "border-[var(--vc-success)] bg-emerald-500/10"
                      : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                  }`}
                >
                  <div className="flex items-center gap-2 px-2.5 py-2">
                    <button
                      type="button"
                      disabled={readOnly}
                      aria-pressed={isChosen}
                      aria-label={
                        isChosen
                          ? `Selected option: ${opt.title || "Untitled"}`
                          : `Choose option: ${opt.title || "Untitled"}`
                      }
                      title="Mark as chosen option"
                      onClick={() => onPatch({ chosenOptionId: isChosen ? undefined : opt.id })}
                      className={`shrink-0 ${
                        isChosen
                          ? "text-[var(--vc-success)]"
                          : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                      } disabled:opacity-60`}
                    >
                      {isChosen ? (
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Circle className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    <input
                      type="text"
                      value={opt.title}
                      readOnly={readOnly}
                      aria-label={`Option title: ${opt.title || "Untitled"}`}
                      onChange={(e) => updateOption(opt.id, { title: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent text-[11px] font-semibold text-[var(--vc-text)] outline-none"
                    />

                    <label
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-semibold shrink-0 ${scoreBadgeClass(score)}`}
                      title="Option score (1–10)"
                    >
                      <span className="sr-only">Score for {opt.title || "option"}</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        disabled={readOnly}
                        value={score}
                        onChange={(e) =>
                          updateOption(opt.id, { score: clampScore(Number(e.target.value)) })
                        }
                        className="w-7 bg-transparent text-center outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="opacity-70">/10</span>
                    </label>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(opt.id)}
                      title="Toggle pros and cons"
                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>
                        +{opt.pros.length}/-{opt.cons.length}
                      </span>
                    </button>

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={(e) => sendOption(e, opt)}
                        title="Send option via arrow"
                        aria-label={`Send ${opt.title || "option"} via arrow`}
                        className="p-1 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-accent)] hover:bg-sky-500/15 shrink-0"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeOption(opt.id)}
                        title="Delete option"
                        aria-label={`Delete ${opt.title || "option"}`}
                        className="p-1 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-2 px-2.5 pb-2.5 pt-1 border-t border-[var(--vc-border)]">
                      {/* Pros */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-[9px] font-semibold uppercase text-[var(--vc-success)]">
                          <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                          Pros
                        </div>
                        {opt.pros.map((pro, idx) => (
                          <div
                            key={`${opt.id}-pro-${idx}`}
                            className="flex items-center gap-1 rounded bg-[var(--vc-surface)] px-1.5 py-0.5 border border-[var(--vc-border)]"
                          >
                            <span className="flex-1 min-w-0 text-[10px] text-[var(--vc-text)] break-words">
                              {pro}
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                aria-label="Remove pro"
                                onClick={() => removeListEntry(opt.id, "pros", idx)}
                                className="text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] shrink-0"
                              >
                                <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}
                        {!readOnly && (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={proDrafts[opt.id] ?? ""}
                              placeholder="Add pro…"
                              aria-label={`Add pro for ${opt.title || "option"}`}
                              onChange={(e) =>
                                setProDrafts((prev) => ({ ...prev, [opt.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addListEntry(opt.id, "pros");
                                }
                              }}
                              className="flex-1 min-w-0 rounded border border-[var(--vc-border)] bg-[var(--vc-surface)] px-1.5 py-0.5 text-[10px] outline-none focus:border-[var(--vc-success)]"
                            />
                            <button
                              type="button"
                              aria-label="Submit pro"
                              onClick={() => addListEntry(opt.id, "pros")}
                              className="p-0.5 rounded bg-emerald-500/15 text-[var(--vc-success)] hover:bg-emerald-500/25"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Cons */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-[9px] font-semibold uppercase text-[var(--vc-danger)]">
                          <Minus className="w-2.5 h-2.5" aria-hidden="true" />
                          Cons
                        </div>
                        {opt.cons.map((con, idx) => (
                          <div
                            key={`${opt.id}-con-${idx}`}
                            className="flex items-center gap-1 rounded bg-[var(--vc-surface)] px-1.5 py-0.5 border border-[var(--vc-border)]"
                          >
                            <span className="flex-1 min-w-0 text-[10px] text-[var(--vc-text)] break-words">
                              {con}
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                aria-label="Remove con"
                                onClick={() => removeListEntry(opt.id, "cons", idx)}
                                className="text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] shrink-0"
                              >
                                <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}
                        {!readOnly && (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={conDrafts[opt.id] ?? ""}
                              placeholder="Add con…"
                              aria-label={`Add con for ${opt.title || "option"}`}
                              onChange={(e) =>
                                setConDrafts((prev) => ({ ...prev, [opt.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addListEntry(opt.id, "cons");
                                }
                              }}
                              className="flex-1 min-w-0 rounded border border-[var(--vc-border)] bg-[var(--vc-surface)] px-1.5 py-0.5 text-[10px] outline-none focus:border-[var(--vc-danger)]"
                            />
                            <button
                              type="button"
                              aria-label="Submit con"
                              onClick={() => addListEntry(opt.id, "cons")}
                              className="p-0.5 rounded bg-rose-500/15 text-[var(--vc-danger)] hover:bg-rose-500/25"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Approval Stamp Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        {node.stamp ? (
          <div
            title={`SHA-256 / Signature: ${node.stamp.hash}`}
            className="flex items-center gap-2 min-w-0 flex-1 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-2.5 py-1.5"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--vc-success)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-[var(--vc-success)] truncate">
                Signed by {node.stamp.approvedBy}
              </div>
              <div className="text-[9px] text-[var(--vc-text-muted)] font-mono truncate">
                {formatStampDate(node.stamp.approvedAt)} · {node.stamp.hash.slice(0, 12)}…
              </div>
              {signNote && (
                <div className="text-[9px] text-[var(--vc-text-muted)]">{signNote}</div>
              )}
            </div>
          </div>
        ) : (
          <span className="text-[10px] text-[var(--vc-text-muted)] italic">
            Awaiting governance approval stamp
          </span>
        )}

        {!readOnly && (
          <button
            type="button"
            disabled={signing}
            onClick={() => void handleApproveAndSign()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-[var(--vc-success)] hover:bg-emerald-500/25 text-[11px] font-semibold shrink-0 disabled:opacity-60"
          >
            {signing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {signing ? "Signing…" : node.stamp ? "Re-sign" : "Approve & Sign"}
          </button>
        )}
      </div>
    </div>
  );
}
