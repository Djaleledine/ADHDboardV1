"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Cloud,
  FolderKanban,
  HardDrive,
  LogIn,
  Plus,
  Sparkles,
} from "lucide-react";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";
import { MobileBottomSheet } from "../../../components/mobile/MobileBottomSheet";
import type { TemplateId } from "../../../canvas/templates";

const RECENT_ROOMS_KEY = "velocanvas_recent_rooms";

interface LocalRoomEntry {
  roomId: string;
  visitedAt?: number;
  source: "recent" | "indexeddb" | "default";
}

interface BoardSummary {
  id: string;
  roomId?: string;
  room_id?: string;
  title: string;
  updatedAt?: string;
  updated_at?: string;
}

interface OrgSummary {
  id: string;
  name: string;
}

const QUICK_TEMPLATES: { id: TemplateId | "blank"; label: string; desc: string }[] = [
  { id: "blank", label: "Blank Board", desc: "Clean starter space" },
  { id: "sprint-hub", label: "Sprint Hub", desc: "Kanban, tasks & flow" },
  { id: "sales-discovery", label: "Discovery Call", desc: "Battlecards & cues" },
  { id: "ops-roadmap", label: "Roadmap", desc: "Now / Next / Later" },
  { id: "weekly-planner", label: "Weekly Plan", desc: "Daily priorities" },
  { id: "brainstorm-flow", label: "Brainstorm", desc: "Clustered stickies" },
];

function hasLoggedInHintCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim() === "vc_logged_in=1");
}

function slugifyRoomId(name: string): string {
  const cleaned = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 6);
  return cleaned ? `${cleaned}-${suffix}` : `board-${suffix}`;
}

function formatRoomLabel(roomId: string): string {
  if (roomId === "sandbox-local") return "Local Board";
  return roomId;
}

function formatRelative(ts?: number): string {
  if (!ts) return "Saved on device";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function MobileBoardsPage() {
  const router = useRouter();
  const [localRooms, setLocalRooms] = useState<LocalRoomEntry[]>([
    { roomId: "sandbox-local", source: "default" },
  ]);
  const [cloudBoards, setCloudBoards] = useState<BoardSummary[]>([]);
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [boardName, setBoardName] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId | "blank">("blank");
  const [createMode, setCreateMode] = useState<"local" | "cloud">("local");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // 1. Discover Local & Offline Boards from localStorage + IndexedDB
  useEffect(() => {
    let active = true;
    const byId = new Map<string, LocalRoomEntry>();
    byId.set("sandbox-local", { roomId: "sandbox-local", source: "default" });

    try {
      const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (
              item &&
              typeof item === "object" &&
              typeof (item as { roomId?: unknown }).roomId === "string"
            ) {
              const roomId = (item as { roomId: string }).roomId;
              const visitedAt =
                typeof (item as { visitedAt?: unknown }).visitedAt === "number"
                  ? (item as { visitedAt: number }).visitedAt
                  : undefined;
              if (roomId && !roomId.startsWith("e2e-")) {
                byId.set(roomId, { roomId, visitedAt, source: "recent" });
              }
            }
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    const applyList = () => {
      if (!active) return;
      const sorted = Array.from(byId.values()).sort(
        (a, b) => (b.visitedAt ?? 0) - (a.visitedAt ?? 0),
      );
      setLocalRooms(sorted);
    };

    applyList();

    // Optionally discover IndexedDB rooms if supported (Chromium/Safari 14+)
    const idbFactory =
      typeof indexedDB !== "undefined"
        ? (indexedDB as IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> })
        : null;
    if (idbFactory && typeof idbFactory.databases === "function") {
      void idbFactory
        .databases()
        .then((dbs) => {
          if (!active) return;
          for (const db of dbs) {
            const name = db.name ?? "";
            if (name.startsWith("velocanvas-room-")) {
              const roomId = name.slice("velocanvas-room-".length);
              if (roomId && !byId.has(roomId) && !roomId.startsWith("e2e-")) {
                byId.set(roomId, { roomId, source: "indexeddb" });
              }
            }
          }
          applyList();
        })
        .catch(() => {
          // Ignore unsupported databases() implementations
        });
    }

    return () => {
      active = false;
    };
  }, []);

  // 2. Fetch Synced Cloud Boards ONLY when vc_logged_in=1 cookie is present (zero guest 401s)
  useEffect(() => {
    const loggedIn = hasLoggedInHintCookie();
    setIsSignedIn(loggedIn);
    if (!loggedIn) return;

    let active = true;
    setCloudLoading(true);
    setCloudNotice(null);

    Promise.all([
      fetch("/api/orgs", { credentials: "same-origin", cache: "no-store" }),
      fetch("/api/boards", { credentials: "same-origin", cache: "no-store" }),
    ])
      .then(async ([orgsRes, boardsRes]) => {
        if (!active) return;
        if (boardsRes.status === 401) {
          setIsSignedIn(false);
          setCloudBoards([]);
          return;
        }
        if (boardsRes.status === 503) {
          setCloudNotice("Cloud sync database is currently unavailable. Local boards still work offline.");
          return;
        }
        if (orgsRes.ok) {
          const orgData = (await orgsRes.json().catch(() => null)) as
            | { organizations?: OrgSummary[] }
            | null;
          if (orgData && Array.isArray(orgData.organizations)) {
            setOrgs(orgData.organizations);
          }
        }
        if (!boardsRes.ok) {
          setCloudNotice("Unable to load synced cloud boards right now.");
          return;
        }
        const data = (await boardsRes.json().catch(() => null)) as
          | { boards?: BoardSummary[] }
          | BoardSummary[]
          | null;
        const list = Array.isArray(data) ? data : (data?.boards ?? []);
        setCloudBoards(list);
      })
      .catch(() => {
        if (active) {
          setCloudNotice("Offline — showing boards saved on this device.");
        }
      })
      .finally(() => {
        if (active) setCloudLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleCreateBoard = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const title = boardName.trim() || "Untitled Board";
      setCreateError(null);
      setCreating(true);

      try {
        const roomId = slugifyRoomId(title);
        const templateQuery =
          selectedTemplate !== "blank" ? `?template=${encodeURIComponent(selectedTemplate)}` : "";

        if (createMode === "cloud" && isSignedIn) {
          const res = await fetch("/api/boards", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, roomId }),
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => null)) as { message?: string } | null;
            setCreateError(payload?.message || "Could not create cloud board. Try Local Offline.");
            setCreating(false);
            return;
          }
          const created = (await res.json().catch(() => null)) as
            | { board?: { roomId?: string; room_id?: string }; roomId?: string }
            | null;
          const targetRoom =
            created?.board?.roomId ?? created?.board?.room_id ?? created?.roomId ?? roomId;
          setNewBoardOpen(false);
          setBoardName("");
          router.push(`/m/room/${encodeURIComponent(targetRoom)}${templateQuery}`);
          return;
        }

        // Local offline board: jump directly into mobile canvas route (persists in IndexedDB)
        setNewBoardOpen(false);
        setBoardName("");
        router.push(`/m/room/${encodeURIComponent(roomId)}${templateQuery}`);
      } catch {
        setCreateError("Network unavailable. Switch to Local Offline to start instantly.");
      } finally {
        setCreating(false);
      }
    },
    [boardName, createMode, isSignedIn, router, selectedTemplate],
  );

  return (
    <MobileAppShell title="Boards" desktopHref="/dashboard">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3.5 pb-8 space-y-5 bg-[var(--vc-bg)] text-[var(--vc-text)]">
        {/* Header + New Board Action */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Your Boards</h1>
            <p className="text-xs text-[var(--vc-text-muted)]">
              Instant local boards &amp; synced cloud rooms
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateMode(isSignedIn ? "cloud" : "local");
              setNewBoardOpen(true);
            }}
            className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Board</span>
          </button>
        </div>

        {/* Section 1: Local & Offline Boards */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)] px-1 flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Local &amp; Offline Boards</span>
          </h2>
          <div className="space-y-2">
            {localRooms.map((entry) => (
              <Link
                key={entry.roomId}
                href={`/m/room/${encodeURIComponent(entry.roomId)}`}
                className="min-h-[60px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
              >
                <FolderKanban className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">
                    {formatRoomLabel(entry.roomId)}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--vc-text-muted)] truncate">
                    {entry.roomId} · {formatRelative(entry.visitedAt)}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
              </Link>
            ))}
          </div>
        </section>

        {/* Section 2: Synced Cloud Boards */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)] flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Synced Cloud Boards</span>
            </h2>
            {orgs.length > 0 && (
              <span className="text-[10px] text-[var(--vc-text-muted)] truncate max-w-[140px]">
                {orgs[0]!.name}
              </span>
            )}
          </div>

          {!isSignedIn ? (
            <div className="rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 space-y-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold">Sign in to sync across devices</div>
                <p className="text-xs text-[var(--vc-text-muted)] leading-relaxed">
                  Your local boards are always available offline here. Sign in to sync boards,
                  teams, and live call decks between desktop and mobile.
                </p>
              </div>
              <Link
                href="/login?redirectTo=/m/boards"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in to sync across devices</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {cloudLoading && (
                <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 text-xs text-[var(--vc-text-muted)]">
                  Loading synced boards…
                </div>
              )}

              {cloudNotice && (
                <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-warning)] bg-[var(--vc-surface)] p-3 text-xs text-[var(--vc-warning)]">
                  {cloudNotice}
                </div>
              )}

              {!cloudLoading && !cloudNotice && cloudBoards.length === 0 && (
                <div className="rounded-[var(--vc-radius-xl)] border border-dashed border-[var(--vc-border-strong)] bg-[var(--vc-surface)] p-4 text-center space-y-2">
                  <p className="text-xs text-[var(--vc-text-muted)]">
                    No cloud boards yet. Tap New Board above to create one.
                  </p>
                </div>
              )}

              {cloudBoards.map((board) => {
                const roomKey = board.roomId ?? board.room_id ?? board.id;
                return (
                  <Link
                    key={board.id}
                    href={`/m/room/${encodeURIComponent(roomKey)}`}
                    className="min-h-[60px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)] transition-colors"
                  >
                    <Cloud className="w-5 h-5 text-[var(--vc-success)] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{board.title}</div>
                      <div className="text-[11px] font-mono text-[var(--vc-text-muted)] truncate">
                        {roomKey}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* New Board Sheet with Quick Template Picker */}
      <MobileBottomSheet
        open={newBoardOpen}
        title="New Board"
        subtitle="Start locally offline or create a synced room"
        onClose={() => setNewBoardOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateBoard(e)} className="space-y-4 pb-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--vc-text-muted)]">Board Name</span>
            <input
              type="text"
              value={boardName}
              onChange={(e) => setBoardName(e.target.value)}
              placeholder="e.g. Sprint Planning, Q1 Ideas…"
              className="w-full min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-sm"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--vc-text-muted)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
              <span>Template</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`min-h-[58px] rounded-[var(--vc-radius-md)] border p-2.5 text-left transition-colors ${
                      active
                        ? "border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)]"
                        : "border-[var(--vc-border)] bg-[var(--vc-surface)]"
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{tpl.label}</div>
                    <div className="text-[10px] text-[var(--vc-text-muted)] truncate mt-0.5">
                      {tpl.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {isSignedIn && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCreateMode("local")}
                className={`min-h-[40px] rounded-[var(--vc-radius-md)] border text-xs font-semibold ${
                  createMode === "local"
                    ? "border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]"
                    : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
                }`}
              >
                Local Offline
              </button>
              <button
                type="button"
                onClick={() => setCreateMode("cloud")}
                className={`min-h-[40px] rounded-[var(--vc-radius-md)] border text-xs font-semibold ${
                  createMode === "cloud"
                    ? "border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]"
                    : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
                }`}
              >
                Synced Cloud
              </button>
            </div>
          )}

          {createError && (
            <p className="rounded-[var(--vc-radius-md)] border border-[var(--vc-danger)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs text-[var(--vc-danger)]">
              {createError}
            </p>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-sm font-semibold disabled:opacity-50"
          >
            {creating ? "Creating…" : createMode === "cloud" && isSignedIn ? "Create Cloud Board" : "Open Local Board"}
          </button>
        </form>
      </MobileBottomSheet>
    </MobileAppShell>
  );
}
