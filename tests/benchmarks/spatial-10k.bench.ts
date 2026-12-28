import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { bench, describe } from "vitest";

const require = createRequire(import.meta.url);
const wasmNodeEntry = path.resolve(__dirname, "../../target/wasm-node/canvas_core.js");

if (!fs.existsSync(wasmNodeEntry)) {
  throw new Error(
    `Compiled Rust/WASM bundle not found at ${wasmNodeEntry}. Run: pnpm run build:wasm:node`
  );
}

const { CanvasCoreEngine } = require(wasmNodeEntry) as {
  CanvasCoreEngine: new () => {
    bulk_load(rects: unknown[]): void;
    viewport_cull(min_x: number, min_y: number, max_x: number, max_y: number): string[];
    build_render_buffer(min_x: number, min_y: number, max_x: number, max_y: number, zoom: number): Float32Array;
    apply_spatial_diff(batch: { upserts: unknown[]; removes: string[] }): unknown;
    load_cue_rules(rules: unknown[]): number;
    match_transcript_chunk(text: string, now_ms: bigint): unknown[];
  };
};

const engine = new CanvasCoreEngine();
const rects = Array.from({ length: 10_000 }, (_, i) => ({
  id: `node-${i}`,
  min_x: (i % 100) * 320,
  min_y: Math.floor(i / 100) * 240,
  max_x: (i % 100) * 320 + 260,
  max_y: Math.floor(i / 100) * 240 + 180,
  z_index: i,
  node_type_id: i % 9,
  color_packed: 0x38bdf8,
}));
engine.bulk_load(rects);

const cueRules = Array.from({ length: 200 }, (_, i) => ({
  id: `rule-${i}`,
  target_node_id: `node-${i}`,
  label: `Cue ${i}`,
  trigger_type: "keyword",
  phrases: [`pricing tier ${i}`, `objection ${i}`, `security review ${i}`, `integration ${i}`],
  synonyms: [`alt phrase ${i}`],
  trigger_at_sec: null,
  priority: i % 20,
  cooldown_ms: 5000,
  enabled: true,
}));
engine.load_cue_rules(cueRules);

let tick = 10_000n;
let dragOffset = 0;

describe("Real Rust/WASM 10,000-Node Spatial & 200-Rule Cue Engine Benchmarks", () => {
  bench("viewport_cull across 10,000 nodes", () => {
    engine.viewport_cull(1200, 900, 2800, 1900);
  });

  bench("build_render_buffer (stride-8) across 10,000 nodes", () => {
    engine.build_render_buffer(1200, 900, 2800, 1900, 1.0);
  });

  bench("apply_spatial_diff single node drag (O(log n))", () => {
    dragOffset = (dragOffset + 10) % 5000;
    engine.apply_spatial_diff({
      upserts: [
        {
          id: "node-42",
          min_x: dragOffset,
          min_y: 480,
          max_x: dragOffset + 260,
          max_y: 660,
          z_index: 42,
          node_type_id: 1,
          color_packed: 0xfde047,
        },
      ],
      removes: [],
    });
  });

  bench("apply_spatial_diff batch 50 node drag (O(k log n))", () => {
    dragOffset = (dragOffset + 5) % 5000;
    engine.apply_spatial_diff({
      upserts: Array.from({ length: 50 }, (_, i) => ({
        id: `node-${i}`,
        min_x: dragOffset + i * 320,
        min_y: 240,
        max_x: dragOffset + i * 320 + 260,
        max_y: 420,
        z_index: i,
        node_type_id: i % 9,
        color_packed: 0x38bdf8,
      })),
      removes: [],
    });
  });

  bench("match_transcript_chunk across 200 cue rules (<0.1ms target)", () => {
    tick += 10_000n;
    engine.match_transcript_chunk(
      "the buyer asked about pricing tier 42 and security review 117 timeline",
      tick
    );
  });
});
