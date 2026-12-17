import * as Y from "yjs";
import { normalizeNode, type BoardSnapshot, type CanvasEdge, type CanvasNode, type CanvasStroke } from "./schema.js";

export type ChangeListener = (snapshot: BoardSnapshot, origin: unknown) => void;

/**
 * Yjs-backed CRDT document managing all nodes, connectors, and freehand strokes.
 * Supports conflict-free concurrent multi-user edits, UndoManager, and binary state sync.
 */
export class VeloCanvasDoc {
  public readonly doc: Y.Doc;
  public readonly roomId: string;
  public readonly nodesMap: Y.Map<CanvasNode>;
  public readonly edgesMap: Y.Map<CanvasEdge>;
  public readonly strokesMap: Y.Map<CanvasStroke>;
  public readonly undoManager: Y.UndoManager;

  private listeners = new Set<ChangeListener>();

  constructor(roomId: string, existingDoc?: Y.Doc) {
    this.roomId = roomId;
    this.doc = existingDoc ?? new Y.Doc();
    this.nodesMap = this.doc.getMap<CanvasNode>("nodes");
    this.edgesMap = this.doc.getMap<CanvasEdge>("edges");
    this.strokesMap = this.doc.getMap<CanvasStroke>("strokes");

    this.undoManager = new Y.UndoManager([this.nodesMap, this.edgesMap, this.strokesMap], {
      captureTimeout: 400,
      trackedOrigins: new Set(["local"]),
    });

    const emit = (_events: Y.YEvent<Y.AbstractType<unknown>>[], tr: Y.Transaction) => {
      const snap = this.getSnapshot();
      for (const listener of this.listeners) {
        listener(snap, tr.origin);
      }
    };

    this.nodesMap.observeDeep(emit);
    this.edgesMap.observeDeep(emit);
    this.strokesMap.observeDeep(emit);
  }

  public subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): BoardSnapshot {
    const nodes: CanvasNode[] = [];
    this.nodesMap.forEach((n) => nodes.push(normalizeNode(n)));
    nodes.sort((a, b) => a.zIndex - b.zIndex || a.createdAt - b.createdAt);

    const edges: CanvasEdge[] = [];
    this.edgesMap.forEach((e) => edges.push(e));

    const strokes: CanvasStroke[] = [];
    this.strokesMap.forEach((s) => strokes.push(s));
    strokes.sort((a, b) => a.zIndex - b.zIndex || a.createdAt - b.createdAt);

    return { roomId: this.roomId, nodes, edges, strokes };
  }

  public upsertNode(node: CanvasNode, origin: string = "local"): void {
    this.doc.transact(() => {
      this.nodesMap.set(node.id, normalizeNode({ ...node, updatedAt: Date.now() }));
    }, origin);
  }

  public upsertNodesBatch(nodes: CanvasNode[], origin: string = "local"): void {
    const now = Date.now();
    this.doc.transact(() => {
      for (const node of nodes) {
        this.nodesMap.set(node.id, normalizeNode({ ...node, updatedAt: now }));
      }
    }, origin);
  }

  public patchNode(id: string, patch: Partial<CanvasNode>, origin: string = "local"): void {
    const current = this.nodesMap.get(id);
    if (!current) return;
    this.doc.transact(() => {
      this.nodesMap.set(id, {
        ...current,
        ...patch,
        id: current.id,
        type: current.type,
        updatedAt: Date.now(),
      } as CanvasNode);
    }, origin);
  }

  public deleteNodes(ids: string[], origin: string = "local"): void {
    const idSet = new Set(ids);
    this.doc.transact(() => {
      for (const id of ids) {
        this.nodesMap.delete(id);
      }
      // Remove dangling edges connected to deleted nodes
      const edgesToDelete: string[] = [];
      this.edgesMap.forEach((edge, edgeId) => {
        if (idSet.has(edge.fromNodeId) || idSet.has(edge.toNodeId)) {
          edgesToDelete.push(edgeId);
        }
      });
      for (const edgeId of edgesToDelete) {
        this.edgesMap.delete(edgeId);
      }
    }, origin);
  }

  public upsertEdge(edge: CanvasEdge, origin: string = "local"): void {
    this.doc.transact(() => {
      this.edgesMap.set(edge.id, edge);
    }, origin);
  }

  public deleteEdge(id: string, origin: string = "local"): void {
    this.doc.transact(() => {
      this.edgesMap.delete(id);
    }, origin);
  }

  public addStroke(stroke: CanvasStroke, origin: string = "local"): void {
    this.doc.transact(() => {
      this.strokesMap.set(stroke.id, stroke);
    }, origin);
  }

  public deleteStroke(id: string, origin: string = "local"): void {
    this.doc.transact(() => {
      this.strokesMap.delete(id);
    }, origin);
  }

  public undo(): void {
    this.undoManager.undo();
  }

  public redo(): void {
    this.undoManager.redo();
  }

  public encodeStateAsUpdate(stateVector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector);
  }

  public encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  public applyUpdate(update: Uint8Array, origin: string = "remote"): void {
    Y.applyUpdate(this.doc, update, origin);
  }

  public destroy(): void {
    this.listeners.clear();
    this.undoManager.destroy();
    this.doc.destroy();
  }
}
