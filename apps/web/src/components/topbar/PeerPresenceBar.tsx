"use client";

import React from "react";
import type { PeerAwarenessState } from "@velocanvas/sync";
import { Trophy } from "lucide-react";

export interface PeerPresenceBarProps {
  peers: PeerAwarenessState[];
  followingPeerId?: number | null;
  onToggleFollowPeer?: (clientId: number) => void;
  showXpBadge?: boolean;
  level?: number;
  totalXp?: number;
  onOpenQuests?: () => void;
}

export function PeerPresenceBar({
  peers,
  followingPeerId,
  onToggleFollowPeer,
  showXpBadge = false,
  level = 1,
  totalXp = 0,
  onOpenQuests,
}: PeerPresenceBarProps) {
  return (
    <>
      {showXpBadge && onOpenQuests && (
        <button
          type="button"
          onClick={onOpenQuests}
          aria-label="Open WASM Focus XP HUD"
          title="WASM Focus Engine XP & Achievements"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 text-xs font-bold transition-transform hover:scale-105"
        >
          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Lv.{level}</span>
          <span className="hidden lg:inline font-mono text-[10px] opacity-80">{totalXp} XP</span>
        </button>
      )}

      {peers.length > 0 && (
        <div className="flex items-center -space-x-1.5 pr-1.5 border-r border-slate-700/60">
          {peers.slice(0, 4).map((peer) => {
            const isFollowing = followingPeerId === peer.clientId;
            return (
              <button
                key={peer.clientId}
                type="button"
                aria-pressed={isFollowing}
                aria-label={
                  isFollowing
                    ? `Stop following ${peer.user.name}`
                    : `Follow ${peer.user.name}`
                }
                onClick={() => onToggleFollowPeer?.(peer.clientId)}
                title={
                  isFollowing
                    ? `Stop following ${peer.user.name}`
                    : `Follow ${peer.user.name}'s viewport`
                }
                style={{ backgroundColor: peer.user.color }}
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-slate-950 border-2 transition-transform hover:scale-110 ${
                  isFollowing ? "border-violet-400 ring-2 ring-violet-400/70" : "border-slate-900"
                }`}
              >
                {peer.user.name.slice(0, 2).toUpperCase()}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
