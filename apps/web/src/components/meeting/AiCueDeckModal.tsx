"use client";

import React, { useEffect, useRef, useState } from "react";
import type { CallCueRule, CanvasNode } from "@velocanvas/sync";
import { CheckCircle2, Loader2, ShieldAlert, Sparkles, Wand2, X } from "lucide-react";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useMeetingStore } from "../../stores/useMeetingStore";

export type AiCueProvider = "mistral" | "ollama" | "openai" | "anthropic" | "gemini";

interface GeneratedCardDraft {
  title: string;
  type: "sticky" | "markdown" | "checklist";
  body: string;
}

interface CueDeckResponse {
  cards: GeneratedCardDraft[];
  rules: CallCueRule[];
}

export interface AiCueDeckModalProps {
  open: boolean;
  onClose: () => void;
  existingNodes: CanvasNode[];
  onInsertDeck?: (cards: CanvasNode[], rules: CallCueRule[]) => void | Promise<void>;
  onSaveTeamRule?: (rule: CallCueRule) => void | Promise<void>;
}

const DEFAULT_MODELS: Record<AiCueProvider, string> = {
  mistral: "mistral-small-latest",
  ollama: "llama3.2",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  gemini: "gemini-2.0-flash",
};

/**
 * EU-sovereign Mistral AI / Local-Ollama / BYOK AI Cue Deck Builder calling
 * `POST /api/ai/cue-deck`, with EU AI Act Art. 50 disclosure and explicit
 * consent persisted via `/api/privacy/consent`.
 */
export function AiCueDeckModal({
  open,
  onClose,
  existingNodes,
  onInsertDeck,
  onSaveTeamRule,
}: AiCueDeckModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, containerRef, onClose);

  const upsertRule = useMeetingStore((s) => s.upsertRule);

  const [provider, setProvider] = useState<AiCueProvider>("mistral");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState(DEFAULT_MODELS.mistral);
  const [brief, setBrief] = useState("");
  const [aiConsentGranted, setAiConsentGranted] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CueDeckResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/privacy/consent", { method: "GET" })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const data = (await res.json().catch(() => null)) as {
          latest?: { ai_processing?: { granted?: boolean } };
        } | null;
        if (active && typeof data?.latest?.ai_processing?.granted === "boolean") {
          setAiConsentGranted(data.latest.ai_processing.granted);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  const handleToggleConsent = async (checked: boolean) => {
    setAiConsentGranted(checked);
    setConsentSaving(true);
    try {
      await fetch("/api/privacy/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "ai_processing",
          granted: checked,
          policyVersion: "1.0",
          metadata: { source: "ai_cue_deck_modal", provider },
        }),
      });
    } catch {
      // Non-fatal in offline/demo contexts; UI retains explicit opt-in state for this session.
    } finally {
      setConsentSaving(false);
    }
  };

  const handleProviderChange = (next: AiCueProvider) => {
    setProvider(next);
    setModel(DEFAULT_MODELS[next]);
    if (next === "ollama" && !baseUrl) {
      setBaseUrl("http://127.0.0.1:11434");
    } else if (next !== "ollama" && baseUrl === "http://127.0.0.1:11434") {
      setBaseUrl("");
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (provider !== "ollama" && !aiConsentGranted) {
      setError(
        "Please enable AI processing consent above before sending a brief to a cloud AI provider (or switch to air-gapped Local Ollama)."
      );
      return;
    }
    if (!brief.trim()) {
      setError("Paste a meeting brief, agenda, or account notes first.");
      return;
    }
    if (provider !== "ollama" && !apiKey.trim()) {
      setError("Enter your provider API key (never stored server-side) or switch to local Ollama.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/ai/cue-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim() || undefined,
          baseUrl: baseUrl.trim() || undefined,
          model: model.trim() || undefined,
          brief: brief.trim(),
          existingNodeTitles: existingNodes.map((n) => n.title).filter(Boolean).slice(0, 40),
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `AI deck request failed (${res.status})`);
      }

      const data = (await res.json()) as Partial<CueDeckResponse>;
      setPreview({
        cards: Array.isArray(data.cards) ? data.cards : [],
        rules: Array.isArray(data.rules) ? data.rules : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate AI cue deck.");
    } finally {
      setLoading(false);
    }
  };

  const handleInsert = async () => {
    if (!preview) return;
    const now = Date.now();
    const baseZ = existingNodes.reduce((max, n) => Math.max(max, n.zIndex), 1);

    const createdNodes: CanvasNode[] = preview.cards.map((card, idx) => {
      const id = `ai-card-${now}-${idx}`;
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const base = {
        id,
        x: 120 + col * 360,
        y: 120 + row * 280,
        width: 320,
        height: 240,
        zIndex: baseZ + idx + 1,
        title: card.title || `Cue Card ${idx + 1}`,
        color: "#0f172a",
        tags: ["ai-cue-deck"],
        createdAt: now + idx,
        updatedAt: now + idx,
      };
      if (card.type === "checklist") {
        const items = card.body
          .split("\n")
          .map((line) => line.replace(/^[-*[\] x]+/i, "").trim())
          .filter(Boolean)
          .map((text, itemIdx) => ({
            id: `${id}-item-${itemIdx}`,
            text,
            done: false,
          }));
        return { ...base, type: "checklist" as const, items };
      }
      if (card.type === "markdown") {
        return { ...base, type: "markdown" as const, markdown: card.body };
      }
      return { ...base, type: "sticky" as const, text: card.body };
    });

    // Map any rule targeting a card title or fallback to the first created card.
    const mappedRules: CallCueRule[] = preview.rules.map((rule, idx) => {
      const matchedNode =
        createdNodes.find(
          (n) => n.title.toLowerCase() === rule.targetNodeId.toLowerCase()
        ) ??
        existingNodes.find(
          (n) =>
            n.id === rule.targetNodeId ||
            n.title.toLowerCase() === rule.targetNodeId.toLowerCase()
        ) ??
        createdNodes[idx % Math.max(1, createdNodes.length)] ??
        existingNodes[0];

      return {
        ...rule,
        targetNodeId: matchedNode ? matchedNode.id : rule.targetNodeId,
        visibility: "team",
      };
    });

    if (onInsertDeck) {
      await onInsertDeck(createdNodes, mappedRules);
    }
    for (const rule of mappedRules) {
      await onSaveTeamRule?.(rule);
      upsertRule(rule);
    }
    setPreview(null);
    setBrief("");
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-deck-title"
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <header className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 id="ai-deck-title" className="text-sm font-bold text-white">
                AI Cue Deck Builder (BYOK / Local Ollama)
              </h2>
              <p className="text-[11px] text-slate-400">
                Paste your meeting agenda to generate linked canvas cards and trigger rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI cue deck builder"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div
            role="note"
            data-testid="eu-ai-act-banner"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-100"
          >
            <ShieldAlert className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-sky-200">
                EU AI Act Art. 50 · AI-generated — review before presenting
              </p>
              <p className="text-sky-100/80">
                Default cloud routing uses Mistral AI (Paris, EU). For air-gapped sovereignty, select Local Ollama (in-VPC). API keys are pass-through only and never stored.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer text-[11px] text-slate-300">
            <input
              type="checkbox"
              checked={aiConsentGranted}
              disabled={consentSaving}
              onChange={(e) => void handleToggleConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-600 accent-sky-500"
            />
            <span>
              I consent to sending this meeting brief to the selected AI provider to generate cue cards and trigger rules (GDPR Art. 6/7 · persisted to my consent ledger).
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleGenerate(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ai-provider" className="text-xs font-semibold text-slate-300">
                  Provider
                </label>
                <select
                  id="ai-provider"
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value as AiCueProvider)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                >
                  <option value="mistral">Mistral AI (Paris, EU — Default)</option>
                  <option value="ollama">Local Ollama (Air-Gapped)</option>
                  <option value="openai">OpenAI (BYOK)</option>
                  <option value="anthropic">Anthropic Claude (BYOK)</option>
                  <option value="gemini">Google Gemini (BYOK)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ai-model" className="text-xs font-semibold text-slate-300">
                  Model
                </label>
                <input
                  id="ai-model"
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {provider !== "ollama" && (
                <div className="space-y-1">
                  <label htmlFor="ai-api-key" className="text-xs font-semibold text-slate-300">
                    API Key (pass-through only)
                  </label>
                  <input
                    id="ai-api-key"
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="API key…"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="ai-base-url" className="text-xs font-semibold text-slate-300">
                  Custom Base URL {provider === "ollama" ? "(required for Ollama)" : "(optional)"}
                </label>
                <input
                  id="ai-base-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={provider === "ollama" ? "http://127.0.0.1:11434" : "https://api.mistral.ai/v1"}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="ai-brief" className="text-xs font-semibold text-slate-300">
                Meeting Brief / Agenda
              </label>
              <textarea
                id="ai-brief"
                rows={4}
                maxLength={16000}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder="Paste your call agenda, buyer personas, likely objections, and timing plan…"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={loading || (provider !== "ollama" && !aiConsentGranted)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {loading ? "Generating Deck…" : "Generate Preview"}
              </button>
            </div>
          </form>

          {/* Generated Preview */}
          {preview && (
            <section className="space-y-3 pt-3 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Preview: {preview.cards.length} cards &amp; {preview.rules.length} cue rules
                  </h3>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 font-medium">
                    AI-generated — review before presenting
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleInsert()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Insert into Board &amp; Cue Deck
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {preview.cards.map((card, i) => (
                  <div
                    key={`${card.title}-${i}`}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{card.title}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                        {card.type}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-3 whitespace-pre-wrap">
                      {card.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
