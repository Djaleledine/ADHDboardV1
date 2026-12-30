import type {
  BoardVariable,
  CanvasNode,
  EdgeTransferBinding,
  NodeType,
  TransferErrorCode,
  TransferErrorDiagnostic,
  TransferPayloadKind,
} from "@velocanvas/sync";

export interface DataSelection {
  nodeId: string;
  nodeType: NodeType;
  kind: TransferPayloadKind;
  label: string;
  rawValue: unknown;
  numericValue?: number;
  itemId?: string;
  columnId?: string;
  rowId?: string;
  field?: string;
  suggestedVarName?: string;
}

export interface TransferCompatibility {
  compatible: boolean;
  quality: "lossless" | "mapped" | "variable" | "error";
  summary: string;
  diagnostic?: TransferErrorDiagnostic;
}

export type TransferActionMode = "one-way" | "two-way" | "copy" | "move";

export interface TransferRequest {
  selection: DataSelection;
  targetEdgeIds: string[];
  mode: TransferActionMode;
  variableName?: string;
}

export interface TransferExecutionResult {
  appliedCount: number;
  createdBindings: number;
  errors: Array<{
    edgeId: string;
    targetNodeId: string;
    diagnostic: TransferErrorDiagnostic;
  }>;
}

export interface FormulaEvalOutcome {
  ok: boolean;
  value: number;
  formatted: string;
  errorCode?: TransferErrorCode;
  errorMessage?: string;
  tip?: string;
  missingVars: string[];
  diagnostic?: TransferErrorDiagnostic;
}

export interface TransferApplyInput {
  mode: TransferActionMode;
  selection?: DataSelection;
  binding?: EdgeTransferBinding;
  bindingId?: string;
  edgeId?: string;
  variableName?: string;
  isSync?: boolean;
  direction?: "source-to-target" | "target-to-source";
}

export interface NodeTransferApplyResult {
  sourcePatch?: Partial<CanvasNode>;
  targetPatch?: Partial<CanvasNode>;
  variableUpdate?: BoardVariable;
  peerItemId?: string;
  sourceItemId?: string;
  unlinked?: boolean;
  error?: TransferErrorDiagnostic;
}

export interface BindingSyncResult {
  applied: boolean;
  unlinked: boolean;
  error?: TransferErrorDiagnostic;
  writtenNodeIds: string[];
  variableUpdated?: string;
}

export interface EdgeBindingErrorEntry {
  edgeId: string;
  bindingId: string;
  targetNodeId: string;
  diagnostic: TransferErrorDiagnostic;
}
