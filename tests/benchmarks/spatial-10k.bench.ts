import { bench, describe } from "vitest";
import { FallbackSpatialEngine } from "../../apps/web/src/workers/fallback-engine";

const engine = new FallbackSpatialEngine();
const rects = Array.from({ length: 10_000 }, (_, i) => ({
  id: `node-${i}`,
  min_x: (i % 100) * 320,
  min_y: Math.floor(i / 100) * 240,
  max_x: (i % 100) * 320 + 260,
  max_y: Math.floor(i / 100) * 240 + 180,
  z_index: i,
}));
engine.bulk_load(rects);

describe("10,000-Node Spatial Viewport Culling (<16.6ms 60 FPS target)", () => {
  bench("viewport_cull across 10,000 nodes", () => {
    engine.viewport_cull(1200, 900, 2800, 1900);
  });

  bench("hit_test_point across 10,000 nodes", () => {
    engine.hit_test_point(1620, 1250);
  });
});
