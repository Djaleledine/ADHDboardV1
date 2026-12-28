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
import { MiniAppNode, type ExpressionEvaluator } from "./MiniAppNode";

export interface NodeOverlayLayerProps {
  camera: CameraState;
  nodesById: Map<string, CanvasNode>;
  visibleNodeIds: string[];
  selectedNodeIds: Set<string>;
  blobStore: ContentAddressedBlobStore;
  taskFocusMode: boolean;
  focusTargetNodeId?: string | null;
  readOnly?: boolean;
  maxMountedDomNodes?: number;
  allowCodeExecution?: boolean;
  evaluateExpression?: ExpressionEvaluator;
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
  if (node.type === "markdown") {
    return /- \[[ xX]\] /.test(node.markdown);
  }
  return false;
}

function NodeOverlayLayerInner({
  camera,
  nodesById,
  visibleNodeIds,
  selectedNodeIds,
  blobStore,
  taskFocusMode,
  focusTargetNodeId = null,
  readOnly = false,
  maxMountedDomNodes = MAX_MOUNTED_DOM_NODES,
  allowCodeExecution = false,
  evaluateExpression,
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
  if (camera.zoom < DOM_LOD_THRESHOLD || visibleNodeIds.length > maxMountedDomNodes) {
    return null;
  }

  const singleCardFocus = Boolean(focusTargetNodeId);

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
        const focusDimmed = singleCardFocus && node.id !== focusTargetNodeId;
        const taskDimmed = !singleCardFocus && taskFocusMode && !isTaskBearingNode(node);

        if (node.type === "frame") {
          return (
            <div
              key={node.id}
              style={{
                opacity: focusDimmed ? 0.12 : 1,
                pointerEvents: focusDimmed ? "none" : "auto",
                transition: "opacity 180ms ease",
              }}
            >
              <FrameNode
                node={node}
                selected={selected}
                readOnly={readOnly}
                onSelect={onSelect}
                onMoveStart={onMoveStart}
                onResizeStart={onResizeStart}
                onPatch={onPatch}
              />
            </div>
          );
        }

        let body: React.ReactNode = null;
        switch (node.type) {
          case "sticky":
            body = <StickyNode node={node} onPatch={onPatch} readOnly={readOnly} />;
            break;
          case "markdown":
            body = <MarkdownNode node={node} onPatch={onPatch} readOnly={readOnly} />;
            break;
          case "checklist":
            body = (
              <ChecklistNode
                node={node}
                onPatch={onPatch}
                onInspectTask={onInspectChecklistTask}
                readOnly={readOnly}
              />
            );
            break;
          case "pdf":
            body = (
              <PdfNode
                node={node}
                blobStore={blobStore}
                onPatch={onPatch}
                readOnly={readOnly}
              />
            );
            break;
          case "video":
            body = (
              <VideoNode
                node={node}
                blobStore={blobStore}
                onPatch={onPatch}
                readOnly={readOnly}
              />
            );
            break;
          case "code":
            body = (
              <CodeCellNode
                node={node}
                onPatch={onPatch}
                allowCodeExecution={allowCodeExecution}
                readOnly={readOnly}
              />
            );
            break;
          case "kanban":
            body = (
              <KanbanNode
                node={node}
                onPatch={onPatch}
                onInspectCard={onInspectKanbanCard}
                readOnly={readOnly}
              />
            );
            break;
          case "miniapp":
            body = (
              <MiniAppNode
                node={node}
                onPatch={onPatch}
                evaluateExpression={evaluateExpression}
                readOnly={readOnly}
              />
            );
            break;
        }

        const isArrowSrc = arrowSourceNodeId === node.id;

        return (
          <div
            key={node.id}
            style={{
              pointerEvents: focusDimmed ? "none" : "auto",
              opacity: focusDimmed ? 0.12 : taskDimmed ? 0.24 : 1,
              transition: "opacity 180ms ease",
            }}
            onPointerDownCapture={
              arrowToolActive && !readOnly && !focusDimmed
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
              readOnly={readOnly}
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

export const NodeOverlayLayer = React.memo(NodeOverlayLayerInner);
