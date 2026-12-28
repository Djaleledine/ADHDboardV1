export type DemoScenarioId =
  | "all"
  | "sales"
  | "engineering"
  | "product_ops"
  | "agency"
  | "enterprise"
  | "focus_commute";

export type DemoCaptionLang = "en" | "fr" | "de";

export interface DemoCardSeed {
  id: string;
  kind:
    | "sticky"
    | "calculator"
    | "code"
    | "checklist"
    | "kanban"
    | "cue"
    | "pdf"
    | "diagram"
    | "approval"
    | "mobile_inbox";
  title: string;
  body: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  color?: string;
  badge?: string;
  value?: number;
  formula?: string;
  items?: Array<{ id: string; text: string; done: boolean }>;
  code?: string;
  language?: string;
  approvedBy?: string;
}

export interface DemoSimulatedPeer {
  id: string;
  name: string;
  city: string;
  color: string;
  x: number;
  y: number;
  action?: string;
}

export interface DemoMobileEvent {
  screen: "install" | "pair" | "remote" | "teleprompter" | "capture" | "focus";
  headline: string;
  detail: string;
  incomingCue?: string;
  slideIndex?: number;
  capturedNote?: string;
}

export interface DemoAct {
  id: string;
  index: number;
  durationMs: number;
  title: string;
  shortLabel: string;
  mode: "corporate" | "focus" | "meeting";
  captions: Record<DemoCaptionLang, string>;
  contrastPill: { label: string; vsCompetitors: string; detail: string };
  showTabCollapse?: boolean;
  simulatedOffline?: boolean;
  showNoBotBadge?: boolean;
  laserPoint?: { x: number; y: number } | null;
  dotVotes?: Array<{ cardId: string; count: number }>;
  peers: DemoSimulatedPeer[];
  mobileEvent?: DemoMobileEvent | null;
  highlightCardIds?: string[];
  patchCards?: Array<{
    id: string;
    body?: string;
    value?: number;
    badge?: string;
    approvedBy?: string;
    toggleItemId?: string;
  }>;
  addCards?: DemoCardSeed[];
  focusCardId?: string;
}

export interface DemoScenarioConfig {
  id: DemoScenarioId;
  label: string;
  shortLabel: string;
  audience: string;
  tagline: string;
  durationSec: number;
  initialCards: DemoCardSeed[];
  acts: DemoAct[];
}

export interface DemoDirectorState {
  scenarioId: DemoScenarioId;
  actIndex: number;
  actProgress: number;
  playing: boolean;
  speed: 1 | 1.5;
  lang: DemoCaptionLang;
  userControl: boolean;
  reducedMotion: boolean;
  mode: "corporate" | "focus" | "meeting";
  simulatedOffline: boolean;
  showTabCollapse: boolean;
  showNoBotBadge: boolean;
  laserPoint: { x: number; y: number } | null;
  dotVotes: Record<string, number>;
  peers: DemoSimulatedPeer[];
  mobileEvent: DemoMobileEvent | null;
  highlightCardIds: string[];
  cards: DemoCardSeed[];
  currentAct: DemoAct;
  totalActs: number;
}
