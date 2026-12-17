"use client";

import React from "react";
import type { AnchorSide, CanvasNode, ContentAddressedBlobStore } from "@velocanvas/sync";
import { DOM_LOD_THRESHOLD, MAX_MOUNTED_DOM_NODES, type CameraState } from "../canvas/camera";
import { NodeFrame } from "./NodeFrame";
import { StickyNode } from "./StickyNode";
import { MarkdownNode } from "./MarkdownNode";
import { ChecklistNode } from "./ChecklistNode";
import { PdfNode } from "./PdfNode";
import { VideoNode } from "./VideoNode";
import { CodeCellNode } from "./CodeCellNode";
import { KanbanNode } from "./KanbanNode";
import { FrameNode } from "./FrameNode";
import { MiniAppNode } from "./MiniAppNode";

interface NodeOverlayLayerProps {
  camera: CameraState;
  nodesById: Map<string, CanvasNode>;
  visibleNodeIds: string[];
  selectedNodeIds: Set<string>;
  blobStore: ContentAddressedBlobStore;
  taskFocusMode: boolean;
  arrowSourceNodeId: string | null;
  arrowToolActive: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onArrowNodeClick: (id: string) => void;
  onMoveStart: (id: string, e: React.PointerEvent) => void;
  onResizeStart: (id: string, e: React.PointerEvent) => void;
  onConnectStart: (id: string, side: AnchorSide, e: React.PointerEvent) => void;
  onConnectEnd: (id: string, side: AnchorSide) => void;
  onPatch: (id: string, patch: Partial<CanvasNode>) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onNodeContextMenu: (node: CanvasNode, e: React.MouseEvent) => void;
  onInspectChecklistTask: (nodeId: string, itemId: string) => void;
  onInspectKanbanCard: (nodeId: string, colId: string, cardId: string) => void;
}

function isTaskBearingNode(node: CanvasNode): boolean {
  if (node.type === "checklist" || node.type === "kanban") return true;
  if (node.type === "miniapp" && node.appKind === "workflow") return true;
  if (node.type === "markdown") {
    return /- \[[ xX]\] /.test(node.markdown);
  }
  return false;
}

export function NodeOverlayLayer({
  camera,
  nodesById,
  visibleNodeIds,
  selectedNodeIds,
  blobStore,
  taskFocusMode,
  arrowSourceNodeId,
  arrowToolActive,
  onSelect,
  onArrowNodeClick,
  onMoveStart,
  onResizeStart,
  onConnectStart,
  onConnectEnd,
  onPatch,
  onDuplicate,
  onDelete,
  onNodeContextMenu,
  onInspectChecklistTask,
  onInspectKanbanCard,
}: NodeOverlayLayerProps) {
  if (camera.zoom < DOM_LOD_THRESHOLD || visibleNodeIds.length > MAX_MOUNTED_DOM_NODES) {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        transformOrigin: "0 0",
        transform: `scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)`,
        willChange: "transform",
      }}
    >
      {visibleNodeIds.map((id) => {
        const node = nodesById.get(id);
        if (!node) return null;
        const selected = selectedNodeIds.has(node.id);

        if (node.type === "frame") {
          return (
            <FrameNode
              key={node.id}
              node={node}
              selected={selected}
              onSelect={onSelect}
              onMoveStart={onMoveStart}
              onResizeStart={onResizeStart}
              onPatch={onPatch}
            />
          );
        }

        let body: React.ReactNode = null;
        switch (node.type) {
          case "sticky":
            body = <StickyNode node={node} onPatch={onPatch} />;
            break;
          case "markdown":
            body = <MarkdownNode node={node} onPatch={onPatch} />;
            break;
          case "checklist":
            body = (
              <ChecklistNode
                node={node}
                onPatch={onPatch}
                onInspectTask={onInspectChecklistTask}
              />
            );
            break;
          case "pdf":
            body = <PdfNode node={node} blobStore={blobStore} onPatch={onPatch} />;
            break;
          case "video":
            body = <VideoNode node={node} blobStore={blobStore} onPatch={onPatch} />;
            break;
          case "code":
            body = <CodeCellNode node={node} onPatch={onPatch} />;
            break;
          case "kanban":
            body = (
              <KanbanNode
                node={node}
                onPatch={onPatch}
                onInspectCard={onInspectKanbanCard}
              />
            );
            break;
          case "miniapp":
            body = <MiniAppNode node={node} onPatch={onPatch} />;
            break;
        }

        const dimmed = taskFocusMode && !isTaskBearingNode(node);
        const isArrowSrc = arrowSourceNodeId === node.id;

        return (
          <div
            key={node.id}
            style={{
              pointerEvents: "auto",
              opacity: dimmed ? 0.24 : 1,
              transition: "opacity 180ms ease",
            }}
            onPointerDownCapture={
              arrowToolActive
                ? (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onArrowNodeClick(node.id);
                  }
                : undefined
            }
          >
            <NodeFrame
              node={node}
              selected={selected || isArrowSrc}
              zoom={camera.zoom}
              onSelect={onSelect}
              onMoveStart={onMoveStart}
              onResizeStart={onResizeStart}
              onConnectStart={onConnectStart}
              onConnectEnd={onConnectEnd}
              onPatch={onPatch}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
              onContextMenu={onNodeContextMenu}
            >
              {body}
            </NodeFrame>
          </div>
        );
      })}
    </div>
  );
}
