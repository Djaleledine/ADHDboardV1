import { describe, expect, it } from "vitest";
import { DemoDirector } from "../../apps/web/src/demo/DemoDirector";
import { DEMO_SCENARIO_LIST, DEMO_SCENARIOS, getDemoScenario } from "../../apps/web/src/demo/scenarios";

describe("DemoDirector & EU showcase scripts", () => {
  it("cancels all pending timers across seekAct, loadScenario, takeControl, and destroy", () => {
    const director = new DemoDirector("all");
    expect(director.getActiveTimerCount()).toBe(0);

    director.play();
    expect(director.getActiveTimerCount()).toBeGreaterThan(0);

    director.seekAct(2);
    expect(director.getState().actIndex).toBe(2);
    expect(director.getState().simulatedOffline).toBe(true);

    director.loadScenario("sales");
    expect(director.getState().scenarioId).toBe("sales");
    expect(director.getState().actIndex).toBe(0);
    expect(director.getState().playing).toBe(false);
    expect(director.getActiveTimerCount()).toBe(0);
    expect(director.getState().cards.some((c) => c.id === "sales-deal-calc")).toBe(true);

    director.play();
    expect(director.getActiveTimerCount()).toBeGreaterThan(0);

    director.takeControl();
    const afterTakeControl = director.getState();
    expect(director.getActiveTimerCount()).toBe(0);
    expect(afterTakeControl.playing).toBe(false);
    expect(afterTakeControl.userControl).toBe(true);
    expect(afterTakeControl.peers).toHaveLength(0);
    expect(afterTakeControl.simulatedOffline).toBe(false);
    expect(afterTakeControl.showTabCollapse).toBe(false);
    expect(afterTakeControl.laserPoint).toBe(null);

    director.updateCard("sales-deal-calc", { value: 39900 });
    expect(director.getState().cards.find((c) => c.id === "sales-deal-calc")?.value).toBe(39900);

    director.toggleCardItem("sales-discovery", "s2");
    const discovery = director.getState().cards.find((c) => c.id === "sales-discovery");
    expect(discovery?.items?.find((i) => i.id === "s2")?.done).toBe(true);

    director.addUserCard({
      id: "user-note-1",
      kind: "sticky",
      title: "Visitor Note",
      body: "Added during live demo",
      x: 100,
      y: 100,
    });
    expect(director.getState().cards.some((c) => c.id === "user-note-1")).toBe(true);

    director.destroy();
    expect(director.getActiveTimerCount()).toBe(0);
  });

  it("steps cleanly in reducedMotion mode with a single act timer and no RAF loop", () => {
    const director = new DemoDirector("all", { reducedMotion: true, lang: "fr" });
    expect(director.getState().lang).toBe("fr");
    expect(director.getState().reducedMotion).toBe(true);

    director.play();
    expect(director.getActiveTimerCount()).toBe(1);

    director.nextAct();
    expect(director.getState().actIndex).toBe(1);
    expect(director.getActiveTimerCount()).toBe(1);

    director.pause();
    expect(director.getActiveTimerCount()).toBe(0);
    director.destroy();
  });

  it("defines 9 acts for 'all' and EN/FR/DE captions + contrast pills + seeded cards across all 7 scenarios", () => {
    expect(DEMO_SCENARIO_LIST).toHaveLength(7);
    expect(DEMO_SCENARIOS.all.acts).toHaveLength(9);
    expect(getDemoScenario("unknown-id").id).toBe("all");

    for (const scenario of DEMO_SCENARIO_LIST) {
      expect(scenario.initialCards.length).toBeGreaterThan(0);
      expect(scenario.acts.length).toBeGreaterThan(0);

      for (const act of scenario.acts) {
        expect(act.captions.en.trim().length).toBeGreaterThan(10);
        expect(act.captions.fr.trim().length).toBeGreaterThan(10);
        expect(act.captions.de.trim().length).toBeGreaterThan(10);
        expect(act.contrastPill.label.trim().length).toBeGreaterThan(2);
        expect(act.contrastPill.vsCompetitors.trim().length).toBeGreaterThan(2);
        expect(act.contrastPill.detail.trim().length).toBeGreaterThan(5);
      }
    }
  });

  it("supports removing user notes, blocks auto-play in userControl, and restores state on reset", () => {
    const director = new DemoDirector("all");
    director.takeControl();
    director.play();
    expect(director.getState().playing).toBe(false);
    expect(director.getActiveTimerCount()).toBe(0);

    director.addUserCard({
      id: "user-temp-1",
      kind: "sticky",
      title: "Temp Note",
      body: "Delete me",
      x: 100,
      y: 100,
    });
    expect(director.getState().cards.some((c) => c.id === "user-temp-1")).toBe(true);

    director.removeUserCard("user-temp-1");
    expect(director.getState().cards.some((c) => c.id === "user-temp-1")).toBe(false);

    // Seeded cards cannot be removed via removeUserCard
    director.removeUserCard("tour-calc");
    expect(director.getState().cards.some((c) => c.id === "tour-calc")).toBe(true);

    director.reset();
    expect(director.getState().userControl).toBe(false);
    expect(director.getState().actIndex).toBe(0);
    expect(director.getState().playing).toBe(false);
    director.destroy();
  });
});
