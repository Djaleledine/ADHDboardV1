import { describe, expect, it } from "vitest";
import { VeloCanvasDoc } from "@velocanvas/sync";

describe("CRDT Offline Concurrent Merge", () => {
  it("merges concurrent offline edits from two peers with zero conflict", () => {
    const peerA = new VeloCanvasDoc("room-test");
    const peerB = new VeloCanvasDoc("room-test");

    // Initial sync
    peerB.applyUpdate(peerA.encodeStateAsUpdate());

    // Simulate network partition: Peer A and Peer B edit independently while offline
    peerA.upsertNode({
      id: "node-a",
      type: "sticky",
      x: 100,
      y: 100,
      width: 240,
      height: 180,
      zIndex: 1,
      title: "From Peer A",
      color: "#fde047",
      tags: ["peer-a"],
      text: "Offline edit from Tab A",
      createdAt: 1000,
      updatedAt: 1000,
    });

    peerB.upsertNode({
      id: "node-b",
      type: "markdown",
      x: 420,
      y: 100,
      width: 320,
      height: 220,
      zIndex: 2,
      title: "From Peer B",
      color: "#111827",
      tags: ["peer-b"],
      markdown: "# Offline edit from Tab B",
      createdAt: 1001,
      updatedAt: 1001,
    });

    // Reconnect: exchange state-vector diffs
    const diffForB = peerA.encodeStateAsUpdate(peerB.encodeStateVector());
    const diffForA = peerB.encodeStateAsUpdate(peerA.encodeStateVector());
    peerB.applyUpdate(diffForB);
    peerA.applyUpdate(diffForA);

    const snapA = peerA.getSnapshot();
    const snapB = peerB.getSnapshot();

    expect(snapA.nodes.map((n) => n.id)).toEqual(["node-a", "node-b"]);
    expect(snapB.nodes.map((n) => n.id)).toEqual(["node-a", "node-b"]);

    peerA.destroy();
    peerB.destroy();
  });
});
