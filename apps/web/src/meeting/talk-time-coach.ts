export type SpeakerRole = "presenter" | "prospect" | "other";

export type TalkTimeNudgeKind =
  | "balanced"
  | "listen-more"
  | "invite-input"
  | "agenda-behind"
  | "agenda-ahead"
  | "monologue-warning";

export interface TalkTimeSegment {
  speaker: SpeakerRole;
  durationMs: number;
  wordCount?: number;
  timestampMs?: number;
}

export interface AgendaState {
  totalDurationSec: number;
  elapsedSec: number;
  totalItems: number;
  completedItems: number;
}

export interface TalkTimeNudge {
  kind: TalkTimeNudgeKind;
  message: string;
}

export interface TalkTimeSnapshot {
  presenterMs: number;
  prospectMs: number;
  otherMs: number;
  totalMs: number;
  presenterRatio: number;
  prospectRatio: number;
  presenterTurns: number;
  prospectTurns: number;
  longestPresenterStreakMs: number;
  agendaDriftSec: number;
  nudge: TalkTimeNudge;
}

export interface TalkTimeCoachOptions {
  /** Target upper bound for presenter talk ratio (default: 0.60). */
  maxPresenterRatio?: number;
  /** Target lower bound for prospect talk ratio before inviting input (default: 0.25). */
  minProspectRatio?: number;
  /** Uninterrupted presenter streak threshold for monologue warning (default: 120_000 ms). */
  monologueThresholdMs?: number;
  /** Minimum total speech duration before ratio nudges fire (default: 60_000 ms). */
  warmupDurationMs?: number;
  /** Agenda pacing tolerance in seconds (default: 180 s). */
  agendaToleranceSec?: number;
}

/**
 * Local-only talk-time ratio and agenda pacing coach for the CallDock HUD.
 * Runs entirely in browser memory with zero meeting bots or external audio uploads.
 */
export class TalkTimeCoach {
  private readonly maxPresenterRatio: number;
  private readonly minProspectRatio: number;
  private readonly monologueThresholdMs: number;
  private readonly warmupDurationMs: number;
  private readonly agendaToleranceSec: number;

  private presenterMs = 0;
  private prospectMs = 0;
  private otherMs = 0;
  private presenterTurns = 0;
  private prospectTurns = 0;
  private currentPresenterStreakMs = 0;
  private longestPresenterStreakMs = 0;

  constructor(options: TalkTimeCoachOptions = {}) {
    this.maxPresenterRatio = options.maxPresenterRatio ?? 0.6;
    this.minProspectRatio = options.minProspectRatio ?? 0.25;
    this.monologueThresholdMs = options.monologueThresholdMs ?? 120_000;
    this.warmupDurationMs = options.warmupDurationMs ?? 60_000;
    this.agendaToleranceSec = options.agendaToleranceSec ?? 180;
  }

  public recordSegment(segment: TalkTimeSegment): void {
    const durationMs =
      Number.isFinite(segment.durationMs) && segment.durationMs > 0
        ? segment.durationMs
        : 0;
    if (durationMs === 0) return;

    if (segment.speaker === "presenter") {
      this.presenterMs += durationMs;
      this.presenterTurns += 1;
      this.currentPresenterStreakMs += durationMs;
      if (this.currentPresenterStreakMs > this.longestPresenterStreakMs) {
        this.longestPresenterStreakMs = this.currentPresenterStreakMs;
      }
    } else if (segment.speaker === "prospect") {
      this.prospectMs += durationMs;
      this.prospectTurns += 1;
      this.currentPresenterStreakMs = 0;
    } else {
      this.otherMs += durationMs;
      this.currentPresenterStreakMs = 0;
    }
  }

  public reset(): void {
    this.presenterMs = 0;
    this.prospectMs = 0;
    this.otherMs = 0;
    this.presenterTurns = 0;
    this.prospectTurns = 0;
    this.currentPresenterStreakMs = 0;
    this.longestPresenterStreakMs = 0;
  }

  public getSnapshot(agenda?: AgendaState): TalkTimeSnapshot {
    const dialogMs = this.presenterMs + this.prospectMs;
    const totalMs = dialogMs + this.otherMs;
    const presenterRatio = dialogMs > 0 ? this.presenterMs / dialogMs : 0;
    const prospectRatio = dialogMs > 0 ? this.prospectMs / dialogMs : 0;

    let agendaDriftSec = 0;
    if (agenda && agenda.totalItems > 0 && agenda.totalDurationSec > 0) {
      const expectedRatio = Math.min(1, Math.max(0, agenda.elapsedSec / agenda.totalDurationSec));
      const actualRatio = Math.min(1, Math.max(0, agenda.completedItems / agenda.totalItems));
      agendaDriftSec = Math.round((expectedRatio - actualRatio) * agenda.totalDurationSec);
    }

    let nudge: TalkTimeNudge = {
      kind: "balanced",
      message: "Great pacing — conversation is balanced.",
    };

    if (this.currentPresenterStreakMs >= this.monologueThresholdMs) {
      const mins = Math.round(this.currentPresenterStreakMs / 60_000);
      nudge = {
        kind: "monologue-warning",
        message: `You have been speaking for ~${mins} min — pause for a question.`,
      };
    } else if (agendaDriftSec > this.agendaToleranceSec) {
      nudge = {
        kind: "agenda-behind",
        message: `${Math.round(agendaDriftSec / 60)} min behind agenda — consider jumping to the next topic.`,
      };
    } else if (agendaDriftSec < -this.agendaToleranceSec) {
      nudge = {
        kind: "agenda-ahead",
        message: `${Math.round(Math.abs(agendaDriftSec) / 60)} min ahead of agenda — room for deeper discovery.`,
      };
    } else if (dialogMs >= this.warmupDurationMs) {
      if (prospectRatio < this.minProspectRatio) {
        nudge = {
          kind: "invite-input",
          message: `Prospect talk time is ${Math.round(prospectRatio * 100)}% — ask an open discovery question.`,
        };
      } else if (presenterRatio > this.maxPresenterRatio) {
        nudge = {
          kind: "listen-more",
          message: `Talk ratio is ${Math.round(presenterRatio * 100)}/${Math.round(prospectRatio * 100)} — try leaving more space.`,
        };
      }
    }

    return {
      presenterMs: this.presenterMs,
      prospectMs: this.prospectMs,
      otherMs: this.otherMs,
      totalMs,
      presenterRatio: Math.round(presenterRatio * 1000) / 1000,
      prospectRatio: Math.round(prospectRatio * 1000) / 1000,
      presenterTurns: this.presenterTurns,
      prospectTurns: this.prospectTurns,
      longestPresenterStreakMs: this.longestPresenterStreakMs,
      agendaDriftSec,
      nudge,
    };
  }
}
