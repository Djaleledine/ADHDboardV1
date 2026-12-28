import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  CRDT_SCHEMA_VERSION,
  IndexedDBCheckpointStore,
  isV1FlatDoc,
  MAX_CHECKPOINTS_PER_ROOM,
  migrateV1DocToV2,
  OfflineSessionQueue,
  VeloCanvasDoc,
  type BoardDelta,
  type CanvasNode,
} from "@velocanvas/sync";

function makeSticky(id: string, x: number, y: number, text: string): CanvasNode {
  return {
    id,
    type: "sticky",
    x,
    y,
    width: 240,
    height: 180,
    zIndex: 1,
    title: `Title ${id}`,
    color: "#fde047",
    tags: ["test"],
    text,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe("Nested Yjs CRDT v2, Deltas, Migration, Checkpoints & Offline Queue", () => {
  it("merges concurrent node creation across disconnected peers with zero conflict", () => {
    const peerA = new VeloCanvasDoc("room-test");
    const peerB = new VeloCanvasDoc("room-test");
    peerB.applyUpdate(peerA.encodeStateAsUpdate());

    peerA.upsertNode(makeSticky("node-a", 100, 100, "Offline edit from Tab A"));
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

    const diffForB = peerA.encodeStateAsUpdate(peerB.encodeStateVector());
    const diffForA = peerB.encodeStateAsUpdate(peerA.encodeStateVector());
    peerB.applyUpdate(diffForB);
    peerA.applyUpdate(diffForA);

    expect(peerA.getSnapshot().nodes.map((n) => n.id)).toEqual(["node-a", "node-b"]);
    expect(peerB.getSnapshot().nodes.map((n) => n.id)).toEqual(["node-a", "node-b"]);

    peerA.destroy();
    peerB.destroy();
  });

  it("merges concurrent geometry move and Y.Text edit on the same node without clobbering", () => {
    const peerA = new VeloCanvasDoc("room-concurrent");
    const peerB = new VeloCanvasDoc("room-concurrent");
    peerA.upsertNode(makeSticky("n1", 50, 60, "Hello world"));
    peerB.applyUpdate(peerA.encodeStateAsUpdate());

    // Peer A moves node while Peer B edits text concurrently
    peerA.patchNode("n1", { x: 520, y: 310 });
    peerB.mutateNodeText("n1", "text", "Hello VeloCanvas world!");

    const diffForB = peerA.encodeStateAsUpdate(peerB.encodeStateVector());
    const diffForA = peerB.encodeStateAsUpdate(peerA.encodeStateVector());
    peerB.applyUpdate(diffForB);
    peerA.applyUpdate(diffForA);

    const nodeA = peerA.getNode("n1");
    const nodeB = peerB.getNode("n1");
    expect(nodeA?.x).toBe(520);
    expect(nodeA?.y).toBe(310);
    expect(nodeA?.type === "sticky" ? nodeA.text : "").toBe("Hello VeloCanvas world!");
    expect(nodeB).toEqual(nodeA);

    peerA.destroy();
    peerB.destroy();
  });

  it("emits minimal incremental BoardDelta events for untouched siblings", () => {
    const doc = new VeloCanvasDoc("room-delta");
    doc.upsertNodesBatch([makeSticky("n1", 0, 0, "One"), makeSticky("n2", 300, 0, "Two")]);

    const deltas: BoardDelta[] = [];
    const unsubscribe = doc.subscribeDelta((delta) => deltas.push(delta));

    doc.patchNode("n1", { x: 42 }, "drag");

    expect(deltas.length).toBe(1);
    expect(deltas[0]?.upsertedIds).toEqual(["n1"]);
    expect(deltas[0]?.geometryChangedIds).toEqual(["n1"]);
    expect(deltas[0]?.removedIds).toEqual([]);
    expect(deltas[0]?.edgesChanged).toBe(false);
    expect(deltas[0]?.strokesChanged).toBe(false);
    expect(deltas[0]?.cueRulesChanged).toBe(false);
    expect(deltas[0]?.origin).toBe("drag");

    doc.deleteNodes(["n2"], "local");
    expect(deltas[1]?.removedIds).toEqual(["n2"]);

    unsubscribe();
    doc.destroy();
  });

  it("detects legacy flat v1 Y.Doc and migrates all node types cleanly to nested v2", () => {
    const v1 = new Y.Doc();
    const nodes = v1.getMap("nodes");
    nodes.set("s1", {
      id: "s1",
      type: "sticky",
      x: 10,
      y: 20,
      width: 240,
      height: 180,
      zIndex: 1,
      title: "Legacy Sticky",
      color: "#fde047",
      tags: ["v1"],
      text: "Flat string text",
      createdAt: 1,
      updatedAt: 1,
    });
    nodes.set("m1", {
      id: "m1",
      type: "markdown",
      x: 300,
      y: 20,
      width: 320,
      height: 220,
      zIndex: 2,
      title: "Legacy MD",
      color: "#111827",
      tags: [],
      markdown: "# Migrated",
      createdAt: 2,
      updatedAt: 2,
    });
    nodes.set("c1", {
      id: "c1",
      type: "checklist",
      x: 650,
      y: 20,
      width: 280,
      height: 220,
      zIndex: 3,
      title: "Legacy Tasks",
      color: "#111827",
      tags: [],
      items: [{ id: "i1", text: "Ship v2", done: true }],
      createdAt: 3,
      updatedAt: 3,
    });
    v1.getMap("edges").set("e1", {
      id: "e1",
      fromNodeId: "s1",
      toNodeId: "m1",
      fromSide: "right",
      toSide: "left",
      label: "links",
      color: "#38bdf8",
      dashed: false,
      style: "orthogonal",
    });

    expect(isV1FlatDoc(v1)).toBe(true);

    const v2 = migrateV1DocToV2(v1);
    expect(isV1FlatDoc(v2)).toBe(false);
    expect(v2.getMap("meta").get("schemaVersion")).toBe(CRDT_SCHEMA_VERSION);
    const migratedSticky = v2.getMap("nodes").get("s1");
    expect(migratedSticky).toBeInstanceOf(Y.Map);
    expect((migratedSticky as Y.Map<unknown>).get("text")).toBeInstanceOf(Y.Text);
    expect(((migratedSticky as Y.Map<unknown>).get("text") as Y.Text).toString()).toBe(
      "Flat string text"
    );
    const migratedChecklist = v2.getMap("nodes").get("c1") as Y.Map<unknown>;
    expect(migratedChecklist.get("items")).toBeInstanceOf(Y.Array);
    expect(v2.getMap("edges").has("e1")).toBe(true);

    v1.destroy();
    v2.destroy();
  });

  it("supports exact undoable replaceFromYjsSnapshot and rejects corrupt bytes safely", () => {
    const doc = new VeloCanvasDoc("room-restore");
    doc.upsertNode(makeSticky("n1", 0, 0, "Original"));
    doc.addStroke({
      id: "st1",
      points: [{ x: 0, y: 0, pressure: 0.5 }],
      color: "#38bdf8",
      width: 3,
      opacity: 1,
      zIndex: 1,
      createdAt: 100,
    });
    const checkpointBytes = doc.encodeStateAsUpdate();

    // Mutate after checkpoint
    doc.upsertNode(makeSticky("n2", 400, 0, "Created later"));
    doc.mutateNodeText("n1", "text", "Modified later");
    expect(doc.getSnapshot().nodes.length).toBe(2);

    // Corrupt snapshot must throw without touching live doc
    expect(() => doc.replaceFromYjsSnapshot(new Uint8Array([0xff, 0x00, 0x99]))).toThrow();
    expect(doc.getSnapshot().nodes.length).toBe(2);
    expect(doc.getNode("n1")?.type === "sticky" ? doc.getNode("n1")?.text : "").toBe(
      "Modified later"
    );

    // Valid restore deletes n2 and restores n1
    doc.replaceFromYjsSnapshot(checkpointBytes, "restore");
    expect(doc.getSnapshot().nodes.map((n) => n.id)).toEqual(["n1"]);
    expect(doc.getNode("n1")?.type === "sticky" ? doc.getNode("n1")?.text : "").toBe("Original");
    expect(doc.getSnapshot().strokes.map((s) => s.id)).toEqual(["st1"]);

    // Restore is tracked by undoManager
    doc.undo();
    expect(doc.getSnapshot().nodes.map((n) => n.id).sort()).toEqual(["n1", "n2"]);

    doc.destroy();
  });

  it("refuses private cue rules inside shared Yjs doc", () => {
    const doc = new VeloCanvasDoc("room-cue-privacy");
    expect(() =>
      doc.upsertTeamCueRule({
        id: "r-priv",
        label: "Secret Discount",
        targetNodeId: "n1",
        visibility: "private",
        triggerType: "keyword",
        phrases: ["discount"],
        synonyms: [],
        triggerAtSec: null,
        priority: 10,
        cooldownMs: 5000,
        autoSwitch: false,
        enabled: true,
        privateNotes: "Max 20% discount approved by VP",
        createdBy: "u1",
        updatedAt: Date.now(),
      })
    ).toThrow(/Private cue rules must not be stored in shared Yjs doc/);
    doc.destroy();
  });

  it("persists binary checkpoints with 25-entry cap eviction in IndexedDBCheckpointStore", async () => {
    const store = new IndexedDBCheckpointStore();
    const roomId = "room-cp";
    const dummy = new Uint8Array([1, 2, 3, 4]);

    let firstId = "";
    for (let i = 0; i < MAX_CHECKPOINTS_PER_ROOM + 3; i++) {
      const meta = await store.save(roomId, `CP-${i}`, dummy, {
        nodes: i,
        edges: 0,
        strokes: 0,
      });
      if (i === 0) firstId = meta.id;
    }

    const list = await store.list(roomId);
    expect(list.length).toBe(MAX_CHECKPOINTS_PER_ROOM);
    expect(await store.loadBinary(firstId)).toBeNull();
    expect(await store.loadBinary(list[0]!.id)).toEqual(dummy);

    await store.remove(list[0]!.id);
    expect((await store.list(roomId)).length).toBe(MAX_CHECKPOINTS_PER_ROOM - 1);
  });

  it("enqueues, merges, and clears OfflineSessionQueue only after ACK", async () => {
    const queue = new OfflineSessionQueue();
    const doc = new VeloCanvasDoc("room-offline-q");
    const updates: Uint8Array[] = [];
    doc.doc.on("update", (u: Uint8Array) => updates.push(u));

    doc.upsertNode(makeSticky("q1", 10, 10, "First offline"));
    doc.upsertNode(makeSticky("q2", 20, 20, "Second offline"));

    for (const u of updates) {
      await queue.enqueue("room-offline-q", u);
    }
    expect(await queue.count("room-offline-q")).toBe(updates.length);

    // Failed flush must preserve queue
    await expect(
      queue.flushAndClear("room-offline-q", async () => {
        throw new Error("network down");
      })
    ).rejects.toThrow("network down");
    expect(await queue.count("room-offline-q")).toBe(updates.length);

    // Successful flush merges all updates into one valid Yjs binary delta and clears queue
    let flushedBytes: Uint8Array | null = null;
    const clearedCount = await queue.flushAndClear("room-offline-q", async (merged) => {
      flushedBytes = merged;
    });
    expect(clearedCount).toBe(updates.length);
    expect(await queue.count("room-offline-q")).toBe(0);
    expect(flushedBytes).not.toBeNull();

    const receiver = new VeloCanvasDoc("room-offline-q");
    receiver.applyUpdate(flushedBytes!);
    expect(receiver.getSnapshot().nodes.map((n) => n.id).sort()).toEqual(["q1", "q2"]);

    doc.destroy();
    receiver.destroy();
  });
});
