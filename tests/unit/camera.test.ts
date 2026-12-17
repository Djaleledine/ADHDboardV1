import { describe, expect, it } from "vitest";
import {
  computeFitCamera,
  panByScreenDelta,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
} from "../../apps/web/src/canvas/camera";

describe("2D Affine Camera Transforms", () => {
  it("inverts worldToScreen and screenToWorld accurately", () => {
    const cam = { x: -250, y: 140, zoom: 1.75 };
    const world = { x: 420.5, y: -88.25 };
    const screen = worldToScreen(world, cam);
    const roundTrip = screenToWorld(screen, cam);

    expect(roundTrip.x).toBeCloseTo(world.x, 6);
    expect(roundTrip.y).toBeCloseTo(world.y, 6);
  });

  it("keeps the world point under the cursor stationary when zooming", () => {
    const cam = { x: 100, y: 50, zoom: 1.0 };
    const cursor = { x: 640, y: 360 };
    const worldBefore = screenToWorld(cursor, cam);
    const zoomed = zoomAtPoint(cam, cursor, 2.2);
    const worldAfter = screenToWorld(cursor, zoomed);

    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
  });

  it("pans inversely proportional to zoom", () => {
    const cam = { x: 0, y: 0, zoom: 2.0 };
    const panned = panByScreenDelta(cam, 100, -60);
    expect(panned.x).toBeCloseTo(-50, 6);
    expect(panned.y).toBeCloseTo(30, 6);
  });

  it("fits a bounding box centered inside the viewport", () => {
    const fit = computeFitCamera({ minX: 0, minY: 0, maxX: 800, maxY: 400 }, 1280, 720, 80);
    const centerScreen = worldToScreen({ x: 400, y: 200 }, fit);
    expect(centerScreen.x).toBeCloseTo(640, 2);
    expect(centerScreen.y).toBeCloseTo(360, 2);
  });
});
