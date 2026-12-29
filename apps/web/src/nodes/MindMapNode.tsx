"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { MindMapBranch, MindMapNodeData } from "@velocanvas/sync";
import {
  ChevronDown,
  ChevronRight,
  GitFork,
  Link2,
  ListTree,
  Network,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface MindMapNodeProps {
  node: MindMapNodeData;
  onPatch: (patch: Partial<MindMapNodeData>) => void;
  readOnly?: boolean;
}

const BRANCH_PALETTE = [
  "#38bdf8",
  "#a78bfa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#fb923c",
];

function anchorFromEvent(e: React.MouseEvent<HTMLButtonElement>): { x: number; y: number } {
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: rect.right + 8, y: rect.top };
}

function collectSubtreeIds(branches: MindMapBranch[], rootId: string): Set<string> {
  const toDelete = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const b of branches) {
      if (b.parentId && toDelete.has(b.parentId) && !toDelete.has(b.id)) {
        toDelete.add(b.id);
        added = true;
      }
    }
  }
  return toDelete;
}

interface BranchColorMap {
  byId: Map<string, MindMapBranch>;
  childrenByParent: Map<string | null, MindMapBranch[]>;
  colorById: Map<string, string>;
}

function buildTreeIndex(branches: MindMapBranch[]): BranchColorMap {
  const byId = new Map<string, MindMapBranch>();
  const childrenByParent = new Map<string | null, MindMapBranch[]>();

  for (const branch of branches) {
    byId.set(branch.id, branch);
  }

  for (const branch of branches) {
    const parentKey = branch.parentId && byId.has(branch.parentId) ? branch.parentId : null;
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(branch);
    childrenByParent.set(parentKey, list);
  }

  const colorById = new Map<string, string>();
  const assignColors = (parentId: string | null, inherited: string | null, depth: number) => {
    const kids = childrenByParent.get(parentId) ?? [];
    kids.forEach((kid, idx) => {
      const resolved =
        kid.color ||
        (depth === 0
          ? "#38bdf8"
          : depth === 1
            ? BRANCH_PALETTE[idx % BRANCH_PALETTE.length]!
            : inherited ?? BRANCH_PALETTE[idx % BRANCH_PALETTE.length]!);
      colorById.set(kid.id, resolved);
      assignColors(kid.id, resolved, depth + 1);
    });
  };
  assignColors(null, null, 0);

  return { byId, childrenByParent, colorById };
}

interface FlatBranchRow {
  branch: MindMapBranch;
  depth: number;
  color: string;
  hasChildren: boolean;
}

function flattenVisible(
  index: BranchColorMap,
  parentId: string | null = null,
  depth = 0
): FlatBranchRow[] {
  const kids = index.childrenByParent.get(parentId) ?? [];
  const out: FlatBranchRow[] = [];
  for (const branch of kids) {
    const childList = index.childrenByParent.get(branch.id) ?? [];
    out.push({
      branch,
      depth,
      color: index.colorById.get(branch.id) ?? "#38bdf8",
      hasChildren: childList.length > 0,
    });
    if (!branch.collapsed && childList.length > 0) {
      out.push(...flattenVisible(index, branch.id, depth + 1));
    }
  }
  return out;
}

interface RadialNodePos {
  branch: MindMapBranch;
  x: number;
  y: number;
  color: string;
  depth: number;
  hasChildren: boolean;
  parentPos: { x: number; y: number } | null;
}

function computeRadialLayout(index: BranchColorMap): {
  nodes: RadialNodePos[];
  width: number;
  height: number;
} {
  const roots = index.childrenByParent.get(null) ?? [];
  const width = 560;
  const height = 400;
  const cx = width / 2;
  const cy = height / 2;
  const positioned: RadialNodePos[] = [];

  const placeSubtree = (
    branch: MindMapBranch,
    startAngle: number,
    endAngle: number,
    depth: number,
    parentPos: { x: number; y: number } | null
  ) => {
    const angle = (startAngle + endAngle) / 2;
    const radius = depth === 0 ? 0 : depth === 1 ? 115 : 115 + (depth - 1) * 90;
    const x = depth === 0 ? cx : cx + Math.cos(angle) * radius;
    const y = depth === 0 ? cy : cy + Math.sin(angle) * radius;
    const kids = branch.collapsed ? [] : index.childrenByParent.get(branch.id) ?? [];
    const totalKids = index.childrenByParent.get(branch.id)?.length ?? 0;

    positioned.push({
      branch,
      x,
      y,
      color: index.colorById.get(branch.id) ?? "#38bdf8",
      depth,
      hasChildren: totalKids > 0,
      parentPos,
    });

    if (kids.length === 0) return;
    const step = (endAngle - startAngle) / kids.length;
    kids.forEach((kid, i) => {
      placeSubtree(kid, startAngle + i * step, startAngle + (i + 1) * step, depth + 1, { x, y });
    });
  };

  if (roots.length === 1) {
    placeSubtree(roots[0]!, 0, Math.PI * 2, 0, null);
  } else if (roots.length > 1) {
    const slice = (Math.PI * 2) / roots.length;
    roots.forEach((root, i) => {
      placeSubtree(root, i * slice, (i + 1) * slice, 1, { x: cx, y: cy });
    });
  }

  return { nodes: positioned, width, height };
}

export function MindMapNode({ node, onPatch, readOnly = false }: MindMapNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [focusId, setFocusId] = useState<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const branches = node.branches;
  const layout = node.layout;

  const treeIndex = useMemo(() => buildTreeIndex(branches), [branches]);
  const flatRows = useMemo(() => flattenVisible(treeIndex), [treeIndex]);
  const radial = useMemo(() => computeRadialLayout(treeIndex), [treeIndex]);

  useEffect(() => {
    if (!focusId) return;
    const el = inputRefs.current.get(focusId);
    if (el) {
      el.focus();
      el.select();
    }
    setFocusId(null);
  }, [focusId, branches]);

  const setInputRef = (id: string, el: HTMLInputElement | null) => {
    if (el) {
      inputRefs.current.set(id, el);
    } else {
      inputRefs.current.delete(id);
    }
  };

  const updateBranchText = (branchId: string, text: string) => {
    if (readOnly) return;
    onPatch({
      branches: branches.map((b) => (b.id === branchId ? { ...b, text } : b)),
    });
  };

  const toggleCollapse = (branchId: string) => {
    if (readOnly) return;
    onPatch({
      branches: branches.map((b) =>
        b.id === branchId ? { ...b, collapsed: !b.collapsed } : b
      ),
    });
  };

  const addChildBranch = (parentId: string) => {
    if (readOnly) return;
    const siblingCount = (treeIndex.childrenByParent.get(parentId) ?? []).length;
    const parent = treeIndex.byId.get(parentId);
    const isTopChild = parent && parent.parentId === null;
    const color = isTopChild
      ? BRANCH_PALETTE[siblingCount % BRANCH_PALETTE.length]
      : treeIndex.colorById.get(parentId);
    const newId = `mm-${crypto.randomUUID().slice(0, 8)}`;
    const nextBranch: MindMapBranch = {
      id: newId,
      parentId,
      text: "",
      color,
    };
    const nextBranches = branches
      .map((b) => (b.id === parentId && b.collapsed ? { ...b, collapsed: false } : b))
      .concat(nextBranch);
    onPatch({ branches: nextBranches });
    setFocusId(newId);
  };

  const addSiblingBranch = (branch: MindMapBranch) => {
    if (readOnly) return;
    if (branch.parentId === null) {
      addChildBranch(branch.id);
      return;
    }
    const newId = `mm-${crypto.randomUUID().slice(0, 8)}`;
    const nextBranch: MindMapBranch = {
      id: newId,
      parentId: branch.parentId,
      text: "",
      color: treeIndex.colorById.get(branch.id),
    };
    const insertAfter = branches.findIndex((b) => b.id === branch.id);
    const nextBranches = [...branches];
    nextBranches.splice(insertAfter + 1, 0, nextBranch);
    onPatch({ branches: nextBranches });
    setFocusId(newId);
  };

  const addRootBranch = () => {
    if (readOnly) return;
    const newId = `mm-${crypto.randomUUID().slice(0, 8)}`;
    const nextBranch: MindMapBranch = {
      id: newId,
      parentId: null,
      text: branches.length === 0 ? node.title || "Central Idea" : "New Topic",
      color: BRANCH_PALETTE[branches.length % BRANCH_PALETTE.length],
    };
    onPatch({ branches: [...branches, nextBranch] });
    setFocusId(newId);
  };

  const deleteBranch = (branchId: string) => {
    if (readOnly) return;
    const toRemove = collectSubtreeIds(branches, branchId);
    if (toRemove.size >= branches.length) return;
    const prevIdx = flatRows.findIndex((r) => r.branch.id === branchId);
    const prevRow = prevIdx > 0 ? flatRows[prevIdx - 1] : undefined;
    const nextBranches = branches.filter((b) => !toRemove.has(b.id));
    onPatch({ branches: nextBranches });
    if (prevRow) setFocusId(prevRow.branch.id);
  };

  const handleBranchKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    branch: MindMapBranch
  ) => {
    if (readOnly) return;
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      addChildBranch(branch.id);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      addSiblingBranch(branch);
      return;
    }
    if (e.key === "Backspace" && branch.text === "" && branches.length > 1) {
      e.preventDefault();
      deleteBranch(branch.id);
    }
  };

  const sendBranch = (e: React.MouseEvent<HTMLButtonElement>, branch: MindMapBranch) => {
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "mindmap",
        kind: "branch",
        label: branch.text || "Branch",
        rawValue: branch,
        itemId: branch.id,
      },
      anchorFromEvent(e)
    );
  };

  const renderBranchActions = (branch: MindMapBranch, hasChildren: boolean) => (
    <div className="flex items-center gap-0.5 shrink-0">
      {hasChildren && (
        <button
          type="button"
          onClick={() => toggleCollapse(branch.id)}
          aria-expanded={!branch.collapsed}
          aria-label={branch.collapsed ? `Expand ${branch.text || "branch"}` : `Collapse ${branch.text || "branch"}`}
          className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
        >
          {branch.collapsed ? (
            <ChevronRight className="w-3 h-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          )}
        </button>
      )}
      {branch.linkedRef && (
        <span
          role="img"
          aria-label="Linked via arrow"
          title={`Linked (${branch.linkedRef.mode})`}
          className="text-[var(--vc-accent)] px-0.5"
        >
          <Link2 className="w-3 h-3" aria-hidden="true" />
        </span>
      )}
      {!readOnly && (
        <>
          <button
            type="button"
            onClick={() => addChildBranch(branch.id)}
            title="Add child branch (Tab)"
            aria-label={`Add child to ${branch.text || "branch"}`}
            className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] opacity-0 group-hover/mm:opacity-100 focus:opacity-100"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => sendBranch(e, branch)}
            title="Send branch via arrow"
            aria-label={`Send ${branch.text || "branch"} via arrow`}
            className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-accent)] hover:bg-sky-500/15 opacity-70 group-hover/mm:opacity-100 focus:opacity-100"
          >
            <Send className="w-3 h-3" aria-hidden="true" />
          </button>
          {branches.length > 1 && (
            <button
              type="button"
              onClick={() => deleteBranch(branch.id)}
              title="Delete branch"
              aria-label={`Delete ${branch.text || "branch"}`}
              className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] opacity-0 group-hover/mm:opacity-100 focus:opacity-100"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </div>
  );

  const renderRightTreeBranch = (branch: MindMapBranch): React.ReactNode => {
    const kids = branch.collapsed ? [] : treeIndex.childrenByParent.get(branch.id) ?? [];
    const totalKids = (treeIndex.childrenByParent.get(branch.id) ?? []).length;
    const color = treeIndex.colorById.get(branch.id) ?? "#38bdf8";

    return (
      <div key={branch.id} className="flex items-center">
        <div
          className="group/mm flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-[var(--vc-surface-elevated)] shadow-sm min-w-[120px] max-w-[200px]"
          style={{ borderColor: color }}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          <input
            ref={(el) => setInputRef(branch.id, el)}
            type="text"
            value={branch.text}
            readOnly={readOnly}
            placeholder="Branch…"
            aria-label={`Mind map branch: ${branch.text || "empty"}`}
            onChange={(e) => updateBranchText(branch.id, e.target.value)}
            onKeyDown={(e) => handleBranchKeyDown(e, branch)}
            className="flex-1 min-w-0 bg-transparent text-[11px] font-medium text-[var(--vc-text)] outline-none"
          />
          {renderBranchActions(branch, totalKids > 0)}
        </div>

        {kids.length > 0 && (
          <div className="flex items-center">
            <div className="w-4 h-px bg-[var(--vc-border-strong)]" aria-hidden="true" />
            <div className="flex flex-col gap-2 pl-3 border-l border-[var(--vc-border-strong)]">
              {kids.map((kid) => (
                <div key={kid.id} className="relative flex items-center">
                  <div
                    className="w-3 h-px bg-[var(--vc-border-strong)] -ml-3 mr-0 shrink-0"
                    aria-hidden="true"
                  />
                  {renderRightTreeBranch(kid)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)] text-xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        <div
          role="group"
          aria-label="Mind map layout"
          className="inline-flex rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] p-0.5"
        >
          {(
            [
              { id: "outline", label: "Outline", icon: ListTree },
              { id: "right", label: "Right Tree", icon: GitFork },
              { id: "radial", label: "Radial", icon: Network },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={readOnly}
              aria-pressed={layout === id}
              onClick={() => onPatch({ layout: id })}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
                layout === id
                  ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                  : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
              } disabled:opacity-60`}
            >
              <Icon className="w-3 h-3" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[9px] text-[var(--vc-text-muted)]">
            Tab child · Enter sibling
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={addRootBranch}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)] text-[10px] font-medium"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Topic
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-auto overscroll-contain p-3"
      >
        {branches.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center gap-2 text-[var(--vc-text-muted)]">
            <p className="italic text-xs">No branches yet.</p>
            {!readOnly && (
              <button
                type="button"
                onClick={addRootBranch}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add central idea
              </button>
            )}
          </div>
        ) : layout === "outline" ? (
          <div className="space-y-1">
            {flatRows.map(({ branch, depth, color, hasChildren }) => (
              <div
                key={branch.id}
                style={{ paddingLeft: depth * 18 }}
                className="group/mm flex items-center gap-1.5 py-1 pr-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] transition-colors"
              >
                {depth > 0 && (
                  <span
                    className="w-2.5 h-px shrink-0"
                    style={{ backgroundColor: color, opacity: 0.65 }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <input
                  ref={(el) => setInputRef(branch.id, el)}
                  type="text"
                  value={branch.text}
                  readOnly={readOnly}
                  placeholder={depth === 0 ? "Central idea…" : "Branch idea…"}
                  aria-label={`Mind map branch: ${branch.text || "empty"}`}
                  onChange={(e) => updateBranchText(branch.id, e.target.value)}
                  onKeyDown={(e) => handleBranchKeyDown(e, branch)}
                  className={`flex-1 min-w-0 bg-transparent outline-none ${
                    depth === 0 ? "text-xs font-semibold" : "text-[11px] font-medium"
                  } text-[var(--vc-text)]`}
                />
                {renderBranchActions(branch, hasChildren)}
              </div>
            ))}
          </div>
        ) : layout === "right" ? (
          <div className="flex flex-col gap-4 min-w-max py-2">
            {(treeIndex.childrenByParent.get(null) ?? []).map((root) =>
              renderRightTreeBranch(root)
            )}
          </div>
        ) : (
          <div
            className="relative mx-auto"
            style={{ width: radial.width, height: radial.height }}
          >
            <svg
              width={radial.width}
              height={radial.height}
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              {radial.nodes.map((item) => {
                if (!item.parentPos) return null;
                const mx = (item.parentPos.x + item.x) / 2;
                const my = (item.parentPos.y + item.y) / 2;
                const d = `M ${item.parentPos.x} ${item.parentPos.y} Q ${mx} ${item.parentPos.y}, ${item.x} ${item.y}`;
                return (
                  <path
                    key={`edge-${item.branch.id}`}
                    d={d}
                    fill="none"
                    stroke={item.color}
                    strokeOpacity={0.65}
                    strokeWidth={item.depth === 1 ? 2.2 : 1.5}
                  />
                );
              })}
              {/* Keep center fallback dot when multiple roots exist */}
              {(treeIndex.childrenByParent.get(null) ?? []).length > 1 && (
                <circle
                  cx={radial.width / 2}
                  cy={radial.height / 2}
                  r={6}
                  fill="var(--vc-accent)"
                />
              )}
            </svg>

            {radial.nodes.map((item) => (
              <div
                key={`radial-${item.branch.id}`}
                style={{
                  left: item.x,
                  top: item.y,
                  transform: "translate(-50%, -50%)",
                  borderColor: item.color,
                }}
                className={`group/mm absolute flex items-center gap-1 px-2.5 py-1 rounded-full border bg-[var(--vc-surface-elevated)] shadow-md ${
                  item.depth === 0 ? "min-w-[130px] max-w-[180px]" : "min-w-[96px] max-w-[155px]"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <input
                  ref={(el) => setInputRef(item.branch.id, el)}
                  type="text"
                  value={item.branch.text}
                  readOnly={readOnly}
                  placeholder="Idea…"
                  aria-label={`Mind map branch: ${item.branch.text || "empty"}`}
                  onChange={(e) => updateBranchText(item.branch.id, e.target.value)}
                  onKeyDown={(e) => handleBranchKeyDown(e, item.branch)}
                  className={`flex-1 min-w-0 bg-transparent outline-none text-[var(--vc-text)] ${
                    item.depth === 0 ? "text-[11px] font-semibold" : "text-[10px] font-medium"
                  }`}
                />
                {renderBranchActions(item.branch, item.hasChildren)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
