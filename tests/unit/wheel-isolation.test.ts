import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findScrollableAncestor } from "../../apps/web/src/canvas/useWheelIsolation";

class FakeNode {
  parentElement: FakeElement | null = null;
}

class FakeElement extends FakeNode {
  attrs = new Map<string, string>();
  scrollHeight = 100;
  clientHeight = 100;
  scrollWidth = 100;
  clientWidth = 100;
  overflowX = "visible";
  overflowY = "visible";

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
}

describe("useWheelIsolation — findScrollableAncestor", () => {
  const originalNode = globalThis.Node;
  const originalHTMLElement = globalThis.HTMLElement;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    (globalThis as unknown as { Node: unknown }).Node = FakeNode;
    (globalThis as unknown as { HTMLElement: unknown }).HTMLElement = FakeElement;
    (globalThis as unknown as { window: unknown }).window = {
      getComputedStyle: (el: FakeElement) => ({
        overflowX: el.overflowX,
        overflowY: el.overflowY,
      }),
    };
  });

  afterEach(() => {
    (globalThis as unknown as { Node: unknown }).Node = originalNode;
    (globalThis as unknown as { HTMLElement: unknown }).HTMLElement = originalHTMLElement;
    (globalThis as unknown as { window: unknown }).window = originalWindow;
  });

  it("stops wheel propagation for descendants inside data-wheel-trap='true'", () => {
    const boundary = new FakeElement();
    const trap = new FakeElement();
    trap.attrs.set("data-wheel-trap", "true");
    trap.parentElement = boundary;
    const child = new FakeElement();
    child.parentElement = trap;

    const found = findScrollableAncestor(
      child as unknown as EventTarget,
      boundary as unknown as HTMLElement,
      0,
      24
    );
    expect(found).toBe(trap);
  });

  it("detects vertically and horizontally scrollable ancestors and respects boundary", () => {
    const boundary = new FakeElement();
    const scroller = new FakeElement();
    scroller.overflowY = "auto";
    scroller.scrollHeight = 400;
    scroller.clientHeight = 120;
    scroller.parentElement = boundary;

    const textNode = new FakeNode();
    textNode.parentElement = scroller;

    expect(
      findScrollableAncestor(
        textNode as unknown as EventTarget,
        boundary as unknown as HTMLElement,
        0,
        30
      )
    ).toBe(scroller);

    // Pure horizontal wheel should not match a Y-only scroller
    expect(
      findScrollableAncestor(
        textNode as unknown as EventTarget,
        boundary as unknown as HTMLElement,
        30,
        0
      )
    ).toBeNull();

    // Non-scrollable child directly inside boundary returns null
    const plain = new FakeElement();
    plain.parentElement = boundary;
    expect(
      findScrollableAncestor(
        plain as unknown as EventTarget,
        boundary as unknown as HTMLElement,
        0,
        30
      )
    ).toBeNull();
  });
});
