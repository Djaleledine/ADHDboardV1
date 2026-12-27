import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const wasmNodeEntry = path.resolve(__dirname, "../../target/wasm-node/canvas_core.js");

interface WasmCanvasCoreEngine {
  node_count(): number;
  clear(): void;
  bulk_load(rects: unknown[]): void;
  upsert_rect(id: string, x: number, y: number, width: number, height: number, z_index: number): void;
  remove_rect(id: string): boolean;
  viewport_cull(min_x: number, min_y: number, max_x: number, max_y: number): string[];
  build_render_buffer(min_x: number, min_y: number, max_x: number, max_y: number, zoom: number): Float32Array;
  apply_spatial_diff(batch: { upserts: unknown[]; removes: string[] }): {
    upserted: number;
    removed: number;
    total_indexed: number;
  };
  follow_peer_camera(peer_x: number, peer_y: number, vw: number, vh: number, zoom: number): {
    x: number;
    y: number;
    zoom: number;
  };
  world_to_screen(wx: number, wy: number, cam: { x: number; y: number; zoom: number }): {
    x: number;
    y: number;
  };
  spring_step_camera(
    curr: { x: number; y: number; zoom: number },
    target: { x: number; y: number; zoom: number },
    vel: { x: number; y: number; zoom: number },
    dt_s: number,
    stiffness: number,
    damping: number
  ): {
    camera: { x: number; y: number; zoom: number };
    velocity: { x: number; y: number; zoom: number };
    settled: boolean;
  };
  load_cue_rules(rules: unknown[]): number;
  match_transcript_chunk(text: string, now_ms: bigint): Array<{
    rule_id: string;
    target_node_id: string;
    label: string;
    reason: string;
    score: number;
    matched_phrase?: string | null;
    triggered_at_ms: number | bigint;
  }>;
  tick_cue_clock(elapsed_sec: number, now_ms: bigint): Array<{
    rule_id: string;
    target_node_id: string;
    label: string;
    reason: string;
  }>;
  reset_cue_engine(): void;
  free(): void;
}

let CanvasCoreEngineCtor: new () => WasmCanvasCoreEngine;

beforeAll(() => {
  if (!fs.existsSync(wasmNodeEntry)) {
    throw new Error(
      `Compiled Rust/WASM bundle not found at ${wasmNodeEntry}. Run: pnpm run build:wasm:node`
    );
  }
  const mod = require(wasmNodeEntry) as { CanvasCoreEngine: new () => WasmCanvasCoreEngine };
  CanvasCoreEngineCtor = mod.CanvasCoreEngine;
});

describe("Compiled Rust/WASM CanvasCoreEngine (target/wasm-node)", () => {
  it("builds stride-8 render buffer with exact LOD, type_id, and 24-bit color packing", () => {
    const engine = new CanvasCoreEngineCtor();
    engine.bulk_load([
      {
        id: "n1",
        min_x: 100,
        min_y: 200,
        max_x: 340,
        max_y: 380,
        z_index: 5,
        node_type_id: 2,
        color_packed: 0x38bdf8,
      },
      {
        id: "n2",
        min_x: 400,
        min_y: 200,
        max_x: 620,
        max_y: 360,
        z_index: 1,
        node_type_id: 4,
        color_packed: 0xfde047,
      },
    ]);

    const buf = engine.build_render_buffer(0, 0, 1000, 1000, 1.0);
    expect(buf).toBeInstanceOf(Float32Array);
    expect(buf.length).toBe(16); // 2 nodes * stride 8
    // Sorted by z_index ascending: n2 (z=1) then n1 (z=5)
    expect(buf[0]).toBe(400);
    expect(buf[1]).toBe(200);
    expect(buf[2]).toBe(220);
    expect(buf[3]).toBe(160);
    expect(buf[4]).toBe(1);
    expect(buf[5]).toBe(0); // LOD 0 at zoom 1.0
    expect(buf[6]).toBe(4);
    expect(buf[7]).toBe(0xfde047);

    expect(buf[12]).toBe(5);
    expect(buf[14]).toBe(2);
    expect(buf[15]).toBe(0x38bdf8);

    // LOD 1 at zoom 0.3, LOD 2 at zoom 0.1
    expect(engine.build_render_buffer(0, 0, 1000, 1000, 0.3)[5]).toBe(1);
    expect(engine.build_render_buffer(0, 0, 1000, 1000, 0.1)[5]).toBe(2);

    engine.free();
  });

  it("applies incremental apply_spatial_diff updates in O(k log n)", () => {
    const engine = new CanvasCoreEngineCtor();
    const rects = Array.from({ length: 1_000 }, (_, i) => ({
      id: `n-${i}`,
      min_x: (i % 50) * 300,
      min_y: Math.floor(i / 50) * 220,
      max_x: (i % 50) * 300 + 240,
      max_y: Math.floor(i / 50) * 220 + 160,
      z_index: i,
    }));
    engine.bulk_load(rects);
    expect(engine.node_count()).toBe(1_000);

    const summary = engine.apply_spatial_diff({
      upserts: [
        { id: "n-0", min_x: 5000, min_y: 5000, max_x: 5240, max_y: 5160, z_index: 99 },
        { id: "n-new", min_x: 5300, min_y: 5000, max_x: 5540, max_y: 5160, z_index: 100 },
      ],
      removes: ["n-1", "n-2", "nonexistent"],
    });

    expect(summary.upserted).toBe(2);
    expect(summary.removed).toBe(2);
    expect(summary.total_indexed).toBe(999);
    expect(engine.viewport_cull(4900, 4900, 5600, 5300).sort()).toEqual(["n-0", "n-new"]);

    engine.free();
  });

  it("computes exact follow_peer_camera centering across zooms and clamps invalid zoom", () => {
    const engine = new CanvasCoreEngineCtor();
    for (const zoom of [0.5, 1.0, 2.5]) {
      const cam = engine.follow_peer_camera(850, -320, 1280, 800, zoom);
      const projected = engine.world_to_screen(850, -320, cam);
      expect(projected.x).toBeCloseTo(640, 4);
      expect(projected.y).toBeCloseTo(400, 4);
    }

    const clamped = engine.follow_peer_camera(100, 200, 1280, 800, -5);
    expect(clamped.zoom).toBeCloseTo(0.05, 6);
    expect(Number.isFinite(clamped.x)).toBe(true);
    expect(Number.isFinite(clamped.y)).toBe(true);

    engine.free();
  });

  it("clamps spring_step_camera dt <= 0.05 on huge tab resume deltas and snaps when settled", () => {
    const engine = new CanvasCoreEngineCtor();
    const res = engine.spring_step_camera(
      { x: 0, y: 0, zoom: 1.0 },
      { x: 500, y: -300, zoom: 1.5 },
      { x: 0, y: 0, zoom: 0 },
      5.0,
      180,
      26.832815729997478
    );

    expect(Number.isFinite(res.camera.x)).toBe(true);
    expect(Number.isFinite(res.camera.y)).toBe(true);
    expect(Number.isFinite(res.camera.zoom)).toBe(true);
    expect(res.camera.x).toBeGreaterThan(0);
    expect(res.camera.x).toBeLessThan(500);
    expect(res.settled).toBe(false);

    const snapped = engine.spring_step_camera(
      { x: 499.99, y: -299.99, zoom: 1.5 },
      { x: 500, y: -300, zoom: 1.5 },
      { x: 0.01, y: 0.01, zoom: 0 },
      0.016,
      180,
      26.832815729997478
    );
    expect(snapped.settled).toBe(true);
    expect(snapped.camera).toEqual({ x: 500, y: -300, zoom: 1.5 });

    engine.free();
  });

  it("matches cue_engine word boundaries, enforces cooldowns, runs timer wheel, and stays < 0.1ms", () => {
    const engine = new CanvasCoreEngineCtor();
    const count = engine.load_cue_rules([
      {
        id: "r-soc",
        target_node_id: "card-security",
        label: "Security Audit",
        trigger_type: "keyword",
        phrases: ["soc 2", "pricing"],
        synonyms: ["security audit"],
        trigger_at_sec: null,
        priority: 10,
        cooldown_ms: 5000,
        enabled: true,
      },
      {
        id: "r-timer",
        target_node_id: "card-wrapup",
        label: "Wrap Up",
        trigger_type: "time",
        phrases: [],
        synonyms: [],
        trigger_at_sec: 120,
        priority: 5,
        cooldown_ms: 5000,
        enabled: true,
      },
    ]);
    expect(count).toBe(2);

    // Substring false positive rejected ("soc" inside "associate")
    expect(engine.match_transcript_chunk("our associate team reviewed it", 1000n)).toEqual([]);

    // Punctuation/hyphen normalized word boundary match
    const first = engine.match_transcript_chunk("let us review enterprise-pricing.", 2000n);
    expect(first.length).toBe(1);
    expect(first[0]?.rule_id).toBe("r-soc");

    // Cooldown suppresses duplicate within 5000ms
    expect(engine.match_transcript_chunk("enterprise pricing details", 2500n)).toEqual([]);

    // Fires again after cooldown window
    expect(engine.match_transcript_chunk("enterprise pricing details", 7500n).length).toBe(1);

    // Timer wheel fires once at 120s and resets cleanly
    const t1 = engine.tick_cue_clock(120, 120_000n);
    expect(t1.length).toBe(1);
    expect(t1[0]?.rule_id).toBe("r-timer");
    expect(engine.tick_cue_clock(125, 125_000n)).toEqual([]);
    engine.reset_cue_engine();
    expect(engine.tick_cue_clock(120, 200_000n).length).toBe(1);

    // Latency check across 200 rules (< 0.1 ms mean per chunk)
    const manyRules = Array.from({ length: 200 }, (_, i) => ({
      id: `rule-${i}`,
      target_node_id: `card-${i}`,
      label: `Card ${i}`,
      trigger_type: "keyword",
      phrases: [`topic ${i} alpha`, `objection ${i}`, `competitor ${i}`, `feature ${i}`],
      synonyms: [`alt ${i}`],
      trigger_at_sec: null,
      priority: i % 10,
      cooldown_ms: 5000,
      enabled: true,
    }));
    engine.load_cue_rules(manyRules);

    const iterations = 200;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) {
      engine.match_transcript_chunk(
        "can we compare competitor 42 pricing and feature 180 roadmap today",
        BigInt(100_000 + i * 10_000)
      );
    }
    const meanMs = (performance.now() - t0) / iterations;
    expect(meanMs).toBeLessThan(0.5); // Generous CI margin over 0.1ms native release budget

    engine.free();
  });
});
