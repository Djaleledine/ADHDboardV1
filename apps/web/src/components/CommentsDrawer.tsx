"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  extractMentions,
  groupCommentThreads,
  type CanvasNode,
  type NodeComment,
} from "@velocanvas/sync";
import { CheckCircle2, CornerDownRight, MessageSquare, Send, X } from "lucide-react";

export interface CommentsDrawerProps {
  open: boolean;
  onClose: () => void;
  nodes: CanvasNode[];
  selectedNodeId: string | null;
  authorName: string;
  readOnly?: boolean;
  /** Allows commenters to post/reply even when board editing is read-only. */
  canComment?: boolean;
  mentionCandidates?: string[];
  onSearchMembers?: (query: string) => Promise<string[]>;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onJumpToNode: (id: string) => void;
}

export function CommentsDrawer({
  open,
  onClose,
  nodes,
  selectedNodeId,
  authorName,
  readOnly = false,
  canComment,
  mentionCandidates = [],
  onSearchMembers,
  onPatchNode,
  onJumpToNode,
}: CommentsDrawerProps) {
  const [draft, setDraft] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ nodeId: string; commentId: string; author: string } | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [remoteMentions, setRemoteMentions] = useState<string[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allowPosting = canComment ?? !readOnly;

  useEffect(() => {
    if (!open) {
      setReplyingTo(null);
      setMentionQuery(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (mentionQuery !== null) {
          setMentionQuery(null);
        } else if (replyingTo) {
          setReplyingTo(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, mentionQuery, replyingTo, onClose]);

  useEffect(() => {
    if (mentionQuery === null || !onSearchMembers) {
      setRemoteMentions([]);
      return;
    }
    let cancelled = false;
    void onSearchMembers(mentionQuery)
      .then((results) => {
        if (!cancelled) {
          setRemoteMentions(results);
          setMentionIndex(0);
        }
      })
      .catch(() => {
        if (!cancelled) setRemoteMentions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mentionQuery, onSearchMembers]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [nodes, selectedNodeId]
  );

  const localAuthors = useMemo(() => {
    const names = new Set<string>(mentionCandidates);
    for (const n of nodes) {
      for (const c of n.comments ?? []) {
        if (c.author) names.add(c.author);
      }
    }
    if (authorName) names.add(authorName);
    return Array.from(names);
  }, [mentionCandidates, nodes, authorName]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const combined = Array.from(new Set([...remoteMentions, ...localAuthors]));
    return combined
      .filter((name) => !q || name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, remoteMentions, localAuthors]);

  const threadEntries = useMemo(() => {
    const out: { node: CanvasNode; root: NodeComment; replies: NodeComment[] }[] = [];
    for (const node of nodes) {
      if (selectedNode && node.id !== selectedNode.id) continue;
      const grouped = groupCommentThreads(node.comments ?? []);
      for (const thread of grouped) {
        if (!showResolved && thread.root.resolved) continue;
        out.push({ node, root: thread.root, replies: thread.replies });
      }
    }
    return out.sort((a, b) => b.root.createdAt - a.root.createdAt);
  }, [nodes, selectedNode, showResolved]);

  if (!open) return null;

  const targetNode = replyingTo
    ? nodes.find((n) => n.id === replyingTo.nodeId) ?? selectedNode ?? nodes[0] ?? null
    : selectedNode ?? nodes[0] ?? null;

  const updateDraftAndMentions = (value: string) => {
    setDraft(value);
    const match = value.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    if (match) {
      setMentionQuery(match[1] ?? "");
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const applyMention = (handle: string) => {
    const normalized = handle.replace(/\s+/g, "-");
    setDraft((prev) => prev.replace(/@([a-zA-Z0-9._-]*)$/, `@${normalized} `));
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const handleAddComment = () => {
    if (!allowPosting) return;
    const text = draft.trim();
    if (!text || !targetNode) return;
    const nextComment: NodeComment = {
      id: `cmt-${crypto.randomUUID().slice(0, 8)}`,
      author: authorName,
      text,
      createdAt: Date.now(),
      resolved: false,
      mentions: extractMentions(text),
      ...(replyingTo ? { parentId: replyingTo.commentId } : {}),
    };
    onPatchNode(targetNode.id, {
      comments: [...(targetNode.comments ?? []), nextComment],
    });
    setDraft("");
    setReplyingTo(null);
    setMentionQuery(null);
  };

  const toggleResolve = (node: CanvasNode, commentId: string) => {
    if (!allowPosting) return;
    onPatchNode(node.id, {
      comments: (node.comments ?? []).map((c) =>
        c.id === commentId ? { ...c, resolved: !c.resolved, updatedAt: Date.now() } : c
      ),
    });
  };

  const renderCommentText = (text: string) =>
    text.split(/(@[a-zA-Z0-9][a-zA-Z0-9._-]*)/g).map((part, i) =>
      part.startsWith("@") ? (
        <span key={i} className="text-violet-300 font-semibold">
          {part}
        </span>
      ) : (
        part
      )
    );

  return (
    <aside
      aria-label="Comments drawer"
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed top-[calc(var(--vc-topbar-h,64px)+0.75rem)] right-4 bottom-20 z-[var(--vc-z-drawer)] w-80 rounded-2xl border os-popover backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden os-text-primary"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vc-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-[var(--vc-accent)] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-bold os-text-primary truncate">
              {selectedNode ? `Comments: ${selectedNode.title}` : "All Board Comments"}
            </h2>
            <div className="text-[10px] os-text-muted">Threaded · @mentions · Live synced</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments drawer"
          className="p-1 rounded-lg os-text-muted hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2 border-b border-[var(--vc-border)] flex items-center justify-between text-[11px]">
        <span className="os-text-muted" aria-live="polite">
          {threadEntries.length} thread{threadEntries.length === 1 ? "" : "s"}
        </span>
        <label className="inline-flex items-center gap-1.5 os-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
            className="rounded accent-sky-500"
          />
          Show resolved
        </label>
      </div>

      <div
        data-wheel-trap="true"
        className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5"
      >
        {threadEntries.length === 0 ? (
          <div className="py-10 text-center text-xs os-text-muted">
            No open comments{selectedNode ? " on this card" : ""}.
            {allowPosting ? " Select a card and post below!" : ""}
          </div>
        ) : (
          threadEntries.map(({ node, root, replies }) => (
            <div
              key={root.id}
              className={`p-3 rounded-xl border text-xs space-y-2 ${
                root.resolved
                  ? "bg-[var(--vc-surface-elevated)] border-[var(--vc-border)] opacity-65"
                  : "bg-[var(--vc-surface)] border-[var(--vc-border)]"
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
                <div className="flex items-center gap-1 shrink-0">
                  {allowPosting && (
                    <button
                      type="button"
                      aria-label={`Reply to ${root.author}'s comment`}
                      onClick={() => {
                        setReplyingTo({ nodeId: node.id, commentId: root.id, author: root.author });
                        inputRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-sky-300"
                    >
                      <CornerDownRight className="w-2.5 h-2.5" />
                      Reply
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!allowPosting}
                    onClick={() => toggleResolve(node, root.id)}
                    aria-label={root.resolved ? "Reopen thread" : "Resolve thread"}
                    className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded disabled:opacity-50 ${
                      root.resolved
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-800 text-slate-400 hover:text-emerald-300"
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {root.resolved ? "Resolved" : "Resolve"}
                  </button>
                </div>
              </div>

              <p className="os-text-primary leading-relaxed whitespace-pre-wrap">
                {renderCommentText(root.text)}
              </p>

              <div className="text-[10px] os-text-muted flex items-center justify-between">
                <span>{root.author}</span>
                <span>
                  {new Date(root.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>

              {replies.length > 0 && (
                <div className="pl-2.5 ml-1 border-l-2 border-[var(--vc-border)] space-y-2 pt-1">
                  {replies.map((reply) => (
                    <div key={reply.id} className="space-y-0.5">
                      <p className="text-[11px] os-text-primary leading-snug whitespace-pre-wrap">
                        {renderCommentText(reply.text)}
                      </p>
                      <div className="text-[10px] os-text-muted flex items-center justify-between">
                        <span>{reply.author}</span>
                        <span>
                          {new Date(reply.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="relative p-3 border-t border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] space-y-1.5">
        {mentionQuery !== null && filteredMentions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Mention suggestions"
            className="absolute left-3 right-3 bottom-full mb-1 rounded-xl os-popover border shadow-2xl overflow-hidden z-[var(--vc-z-popover)]"
          >
            {filteredMentions.map((name, idx) => (
              <li key={name} role="option" aria-selected={idx === mentionIndex}>
                <button
                  type="button"
                  onClick={() => applyMention(name)}
                  className={`w-full text-left px-3 py-1.5 text-xs ${
                    idx === mentionIndex
                      ? "bg-sky-500/20 text-[var(--vc-accent)]"
                      : "os-text-primary hover:bg-[var(--vc-surface-hover)]"
                  }`}
                >
                  @{name}
                </button>
              </li>
            ))}
          </ul>
        )}

        {!allowPosting ? (
          <div className="text-[11px] text-amber-400 text-center py-1">
            Read-only viewer access — commenting is disabled.
          </div>
        ) : targetNode ? (
          <>
            {replyingTo && (
              <div className="flex items-center justify-between text-[10px] text-[var(--vc-accent)] bg-sky-500/10 border border-sky-500/25 rounded-lg px-2 py-1">
                <span>Replying to {replyingTo.author}</span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Cancel reply"
                  className="hover:text-[var(--vc-text)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                aria-label={replyingTo ? `Reply to ${replyingTo.author}` : "Add a comment"}
                value={draft}
                onChange={(e) => updateDraftAndMentions(e.target.value)}
                onKeyDown={(e) => {
                  if (mentionQuery !== null && filteredMentions.length > 0) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setMentionIndex((i) => (i + 1) % filteredMentions.length);
                      return;
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setMentionIndex((i) => (i - 1 + filteredMentions.length) % filteredMentions.length);
                      return;
                    }
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const chosen = filteredMentions[mentionIndex];
                      if (chosen) applyMention(chosen);
                      return;
                    }
                  }
                  if (e.key === "Enter") handleAddComment();
                }}
                placeholder={
                  replyingTo
                    ? `Reply to @${replyingTo.author}...`
                    : `Comment on "${targetNode.title.slice(0, 18)}" (@name)...`
                }
                className="flex-1 min-w-0 bg-[var(--vc-surface)] border border-[var(--vc-border)] focus:border-[var(--vc-accent)] rounded-xl px-3 py-2 text-xs os-text-primary outline-none"
              />
              <button
                type="button"
                aria-label="Post comment"
                onClick={handleAddComment}
                className="p-2 rounded-xl bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)]"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="text-[11px] os-text-muted text-center">Add a card to start commenting</div>
        )}
      </div>
    </aside>
  );
}
