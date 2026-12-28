"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Eye, Link2, Plus, Trash2, X } from "lucide-react";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface ShareLinkRecord {
  id: string;
  label: string;
  role: "viewer";
  shareUrl?: string;
  token?: string;
  expiresAt: string;
  revokedAt?: string | null;
  createdAt?: string;
}

export interface ShareDialogProps {
  open: boolean;
  boardId: string;
  readOnly?: boolean;
  onClose: () => void;
}

const EXPIRY_OPTIONS = [
  { label: "24 hours", hours: 24 },
  { label: "7 days", hours: 24 * 7 },
  { label: "30 days", hours: 24 * 30 },
  { label: "90 days", hours: 24 * 90 },
];

export function ShareDialog({
  open,
  boardId,
  readOnly = false,
  onClose,
}: ShareDialogProps) {
  const [links, setLinks] = useState<ShareLinkRecord[]>([]);
  const [label, setLabel] = useState("External Viewer");
  const [expiresInHours, setExpiresInHours] = useState<number>(24 * 7);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [justCreatedUrl, setJustCreatedUrl] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, dialogRef, onClose);

  const apiBase = `/api/boards/${encodeURIComponent(boardId)}/share`;

  const loadLinks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiBase, { method: "GET", credentials: "same-origin" });
      if (res.status === 401 || res.status === 404) {
        setLinks([]);
        setError(
          res.status === 401
            ? "Sign in to manage expiring share links for this workspace."
            : "Share links are available for saved workspace boards."
        );
        return;
      }
      if (!res.ok) {
        throw new Error(`Failed to load share links (${res.status})`);
      }
      const data = (await res.json()) as {
        links?: ShareLinkRecord[];
        tokens?: ShareLinkRecord[];
        shares?: ShareLinkRecord[];
      };
      const items = data.links ?? data.tokens ?? data.shares ?? [];
      setLinks(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load share links");
    } finally {
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    if (!open) {
      setJustCreatedUrl(null);
      setCopiedId(null);
      return;
    }
    void loadLinks();
  }, [open, loadLinks]);

  if (!open) return null;

  const buildShareUrl = (record: ShareLinkRecord): string => {
    if (record.shareUrl) return record.shareUrl;
    if (record.token && typeof window !== "undefined") {
      const url = new URL(`/room/${encodeURIComponent(boardId)}`, window.location.origin);
      url.searchParams.set("share", record.token);
      return url.toString();
    }
    return "";
  };

  const copyText = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      window.prompt("Copy read-only share link:", text);
    }
  };

  const handleCreate = async () => {
    if (readOnly || creating) return;
    setCreating(true);
    setError(null);
    setJustCreatedUrl(null);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim() || "External Viewer",
          expiresInHours,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
        throw new Error(body?.message ?? body?.error ?? `Failed to create share link (${res.status})`);
      }
      const created = (await res.json()) as ShareLinkRecord;
      const url = buildShareUrl(created);
      if (url) {
        setJustCreatedUrl(url);
        await copyText(created.id, url);
      }
      setLinks((prev) => [{ ...created, role: "viewer" }, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create share link");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (shareId: string) => {
    if (readOnly || revokingId) return;
    setRevokingId(shareId);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/${encodeURIComponent(shareId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        throw new Error(`Failed to revoke share link (${res.status})`);
      }
      setLinks((prev) => prev.filter((item) => item.id !== shareId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke share link");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400">
              <Link2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="share-dialog-title" className="text-sm font-bold text-white">
                Share Board
              </h2>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                  <Eye className="w-2.5 h-2.5" aria-hidden="true" />
                  Read-Only Viewer Access
                </span>
                <span>Expiring revocable tokens</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!readOnly ? (
            <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Share link label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Link label (e.g. Client review)"
                  className="sm:col-span-2 bg-slate-900 border border-slate-800 focus:border-indigo-400 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
                <select
                  aria-label="Share link expiry"
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 outline-none"
                >
                  {EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.hours} value={opt.hours}>
                      Expires in {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreate()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {creating ? "Creating link..." : "Create Read-Only Share Link"}
              </button>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
              Read-only viewers cannot create or revoke share links.
            </div>
          )}

          {justCreatedUrl && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs"
            >
              <input
                type="text"
                readOnly
                aria-label="Newly created share URL"
                value={justCreatedUrl}
                className="flex-1 min-w-0 bg-transparent font-mono text-[11px] text-emerald-200 outline-none"
              />
              <button
                type="button"
                onClick={() => void copyText("latest", justCreatedUrl)}
                aria-label="Copy new share URL"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-semibold shrink-0"
              >
                {copiedId === "latest" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "latest" ? "Copied" : "Copy"}
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Active Share Links ({links.length})
            </div>
            <div className="max-h-56 overflow-y-auto space-y-2">
              {loading ? (
                <div className="py-6 text-center text-xs text-slate-400">Loading links...</div>
              ) : links.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 rounded-xl border border-dashed border-slate-800">
                  No active share links yet.
                </div>
              ) : (
                links.map((item) => {
                  const url = buildShareUrl(item);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {item.label}
                          </span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            Read-Only
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Expires {new Date(item.expiresAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {url && (
                          <button
                            type="button"
                            aria-label={`Copy share link ${item.label}`}
                            onClick={() => void copyText(item.id, url)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                            title="Copy link"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={revokingId === item.id}
                            aria-label={`Revoke share link ${item.label}`}
                            onClick={() => void handleRevoke(item.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-semibold disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <p className="text-[10px] text-slate-500 leading-relaxed">
            Revoking a link immediately disconnects active viewer sessions holding that token.
            Traffic is encrypted in transit via TLS/WSS.
          </p>
        </div>
      </div>
    </div>
  );
}
