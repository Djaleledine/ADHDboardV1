import { describe, expect, it } from "vitest";
import { FallbackSpatialEngine } from "../../apps/web/src/workers/fallback-engine";

describe("Spatial, Ink, Routing, and Offline Hybrid Search Engine", () => {
  it("culls 10,000 synthetic nodes within the 16.6ms 60 FPS budget", () => {
    const engine = new FallbackSpatialEngine();
    const rects = Array.from({ length: 10_000 }, (_, i) => ({
      id: `n-${i}`,
      min_x: (i % 100) * 320,
      min_y: Math.floor(i / 100) * 240,
      max_x: (i % 100) * 320 + 260,
      max_y: Math.floor(i / 100) * 240 + 180,
      z_index: i,
    }));
    engine.bulk_load(rects);
    expect(engine.node_count()).toBe(10_000);

    const t0 = performance.now();
    const visible = engine.viewport_cull(1200, 900, 2800, 1900);
    const elapsed = performance.now() - t0;

    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(100);
    expect(elapsed).toBeLessThan(16.6);
  });

  it("simplifies and smooths pressure-sensitive freehand ink strokes", () => {
    const engine = new FallbackSpatialEngine();
    const raw = Array.from({ length: 40 }, (_, i) => ({
      x: i * 5,
      y: Math.sin(i * 0.25) * 15,
      pressure: 0.3 + (i / 40) * 0.6,
    }));
    const res = engine.process_ink_stroke(raw, 1.5, 4, 6);
    expect(res.simplified.length).toBeLessThan(raw.length);
    expect(res.smoothed.length).toBeGreaterThan(res.simplified.length);
    expect(res.outline.length).toBe(res.smoothed.length * 2);
  });

  it("routes orthogonal connectors with valid start/end anchors", () => {
    const engine = new FallbackSpatialEngine();
    engine.upsert_rect("a", 0, 0, 200, 120, 1);
    engine.upsert_rect("b", 500, 200, 200, 120, 2);
    const routed = engine.route_connector("a", "b", "right", "left", 24);
    expect(routed).not.toBeNull();
    expect(routed!.points.length).toBeGreaterThanOrEqual(4);
    expect(routed!.points[0]!.x).toBe(200);
    expect(routed!.points[routed!.points.length - 1]!.x).toBe(500);
  });

  it("ranks conceptual matches using offline hybrid BM25 + vector search", () => {
    const engine = new FallbackSpatialEngine();
    engine.index_document({
      id: "doc-crdt",
      title: "Local-First CRDT Sync",
      body: "Yjs conflict-free replicated data types persisted to IndexedDB.",
      tags: ["offline", "crdt"],
    });
    engine.index_document({
      id: "doc-css",
      title: "Color Palette",
      body: "Dark mode slate surfaces and sky accents.",
      tags: ["ui"],
    });

    const hits = engine.search_documents("conflict-free IndexedDB offline", null, 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.id).toBe("doc-crdt");
  });
});
