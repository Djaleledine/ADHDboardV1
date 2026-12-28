import type { SignalKind } from "@velocanvas/sync";

export type WorkshopSignalEmitter = (kind: SignalKind, data: Record<string, unknown>) => void;

export type WorkshopAwarenessEmitter = (channel: "laser" | "reaction", payload: Record<string, unknown>) => void;

export interface LaserPoint {
  clientId: string;
  x: number;
  y: number;
  color: string;
  createdAtMs: number;
}

export interface EmojiReaction {
  id: string;
  clientId: string;
  emoji: string;
  x: number;
  y: number;
  createdAtMs: number;
}

export interface DotVoteSummary {
  revealed: boolean;
  totalVotes: number;
  votesPerParticipantLimit: number;
  countsByNodeId: Record<string, number>;
  /** Empty while voting is anonymous (`revealed === false`). */
  votersByNodeId: Record<string, string[]>;
}

export interface FacilitationTimerState {
  running: boolean;
  durationMs: number;
  remainingMs: number;
  endsAtMs: number | null;
}

export interface ViewportBroadcastPayload {
  x: number;
  y: number;
  zoom: number;
  senderName?: string;
}

export interface WorkshopToolkitOptions {
  clientId: string;
  votesPerParticipant?: number;
  laserTtlMs?: number;
  reactionTtlMs?: number;
  emitSignal?: WorkshopSignalEmitter;
  emitAwareness?: WorkshopAwarenessEmitter;
}

const DEFAULT_VOTES_PER_PARTICIPANT = 3;
const DEFAULT_LASER_TTL_MS = 1_500;
const DEFAULT_REACTION_TTL_MS = 2_500;
const ALLOWED_EMOJIS = new Set(["👍", "🔥", "❤️", "🎉", "🤔", "👀", "✅", "💡"]);

/**
 * Coordinates ephemeral workshop facilitation features without polluting the Yjs
 * CRDT document with transient pointer/laser/reaction noise.
 *
 * - Dot Voting: anonymous by default (voter IDs omitted from summaries until host reveals).
 * - Facilitation Timer: shared countdown broadcast via `"workshop-timer"` signal.
 * - Laser Pointer: fading trail emitted strictly over Awareness + `"companion-laser"`.
 * - Emoji Reactions: ephemeral bursts emitted strictly over Awareness.
 * - Bring Everyone to Me: camera jump broadcast via `"workshop-bring-all"` signal.
 */
export class WorkshopToolkitController {
  private readonly clientId: string;
  private readonly votesPerParticipant: number;
  private readonly laserTtlMs: number;
  private readonly reactionTtlMs: number;
  private readonly emitSignal: WorkshopSignalEmitter | null;
  private readonly emitAwareness: WorkshopAwarenessEmitter | null;

  /** nodeId -> Map<voterId, voteCount> */
  private readonly votesByNode = new Map<string, Map<string, number>>();
  /** voterId -> total votes cast */
  private readonly totalByVoter = new Map<string, number>();
  private revealed = false;

  private timerRunning = false;
  private timerDurationMs = 0;
  private timerRemainingMs = 0;
  private timerEndsAtMs: number | null = null;

  private laserTrail: LaserPoint[] = [];
  private reactions: EmojiReaction[] = [];

  /** Tracks CRDT mutation count (always stays 0 for laser/reaction operations). */
  public readonly crdtMutations = 0;

  constructor(options: WorkshopToolkitOptions) {
    this.clientId = options.clientId;
    this.votesPerParticipant = Math.max(1, Math.floor(options.votesPerParticipant ?? DEFAULT_VOTES_PER_PARTICIPANT));
    this.laserTtlMs = Math.max(200, Math.floor(options.laserTtlMs ?? DEFAULT_LASER_TTL_MS));
    this.reactionTtlMs = Math.max(500, Math.floor(options.reactionTtlMs ?? DEFAULT_REACTION_TTL_MS));
    this.emitSignal = options.emitSignal ?? null;
    this.emitAwareness = options.emitAwareness ?? null;
  }

  // --- Anonymous Dot Voting ---

  castVote(nodeId: string, voterId: string = this.clientId): { ok: boolean; reason?: string } {
    if (!nodeId || !voterId) return { ok: false, reason: "invalid_vote" };
    if (this.revealed) return { ok: false, reason: "voting_closed" };

    const used = this.totalByVoter.get(voterId) ?? 0;
    if (used >= this.votesPerParticipant) {
      return { ok: false, reason: "vote_limit_reached" };
    }

    const nodeVotes = this.votesByNode.get(nodeId) ?? new Map<string, number>();
    nodeVotes.set(voterId, (nodeVotes.get(voterId) ?? 0) + 1);
    this.votesByNode.set(nodeId, nodeVotes);
    this.totalByVoter.set(voterId, used + 1);

    this.emitSignal?.("workshop-vote", {
      action: "cast",
      nodeId,
      // Keep wire event anonymous while voting is open
      revealed: false,
      totalVotesOnNode: this.getNodeVoteCount(nodeId),
    });

    return { ok: true };
  }

  retractVote(nodeId: string, voterId: string = this.clientId): boolean {
    if (this.revealed) return false;
    const nodeVotes = this.votesByNode.get(nodeId);
    const current = nodeVotes?.get(voterId) ?? 0;
    if (!nodeVotes || current <= 0) return false;

    if (current === 1) {
      nodeVotes.delete(voterId);
    } else {
      nodeVotes.set(voterId, current - 1);
    }
    if (nodeVotes.size === 0) this.votesByNode.delete(nodeId);

    const used = this.totalByVoter.get(voterId) ?? 1;
    this.totalByVoter.set(voterId, Math.max(0, used - 1));

    this.emitSignal?.("workshop-vote", {
      action: "retract",
      nodeId,
      totalVotesOnNode: this.getNodeVoteCount(nodeId),
    });
    return true;
  }

  revealVotes(): DotVoteSummary {
    this.revealed = true;
    const summary = this.getVoteSummary();
    this.emitSignal?.("workshop-vote", {
      action: "reveal",
      countsByNodeId: summary.countsByNodeId,
    });
    return summary;
  }

  resetVotes(): void {
    this.votesByNode.clear();
    this.totalByVoter.clear();
    this.revealed = false;
    this.emitSignal?.("workshop-vote", { action: "reset" });
  }

  getNodeVoteCount(nodeId: string): number {
    const nodeVotes = this.votesByNode.get(nodeId);
    if (!nodeVotes) return 0;
    let total = 0;
    for (const c of nodeVotes.values()) total += c;
    return total;
  }

  getRemainingVotesFor(voterId: string = this.clientId): number {
    return Math.max(0, this.votesPerParticipant - (this.totalByVoter.get(voterId) ?? 0));
  }

  getVoteSummary(): DotVoteSummary {
    const countsByNodeId: Record<string, number> = {};
    const votersByNodeId: Record<string, string[]> = {};
    let totalVotes = 0;

    for (const [nodeId, voterMap] of this.votesByNode) {
      let nodeCount = 0;
      const voters: string[] = [];
      for (const [voterId, count] of voterMap) {
        nodeCount += count;
        if (this.revealed) {
          for (let i = 0; i < count; i++) voters.push(voterId);
        }
      }
      if (nodeCount > 0) {
        countsByNodeId[nodeId] = nodeCount;
        totalVotes += nodeCount;
        if (this.revealed) {
          votersByNodeId[nodeId] = voters;
        }
      }
    }

    return {
      revealed: this.revealed,
      totalVotes,
      votesPerParticipantLimit: this.votesPerParticipant,
      countsByNodeId,
      votersByNodeId,
    };
  }

  // --- Shared Facilitation Timer ---

  startTimer(durationSec: number, nowMs: number = Date.now()): FacilitationTimerState {
    const durationMs = Math.max(1_000, Math.floor(durationSec * 1_000));
    this.timerDurationMs = durationMs;
    this.timerRemainingMs = durationMs;
    this.timerEndsAtMs = nowMs + durationMs;
    this.timerRunning = true;
    const state = this.getTimerState(nowMs);
    this.emitSignal?.("workshop-timer", { action: "start", ...state });
    return state;
  }

  pauseTimer(nowMs: number = Date.now()): FacilitationTimerState {
    if (this.timerRunning && this.timerEndsAtMs !== null) {
      this.timerRemainingMs = Math.max(0, this.timerEndsAtMs - nowMs);
      this.timerEndsAtMs = null;
      this.timerRunning = false;
    }
    const state = this.getTimerState(nowMs);
    this.emitSignal?.("workshop-timer", { action: "pause", ...state });
    return state;
  }

  resumeTimer(nowMs: number = Date.now()): FacilitationTimerState {
    if (!this.timerRunning && this.timerRemainingMs > 0) {
      this.timerEndsAtMs = nowMs + this.timerRemainingMs;
      this.timerRunning = true;
    }
    const state = this.getTimerState(nowMs);
    this.emitSignal?.("workshop-timer", { action: "resume", ...state });
    return state;
  }

  resetTimer(): FacilitationTimerState {
    this.timerRunning = false;
    this.timerDurationMs = 0;
    this.timerRemainingMs = 0;
    this.timerEndsAtMs = null;
    const state = this.getTimerState();
    this.emitSignal?.("workshop-timer", { action: "reset", ...state });
    return state;
  }

  getTimerState(nowMs: number = Date.now()): FacilitationTimerState {
    const remainingMs =
      this.timerRunning && this.timerEndsAtMs !== null
        ? Math.max(0, this.timerEndsAtMs - nowMs)
        : this.timerRemainingMs;
    const stillRunning = this.timerRunning && remainingMs > 0;
    return {
      running: stillRunning,
      durationMs: this.timerDurationMs,
      remainingMs,
      endsAtMs: stillRunning ? this.timerEndsAtMs : null,
    };
  }

  // --- Awareness-Only Fading Laser Pointer (zero CRDT mutations) ---

  pushLaserPoint(
    x: number,
    y: number,
    color: string = "#f43f5e",
    nowMs: number = Date.now(),
    clientId: string = this.clientId
  ): LaserPoint {
    const point: LaserPoint = { clientId, x, y, color, createdAtMs: nowMs };
    this.laserTrail.push(point);
    this.pruneLaser(nowMs);
    // Keep laser strictly ephemeral (Awareness + companion signal, never CRDT doc)
    this.emitAwareness?.("laser", { ...point });
    this.emitSignal?.("companion-laser", { clientId, x, y, color, ts: nowMs });
    return point;
  }

  getActiveLaserTrail(nowMs: number = Date.now()): LaserPoint[] {
    this.pruneLaser(nowMs);
    return this.laserTrail.slice();
  }

  private pruneLaser(nowMs: number): void {
    const cutoff = nowMs - this.laserTtlMs;
    this.laserTrail = this.laserTrail.filter((pt) => pt.createdAtMs > cutoff);
    if (this.laserTrail.length > 256) {
      this.laserTrail = this.laserTrail.slice(-256);
    }
  }

  // --- Ephemeral Emoji Reactions (zero CRDT mutations) ---

  emitReaction(
    emoji: string,
    x: number,
    y: number,
    nowMs: number = Date.now(),
    clientId: string = this.clientId
  ): EmojiReaction | null {
    if (!ALLOWED_EMOJIS.has(emoji)) return null;
    const reaction: EmojiReaction = {
      id: `rx-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      clientId,
      emoji,
      x,
      y,
      createdAtMs: nowMs,
    };
    this.reactions.push(reaction);
    this.pruneReactions(nowMs);
    this.emitAwareness?.("reaction", { ...reaction });
    return reaction;
  }

  getActiveReactions(nowMs: number = Date.now()): EmojiReaction[] {
    this.pruneReactions(nowMs);
    return this.reactions.slice();
  }

  private pruneReactions(nowMs: number): void {
    const cutoff = nowMs - this.reactionTtlMs;
    this.reactions = this.reactions.filter((r) => r.createdAtMs > cutoff);
    if (this.reactions.length > 100) {
      this.reactions = this.reactions.slice(-100);
    }
  }

  // --- Bring Everyone to Me Broadcast ---

  broadcastBringEveryone(camera: ViewportBroadcastPayload): void {
    this.emitSignal?.("workshop-bring-all", {
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
      senderName: camera.senderName ?? this.clientId,
      ts: Date.now(),
    });
  }
}
