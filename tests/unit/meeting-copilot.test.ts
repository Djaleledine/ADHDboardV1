import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CallClock } from "../../apps/web/src/meeting/call-clock";
import {
  CAPTION_BRIDGE_SOURCE,
  CAPTION_BRIDGE_VERSION,
  DryRunSimulatorSource,
  ExtensionCaptionSource,
  generateCaptionPairingNonce,
  type TranscriptChunk,
} from "../../apps/web/src/meeting/transcript-sources";
import { useMeetingStore } from "../../apps/web/src/stores/useMeetingStore";
import { detectLowPowerHardware, useModeStore } from "../../apps/web/src/stores/useModeStore";
import type { CallCueRule } from "@velocanvas/sync";

function makeCueRule(id: string, label: string, priority = 10): CallCueRule {
  return {
    id,
    label,
    targetNodeId: `node-${id}`,
    visibility: "team",
    triggerType: "keyword",
    phrases: [label.toLowerCase()],
    synonyms: [],
    triggerAtSec: null,
    priority,
    cooldownMs: 5000,
    autoSwitch: true,
    enabled: true,
    createdBy: "tester",
    updatedAt: 1000,
  };
}

describe("CallClock deterministic elapsed-second timer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("advances, pauses, resets, and scrubs cleanly", () => {
    let fakeNow = 10_000;
    const ticks: number[] = [];
    const clock = new CallClock({ nowFn: () => fakeNow, tickMs: 1000 });
    const unsub = clock.subscribe((sec) => ticks.push(sec));

    clock.start();
    expect(clock.isRunning()).toBe(true);
    expect(clock.getElapsedSec()).toBe(0);

    fakeNow += 3_000;
    vi.advanceTimersByTime(3_000);
    expect(clock.getElapsedSec()).toBe(3);

    clock.pause();
    expect(clock.isRunning()).toBe(false);
    fakeNow += 5_000;
    vi.advanceTimersByTime(5_000);
    expect(clock.getElapsedSec()).toBe(3);

    clock.scrubTo(185);
    expect(clock.getElapsedSec()).toBe(185);
    expect(ticks).toContain(185);

    clock.reset();
    expect(clock.getElapsedSec()).toBe(0);
    unsub();
  });
});

describe("DryRunSimulatorSource", () => {
  it("emits normalized deterministic transcript chunks when injecting phrases", async () => {
    const sim = new DryRunSimulatorSource();
    const received: TranscriptChunk[] = [];
    sim.onChunk((c) => received.push(c));

    await sim.start();
    expect(sim.injectPhrase("   ")).toBeNull();
    const chunk = sim.injectPhrase("Can we talk about SOC 2 pricing?", {
      speaker: "Buyer",
      elapsedSec: 42,
      isFinal: true,
    });

    expect(chunk).not.toBeNull();
    expect(received.length).toBe(1);
    expect(received[0]?.source).toBe("simulator");
    expect(received[0]?.speaker).toBe("Buyer");
    expect(received[0]?.elapsedSec).toBe(42);
    expect(received[0]?.text).toBe("Can we talk about SOC 2 pricing?");

    await sim.stop();
  });
});

describe("ExtensionCaptionSource nonce & origin security guard", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it("drops postMessage events with wrong origin, wrong source, or mismatched nonce", async () => {
    const listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
    const posted: unknown[] = [];
    const fakeWindow = {
      location: { origin: "https://app.velocanvas.io" },
      addEventListener(type: string, cb: (ev: MessageEvent) => void) {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      },
      removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
        const list = (listeners.get(type) ?? []).filter((fn) => fn !== cb);
        listeners.set(type, list);
      },
      postMessage(msg: unknown) {
        posted.push(msg);
      },
    };
    (globalThis as { window?: unknown }).window = fakeWindow;

    const nonce = generateCaptionPairingNonce();
    const source = new ExtensionCaptionSource({
      pairingNonce: nonce,
      allowedOrigin: "https://app.velocanvas.io",
    });

    const received: TranscriptChunk[] = [];
    source.onChunk((chunk) => received.push(chunk));
    await source.start();
    expect(posted.length).toBe(1); // Handshake emitted

    const dispatch = (ev: Partial<MessageEvent>) => {
      for (const cb of listeners.get("message") ?? []) {
        cb(ev as MessageEvent);
      }
    };

    const validPayload = {
      source: CAPTION_BRIDGE_SOURCE,
      direction: "extension-to-page",
      version: CAPTION_BRIDGE_VERSION,
      type: "CAPTION_CHUNK",
      nonce,
      chunk: {
        id: "meet-1",
        speaker: "Alice",
        text: "We need enterprise SLA.",
        isFinal: true,
        tsMs: 1_700_000_000_000,
        platform: "meet",
      },
    };

    // Untrusted origin -> rejected
    dispatch({
      origin: "https://evil.example",
      source: fakeWindow as unknown as MessageEventSource,
      data: validPayload,
    });
    expect(received.length).toBe(0);

    // Wrong event.source -> rejected
    dispatch({
      origin: "https://app.velocanvas.io",
      source: {} as MessageEventSource,
      data: validPayload,
    });
    expect(received.length).toBe(0);

    // Wrong nonce -> rejected
    dispatch({
      origin: "https://app.velocanvas.io",
      source: fakeWindow as unknown as MessageEventSource,
      data: { ...validPayload, nonce: "ZZZZZZ" },
    });
    expect(received.length).toBe(0);

    // Wrong protocol source -> rejected
    dispatch({
      origin: "https://app.velocanvas.io",
      source: fakeWindow as unknown as MessageEventSource,
      data: { ...validPayload, source: "spoofed-extension" },
    });
    expect(received.length).toBe(0);

    // Exact origin, source, protocol, and pairing nonce -> accepted
    dispatch({
      origin: "https://app.velocanvas.io",
      source: fakeWindow as unknown as MessageEventSource,
      data: validPayload,
    });
    expect(received.length).toBe(1);
    expect(received[0]?.text).toBe("We need enterprise SLA.");
    expect(received[0]?.source).toBe("extension-caption");
    expect(received[0]?.platform).toBe("meet");

    await source.stop();
  });
});

describe("useMeetingStore anti-interruption queue (Pin / Up Next / Snooze)", () => {
  beforeEach(() => {
    useMeetingStore.getState().resetMeeting();
    useMeetingStore.getState().setAutoSwitch(true);
    useMeetingStore.getState().setRules([
      makeCueRule("r-pricing", "Pricing", 10),
      makeCueRule("r-security", "Security", 20),
    ]);
  });

  it("queues incoming cues into 'Up Next' when active card is pinned or autoSwitch is off", () => {
    // Unpinned + autoSwitch=true switches immediately
    useMeetingStore.getState().handleCueMatches(
      [
        {
          rule_id: "r-pricing",
          target_node_id: "node-r-pricing",
          label: "Pricing",
          reason: "keyword",
          score: 10,
          matched_phrase: "pricing",
          triggered_at_ms: 1000,
        },
      ],
      1000
    );
    expect(useMeetingStore.getState().activeCueId).toBe("r-pricing");
    expect(useMeetingStore.getState().upNextQueue).toHaveLength(0);

    // Pin active card -> next match MUST queue instead of interrupting presenter
    useMeetingStore.getState().pinCue("r-pricing");
    useMeetingStore.getState().handleCueMatches(
      [
        {
          rule_id: "r-security",
          target_node_id: "node-r-security",
          label: "Security",
          reason: "keyword",
          score: 25,
          matched_phrase: "soc 2",
          triggered_at_ms: 2000,
        },
      ],
      2000
    );
    expect(useMeetingStore.getState().activeCueId).toBe("r-pricing");
    expect(useMeetingStore.getState().upNextQueue).toHaveLength(1);
    expect(useMeetingStore.getState().upNextQueue[0]?.label).toBe("Security");

    // Selecting queued card promotes it and removes from Up Next
    useMeetingStore.getState().selectCue("r-security");
    expect(useMeetingStore.getState().activeCueId).toBe("r-security");
    expect(useMeetingStore.getState().upNextQueue).toHaveLength(0);
  });

  it("suppresses snoozed cues until cooldown expires", () => {
    useMeetingStore.getState().snoozeCue("r-security", 60_000, 10_000);
    useMeetingStore.getState().handleCueMatches(
      [
        {
          rule_id: "r-security",
          target_node_id: "node-r-security",
          label: "Security",
          reason: "keyword",
          score: 25,
          triggered_at_ms: 30_000,
        },
      ],
      30_000
    );
    expect(useMeetingStore.getState().activeCueId).toBeNull();
    expect(useMeetingStore.getState().upNextQueue).toHaveLength(0);

    // After snooze expires it triggers again
    useMeetingStore.getState().handleCueMatches(
      [
        {
          rule_id: "r-security",
          target_node_id: "node-r-security",
          label: "Security",
          reason: "keyword",
          score: 25,
          triggered_at_ms: 70_001,
        },
      ],
      70_001
    );
    expect(useMeetingStore.getState().activeCueId).toBe("r-security");
  });
});

describe("useModeStore modes & Low-Power auto-detection", () => {
  beforeEach(() => {
    useModeStore.setState({
      mode: "corporate",
      companySegment: "sales",
      lowPower: false,
      autoDetectedLowPower: false,
      lowPowerBannerDismissed: false,
      focusTargetNodeId: null,
      xpHudEnabled: false,
      soundEnabled: false,
      slowSinceMs: null,
    });
  });

  it("defaults to corporate mode with XP HUD and sound disabled, cycles modes orthogonally", () => {
    const s = useModeStore.getState();
    expect(s.mode).toBe("corporate");
    expect(s.xpHudEnabled).toBe(false);
    expect(s.soundEnabled).toBe(false);
    expect(s.getMaxMountedDomNodes()).toBe(120);

    s.setLowPower(true);
    expect(useModeStore.getState().getDprCap()).toBe(1.0);
    expect(useModeStore.getState().getMaxMountedDomNodes()).toBe(40);

    s.cycleMode();
    expect(useModeStore.getState().mode).toBe("focus");
    s.cycleMode();
    expect(useModeStore.getState().mode).toBe("meeting");
    s.cycleMode();
    expect(useModeStore.getState().mode).toBe("corporate");
    expect(useModeStore.getState().lowPower).toBe(true);
  });

  it("detects constrained CPU/RAM hardware and auto-enables after >20ms rolling frame time for 3s", () => {
    expect(detectLowPowerHardware({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(true);
    expect(detectLowPowerHardware({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(true);
    expect(detectLowPowerHardware({ hardwareConcurrency: 8, deviceMemory: 16 })).toBe(false);

    const store = useModeStore.getState();
    store.reportRollingFrameTime(25, 1_000);
    expect(useModeStore.getState().lowPower).toBe(false);
    store.reportRollingFrameTime(24, 3_500);
    expect(useModeStore.getState().lowPower).toBe(false);
    store.reportRollingFrameTime(26, 4_001);
    expect(useModeStore.getState().lowPower).toBe(true);
    expect(useModeStore.getState().autoDetectedLowPower).toBe(true);
  });
});
