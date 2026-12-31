import { describe, expect, it } from "vitest";
import { VeloCanvasDoc } from "@velocanvas/sync";
import { createStarterBoard } from "../../apps/web/src/hooks/useWorkspace";
import { evaluateFormulaLocal } from "../../apps/web/src/dataflow/adapters";

describe("createStarterBoard", () => {
  it("seeds every referenced variable and contains zero formula errors or engine jargon", () => {
    const doc = new VeloCanvasDoc("starter-test");
    createStarterBoard(doc);
    const snap = doc.getSnapshot();

    const varsMap: Record<string, number> = {};
    for (const v of Object.values(snap.variables ?? {})) {
      varsMap[v.name] = v.value;
    }

    const calc = snap.nodes.find((n) => n.type === "miniapp" && n.appKind === "calculator");
    expect(calc).toBeTruthy();
    if (calc && calc.type === "miniapp") {
      const expr = String(calc.state?.expr ?? "");
      const res = evaluateFormulaLocal(expr, varsMap);
      expect(res.ok).toBe(true);
      expect(res.errorCode).toBeUndefined();
      expect(res.value).toBe(5100);
    }

    const allText = JSON.stringify(snap.nodes);
    expect(allText).not.toMatch(/Incremental R-Tree|stride-8|Rust\/WASM/i);
    expect(allText).toContain("Security answers");
    expect(allText).toContain("Before Thursday");
  });
});
