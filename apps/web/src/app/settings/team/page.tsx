"use client";

import React, { useEffect, useState } from "react";
import { Link2, Trash2, Users } from "lucide-react";

interface BoardItem {
  id: string;
  title: string;
  roomId: string;
  role: string;
}

interface ShareItem {
  id: string;
  label: string;
  role: string;
  expiresAt: string;
  active: boolean;
}

const RBAC_ROLES = [
  { role: "owner", perms: "Full control, billing, SSO, erasure transfer" },
  { role: "admin", perms: "Members, SSO/SCIM, workspaces, compliance pack" },
  { role: "editor", perms: "Read, write, comment, share links" },
  { role: "commenter", perms: "Read and comment on nodes" },
  { role: "viewer", perms: "Read-only guest or observer" },
] as const;

export default function SettingsTeamPage() {
  const [boards, setBoards] = useState<BoardItem[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState("");
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("editor");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/boards")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { boards?: BoardItem[] } | null) => {
        const list = data?.boards ?? [];
        setBoards(list);
        const first = list[0];
        if (first) setSelectedBoardId(first.id);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!selectedBoardId) return;
    fetch(`/api/boards/${encodeURIComponent(selectedBoardId)}/share`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { shares?: ShareItem[] } | null) => {
        setShares(data?.shares ?? []);
      })
      .catch(() => setShares([]));
  }, [selectedBoardId]);

  async function handleCreateShare() {
    if (!selectedBoardId) return;
    const res = await fetch(`/api/boards/${encodeURIComponent(selectedBoardId)}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "External guest viewer", expiresInHours: 168 }),
    });
    if (res.ok) {
      setNotice("Read-only viewer share link created.");
      const listRes = await fetch(`/api/boards/${encodeURIComponent(selectedBoardId)}/share`);
      if (listRes.ok) {
        const data = (await listRes.json()) as { shares?: ShareItem[] };
        setShares(data.shares ?? []);
      }
    }
  }

  async function handleRevokeShare(shareId: string) {
    if (!selectedBoardId) return;
    const res = await fetch(
      `/api/boards/${encodeURIComponent(selectedBoardId)}/share/${encodeURIComponent(shareId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setShares((prev) => prev.map((s) => (s.id === shareId ? { ...s, active: false } : s)));
      setNotice("Share link revoked immediately across sync-server.");
    }
  }

  function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(
      `Invitation queued for ${inviteEmail} as ${inviteRole} (email delivery via Brevo EU when configured).`
    );
    setInviteEmail("");
  }

  return (
    <>
      {notice && (
        <div role="status" className="rounded-xl border px-4 py-3 text-xs" style={{ borderColor: "var(--vc-success)" }}>
          {notice}
        </div>
      )}

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          <h2 className="text-lg font-bold">5-Role RBAC Matrix &amp; Invites</h2>
        </div>

        <form onSubmit={handleInviteSubmit} className="mt-4 flex flex-wrap gap-2">
          <input
            type="email"
            required
            placeholder="teammate@company.eu"
            aria-label="Teammate email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="min-w-[220px] flex-1 rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          />
          <select
            aria-label="Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value)}
            className="rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          >
            {RBAC_ROLES.map((r) => (
              <option key={r.role} value={r.role}>
                {r.role}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-[40px] rounded-lg px-4 text-xs font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Invite member
          </button>
        </form>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {RBAC_ROLES.map((r) => (
            <div
              key={r.role}
              className="rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
            >
              <span className="font-semibold uppercase">{r.role}</span>
              <p className="mt-0.5" style={{ color: "var(--vc-text-muted)" }}>{r.perms}</p>
            </div>
          ))}
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
            <h2 className="text-lg font-bold">Share Link Audit &amp; Revocation</h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Select board"
              value={selectedBoardId}
              onChange={(e) => setSelectedBoardId(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleCreateShare()}
              disabled={!selectedBoardId}
              className="min-h-[38px] rounded-lg px-3 text-xs font-semibold disabled:opacity-50"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              New viewer link
            </button>
          </div>
        </div>

        <div className="mt-4 divide-y" style={{ borderColor: "var(--vc-border)" }}>
          {shares.length === 0 ? (
            <p className="py-3 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              No share links created for this board.
            </p>
          ) : (
            shares.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-medium">
                    {s.label}{" "}
                    <span style={{ color: s.active ? "var(--vc-success)" : "var(--vc-text-muted)" }}>
                      ({s.active ? "active" : "revoked"})
                    </span>
                  </p>
                  <p style={{ color: "var(--vc-text-muted)" }}>
                    Role: {s.role} · Expires {new Date(s.expiresAt).toLocaleDateString()}
                  </p>
                </div>
                {s.active && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeShare(s.id)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs"
                    style={{ borderColor: "var(--vc-border-strong)", color: "var(--vc-danger)" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
