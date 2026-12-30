/**
 * Visual Time-Travel Diff engine comparing two board snapshots or node maps.
 *
 * Emits exact added, deleted, moved (with ghost-trail coordinates), and
 * modified node ID sets so the canvas overlay can render green/red/blue diffs.
 */

export interface DiffableNode {
  id: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  title?: string;
  color?: string;
  text?: string;
  markdown?: string;
  code?: string;
  caption?: string;
  updatedAt?: number;
  [key: string]: unknown;
}

export type BoardSnapshotInput =
  | { nodes: Record<string, DiffableNode> | readonly DiffableNode[] }
  | Record<string, DiffableNode>
  | readonly DiffableNode[];

export interface MovedNodeDelta {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  dx: number;
  dy: number;
}

export interface CheckpointVisualDiff {
  addedIds: string[];
  deletedIds: string[];
  moved: MovedNodeDelta[];
  modifiedIds: string[];
  summary: {
    added: number;
    deleted: number;
    moved: number;
    modified: number;
    unchanged: number;
  };
}

const MOVE_EPSILON_PX = 0.5;
const IGNORED_CONTENT_KEYS = new Set(["x", "y", "updatedAt", "createdAt", "zIndex"]);

function normalizeSnapshotToMap(input: BoardSnapshotInput): Map<string, DiffableNode> {
  const map = new Map<string, DiffableNode>();
  if (!input) return map;

  const source =
    typeof input === "object" && !Array.isArray(input) && "nodes" in input && input.nodes
      ? (input.nodes as Record<string, DiffableNode> | readonly DiffableNode[])
      : (input as Record<string, DiffableNode> | readonly DiffableNode[]);

  if (Array.isArray(source)) {
    for (const node of source) {
      if (node && typeof node.id === "string") {
        map.set(node.id, node);
      }
    }
    return map;
  }

  for (const [key, node] of Object.entries(source)) {
    if (node && typeof node === "object") {
      const id = typeof node.id === "string" && node.id ? node.id : key;
      map.set(id, { ...node, id });
    }
  }
  return map;
}

function stableContentSignature(node: DiffableNode): string {
  const keys = Object.keys(node)
    .filter((k) => !IGNORED_CONTENT_KEYS.has(k))
    .sort();
  const normalized: Record<string, unknown> = {};
  for (const k of keys) {
    normalized[k] = node[k];
  }
  return JSON.stringify(normalized);
}

/**
 * Computes visual added, deleted, moved, and modified diffs between `snapA` and `snapB`.
 */
export function computeCheckpointVisualDiff(
  snapA: BoardSnapshotInput,
  snapB: BoardSnapshotInput
): CheckpointVisualDiff {
  const mapA = normalizeSnapshotToMap(snapA);
  const mapB = normalizeSnapshotToMap(snapB);

  const addedIds: string[] = [];
  const deletedIds: string[] = [];
  const moved: MovedNodeDelta[] = [];
  const modifiedIds: string[] = [];
  let unchanged = 0;

  for (const [id, nodeB] of mapB) {
    const nodeA = mapA.get(id);
    if (!nodeA) {
      addedIds.push(id);
      continue;
    }

    const dx = Number(nodeB.x ?? 0) - Number(nodeA.x ?? 0);
    const dy = Number(nodeB.y ?? 0) - Number(nodeA.y ?? 0);
    const didMove = Math.abs(dx) > MOVE_EPSILON_PX || Math.abs(dy) > MOVE_EPSILON_PX;
    if (didMove) {
      moved.push({
        id,
        fromX: Number(nodeA.x ?? 0),
        fromY: Number(nodeA.y ?? 0),
        toX: Number(nodeB.x ?? 0),
        toY: Number(nodeB.y ?? 0),
        dx,
        dy,
      });
    }

    const didModify = stableContentSignature(nodeA) !== stableContentSignature(nodeB);
    if (didModify) {
      modifiedIds.push(id);
    }

    if (!didMove && !didModify) {
      unchanged += 1;
    }
  }

  for (const id of mapA.keys()) {
    if (!mapB.has(id)) {
      deletedIds.push(id);
    }
  }

  addedIds.sort();
  deletedIds.sort();
  moved.sort((a, b) => a.id.localeCompare(b.id));
  modifiedIds.sort();

  return {
    addedIds,
    deletedIds,
    moved,
    modifiedIds,
    summary: {
      added: addedIds.length,
      deleted: deletedIds.length,
      moved: moved.length,
      modified: modifiedIds.length,
      unchanged,
    },
  };
}
