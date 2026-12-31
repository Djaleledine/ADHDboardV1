"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  validateCueRule,
  type CallCueRule,
  type CanvasNode,
  type CueAction,
  type CueTriggerType,
  type CueVisibility,
} from "@velocanvas/sync";
import { Lock, Plus, Settings2, Trash2, Users, X } from "lucide-react";
import { formatCallTime, parseMmSsToSeconds } from "../../meeting/call-clock";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useMeetingStore } from "../../stores/useMeetingStore";

export interface CueRuleEditorModalProps {
  open: boolean;
  onClose: () => void;
  nodes: CanvasNode[];
  onSaveTeamRule?: (rule: CallCueRule) => void | Promise<void>;
  onDeleteTeamRule?: (ruleId: string) => void | Promise<void>;
  onSavePrivateRule?: (rule: CallCueRule) => void | Promise<void>;
  onDeletePrivateRule?: (ruleId: string) => void | Promise<void>;
}

interface RuleFormDraft {
  id: string | null;
  label: string;
  targetNodeId: string;
  visibility: CueVisibility;
  previousVisibility: CueVisibility | null;
  triggerType: CueTriggerType;
  action: CueAction;
  phrasesText: string;
  synonymsText: string;
  triggerTimeText: string;
  cooldownSec: number;
  priority: number;
  autoSwitch: boolean;
  enabled: boolean;
  privateNotes: string;
}

function emptyDraft(defaultNodeId: string): RuleFormDraft {
  return {
    id: null,
    label: "",
    targetNodeId: defaultNodeId,
    visibility: "private",
    previousVisibility: null,
    triggerType: "keyword",
    action: "switch_card",
    phrasesText: "",
    synonymsText: "",
    triggerTimeText: "",
    cooldownSec: 5,
    priority: 10,
    autoSwitch: true,
    enabled: true,
    privateNotes: "",
  };
}

function ruleToDraft(rule: CallCueRule): RuleFormDraft {
  return {
    id: rule.id,
    label: rule.label,
    targetNodeId: rule.targetNodeId,
    visibility: rule.visibility,
    previousVisibility: rule.visibility,
    triggerType: rule.triggerType,
    action: rule.action ?? "switch_card",
    phrasesText: rule.phrases.join(", "),
    synonymsText: rule.synonyms.join(", "),
    triggerTimeText: rule.triggerAtSec !== null ? formatCallTime(rule.triggerAtSec) : "",
    cooldownSec: Math.max(1, Math.round(rule.cooldownMs / 1000)),
    priority: rule.priority,
    autoSwitch: rule.autoSwitch,
    enabled: rule.enabled,
    privateNotes: rule.privateNotes ?? "",
  };
}

function splitCsv(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Full manual CRUD editor for team (CRDT-synced) and private (per-user IndexedDB)
 * `CallCueRule` entries. Atomically moves rules between stores when visibility changes.
 */
export function CueRuleEditorModal({
  open,
  onClose,
  nodes,
  onSaveTeamRule,
  onDeleteTeamRule,
  onSavePrivateRule,
  onDeletePrivateRule,
}: CueRuleEditorModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, containerRef, onClose);

  const rules = useMeetingStore((s) => s.rules);
  const privateRules = useMeetingStore((s) => s.privateRules);
  const upsertRule = useMeetingStore((s) => s.upsertRule);
  const deleteRule = useMeetingStore((s) => s.deleteRule);

  const defaultNodeId = nodes[0]?.id ?? "";
  const [draft, setDraft] = useState<RuleFormDraft>(() => emptyDraft(defaultNodeId));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const allRules = useMemo(
    () =>
      [...rules, ...privateRules].sort(
        (a, b) => b.priority - a.priority || a.label.localeCompare(b.label)
      ),
    [rules, privateRules]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!draft.label.trim()) {
      setError("Cue label is required.");
      return;
    }
    if (!draft.targetNodeId.trim()) {
      setError("Select a linked canvas card for this cue.");
      return;
    }

    const triggerAtSec =
      draft.triggerType === "time" || draft.triggerType === "both"
        ? parseMmSsToSeconds(draft.triggerTimeText)
        : null;
    if ((draft.triggerType === "time" || draft.triggerType === "both") && triggerAtSec === null) {
      setError("Enter a valid trigger timestamp in mm:ss format (e.g. 05:00).");
      return;
    }

    const phrases = splitCsv(draft.phrasesText);
    const synonyms = splitCsv(draft.synonymsText);
    if ((draft.triggerType === "keyword" || draft.triggerType === "both") && phrases.length === 0) {
      setError("Add at least one trigger keyword phrase.");
      return;
    }

    const validated = validateCueRule({
      id:
        draft.id ??
        `cue-${typeof crypto?.randomUUID === "function" ? crypto.randomUUID().slice(0, 8) : Date.now()}`,
      label: draft.label.trim(),
      targetNodeId: draft.targetNodeId.trim(),
      visibility: draft.visibility,
      triggerType: draft.triggerType,
      action: draft.action,
      phrases,
      synonyms,
      triggerAtSec,
      priority: Number(draft.priority) || 0,
      cooldownMs: Math.max(500, Math.round((Number(draft.cooldownSec) || 5) * 1000)),
      autoSwitch: draft.autoSwitch,
      enabled: draft.enabled,
      privateNotes: draft.visibility === "private" ? draft.privateNotes : undefined,
      createdBy: "local",
      updatedAt: Date.now(),
    });

    if (!validated) {
      setError("Cue rule failed validation. Check your inputs.");
      return;
    }

    setSaving(true);
    try {
      // Atomic scope move when toggling visibility between team <-> private
      if (draft.previousVisibility && draft.previousVisibility !== validated.visibility) {
        if (draft.previousVisibility === "team") {
          await onDeleteTeamRule?.(validated.id);
        } else {
          await onDeletePrivateRule?.(validated.id);
        }
        deleteRule(validated.id);
      }

      if (validated.visibility === "team") {
        await onSaveTeamRule?.(validated);
      } else {
        await onSavePrivateRule?.(validated);
      }
      upsertRule(validated);
      setDraft(emptyDraft(defaultNodeId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save cue rule.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rule: CallCueRule) => {
    try {
      if (rule.visibility === "team") {
        await onDeleteTeamRule?.(rule.id);
      } else {
        await onDeletePrivateRule?.(rule.id);
      }
      deleteRule(rule.id);
      if (draft.id === rule.id) {
        setDraft(emptyDraft(defaultNodeId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete cue rule.");
    }
  };

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (e.target === dialog) onClose();
    };
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("mousedown", handleMouseDown);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("mousedown", handleMouseDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cue-editor-title"
      className="m-auto p-0 bg-transparent border-0 max-w-4xl w-[calc(100%-2rem)] backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
    >
      <div
        ref={containerRef}
        className="w-full rounded-2xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-[var(--vc-text)]"
      >
        <header className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--vc-border)]">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[var(--vc-accent)]" aria-hidden="true" />
            <div>
              <h2 id="cue-editor-title" className="text-[15px] font-bold text-[var(--vc-text)]">
                Prompter rule
              </h2>
              <p className="text-[13px] text-[var(--vc-text-muted)]">
                When you hear a phrase, show a private answer card.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cue rule editor"
            className="p-2 min-h-[36px] min-w-[36px] rounded-lg text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-[270px_1fr] flex-1 min-h-0 overflow-hidden">
          {/* Existing Rules List */}
          <aside className="border-b md:border-b-0 md:border-r border-[var(--vc-border)] p-3 space-y-2 overflow-y-auto bg-[var(--vc-surface-elevated)]">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setDraft(emptyDraft(defaultNodeId));
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border text-xs font-semibold hover:opacity-90"
              style={{
                backgroundColor: "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                borderColor: "color-mix(in srgb, var(--vc-accent) 45%, transparent)",
                color: "var(--vc-accent)",
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New rule
            </button>

            {allRules.length === 0 ? (
              <p className="text-xs text-[var(--vc-text-muted)] text-center py-6">
                No rules configured yet.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {allRules.map((rule) => {
                  const selected = draft.id === rule.id;
                  return (
                    <li
                      key={rule.id}
                      className="rounded-xl border p-2.5 flex items-start justify-between gap-2 transition-colors"
                      style={{
                        backgroundColor: selected
                          ? "color-mix(in srgb, var(--vc-accent) 12%, transparent)"
                          : "var(--vc-surface)",
                        borderColor: selected ? "var(--vc-accent)" : "var(--vc-border)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setDraft(ruleToDraft(rule));
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {rule.visibility === "private" ? (
                            <Lock className="w-3 h-3 shrink-0" style={{ color: "var(--vc-warning)" }} aria-hidden="true" />
                          ) : (
                            <Users className="w-3 h-3 shrink-0" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
                          )}
                          <span className="text-xs font-semibold text-[var(--vc-text)] truncate">
                            {rule.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--vc-text-muted)] mt-0.5 truncate">
                          {rule.visibility === "private" ? "Private" : "Team"}
                          {rule.triggerAtSec !== null ? ` · ${formatCallTime(rule.triggerAtSec)}` : ""}
                          {rule.phrases[0] ? ` · "${rule.phrases[0]}"` : ""}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rule)}
                        aria-label={`Delete rule ${rule.label}`}
                        className="p-1.5 rounded hover:opacity-80 text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Rule Form */}
          <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4 overflow-y-auto bg-[var(--vc-surface)]">
            {error && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--vc-danger) 12%, transparent)",
                  borderColor: "color-mix(in srgb, var(--vc-danger) 45%, transparent)",
                  color: "var(--vc-danger)",
                }}
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="cue-label" className="text-xs font-semibold text-[var(--vc-text)]">
                  Rule name
                </label>
                <input
                  id="cue-label"
                  type="text"
                  value={draft.label}
                  onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                  placeholder="e.g. Pricing objection"
                  className="w-full rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border-strong)] px-3 py-2 text-[13px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="cue-node" className="text-xs font-semibold text-[var(--vc-text)]">
                  Show me
                </label>
                <select
                  id="cue-node"
                  value={draft.targetNodeId}
                  onChange={(e) => setDraft((d) => ({ ...d, targetNodeId: e.target.value }))}
                  className="w-full rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border-strong)] px-3 py-2 text-[13px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                >
                  {nodes.length === 0 && <option value="">No cards on board yet</option>}
                  {nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.title || `${node.type} (${node.id.slice(0, 6)})`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(draft.triggerType === "keyword" || draft.triggerType === "both") && (
              <div className="space-y-1">
                <label htmlFor="cue-phrases" className="text-xs font-semibold text-[var(--vc-text)]">
                  When I hear (comma-separated phrases)
                </label>
                <input
                  id="cue-phrases"
                  type="text"
                  value={draft.phrasesText}
                  onChange={(e) => setDraft((d) => ({ ...d, phrasesText: e.target.value }))}
                  placeholder="pricing, discount, budget"
                  className="w-full rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border-strong)] px-3 py-2 text-[13px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                />
              </div>
            )}

            {/* Visibility Toggle */}
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-semibold text-[var(--vc-text)]">Who can see this</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={draft.visibility === "private"}
                  onClick={() => setDraft((d) => ({ ...d, visibility: "private" }))}
                  className="flex items-center gap-2 px-3 py-2.5 min-h-[40px] rounded-xl border text-xs font-semibold"
                  style={
                    draft.visibility === "private"
                      ? {
                          backgroundColor: "color-mix(in srgb, var(--vc-warning) 16%, transparent)",
                          borderColor: "var(--vc-warning)",
                          color: "var(--vc-text)",
                        }
                      : {
                          backgroundColor: "var(--vc-surface-elevated)",
                          borderColor: "var(--vc-border)",
                          color: "var(--vc-text-muted)",
                        }
                  }
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Only you can see this
                </button>
                <button
                  type="button"
                  aria-pressed={draft.visibility === "team"}
                  onClick={() => setDraft((d) => ({ ...d, visibility: "team" }))}
                  className="flex items-center gap-2 px-3 py-2.5 min-h-[40px] rounded-xl border text-xs font-semibold"
                  style={
                    draft.visibility === "team"
                      ? {
                          backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                          borderColor: "var(--vc-accent)",
                          color: "var(--vc-text)",
                        }
                      : {
                          backgroundColor: "var(--vc-surface-elevated)",
                          borderColor: "var(--vc-border)",
                          color: "var(--vc-text-muted)",
                        }
                  }
                >
                  <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Shared with team
                </button>
              </div>
            </fieldset>

            {draft.visibility === "private" && (
              <div className="space-y-1">
                <label htmlFor="cue-private-notes" className="text-xs font-semibold text-[var(--vc-text)]">
                  Private notes (never shared or shown on screen share)
                </label>
                <textarea
                  id="cue-private-notes"
                  rows={3}
                  value={draft.privateNotes}
                  onChange={(e) => setDraft((d) => ({ ...d, privateNotes: e.target.value }))}
                  placeholder="Floor price, talking point, follow-up reminder…"
                  className="w-full rounded-xl bg-[var(--vc-surface-elevated)] border px-3 py-2 text-[13px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                  style={{ borderColor: "color-mix(in srgb, var(--vc-warning) 55%, transparent)" }}
                />
              </div>
            )}

            <details className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 space-y-3">
              <summary className="cursor-pointer text-xs font-semibold text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] select-none">
                More options
              </summary>

              <div className="pt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="cue-trigger-type" className="text-xs font-semibold text-[var(--vc-text)]">
                      Trigger type
                    </label>
                    <select
                      id="cue-trigger-type"
                      value={draft.triggerType}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, triggerType: e.target.value as CueTriggerType }))
                      }
                      className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                    >
                      <option value="keyword">Keyword / Phrase</option>
                      <option value="time">Elapsed Call Timer</option>
                      <option value="both">Both (Keyword + Timer)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="cue-action" className="text-xs font-semibold text-[var(--vc-text)]">
                      Action on trigger
                    </label>
                    <select
                      id="cue-action"
                      value={draft.action}
                      onChange={(e) => setDraft((d) => ({ ...d, action: e.target.value as CueAction }))}
                      className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                    >
                      <option value="switch_card">Open prompter &amp; show card</option>
                      <option value="queue_up_next">Queue in Up Next</option>
                      <option value="highlight_node">Pan board &amp; highlight</option>
                      <option value="show_private_note">Show private note only</option>
                    </select>
                  </div>
                </div>

                {(draft.triggerType === "keyword" || draft.triggerType === "both") && (
                  <div className="space-y-1">
                    <label htmlFor="cue-synonyms" className="text-xs font-semibold text-[var(--vc-text)]">
                      Similar words (comma-separated)
                    </label>
                    <input
                      id="cue-synonyms"
                      type="text"
                      value={draft.synonymsText}
                      onChange={(e) => setDraft((d) => ({ ...d, synonymsText: e.target.value }))}
                      placeholder="cost, license fee, quote"
                      className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(draft.triggerType === "time" || draft.triggerType === "both") && (
                    <div className="space-y-1">
                      <label htmlFor="cue-time" className="text-xs font-semibold text-[var(--vc-text)]">
                        Timestamp (mm:ss)
                      </label>
                      <input
                        id="cue-time"
                        type="text"
                        value={draft.triggerTimeText}
                        onChange={(e) => setDraft((d) => ({ ...d, triggerTimeText: e.target.value }))}
                        placeholder="05:00"
                        className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs font-mono text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="cue-cooldown" className="text-xs font-semibold text-[var(--vc-text)]">
                      Cooldown (sec)
                    </label>
                    <input
                      id="cue-cooldown"
                      type="number"
                      min={1}
                      max={600}
                      value={draft.cooldownSec}
                      onChange={(e) => setDraft((d) => ({ ...d, cooldownSec: Number(e.target.value) }))}
                      className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="cue-priority" className="text-xs font-semibold text-[var(--vc-text)]">
                      Priority (-100..100)
                    </label>
                    <input
                      id="cue-priority"
                      type="number"
                      min={-100}
                      max={100}
                      value={draft.priority}
                      onChange={(e) => setDraft((d) => ({ ...d, priority: Number(e.target.value) }))}
                      className="w-full rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border-strong)] px-3 py-2 text-xs text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs text-[var(--vc-text)]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.autoSwitch}
                      onChange={(e) => setDraft((d) => ({ ...d, autoSwitch: e.target.checked }))}
                      style={{ accentColor: "var(--vc-accent)" }}
                    />
                    <span>Allow auto-switch when unpinned</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.enabled}
                      onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
                      style={{ accentColor: "var(--vc-accent)" }}
                    />
                    <span>Rule enabled</span>
                  </label>
                </div>
              </div>
            </details>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--vc-border)]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 min-h-[44px] rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] text-[13px] font-semibold text-[var(--vc-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-[var(--vc-accent)] hover:opacity-90 disabled:opacity-50 text-[13px] font-semibold text-[var(--vc-accent-contrast)]"
              >
                {saving ? "Saving…" : draft.id ? "Update rule" : "Save rule"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
}
