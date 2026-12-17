import { describe, expect, it } from "vitest";
import { extractNodeSearchText, normalizeNode, type CanvasNode } from "@velocanvas/sync";
import { BOARD_TEMPLATES, buildTemplatePayload } from "../../apps/web/src/canvas/templates";

describe("Schema normalization & template integrity", () => {
  it("auto-migrates legacy flat miniapp nodes without crashing", () => {
    const legacyNode = {
      id: "legacy-1",
      type: "miniapp",
      x: 0,
      y: 0,
      width: 320,
      height: 340,
      zIndex: 1,
      title: "Legacy Flow",
      color: "#111827",
      appKind: "workflow",
      workflowSteps: [{ id: "s1", label: "Deploy", status: "idle" }],
      calcDisplay: "42",
      createdAt: 1,
      updatedAt: 1,
    } as unknown as CanvasNode;

    const normalized = normalizeNode(legacyNode);
    expect(normalized.type).toBe("miniapp");
    if (normalized.type === "miniapp") {
      expect(normalized.state).toBeDefined();
      expect(Array.isArray(normalized.state.steps)).toBe(true);
      expect(normalized.state.result).toBe("42");
    }
    const text = extractNodeSearchText(normalized);
    expect(text).toContain("Deploy");
  });

  it("builds all 5 starter templates with valid canonical schemas", () => {
    for (const tpl of BOARD_TEMPLATES) {
      const { nodes, edges } = buildTemplatePayload(tpl.id, 0, 0, 1, 0);
      expect(nodes.length).toBeGreaterThan(0);
      for (const n of nodes) {
        const normalized = normalizeNode(n);
        expect(() => extractNodeSearchText(normalized)).not.toThrow();
        if (normalized.type === "miniapp") {
          expect(normalized.state).toBeTypeOf("object");
        }
      }
      expect(Array.isArray(edges)).toBe(true);
    }
  });
});
