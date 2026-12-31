import type {
  DemoAct,
  DemoCaptionLang,
  DemoCardSeed,
  DemoDirectorState,
  DemoScenarioConfig,
  DemoScenarioId,
} from "./types";
import { getDemoScenario } from "./scenarios";

export interface DemoDirectorOptions {
  reducedMotion?: boolean;
  lang?: DemoCaptionLang;
}

const PROGRESS_TICK_MS = 100;

function cloneCard(card: DemoCardSeed): DemoCardSeed {
  return {
    ...card,
    items: card.items ? card.items.map((item) => ({ ...item })) : undefined,
  };
}

function buildFallbackAct(): DemoAct {
  return {
    id: "empty-act",
    index: 0,
    durationMs: 1000,
    title: "VeloCanvas Demo",
    shortLabel: "Demo",
    mode: "corporate",
    captions: {
      en: "Interactive VeloCanvas workspace.",
      fr: "Espace interactif VeloCanvas.",
      de: "Interaktiver VeloCanvas-Workspace.",
    },
    contrastPill: {
      label: "Live Workspace",
      vsCompetitors: "vs. Static Demos",
      detail: "Interactive spatial canvas.",
    },
    peers: [],
  };
}

function buildCardsAtAct(scenario: DemoScenarioConfig, targetIndex: number): DemoCardSeed[] {
  const cards = scenario.initialCards.map(cloneCard);
  const clamped = Math.min(Math.max(0, targetIndex), Math.max(0, scenario.acts.length - 1));

  for (let i = 0; i <= clamped; i += 1) {
    const act = scenario.acts[i];
    if (!act) continue;

    if (act.addCards) {
      for (const added of act.addCards) {
        if (!cards.some((c) => c.id === added.id)) {
          cards.push(cloneCard(added));
        }
      }
    }

    if (act.patchCards) {
      for (const patch of act.patchCards) {
        const card = cards.find((c) => c.id === patch.id);
        if (!card) continue;
        if (patch.body !== undefined) card.body = patch.body;
        if (patch.value !== undefined) card.value = patch.value;
        if (patch.badge !== undefined) card.badge = patch.badge;
        if (patch.approvedBy !== undefined) card.approvedBy = patch.approvedBy;
        if (patch.toggleItemId && card.items) {
          card.items = card.items.map((item) =>
            item.id === patch.toggleItemId ? { ...item, done: !item.done } : item,
          );
        }
      }
    }
  }

  return cards;
}

function buildVotesMap(act: DemoAct): Record<string, number> {
  const votes: Record<string, number> = {};
  if (act.dotVotes) {
    for (const entry of act.dotVotes) {
      votes[entry.cardId] = entry.count;
    }
  }
  return votes;
}

/**
 * Deterministic showcase playback engine with strict AbortController timer cleanup.
 * Supports instant interruption (`seekAct`, `loadScenario`, `takeControl`, `destroy`)
 * leaving 0 active timers, plus stepped `reducedMotion` mode without continuous RAF loops.
 */
export class DemoDirector {
  private scenario: DemoScenarioConfig;
  private state: DemoDirectorState;
  private listeners = new Set<(state: DemoDirectorState) => void>();
  private abortController: AbortController | null = null;
  private activeTimers = new Set<ReturnType<typeof setTimeout>>();
  private activeRafs = new Set<number>();
  private destroyed = false;

  constructor(initialScenario: DemoScenarioId = "all", options: DemoDirectorOptions = {}) {
    this.scenario = getDemoScenario(initialScenario);
    const reducedMotion = Boolean(options.reducedMotion);
    const lang: DemoCaptionLang = options.lang ?? "en";
    this.state = this.createActState(this.scenario, 0, {
      playing: false,
      speed: 1,
      lang,
      userControl: false,
      reducedMotion,
    });
  }

  private createActState(
    scenario: DemoScenarioConfig,
    actIndex: number,
    flags: {
      playing: boolean;
      speed: 1 | 1.5;
      lang: DemoCaptionLang;
      userControl: boolean;
      reducedMotion: boolean;
    },
  ): DemoDirectorState {
    const clampedIndex = Math.min(Math.max(0, actIndex), Math.max(0, scenario.acts.length - 1));
    const currentAct = scenario.acts[clampedIndex] ?? buildFallbackAct();
    return {
      scenarioId: scenario.id,
      actIndex: clampedIndex,
      actProgress: 0,
      playing: flags.playing,
      speed: flags.speed,
      lang: flags.lang,
      userControl: flags.userControl,
      reducedMotion: flags.reducedMotion,
      mode: currentAct.mode,
      simulatedOffline: Boolean(currentAct.simulatedOffline),
      showTabCollapse: Boolean(currentAct.showTabCollapse),
      showNoBotBadge: Boolean(currentAct.showNoBotBadge),
      laserPoint: currentAct.laserPoint ?? null,
      dotVotes: buildVotesMap(currentAct),
      peers: currentAct.peers.map((p) => ({ ...p })),
      mobileEvent: currentAct.mobileEvent ? { ...currentAct.mobileEvent } : null,
      highlightCardIds: currentAct.highlightCardIds ? [...currentAct.highlightCardIds] : [],
      cards: buildCardsAtAct(scenario, clampedIndex),
      currentAct,
      totalActs: scenario.acts.length,
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private clearAllTimers(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
    if (typeof cancelAnimationFrame === "function") {
      for (const rafId of this.activeRafs) {
        cancelAnimationFrame(rafId);
      }
    }
    this.activeRafs.clear();
  }

  private scheduleTimeout(fn: () => void, delayMs: number, signal: AbortSignal): void {
    if (signal.aborted || this.destroyed) return;
    const id = setTimeout(() => {
      this.activeTimers.delete(id);
      if (signal.aborted || this.destroyed) return;
      fn();
    }, delayMs);
    this.activeTimers.add(id);
  }

  private startPlaybackLoop(): void {
    this.clearAllTimers();
    if (!this.state.playing || this.state.userControl || this.destroyed) return;

    const controller = new AbortController();
    this.abortController = controller;
    const { signal } = controller;

    const act = this.state.currentAct;
    const effectiveDurationMs = Math.max(400, Math.round(act.durationMs / this.state.speed));

    if (this.state.reducedMotion) {
      // Stepped chapter mode: single clean timeout per act, zero continuous RAF or tick loops
      const remainingMs = Math.max(
        50,
        Math.round(effectiveDurationMs * (1 - this.state.actProgress)),
      );
      this.scheduleTimeout(() => this.advanceOrComplete(), remainingMs, signal);
      return;
    }

    const step = () => {
      if (signal.aborted || !this.state.playing || this.destroyed) return;
      const deltaProgress = (PROGRESS_TICK_MS * this.state.speed) / Math.max(400, act.durationMs);
      const nextProgress = Math.min(1, this.state.actProgress + deltaProgress);
      this.state = { ...this.state, actProgress: nextProgress };
      this.emit();

      if (nextProgress >= 1) {
        this.advanceOrComplete();
        return;
      }
      this.scheduleTimeout(step, PROGRESS_TICK_MS, signal);
    };

    this.scheduleTimeout(step, PROGRESS_TICK_MS, signal);
  }

  private advanceOrComplete(): void {
    if (this.state.actIndex < this.scenario.acts.length - 1) {
      this.state = this.createActState(this.scenario, this.state.actIndex + 1, {
        playing: true,
        speed: this.state.speed,
        lang: this.state.lang,
        userControl: false,
        reducedMotion: this.state.reducedMotion,
      });
      this.emit();
      this.startPlaybackLoop();
    } else {
      this.clearAllTimers();
      this.state = { ...this.state, actProgress: 1, playing: false };
      this.emit();
    }
  }

  public getState(): DemoDirectorState {
    return {
      ...this.state,
      dotVotes: { ...this.state.dotVotes },
      peers: this.state.peers.map((p) => ({ ...p })),
      mobileEvent: this.state.mobileEvent ? { ...this.state.mobileEvent } : null,
      highlightCardIds: [...this.state.highlightCardIds],
      cards: this.state.cards.map(cloneCard),
    };
  }

  public getActiveTimerCount(): number {
    return this.activeTimers.size + this.activeRafs.size;
  }

  public subscribe(listener: (state: DemoDirectorState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public loadScenario(id: DemoScenarioId): void {
    this.clearAllTimers();
    this.scenario = getDemoScenario(id);
    this.state = this.createActState(this.scenario, 0, {
      playing: false,
      speed: this.state.speed,
      lang: this.state.lang,
      userControl: false,
      reducedMotion: this.state.reducedMotion,
    });
    this.emit();
  }

  public play(): void {
    if (this.destroyed || this.state.userControl) return;
    if (this.state.actIndex >= this.scenario.acts.length - 1 && this.state.actProgress >= 1) {
      this.state = this.createActState(this.scenario, 0, {
        playing: true,
        speed: this.state.speed,
        lang: this.state.lang,
        userControl: false,
        reducedMotion: this.state.reducedMotion,
      });
    } else {
      this.state = { ...this.state, playing: true };
    }
    this.emit();
    this.startPlaybackLoop();
  }

  public pause(): void {
    this.clearAllTimers();
    if (!this.state.playing) return;
    this.state = { ...this.state, playing: false };
    this.emit();
  }

  public togglePlay(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  public seekAct(index: number): void {
    const wasPlaying = this.state.playing && !this.state.userControl;
    this.clearAllTimers();
    this.state = this.createActState(this.scenario, index, {
      playing: wasPlaying,
      speed: this.state.speed,
      lang: this.state.lang,
      userControl: false,
      reducedMotion: this.state.reducedMotion,
    });
    this.emit();
    if (wasPlaying) {
      this.startPlaybackLoop();
    }
  }

  public nextAct(): void {
    const next = Math.min(this.scenario.acts.length - 1, this.state.actIndex + 1);
    this.seekAct(next);
  }

  public prevAct(): void {
    const prev = Math.max(0, this.state.actIndex - 1);
    this.seekAct(prev);
  }

  public setSpeed(speed: 1 | 1.5): void {
    this.state = { ...this.state, speed };
    this.emit();
    if (this.state.playing && !this.state.userControl) {
      this.startPlaybackLoop();
    }
  }

  public setLang(lang: DemoCaptionLang): void {
    this.state = { ...this.state, lang };
    this.emit();
  }

  public setReducedMotion(reduced: boolean): void {
    this.state = { ...this.state, reducedMotion: reduced };
    this.emit();
    if (this.state.playing && !this.state.userControl) {
      this.startPlaybackLoop();
    }
  }

  public takeControl(): void {
    this.clearAllTimers();
    this.state = {
      ...this.state,
      playing: false,
      userControl: true,
      simulatedOffline: false,
      showTabCollapse: false,
      laserPoint: null,
      peers: [],
      mobileEvent: null,
      highlightCardIds: [],
    };
    this.emit();
  }

  public updateCard(id: string, patch: Partial<DemoCardSeed>): void {
    const nextCards = this.state.cards.map((card) =>
      card.id === id ? cloneCard({ ...card, ...patch, id: card.id }) : cloneCard(card),
    );
    this.state = { ...this.state, cards: nextCards };
    this.emit();
  }

  public toggleCardItem(cardId: string, itemId: string): void {
    const nextCards = this.state.cards.map((card) => {
      if (card.id !== cardId || !card.items) return card;
      return {
        ...card,
        items: card.items.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : { ...item },
        ),
      };
    });
    this.state = { ...this.state, cards: nextCards };
    this.emit();
  }

  public addUserCard(card: DemoCardSeed): void {
    this.state = {
      ...this.state,
      cards: [...this.state.cards, cloneCard(card)],
    };
    this.emit();
  }

  public removeUserCard(id: string): void {
    if (!id.startsWith("user-")) return;
    this.state = {
      ...this.state,
      cards: this.state.cards.filter((card) => card.id !== id),
    };
    this.emit();
  }

  public reset(): void {
    this.clearAllTimers();
    this.state = this.createActState(this.scenario, 0, {
      playing: false,
      speed: 1,
      lang: this.state.lang,
      userControl: false,
      reducedMotion: this.state.reducedMotion,
    });
    this.emit();
  }

  public destroy(): void {
    this.destroyed = true;
    this.clearAllTimers();
    this.listeners.clear();
  }
}
