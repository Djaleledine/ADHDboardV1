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
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [justCreatedUrl, setJustCreatedUrl] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, dialogRef, onClose);

  const apiBase = `/api/boards/${encodeURIComponent(boardId)}/share`;

  const loadLinks = useCallback(async () => {
    setError(null);
    setServiceUnavailable(false);
    const hasSessionHint =
      typeof document !== "undefined" && document.cookie.includes("vc_logged_in=1");
    if (!hasSessionHint) {
      setLinks([]);
      setLoading(false);
      setServiceUnavailable(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiBase, { method: "GET", credentials: "same-origin" });
      if (res.status === 503) {
        setLinks([]);
        setServiceUnavailable(true);
        return;
      }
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
      setServiceUnavailable(false);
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
      window.prompt("Copy room URL:", text);
    }
  };

  const handleCopyLiveRoomUrl = async () => {
    if (typeof window === "undefined") return;
    await copyText("live-room", window.location.href);
  };

  const handleCreate = async () => {
    if (readOnly || creating) return;
    setCreating(true);
    setError(null);
    setServiceUnavailable(false);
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
      if (res.status === 503) {
        setServiceUnavailable(true);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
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
      if (res.status === 503) {
        setServiceUnavailable(true);
        return;
      }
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
      data-wheel-trap="true"
      className="fixed inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overscroll-contain"
      style={{ zIndex: "var(--vc-z-modal)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        data-wheel-trap="true"
        className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden overscroll-contain"
        style={{
          backgroundColor: "var(--vc-surface-popover)",
          borderColor: "var(--vc-border)",
          color: "var(--vc-text)",
          boxShadow: "var(--vc-shadow-popover)",
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: "var(--vc-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="p-2 rounded-xl"
              style={{
                backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                color: "var(--vc-accent)",
              }}
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="share-dialog-title"
                className="text-sm font-bold"
                style={{ color: "var(--vc-text)" }}
              >
                Share Board
              </h2>
              {!serviceUnavailable && (
                <p
                  className="text-[13px] flex items-center gap-1.5 mt-0.5"
                  style={{ color: "var(--vc-text-muted)" }}
                >
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[13px] font-medium"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--vc-accent) 10%, transparent)",
                      borderColor: "color-mix(in srgb, var(--vc-accent) 30%, transparent)",
                      color: "var(--vc-accent)",
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    View-only links
                  </span>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share dialog"
            className="p-1.5 rounded-lg transition-colors hover:opacity-80"
            style={{ color: "var(--vc-text-muted)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto overscroll-contain">
          {serviceUnavailable ? (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border p-4 space-y-3"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            >
              <p className="text-[13px] leading-relaxed">
                This board is saved in your browser. Sign in to create expiring view-only share links.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyLiveRoomUrl()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-[13px] font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                {copiedId === "live-room" ? (
                  <Check className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
                {copiedId === "live-room" ? "Link copied" : "Copy link"}
              </button>
              <p className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                Your call prompter and private notes are never shared.
              </p>
            </div>
          ) : !readOnly ? (
            <div
              className="space-y-3 p-4 rounded-xl border"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <p className="text-[13px] font-medium" style={{ color: "var(--vc-text)" }}>
                Can look — they see live numbers but can&apos;t change them
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Share link label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Label (e.g. Client review)"
                  className="sm:col-span-2 border rounded-xl px-3 py-2 min-h-[44px] text-[13px] outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
                <select
                  aria-label="Share link expiry"
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  className="border rounded-xl px-2.5 py-2 min-h-[44px] text-[13px] outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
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
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl disabled:opacity-50 text-[13px] font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                {creating ? "Creating link..." : "Create & copy link"}
              </button>
              <p className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                Your call prompter and private notes are never shared.
              </p>
            </div>
          ) : (
            <div
              className="px-3 py-2 rounded-xl border text-[11px]"
              style={{
                backgroundColor: "color-mix(in srgb, var(--vc-warning) 10%, transparent)",
                borderColor: "color-mix(in srgb, var(--vc-warning) 30%, transparent)",
                color: "var(--vc-warning)",
              }}
            >
              Read-only viewers cannot create or revoke share links.
            </div>
          )}

          {justCreatedUrl && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 p-2.5 rounded-xl border text-xs"
              style={{
                backgroundColor: "color-mix(in srgb, var(--vc-success) 10%, transparent)",
                borderColor: "color-mix(in srgb, var(--vc-success) 32%, transparent)",
              }}
            >
              <input
                type="text"
                readOnly
                aria-label="Newly created share URL"
                value={justCreatedUrl}
                className="flex-1 min-w-0 bg-transparent font-mono text-[11px] outline-none"
                style={{ color: "var(--vc-text)" }}
              />
              <button
                type="button"
                onClick={() => void copyText("latest", justCreatedUrl)}
                aria-label="Copy new share URL"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--vc-success) 20%, transparent)",
                  color: "var(--vc-success)",
                }}
              >
                {copiedId === "latest" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "latest" ? "Copied" : "Copy"}
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl border text-[11px]"
              style={{
                backgroundColor: "color-mix(in srgb, var(--vc-danger) 10%, transparent)",
                borderColor: "color-mix(in srgb, var(--vc-danger) 32%, transparent)",
                color: "var(--vc-danger)",
              }}
            >
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--vc-text-muted)" }}
            >
              Active Share Links ({links.length})
            </div>
            <div
              data-wheel-trap="true"
              className="max-h-56 overflow-y-auto overscroll-contain space-y-2"
            >
              {loading ? (
                <div
                  className="py-6 text-center text-xs"
                  style={{ color: "var(--vc-text-muted)" }}
                >
                  Loading links...
                </div>
              ) : links.length === 0 ? (
                <div
                  className="py-6 text-center text-xs rounded-xl border border-dashed"
                  style={{
                    color: "var(--vc-text-muted)",
                    borderColor: "var(--vc-border)",
                  }}
                >
                  No active share links yet.
                </div>
              ) : (
                links.map((item) => {
                  const url = buildShareUrl(item);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border"
                      style={{
                        backgroundColor: "var(--vc-surface-elevated)",
                        borderColor: "var(--vc-border)",
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-xs font-semibold truncate"
                            style={{ color: "var(--vc-text)" }}
                          >
                            {item.label}
                          </span>
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: "color-mix(in srgb, var(--vc-warning) 15%, transparent)",
                              color: "var(--vc-warning)",
                            }}
                          >
                            Read-Only
                          </span>
                        </div>
                        <div
                          className="text-[10px] mt-0.5"
                          style={{ color: "var(--vc-text-muted)" }}
                        >
                          Expires {new Date(item.expiresAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {url && (
                          <button
                            type="button"
                            aria-label={`Copy share link ${item.label}`}
                            onClick={() => void copyText(item.id, url)}
                            className="p-1.5 rounded-lg border transition-colors hover:opacity-85"
                            style={{
                              backgroundColor: "var(--vc-surface)",
                              borderColor: "var(--vc-border)",
                              color: "var(--vc-text)",
                            }}
                            title="Copy link"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5" style={{ color: "var(--vc-success)" }} />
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
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-50 transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: "color-mix(in srgb, var(--vc-danger) 15%, transparent)",
                              color: "var(--vc-danger)",
                            }}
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

          <p
            className="text-[10px] leading-relaxed"
            style={{ color: "var(--vc-text-muted)" }}
          >
            Revoking a link immediately disconnects active viewer sessions holding that token.
            Traffic is encrypted in transit via TLS/WSS.
          </p>
        </div>
      </div>
    </div>
  );
}
