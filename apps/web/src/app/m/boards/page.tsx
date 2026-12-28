"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FolderKanban, Plus } from "lucide-react";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";

interface BoardSummary {
  id: string;
  roomId?: string;
  room_id?: string;
  title: string;
  updatedAt?: string;
  updated_at?: string;
}

export default function MobileBoardsPage() {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/boards", { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(res.status === 401 ? "Sign in to load synced boards." : "Unable to load boards.");
        }
        const data = (await res.json()) as { boards?: BoardSummary[] } | BoardSummary[];
        if (!active) return;
        const list = Array.isArray(data) ? data : (data.boards ?? []);
        setBoards(list);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Offline mode — showing local board.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <MobileAppShell title="Boards" desktopHref="/dashboard">
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div className="flex items-center justify-between px-1">
          <h1 className="text-base font-bold">Your Boards</h1>
          <Link
            href="/m/room/sandbox-local"
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Local Board</span>
          </Link>
        </div>

        {loading && (
          <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 text-xs text-[var(--vc-text-muted)]">
            Loading synced boards…
          </div>
        )}

        {error && (
          <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-warning)] bg-[var(--vc-surface)] p-3 text-xs text-[var(--vc-warning)]">
            {error}
          </div>
        )}

        <div className="space-y-2">
          {boards.map((board) => {
            const roomKey = board.roomId ?? board.room_id ?? board.id;
            return (
              <Link
                key={board.id}
                href={`/m/room/${encodeURIComponent(roomKey)}`}
                className="min-h-[60px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)]"
              >
                <FolderKanban className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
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

          {!loading && boards.length === 0 && (
            <Link
              href="/m/room/sandbox-local"
              className="min-h-[64px] rounded-[var(--vc-radius-xl)] border border-dashed border-[var(--vc-border-strong)] bg-[var(--vc-surface)] px-4 py-4 flex items-center justify-between text-sm"
            >
              <span>Open local offline workspace</span>
              <ArrowRight className="w-4 h-4 text-[var(--vc-accent)]" />
            </Link>
          )}
        </div>
      </div>
    </MobileAppShell>
  );
}
