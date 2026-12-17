"use client";

import React, { useMemo, useState } from "react";
import type { CanvasNode, NodeComment } from "@velocanvas/sync";
import { CheckCircle2, MessageSquare, Send, X } from "lucide-react";

interface CommentsDrawerProps {
  open: boolean;
  onClose: () => void;
  nodes: CanvasNode[];
  selectedNodeId: string | null;
  authorName: string;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onJumpToNode: (id: string) => void;
}

export function CommentsDrawer({
  open,
  onClose,
  nodes,
  selectedNodeId,
  authorName,
  onPatchNode,
  onJumpToNode,
}: CommentsDrawerProps) {
  const [draft, setDraft] = useState("");
  const [showResolved, setShowResolved] = useState(false);

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [nodes, selectedNodeId]
  );

  const allThreads = useMemo(() => {
    const list: { node: CanvasNode; comment: NodeComment }[] = [];
    for (const n of nodes) {
      if (selectedNode && n.id !== selectedNode.id) continue;
      for (const c of n.comments ?? []) {
        if (!showResolved && c.resolved) continue;
        list.push({ node: n, comment: c });
      }
    }
    return list.sort((a, b) => b.comment.createdAt - a.comment.createdAt);
  }, [nodes, selectedNode, showResolved]);

  if (!open) return null;

  const targetNode = selectedNode ?? nodes[0] ?? null;

  const handleAddComment = () => {
    const text = draft.trim();
    if (!text || !targetNode) return;
    const nextComment: NodeComment = {
      id: `cmt-${crypto.randomUUID().slice(0, 8)}`,
      author: authorName,
      text,
      createdAt: Date.now(),
      resolved: false,
    };
    onPatchNode(targetNode.id, {
      comments: [...(targetNode.comments ?? []), nextComment],
    });
    setDraft("");
  };

  const toggleResolve = (node: CanvasNode, commentId: string) => {
    onPatchNode(node.id, {
      comments: (node.comments ?? []).map((c) =>
        c.id === commentId ? { ...c, resolved: !c.resolved } : c
      ),
    });
  };

  return (
    <aside className="fixed top-16 right-4 bottom-20 z-40 w-80 rounded-2xl border border-slate-700/80 bg-slate-900/95 backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {selectedNode ? `Comments: ${selectedNode.title}` : "All Board Comments"}
            </div>
            <div className="text-[10px] text-slate-400">Supports @mentions · Synced via CRDT</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2 border-b border-slate-800/80 flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{allThreads.length} thread{allThreads.length === 1 ? "" : "s"}</span>
        <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
            className="rounded accent-sky-500"
          />
          Show resolved
        </label>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {allThreads.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No open comments{selectedNode ? " on this card" : ""}. Select a card and post below!
          </div>
        ) : (
          allThreads.map(({ node, comment }) => (
            <div
              key={comment.id}
              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                comment.resolved
                  ? "bg-slate-950/40 border-slate-800/60 opacity-60"
                  : "bg-slate-950/90 border-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onJumpToNode(node.id)}
                  className="text-[10px] font-semibold text-sky-400 hover:underline truncate"
                >
                  {node.title}
                </button>
                <button
                  type="button"
                  onClick={() => toggleResolve(node, comment.id)}
                  title={comment.resolved ? "Reopen" : "Resolve"}
                  className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded ${
                    comment.resolved
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-400 hover:text-emerald-300"
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {comment.resolved ? "Resolved" : "Resolve"}
                </button>
              </div>
              <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">
                {comment.text.split(/(@\w+)/g).map((part, i) =>
                  part.startsWith("@") ? (
                    <span key={i} className="text-violet-300 font-semibold">
                      {part}
                    </span>
                  ) : (
                    part
                  )
                )}
              </p>
              <div className="text-[10px] text-slate-500 flex items-center justify-between">
                <span>{comment.author}</span>
                <span>{new Date(comment.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="p-3 border-t border-slate-800 bg-slate-950/70">
        {targetNode ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddComment();
              }}
              placeholder={`Comment on "${targetNode.title.slice(0, 18)}" (@name)...`}
              className="flex-1 min-w-0 bg-slate-900 border border-slate-800 focus:border-sky-500 rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
            <button
              type="button"
              onClick={handleAddComment}
              className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 text-center">Add a card to start commenting</div>
        )}
      </div>
    </aside>
  );
}
