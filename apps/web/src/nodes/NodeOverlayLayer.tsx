"use client";

import React from "react";
import type { AnchorSide, CanvasNode, ContentAddressedBlobStore, ImageNodeData } from "@velocanvas/sync";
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
import { ImageNode } from "./ImageNode";
import { MiniAppNode, type ExpressionEvaluator } from "./MiniAppNode";
import { GanttNode } from "./GanttNode";
import { TableNode } from "./TableNode";
import { ChartNode } from "./ChartNode";
import { MindMapNode } from "./MindMapNode";
import { DecisionNode } from "./DecisionNode";

export interface NodeOverlayLayerProps {
  camera: CameraState;
  nodesById: Map<string, CanvasNode>;
  visibleNodeIds: string[];
  selectedNodeIds: Set<string>;
  blobStore: ContentAddressedBlobStore;
  taskFocusMode: boolean;
  focusTargetNodeId?: string | null;
  readOnly?: boolean;
  boardId?: string;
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
  onPatch: (id: string, patch: Partial<CanvasNode>, origin?: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onNodeContextMenu: (node: CanvasNode, e: React.MouseEvent) => void;
  onInspectChecklistTask: (nodeId: string, itemId: string) => void;
  onInspectKanbanCard: (nodeId: string, colId: string, cardId: string) => void;
}

function isTaskBearingNode(node: CanvasNode): boolean {
  if (
    node.type === "checklist" ||
    node.type === "kanban" ||
    node.type === "gantt" ||
    node.type === "decision"
  ) {
    return true;
  }
  if (node.type === "markdown") {
    return /- \[[ xX]\] /.test(node.markdown);
  }
  return false;
}

function ImageNodeOverlay({
  node,
  blobStore,
  readOnly,
  onPatch,
}: {
  node: ImageNodeData;
  blobStore: ContentAddressedBlobStore;
  readOnly: boolean;
  onPatch: (id: string, patch: Partial<CanvasNode>) => void;
}) {
  return (
    <ImageNode
      blobStore={blobStore}
      node={{
        id: node.id,
        title: node.title,
        blobHash: node.blobHash,
        src: node.src,
        srcUrl: node.src,
        fileName: node.fileName,
        caption: node.caption,
        markers: (node.markers ?? []).map((m) => ({
          id: m.id,
          xPct: m.xPct,
          yPct: m.yPct,
          author: m.author ?? "Member",
          text: m.text,
        })),
      }}
      readOnly={readOnly}
      onPatch={(id, patch) => {
        const mapped: Partial<ImageNodeData> = {};
        if (patch.caption !== undefined) mapped.caption = patch.caption;
        if (patch.srcUrl !== undefined) mapped.src = patch.srcUrl;
        if (patch.src !== undefined) mapped.src = patch.src;
        if (patch.blobHash !== undefined) mapped.blobHash = patch.blobHash;
        if (patch.fileName !== undefined) mapped.fileName = patch.fileName;
        if (patch.markers !== undefined) mapped.markers = patch.markers;
        if (patch.title !== undefined) mapped.title = patch.title;
        onPatch(id, mapped);
      }}
      onAddMarker={
        readOnly
          ? undefined
          : (nodeId, marker) => {
              const nextMarkers = [
                ...(node.markers ?? []),
                {
                  id: `mk-${crypto.randomUUID().slice(0, 8)}`,
                  ...marker,
                },
              ];
              onPatch(nodeId, { markers: nextMarkers });
            }
      }
    />
  );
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
  boardId,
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
                opacity: focusDimmed ? 0.1 : 1,
                pointerEvents: focusDimmed ? "none" : "auto",
                transition: "opacity 350ms ease",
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
          case "image":
            body = (
              <ImageNodeOverlay
                node={node}
                blobStore={blobStore}
                readOnly={readOnly}
                onPatch={onPatch}
              />
            );
            break;
          case "gantt":
            body = (
              <GanttNode
                node={node}
                onPatch={(patch) => onPatch(node.id, patch)}
                readOnly={readOnly}
              />
            );
            break;
          case "table":
            body = (
              <TableNode
                node={node}
                onPatch={(patch) => onPatch(node.id, patch)}
                readOnly={readOnly}
              />
            );
            break;
          case "chart":
            body = (
              <ChartNode
                node={node}
                onPatch={(patch) => onPatch(node.id, patch)}
                readOnly={readOnly}
              />
            );
            break;
          case "mindmap":
            body = (
              <MindMapNode
                node={node}
                onPatch={(patch) => onPatch(node.id, patch)}
                readOnly={readOnly}
              />
            );
            break;
          case "decision":
            body = (
              <DecisionNode
                node={node}
                onPatch={(patch) => onPatch(node.id, patch)}
                readOnly={readOnly}
                boardId={boardId}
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
              opacity: focusDimmed ? 0.1 : taskDimmed ? 0.24 : 1,
              transition: "opacity 350ms ease",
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
