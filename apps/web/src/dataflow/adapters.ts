import type {
  BoardVariable,
  CanvasEdge,
  CanvasNode,
  ChecklistItem,
  ChecklistNodeData,
  ChartNodeData,
  ChartSeriesPoint,
  CodeCellNodeData,
  DecisionNodeData,
  DecisionOption,
  EdgeTransferBinding,
  GanttNodeData,
  GanttTaskItem,
  KanbanCard,
  KanbanColumn,
  KanbanNodeData,
  LinkedItemRef,
  MarkdownNodeData,
  MindMapBranch,
  MindMapNodeData,
  MiniAppNodeData,
  NodeType,
  SliderParam,
  StickyNodeData,
  TableColumn,
  TableNodeData,
  TableRow,
  TransferErrorCode,
  TransferErrorDiagnostic,
  VeloCanvasDoc,
} from "@velocanvas/sync";
import {
  extractFirstNumber,
  formatNumberCompact,
  makeDiagnostic,
  sanitizeVariableName,
} from "./errors";
import type {
  BindingSyncResult,
  DataSelection,
  FormulaEvalOutcome,
  NodeTransferApplyResult,
  TransferActionMode,
  TransferApplyInput,
  TransferCompatibility,
} from "./types";

/* ==================== 1. PURE-TS WORD-BOUNDARY FORMULA EVALUATOR ==================== */

type TokenKind = "number" | "ident" | "op" | "lparen" | "rparen" | "comma" | "eof";

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

function tokenizeFormula(expr: string): { tokens: Token[]; error?: TransferErrorDiagnostic } {
  const tokens: Token[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen", value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen", value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma", value: ch, pos: i });
      i += 1;
      continue;
    }

    // Two-character comparison operators
    const two = expr.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "==" || two === "!=") {
      tokens.push({ kind: "op", value: two, pos: i });
      i += 2;
      continue;
    }

    // Single-character operators
    if ("+-*/%^><".includes(ch)) {
      tokens.push({ kind: "op", value: ch, pos: i });
      i += 1;
      continue;
    }

    if (ch === "=") {
      return {
        tokens: [],
        error: makeDiagnostic("FORMULA_SYNTAX", {
          detail: `unexpected "=" at column ${i + 1}`,
          suggestedAction: 'Use "==" for equality comparisons (for example, IF(a == 10, 1, 0)).',
        }),
      };
    }

    // Number literal (integer, decimal, optional exponent)
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(expr[i + 1] ?? ""))) {
      const start = i;
      while (i < len && /[0-9]/.test(expr[i]!)) i += 1;
      if (i < len && expr[i] === ".") {
        i += 1;
        while (i < len && /[0-9]/.test(expr[i]!)) i += 1;
      }
      if (i < len && (expr[i] === "e" || expr[i] === "E")) {
        const expStart = i;
        i += 1;
        if (i < len && (expr[i] === "+" || expr[i] === "-")) i += 1;
        const digitStart = i;
        while (i < len && /[0-9]/.test(expr[i]!)) i += 1;
        if (digitStart === i) {
          return {
            tokens: [],
            error: makeDiagnostic("FORMULA_SYNTAX", {
              detail: `invalid exponent at column ${expStart + 1}`,
            }),
          };
        }
      }
      tokens.push({ kind: "number", value: expr.slice(start, i), pos: start });
      continue;
    }

    // Identifier: [a-zA-Z_][a-zA-Z0-9_]* (strict word boundaries!)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      i += 1;
      while (i < len && /[a-zA-Z0-9_]/.test(expr[i]!)) i += 1;
      tokens.push({ kind: "ident", value: expr.slice(start, i), pos: start });
      continue;
    }

    return {
      tokens: [],
      error: makeDiagnostic("FORMULA_SYNTAX", {
        detail: `unexpected character "${ch}" at column ${i + 1}`,
      }),
    };
  }

  tokens.push({ kind: "eof", value: "", pos: len });
  return { tokens };
}

class FormulaParserError extends Error {
  public readonly diagnostic: TransferErrorDiagnostic;

  constructor(diagnostic: TransferErrorDiagnostic) {
    super(diagnostic.message);
    this.diagnostic = diagnostic;
  }
}

/**
 * Pure-TS word-boundary recursive-descent formula evaluator matching Rust `canvas-core`.
 * Supports `+ - * / % ^`, unary `+/-`, parentheses, comparisons (`> < >= <= == !=`),
 * and built-ins `SUM`, `AVG`, `MIN`, `MAX`, `ABS`, `ROUND`, `CLAMP`, `IF`.
 * Zero `eval` or `new Function`.
 */
export function evaluateFormulaLocal(
  expr: string,
  vars: Record<string, number>
): FormulaEvalOutcome {
  const trimmed = expr.trim().replace(/^=/, "").trim();
  if (!trimmed) {
    const diag = makeDiagnostic("FORMULA_SYNTAX", {
      detail: "expression is empty",
      suggestedAction: "Enter a number, variable name, or formula like price * qty.",
    });
    return {
      ok: false,
      value: 0,
      formatted: "0",
      errorCode: diag.code,
      errorMessage: diag.message,
      tip: diag.tip,
      missingVars: [],
      diagnostic: diag,
    };
  }

  const lexed = tokenizeFormula(trimmed);
  if (lexed.error) {
    return {
      ok: false,
      value: 0,
      formatted: "ERR",
      errorCode: lexed.error.code,
      errorMessage: lexed.error.message,
      tip: lexed.error.tip,
      missingVars: [],
      diagnostic: lexed.error,
    };
  }

  const tokens = lexed.tokens;
  let pos = 0;
  const missingVars: string[] = [];
  const missingSet = new Set<string>();

  const peek = (): Token => tokens[pos] ?? { kind: "eof", value: "", pos: trimmed.length };
  const advance = (): Token => {
    const tok = peek();
    pos += 1;
    return tok;
  };

  const evalFunction = (rawName: string, args: number[]): number => {
    const fn = rawName.toUpperCase();
    switch (fn) {
      case "SUM":
        return args.reduce((acc, v) => acc + v, 0);
      case "AVG":
        if (args.length === 0) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", { detail: "AVG() requires at least 1 argument" })
          );
        }
        return args.reduce((acc, v) => acc + v, 0) / args.length;
      case "MIN":
        if (args.length === 0) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", { detail: "MIN() requires at least 1 argument" })
          );
        }
        return Math.min(...args);
      case "MAX":
        if (args.length === 0) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", { detail: "MAX() requires at least 1 argument" })
          );
        }
        return Math.max(...args);
      case "ABS":
        if (args.length !== 1) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", { detail: "ABS(x) requires exactly 1 argument" })
          );
        }
        return Math.abs(args[0]!);
      case "ROUND": {
        if (args.length < 1 || args.length > 2) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", {
              detail: "ROUND(x, [decimals]) accepts 1 or 2 arguments",
            })
          );
        }
        const decimals = args.length === 2 ? Math.max(0, Math.min(10, Math.trunc(args[1]!))) : 0;
        const factor = Math.pow(10, decimals);
        return Math.round(args[0]! * factor) / factor;
      }
      case "CLAMP":
        if (args.length !== 3) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", {
              detail: "CLAMP(x, min, max) requires exactly 3 arguments",
            })
          );
        }
        return Math.min(args[2]!, Math.max(args[1]!, args[0]!));
      case "IF":
        if (args.length !== 3) {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", {
              detail: "IF(cond, a, b) requires exactly 3 arguments",
            })
          );
        }
        return args[0]! !== 0 ? args[1]! : args[2]!;
      default:
        throw new FormulaParserError(
          makeDiagnostic("FORMULA_SYNTAX", {
            detail: `unknown function "${rawName}"`,
            suggestedAction: "Supported functions: SUM, AVG, MIN, MAX, ABS, ROUND, CLAMP, IF.",
          })
        );
    }
  };

  const parseComparison = (): number => {
    let left = parseAdditive();
    while (peek().kind === "op") {
      const op = peek().value;
      if (!["==", "!=", "<", "<=", ">", ">="].includes(op)) break;
      advance();
      const right = parseAdditive();
      switch (op) {
        case "==":
          left = Math.abs(left - right) < 1e-12 ? 1 : 0;
          break;
        case "!=":
          left = Math.abs(left - right) >= 1e-12 ? 1 : 0;
          break;
        case "<":
          left = left < right ? 1 : 0;
          break;
        case "<=":
          left = left <= right ? 1 : 0;
          break;
        case ">":
          left = left > right ? 1 : 0;
          break;
        case ">=":
          left = left >= right ? 1 : 0;
          break;
      }
    }
    return left;
  };

  const parseAdditive = (): number => {
    let left = parseMultiplicative();
    while (peek().kind === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = advance().value;
      const right = parseMultiplicative();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseMultiplicative = (): number => {
    let left = parseUnary();
    while (
      peek().kind === "op" &&
      (peek().value === "*" || peek().value === "/" || peek().value === "%")
    ) {
      const op = advance().value;
      const right = parseUnary();
      if (op === "*") {
        left *= right;
      } else if (op === "/") {
        if (Math.abs(right) < 1e-15) {
          throw new FormulaParserError(
            makeDiagnostic("DIV_BY_ZERO", { detail: `while evaluating "${trimmed}"` })
          );
        }
        left /= right;
      } else {
        if (Math.abs(right) < 1e-15) {
          throw new FormulaParserError(
            makeDiagnostic("DIV_BY_ZERO", { detail: `modulo by zero in "${trimmed}"` })
          );
        }
        left %= right;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    if (peek().kind === "op" && peek().value === "-") {
      advance();
      return -parseUnary();
    }
    if (peek().kind === "op" && peek().value === "+") {
      advance();
      return parseUnary();
    }
    return parsePower();
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    if (peek().kind === "op" && peek().value === "^") {
      advance();
      const exponent = parseUnary();
      const out = Math.pow(base, exponent);
      if (!Number.isFinite(out)) {
        throw new FormulaParserError(
          makeDiagnostic("FORMULA_SYNTAX", { detail: "result overflowed or is undefined" })
        );
      }
      return out;
    }
    return base;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (tok.kind === "number") {
      advance();
      const val = Number(tok.value);
      if (!Number.isFinite(val)) {
        throw new FormulaParserError(
          makeDiagnostic("FORMULA_SYNTAX", { detail: `invalid number "${tok.value}"` })
        );
      }
      return val;
    }

    if (tok.kind === "ident") {
      advance();
      // Function call
      if (peek().kind === "lparen") {
        const fnName = tok.value.toUpperCase();
        advance(); // consume '('
        const args: number[] = [];
        if (peek().kind !== "rparen") {
          while (true) {
            if (fnName === "IF" && args.length === 1) {
              // Evaluate both branches safely? We still track syntax errors;
              // short-circuit avoids div-by-zero in untaken IF branch!
              const cond = args[0]! !== 0;
              if (cond) {
                const trueVal = parseComparison();
                if (peek().kind !== "comma") {
                  throw new FormulaParserError(
                    makeDiagnostic("FORMULA_SYNTAX", {
                      detail: "IF(cond, a, b) requires 3 arguments",
                    })
                  );
                }
                advance();
                skipExpression();
                if (peek().kind !== "rparen") {
                  throw new FormulaParserError(
                    makeDiagnostic("FORMULA_SYNTAX", { detail: 'missing closing ")" in IF()' })
                  );
                }
                advance();
                return trueVal;
              } else {
                skipExpression();
                if (peek().kind !== "comma") {
                  throw new FormulaParserError(
                    makeDiagnostic("FORMULA_SYNTAX", {
                      detail: "IF(cond, a, b) requires 3 arguments",
                    })
                  );
                }
                advance();
                const falseVal = parseComparison();
                if (peek().kind !== "rparen") {
                  throw new FormulaParserError(
                    makeDiagnostic("FORMULA_SYNTAX", { detail: 'missing closing ")" in IF()' })
                  );
                }
                advance();
                return falseVal;
              }
            }
            args.push(parseComparison());
            if (peek().kind === "comma") {
              advance();
            } else {
              break;
            }
          }
        }
        if (peek().kind !== "rparen") {
          throw new FormulaParserError(
            makeDiagnostic("FORMULA_SYNTAX", { detail: `missing closing ")" for ${tok.value}()` })
          );
        }
        advance(); // consume ')'
        return evalFunction(tok.value, args);
      }

      // Variable lookup with exact word match
      if (Object.prototype.hasOwnProperty.call(vars, tok.value)) {
        const val = vars[tok.value]!;
        return Number.isFinite(val) ? val : 0;
      }

      if (!missingSet.has(tok.value)) {
        missingSet.add(tok.value);
        missingVars.push(tok.value);
      }
      return 0;
    }

    if (tok.kind === "lparen") {
      advance();
      const inner = parseComparison();
      if (peek().kind !== "rparen") {
        throw new FormulaParserError(
          makeDiagnostic("FORMULA_SYNTAX", { detail: 'missing closing ")"' })
        );
      }
      advance();
      return inner;
    }

    throw new FormulaParserError(
      makeDiagnostic("FORMULA_SYNTAX", {
        detail:
          tok.kind === "eof"
            ? "unexpected end of expression"
            : `unexpected token "${tok.value}" at column ${tok.pos + 1}`,
      })
    );
  };

  const skipExpression = (): void => {
    let depth = 0;
    while (peek().kind !== "eof") {
      const tok = peek();
      if (tok.kind === "lparen") {
        depth += 1;
        advance();
      } else if (tok.kind === "rparen") {
        if (depth === 0) return;
        depth -= 1;
        advance();
      } else if (tok.kind === "comma" && depth === 0) {
        return;
      } else {
        advance();
      }
    }
  };

  try {
    const value = parseComparison();
    if (peek().kind !== "eof") {
      const extra = peek();
      throw new FormulaParserError(
        makeDiagnostic("FORMULA_SYNTAX", {
          detail: `unexpected token "${extra.value}" at column ${extra.pos + 1}`,
        })
      );
    }

    if (missingVars.length > 0) {
      const diag = makeDiagnostic("UNKNOWN_VARIABLE", {
        variableName: missingVars[0],
        detail:
          missingVars.length > 1
            ? `missing: ${missingVars.join(", ")}`
            : `referenced in "${trimmed}"`,
      });
      return {
        ok: false,
        value: 0,
        formatted: formatNumberCompact(value),
        errorCode: diag.code,
        errorMessage: diag.message,
        tip: diag.tip,
        missingVars,
        diagnostic: diag,
      };
    }

    if (!Number.isFinite(value)) {
      const diag = makeDiagnostic("FORMULA_SYNTAX", {
        detail: "evaluated result is not a finite number",
      });
      return {
        ok: false,
        value: 0,
        formatted: "ERR",
        errorCode: diag.code,
        errorMessage: diag.message,
        tip: diag.tip,
        missingVars: [],
        diagnostic: diag,
      };
    }

    return {
      ok: true,
      value,
      formatted: formatNumberCompact(value),
      missingVars: [],
    };
  } catch (err) {
    if (err instanceof FormulaParserError) {
      const code: TransferErrorCode = err.diagnostic.code;
      return {
        ok: false,
        value: 0,
        formatted: code === "DIV_BY_ZERO" ? "÷0" : "ERR",
        errorCode: code,
        errorMessage: err.diagnostic.message,
        tip: err.diagnostic.tip,
        missingVars,
        diagnostic: err.diagnostic,
      };
    }
    const diag = makeDiagnostic("FORMULA_SYNTAX", {
      detail: err instanceof Error ? err.message : String(err),
    });
    return {
      ok: false,
      value: 0,
      formatted: "ERR",
      errorCode: diag.code,
      errorMessage: diag.message,
      tip: diag.tip,
      missingVars,
      diagnostic: diag,
    };
  }
}

/**
 * Replaces `{{varName}}` placeholders cleanly with formatted numeric values from board variables.
 * Unknown variable references are left unchanged so users can spot them immediately.
 */
export function interpolateVariables(
  text: string,
  vars: Record<string, BoardVariable>
): string {
  if (!text || !text.includes("{{")) return text;
  return text.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (match, name: string) => {
    const variable = vars[name];
    if (!variable || !Number.isFinite(variable.value)) return match;
    return formatNumberCompact(variable.value);
  });
}

/**
 * Converts a `BoardVariable` map into a flat numeric lookup record for formula evaluation.
 */
export function variablesToNumericMap(
  vars: Record<string, BoardVariable> | undefined
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!vars) return out;
  for (const [key, entry] of Object.entries(vars)) {
    if (entry && typeof entry.value === "number" && Number.isFinite(entry.value)) {
      out[key] = entry.value;
    }
  }
  return out;
}

/* ==================== 2. NODE & VALUE HELPERS ==================== */

let bindingSeq = 0;

export function buildEdgeBindingId(): string {
  bindingSeq += 1;
  return `bnd-${Date.now().toString(36)}-${bindingSeq.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function makeItemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getNodeDisplayLabel(node: CanvasNode): string {
  if (node.title.trim()) return node.title.trim();
  const typeLabel: Record<NodeType, string> = {
    sticky: "Sticky Note",
    markdown: "Markdown Note",
    checklist: "Checklist",
    miniapp: node.type === "miniapp" ? `${node.appKind} Mini-App` : "Mini-App",
    pdf: "PDF",
    video: "Video",
    code: "Code Cell",
    kanban: "Kanban Board",
    frame: "Frame",
    image: "Image",
    gantt: "Gantt Timeline",
    table: "Table",
    chart: "Chart",
    mindmap: "Mind Map",
    decision: "Decision Gate",
  };
  return typeLabel[node.type] ?? node.type;
}

export function getNodePrimaryNumericValue(node: CanvasNode): number | null {
  switch (node.type) {
    case "checklist": {
      const total = node.items.length;
      if (total === 0) return 0;
      const done = node.items.filter((i) => i.done).length;
      return Math.round((done / total) * 100);
    }
    case "kanban": {
      const all = node.columns.flatMap((c) => c.cards);
      if (all.length === 0) return 0;
      const done = all.filter((c) => c.done).length;
      return Math.round((done / all.length) * 100);
    }
    case "gantt": {
      if (node.tasks.length === 0) return 0;
      const avg = node.tasks.reduce((sum, t) => sum + (t.progress || 0), 0) / node.tasks.length;
      return Math.round(avg);
    }
    case "miniapp": {
      const st = node.state ?? {};
      if (node.appKind === "counter") return extractFirstNumber(st.count ?? 0);
      if (node.appKind === "calculator") return extractFirstNumber(st.result ?? 0);
      if (node.appKind === "slider") {
        const params = Array.isArray(st.params) ? (st.params as SliderParam[]) : [];
        const firstParam = params[0];
        if (firstParam && typeof firstParam.value === "number") {
          return firstParam.value;
        }
        return extractFirstNumber(st.value ?? 0);
      }
      if (node.appKind === "converter") return extractFirstNumber(st.value ?? 0);
      if (node.appKind === "timer") return extractFirstNumber(st.durationSec ?? 0);
      return null;
    }
    case "chart": {
      if (node.series.length === 0) return 0;
      if (node.chartKind === "kpi" || node.chartKind === "progress") {
        return node.series[0]?.value ?? 0;
      }
      return node.series.reduce((sum, p) => sum + (Number.isFinite(p.value) ? p.value : 0), 0);
    }
    case "table": {
      const numCol = node.columns.find(
        (c) => c.kind === "number" || c.kind === "currency" || c.kind === "formula"
      );
      if (!numCol) return null;
      return node.rows.reduce((sum, r) => sum + (extractFirstNumber(r.cells[numCol.id]) ?? 0), 0);
    }
    case "sticky":
      return extractFirstNumber(node.text);
    case "markdown":
      return extractFirstNumber(node.markdown);
    case "code":
      return extractFirstNumber(node.lastOutput || node.code);
    case "decision": {
      const chosen = node.options.find((o) => o.id === node.chosenOptionId);
      return typeof chosen?.score === "number" ? chosen.score : null;
    }
    default:
      return null;
  }
}

export function getSelectionDisplayValue(selection: DataSelection): string {
  if (selection.numericValue !== undefined && Number.isFinite(selection.numericValue)) {
    return formatNumberCompact(selection.numericValue);
  }
  const raw = selection.rawValue;
  if (typeof raw === "string") return raw.length > 60 ? `${raw.slice(0, 57)}…` : raw;
  if (typeof raw === "number") return formatNumberCompact(raw);
  if (typeof raw === "boolean") return raw ? "true" : "false";
  if (Array.isArray(raw)) return `${raw.length} item${raw.length === 1 ? "" : "s"}`;
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.title === "string") return obj.title;
    if (typeof obj.text === "string") return obj.text;
    if (typeof obj.label === "string") return obj.label;
    return selection.label;
  }
  return selection.label;
}

function getSelectionNumericValue(selection: DataSelection, sourceNode: CanvasNode): number | null {
  if (typeof selection.numericValue === "number" && Number.isFinite(selection.numericValue)) {
    return selection.numericValue;
  }
  const direct = extractFirstNumber(selection.rawValue);
  if (direct !== null) return direct;
  if (selection.kind === "whole-card") {
    return getNodePrimaryNumericValue(sourceNode);
  }
  return null;
}

function getSelectionText(selection: DataSelection, sourceNode: CanvasNode): string {
  const raw = selection.rawValue;
  if (typeof raw === "string") return raw;
  if (typeof raw === "number") return formatNumberCompact(raw);
  if (typeof raw === "boolean") return raw ? "Done" : "Pending";
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry === "object") {
          const obj = entry as Record<string, unknown>;
          return String(obj.text ?? obj.title ?? obj.label ?? "");
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text;
    if (typeof obj.title === "string") return obj.title;
    if (typeof obj.markdown === "string") return obj.markdown;
    if (typeof obj.label === "string") return obj.label;
  }
  if (sourceNode.type === "sticky") return sourceNode.text;
  if (sourceNode.type === "markdown") return sourceNode.markdown;
  if (sourceNode.type === "code") return sourceNode.code;
  return selection.label || getNodeDisplayLabel(sourceNode);
}

interface GenericTaskRecord {
  id?: string;
  title: string;
  done: boolean;
  progress: number;
  notes?: string;
  dueDate?: string;
  assignee?: string;
  priority?: "low" | "med" | "high";
  color?: string;
}

function extractTaskRecordsFromSelection(
  selection: DataSelection,
  sourceNode: CanvasNode
): GenericTaskRecord[] {
  const raw = selection.rawValue;

  if (selection.kind === "task-list" && Array.isArray(raw)) {
    return raw
      .map((item) => toGenericTask(item))
      .filter((t): t is GenericTaskRecord => t !== null);
  }

  if (selection.itemId) {
    const found = findTaskByIdInNode(sourceNode, selection.itemId);
    if (found) return [found];
  }

  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const maybe = toGenericTask(raw);
    if (maybe) return [maybe];
  }

  if (selection.kind === "whole-card") {
    if (sourceNode.type === "checklist") {
      return sourceNode.items.map((i) => ({
        id: i.id,
        title: i.text,
        done: i.done,
        progress: i.done ? 100 : 0,
        notes: i.notes,
        dueDate: i.dueDate,
        assignee: i.assignee,
        priority: i.priority,
      }));
    }
    if (sourceNode.type === "kanban") {
      return sourceNode.columns.flatMap((c) =>
        c.cards.map((card) => ({
          id: card.id,
          title: card.title,
          done: Boolean(card.done),
          progress: card.done ? 100 : 0,
          notes: card.notes,
          dueDate: card.dueDate,
          assignee: card.assignee,
          priority: card.priority,
        }))
      );
    }
    if (sourceNode.type === "gantt") {
      return sourceNode.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        done: t.progress >= 100,
        progress: t.progress,
        dueDate: t.endDate,
        assignee: t.assignee,
        color: t.color,
      }));
    }
    if (sourceNode.type === "mindmap") {
      return sourceNode.branches
        .filter((b) => b.parentId !== null)
        .map((b) => ({
          id: b.id,
          title: b.text,
          done: false,
          progress: 0,
          color: b.color,
        }));
    }
    if (sourceNode.type === "table") {
      const titleCol = sourceNode.columns.find((c) => c.kind === "text") ?? sourceNode.columns[0];
      const checkCol = sourceNode.columns.find((c) => c.kind === "checkbox");
      const dateCol = sourceNode.columns.find((c) => c.kind === "date");
      return sourceNode.rows.map((r) => ({
        id: r.id,
        title: String(titleCol ? r.cells[titleCol.id] ?? "Row" : "Row"),
        done: Boolean(checkCol ? r.cells[checkCol.id] : false),
        progress: checkCol && r.cells[checkCol.id] ? 100 : 0,
        dueDate: dateCol ? String(r.cells[dateCol.id] ?? "") : undefined,
      }));
    }
    if (sourceNode.type === "decision") {
      return sourceNode.options.map((o) => ({
        id: o.id,
        title: o.title,
        done: sourceNode.chosenOptionId === o.id,
        progress: sourceNode.chosenOptionId === o.id ? 100 : 0,
        notes: [
          o.pros.length ? `Pros: ${o.pros.join("; ")}` : "",
          o.cons.length ? `Cons: ${o.cons.join("; ")}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      }));
    }
  }

  const text = getSelectionText(selection, sourceNode).trim();
  if (!text) return [];
  if (selection.kind === "text" || selection.kind === "whole-card") {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, "").trim())
      .filter(Boolean);
    if (lines.length > 0) {
      return lines.map((line) => ({ title: line, done: false, progress: 0 }));
    }
  }
  return [{ title: text, done: false, progress: 0 }];
}

function toGenericTask(item: unknown): GenericTaskRecord | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const obj = item as Record<string, unknown>;
  const title =
    typeof obj.title === "string"
      ? obj.title
      : typeof obj.text === "string"
        ? obj.text
        : typeof obj.label === "string"
          ? obj.label
          : "";
  if (!title.trim()) return null;
  const done =
    typeof obj.done === "boolean"
      ? obj.done
      : typeof obj.progress === "number"
        ? obj.progress >= 100
        : false;
  const progress =
    typeof obj.progress === "number" ? Math.max(0, Math.min(100, obj.progress)) : done ? 100 : 0;
  return {
    id: typeof obj.id === "string" ? obj.id : undefined,
    title: title.trim(),
    done,
    progress,
    notes: typeof obj.notes === "string" ? obj.notes : undefined,
    dueDate:
      typeof obj.dueDate === "string"
        ? obj.dueDate
        : typeof obj.endDate === "string"
          ? obj.endDate
          : undefined,
    assignee: typeof obj.assignee === "string" ? obj.assignee : undefined,
    priority:
      obj.priority === "low" || obj.priority === "med" || obj.priority === "high"
        ? obj.priority
        : undefined,
    color: typeof obj.color === "string" ? obj.color : undefined,
  };
}

function findTaskByIdInNode(node: CanvasNode, itemId: string): GenericTaskRecord | null {
  switch (node.type) {
    case "checklist": {
      const item = node.items.find((i) => i.id === itemId);
      if (!item) return null;
      return {
        id: item.id,
        title: item.text,
        done: item.done,
        progress: item.done ? 100 : 0,
        notes: item.notes,
        dueDate: item.dueDate,
        assignee: item.assignee,
        priority: item.priority,
      };
    }
    case "kanban": {
      for (const col of node.columns) {
        const card = col.cards.find((c) => c.id === itemId);
        if (card) {
          return {
            id: card.id,
            title: card.title,
            done: Boolean(card.done),
            progress: card.done ? 100 : 0,
            notes: card.notes,
            dueDate: card.dueDate,
            assignee: card.assignee,
            priority: card.priority,
          };
        }
      }
      return null;
    }
    case "gantt": {
      const task = node.tasks.find((t) => t.id === itemId);
      if (!task) return null;
      return {
        id: task.id,
        title: task.title,
        done: task.progress >= 100,
        progress: task.progress,
        dueDate: task.endDate,
        assignee: task.assignee,
        color: task.color,
      };
    }
    case "table": {
      const row = node.rows.find((r) => r.id === itemId);
      if (!row) return null;
      const titleCol = node.columns.find((c) => c.kind === "text") ?? node.columns[0];
      const checkCol = node.columns.find((c) => c.kind === "checkbox");
      const numCol = node.columns.find((c) => c.kind === "number" || c.kind === "currency");
      const dateCol = node.columns.find((c) => c.kind === "date");
      const title = String(titleCol ? row.cells[titleCol.id] ?? "Item" : "Item");
      const done = Boolean(checkCol ? row.cells[checkCol.id] : false);
      const progress =
        numCol && typeof row.cells[numCol.id] === "number"
          ? Math.max(0, Math.min(100, Number(row.cells[numCol.id])))
          : done
            ? 100
            : 0;
      return {
        id: row.id,
        title,
        done,
        progress,
        dueDate: dateCol ? String(row.cells[dateCol.id] ?? "") : undefined,
      };
    }
    case "mindmap": {
      const branch = node.branches.find((b) => b.id === itemId);
      if (!branch) return null;
      return {
        id: branch.id,
        title: branch.text,
        done: false,
        progress: 0,
        color: branch.color,
      };
    }
    case "decision": {
      const opt = node.options.find((o) => o.id === itemId);
      if (!opt) return null;
      return {
        id: opt.id,
        title: opt.title,
        done: node.chosenOptionId === opt.id,
        progress: node.chosenOptionId === opt.id ? 100 : 0,
        notes: [
          opt.pros.length ? `Pros: ${opt.pros.join("; ")}` : "",
          opt.cons.length ? `Cons: ${opt.cons.join("; ")}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }
    default:
      return null;
  }
}

/* ==================== 3. COMPATIBILITY MATRIX ==================== */

const MEDIA_OR_LAYOUT_TYPES: ReadonlySet<NodeType> = new Set([
  "pdf",
  "video",
  "image",
  "frame",
]);

const STRUCTURED_TASK_TYPES: ReadonlySet<NodeType> = new Set([
  "checklist",
  "kanban",
  "gantt",
  "table",
  "mindmap",
]);

const NUMERIC_VARIABLE_TARGETS: ReadonlySet<NodeType> = new Set([
  "miniapp",
  "table",
  "chart",
  "markdown",
  "sticky",
  "code",
  "decision",
]);

/**
 * Evaluates whether a selected payload can transfer from `sourceNode` to `targetNode`,
 * reporting quality tier (`lossless`, `mapped`, `variable`, or `error`) and actionable tips.
 */
export function checkTransferCompatibility(
  selection: DataSelection,
  sourceNode: CanvasNode,
  targetNode: CanvasNode
): TransferCompatibility {
  const sourceLabel = selection.label || getNodeDisplayLabel(sourceNode);
  const targetLabel = getNodeDisplayLabel(targetNode);

  if (targetNode.locked) {
    const diag = makeDiagnostic("TARGET_LOCKED", { sourceLabel, targetLabel });
    return {
      compatible: false,
      quality: "error",
      summary: "Target card is locked",
      diagnostic: diag,
    };
  }

  // Same-type lossless transfer for ALL 15 node types
  if (sourceNode.type === targetNode.type) {
    return {
      compatible: true,
      quality: "lossless",
      summary: `Lossless ${sourceNode.type} → ${targetNode.type} transfer`,
    };
  }

  // Media / layout containers cannot receive arbitrary cross-type payloads
  if (MEDIA_OR_LAYOUT_TYPES.has(targetNode.type)) {
    const diag = makeDiagnostic("TYPE_MISMATCH", {
      sourceLabel,
      targetLabel,
      detail: `${targetNode.type} is a media/layout container`,
      suggestedAction:
        "Connect to a Sticky, Markdown, Checklist, Kanban, Gantt, Table, Chart, Mind-Map, Decision, Code, or Mini-App card instead.",
    });
    return {
      compatible: false,
      quality: "error",
      summary: `Cannot target ${targetNode.type} card`,
      diagnostic: diag,
    };
  }

  const numericValue = getSelectionNumericValue(selection, sourceNode);
  const isNumericPayload = selection.kind === "number" || selection.kind === "variable";
  const isNumericOnlyTarget =
    targetNode.type === "chart" ||
    (targetNode.type === "miniapp" &&
      (targetNode.appKind === "calculator" ||
        targetNode.appKind === "counter" ||
        targetNode.appKind === "slider" ||
        targetNode.appKind === "converter"));

  // Numeric-only targets require an extractable number
  if (isNumericOnlyTarget) {
    if (numericValue === null) {
      const diag = makeDiagnostic("NO_NUMERIC_VALUE", {
        sourceLabel,
        targetLabel,
        suggestedAction:
          "Select just the number inside the card or connect a Checklist % instead.",
      });
      return {
        compatible: false,
        quality: "error",
        summary: "No numeric value found",
        diagnostic: diag,
      };
    }
    return {
      compatible: true,
      quality: "variable",
      summary: `Bind value ${formatNumberCompact(numericValue)} → ${targetLabel}`,
    };
  }

  // Numeric or variable payload targeting text/table/code cards
  if ((isNumericPayload || numericValue !== null) && NUMERIC_VARIABLE_TARGETS.has(targetNode.type)) {
    // Prefer "mapped" for structured task payloads targeting table/markdown/sticky
    const isTaskPayload =
      selection.kind === "task" ||
      selection.kind === "task-list" ||
      selection.kind === "row" ||
      selection.kind === "branch" ||
      selection.kind === "option";
    if (!isTaskPayload && (isNumericPayload || sourceNode.type === "miniapp" || sourceNode.type === "chart")) {
      return {
        compatible: true,
        quality: "variable",
        summary: `Live variable → ${targetLabel}`,
      };
    }
  }

  // Cross-type structured task mappings: Checklist ↔ Kanban ↔ Gantt ↔ Table ↔ MindMap
  if (STRUCTURED_TASK_TYPES.has(sourceNode.type) && STRUCTURED_TASK_TYPES.has(targetNode.type)) {
    return {
      compatible: true,
      quality: "mapped",
      summary: `Auto-mapped ${sourceNode.type} → ${targetNode.type}`,
    };
  }

  // DecisionOption / Decision → Checklist / Kanban / Gantt / Sticky / Markdown / Table / MindMap
  if (selection.kind === "option" || sourceNode.type === "decision") {
    return {
      compatible: true,
      quality: "mapped",
      summary: `Mapped decision option → ${targetNode.type}`,
    };
  }

  // Text / Markdown / Sticky / Code → structured or text targets
  if (
    sourceNode.type === "sticky" ||
    sourceNode.type === "markdown" ||
    sourceNode.type === "code" ||
    selection.kind === "text" ||
    selection.kind === "json" ||
    selection.kind === "whole-card"
  ) {
    if (
      targetNode.type === "sticky" ||
      targetNode.type === "markdown" ||
      targetNode.type === "code" ||
      targetNode.type === "checklist" ||
      targetNode.type === "kanban" ||
      targetNode.type === "gantt" ||
      targetNode.type === "table" ||
      targetNode.type === "mindmap" ||
      targetNode.type === "decision"
    ) {
      return {
        compatible: true,
        quality: "mapped",
        summary: `Auto-mapped ${sourceNode.type} → ${targetNode.type}`,
      };
    }
  }

  // Fallback for remaining valid numeric-capable targets
  if (numericValue !== null && NUMERIC_VARIABLE_TARGETS.has(targetNode.type)) {
    return {
      compatible: true,
      quality: "variable",
      summary: `Live variable → ${targetLabel}`,
    };
  }

  const diag = makeDiagnostic("TYPE_MISMATCH", { sourceLabel, targetLabel });
  return {
    compatible: false,
    quality: "error",
    summary: `Incompatible: ${sourceNode.type} → ${targetNode.type}`,
    diagnostic: diag,
  };
}

/* ==================== 4. TRANSFER APPLICATION & REACTIVE SYNC ==================== */

function makeLinkedRef(
  bindingId: string,
  edgeId: string,
  peerNodeId: string,
  mode: "one-way" | "two-way",
  peerItemId?: string,
  variableName?: string
): LinkedItemRef {
  return {
    bindingId,
    edgeId,
    peerNodeId,
    mode,
    ...(peerItemId ? { peerItemId } : {}),
    ...(variableName ? { variableName } : {}),
  };
}

function removeItemFromSource(
  sourceNode: CanvasNode,
  selection: DataSelection
): Partial<CanvasNode> | undefined {
  const itemId = selection.itemId ?? selection.rowId;
  if (!itemId) return undefined;

  switch (sourceNode.type) {
    case "checklist":
      return { items: sourceNode.items.filter((i) => i.id !== itemId) };
    case "kanban":
      return {
        columns: sourceNode.columns.map((c) => ({
          ...c,
          cards: c.cards.filter((card) => card.id !== itemId),
        })),
      };
    case "gantt":
      return { tasks: sourceNode.tasks.filter((t) => t.id !== itemId) };
    case "table":
      return { rows: sourceNode.rows.filter((r) => r.id !== itemId) };
    case "mindmap":
      return { branches: sourceNode.branches.filter((b) => b.id !== itemId) };
    case "decision":
      return { options: sourceNode.options.filter((o) => o.id !== itemId) };
    default:
      return undefined;
  }
}

function attachSourceLinkedRef(
  sourceNode: CanvasNode,
  itemId: string,
  ref: LinkedItemRef
): Partial<CanvasNode> | undefined {
  switch (sourceNode.type) {
    case "checklist":
      if (!sourceNode.items.some((i) => i.id === itemId)) return undefined;
      return {
        items: sourceNode.items.map((i) => (i.id === itemId ? { ...i, linkedRef: ref } : i)),
      };
    case "kanban": {
      let found = false;
      const columns = sourceNode.columns.map((c) => ({
        ...c,
        cards: c.cards.map((card) => {
          if (card.id === itemId) {
            found = true;
            return { ...card, linkedRef: ref };
          }
          return card;
        }),
      }));
      return found ? { columns } : undefined;
    }
    case "gantt":
      if (!sourceNode.tasks.some((t) => t.id === itemId)) return undefined;
      return {
        tasks: sourceNode.tasks.map((t) => (t.id === itemId ? { ...t, linkedRef: ref } : t)),
      };
    case "table":
      if (!sourceNode.rows.some((r) => r.id === itemId)) return undefined;
      return {
        rows: sourceNode.rows.map((r) => (r.id === itemId ? { ...r, linkedRef: ref } : r)),
      };
    case "mindmap":
      if (!sourceNode.branches.some((b) => b.id === itemId)) return undefined;
      return {
        branches: sourceNode.branches.map((b) => (b.id === itemId ? { ...b, linkedRef: ref } : b)),
      };
    default:
      return undefined;
  }
}

function hasItemInNode(node: CanvasNode, itemId: string): boolean {
  switch (node.type) {
    case "checklist":
      return node.items.some((i) => i.id === itemId);
    case "kanban":
      return node.columns.some((c) => c.cards.some((card) => card.id === itemId));
    case "gantt":
      return node.tasks.some((t) => t.id === itemId);
    case "table":
      return node.rows.some((r) => r.id === itemId);
    case "mindmap":
      return node.branches.some((b) => b.id === itemId);
    case "decision":
      return node.options.some((o) => o.id === itemId);
    case "chart":
      return node.series.some((p) => p.id === itemId);
    default:
      return false;
  }
}

function applyNumericToTarget(
  targetNode: CanvasNode,
  numericValue: number,
  variableName: string | undefined,
  label: string,
  targetItemId?: string,
  targetColumnId?: string,
  variables: Record<string, BoardVariable> = {}
): { targetPatch?: Partial<CanvasNode>; peerItemId?: string } {
  const formatted = formatNumberCompact(numericValue);

  switch (targetNode.type) {
    case "miniapp": {
      const st = { ...(targetNode.state ?? {}) };
      if (targetNode.appKind === "counter") {
        st.count = numericValue;
        return { targetPatch: { state: st } as Partial<MiniAppNodeData> };
      }
      if (targetNode.appKind === "calculator") {
        const existingExpr = typeof st.expr === "string" ? st.expr.trim() : "";
        if (existingExpr && variableName && new RegExp(`\\b${variableName}\\b`).test(existingExpr)) {
          const mergedVars = {
            ...variablesToNumericMap(variables),
            [variableName]: numericValue,
          };
          const outcome = evaluateFormulaLocal(existingExpr, mergedVars);
          st.result = outcome.formatted;
          st.lastError = outcome.ok ? undefined : outcome.diagnostic;
          return { targetPatch: { state: st } as Partial<MiniAppNodeData> };
        }
        if (variableName && !existingExpr) {
          st.expr = variableName;
        }
        st.result = formatted;
        return { targetPatch: { state: st } as Partial<MiniAppNodeData> };
      }
      if (targetNode.appKind === "slider") {
        const params = Array.isArray(st.params)
          ? [...(st.params as SliderParam[])]
          : [];
        const paramName = variableName ? sanitizeVariableName(variableName) : sanitizeVariableName(label);
        const matchIdx = params.findIndex(
          (p) =>
            (targetItemId && p.id === targetItemId) ||
            (variableName && p.name === variableName) ||
            (paramName && p.name === paramName)
        );
        if (matchIdx >= 0) {
          const existing = params[matchIdx]!;
          const clamped = Math.min(existing.max, Math.max(existing.min, numericValue));
          if (existing.value === clamped) {
            return { peerItemId: existing.id };
          }
          params[matchIdx] = { ...existing, value: clamped };
          st.params = params;
          return {
            targetPatch: { state: st } as Partial<MiniAppNodeData>,
            peerItemId: existing.id,
          };
        }
        const newId = targetItemId ?? makeItemId("param");
        const absMax = Math.max(100, Math.abs(numericValue) * 2);
        params.push({
          id: newId,
          name: paramName,
          label: label || paramName,
          value: numericValue,
          min: numericValue < 0 ? numericValue * 2 : 0,
          max: absMax,
          step: Number.isInteger(numericValue) ? 1 : 0.1,
          kind: "slider",
        });
        st.params = params;
        return { targetPatch: { state: st } as Partial<MiniAppNodeData>, peerItemId: newId };
      }
      if (targetNode.appKind === "converter") {
        st.value = formatted;
        return { targetPatch: { state: st } as Partial<MiniAppNodeData> };
      }
      return { targetPatch: { state: { ...st, value: formatted } } as Partial<MiniAppNodeData> };
    }

    case "chart": {
      const series: ChartSeriesPoint[] = [...targetNode.series];
      const normChartLabel = (label || variableName || "").trim().toLowerCase();
      const existingIdx = series.findIndex(
        (p) =>
          (targetItemId && p.id === targetItemId) ||
          (variableName && p.variableName === variableName) ||
          (normChartLabel && p.label.trim().toLowerCase() === normChartLabel)
      );
      if (existingIdx >= 0) {
        const current = series[existingIdx]!;
        if (current.value === numericValue && (!variableName || current.variableName === variableName)) {
          return { peerItemId: current.id };
        }
        series[existingIdx] = {
          ...current,
          value: numericValue,
          ...(variableName ? { variableName } : {}),
        };
        return {
          targetPatch: { series } as Partial<ChartNodeData>,
          peerItemId: current.id,
        };
      }
      const newId = targetItemId ?? makeItemId("pt");
      series.push({
        id: newId,
        label: label || variableName || `Series ${series.length + 1}`,
        value: numericValue,
        ...(variableName ? { variableName } : {}),
      });
      return { targetPatch: { series } as Partial<ChartNodeData>, peerItemId: newId };
    }

    case "table": {
      const columns: TableColumn[] = targetNode.columns.length > 0
        ? [...targetNode.columns]
        : [
            { id: "col-label", name: "Label", kind: "text" },
            { id: "col-val", name: "Value", kind: "number", summary: "sum" },
          ];
      const labelCol = columns.find((c) => c.kind === "text") ?? columns[0]!;
      const valueCol =
        (targetColumnId ? columns.find((c) => c.id === targetColumnId) : undefined) ??
        columns.find((c) => c.kind === "number" || c.kind === "currency") ??
        columns[columns.length - 1]!;
      const rows: TableRow[] = [...targetNode.rows];
      const normRowLabel = (label || variableName || "").trim().toLowerCase();
      const existingIdx = rows.findIndex(
        (r) =>
          (targetItemId && r.id === targetItemId) ||
          (normRowLabel && String(r.cells[labelCol.id] ?? "").trim().toLowerCase() === normRowLabel)
      );
      if (existingIdx >= 0) {
        const current = rows[existingIdx]!;
        if (current.cells[valueCol.id] === numericValue) {
          return { peerItemId: current.id };
        }
        rows[existingIdx] = {
          ...current,
          cells: {
            ...current.cells,
            [valueCol.id]: numericValue,
          },
        };
        return {
          targetPatch: { columns, rows } as Partial<TableNodeData>,
          peerItemId: current.id,
        };
      }
      const newId = targetItemId ?? makeItemId("row");
      rows.push({
        id: newId,
        cells: {
          [labelCol.id]: label || variableName || "Linked Value",
          [valueCol.id]: numericValue,
        },
      });
      return { targetPatch: { columns, rows } as Partial<TableNodeData>, peerItemId: newId };
    }

    case "sticky": {
      const token = variableName ? `{{${variableName}}}` : formatted;
      const line = `${label ? `${label}: ` : ""}${token}`;
      const nextText = targetNode.text.includes(token)
        ? targetNode.text
        : targetNode.text.trim()
          ? `${targetNode.text}\n${line}`
          : line;
      return { targetPatch: { text: nextText } as Partial<StickyNodeData> };
    }

    case "markdown": {
      const token = variableName ? `{{${variableName}}}` : formatted;
      const line = `- **${label || variableName || "Value"}:** ${token}`;
      const nextMd = targetNode.markdown.includes(token)
        ? targetNode.markdown
        : targetNode.markdown.trim()
          ? `${targetNode.markdown}\n${line}`
          : line;
      return { targetPatch: { markdown: nextMd } as Partial<MarkdownNodeData> };
    }

    case "code": {
      const varId = sanitizeVariableName(variableName || label || "value");
      const line =
        targetNode.language === "python"
          ? `${varId} = ${formatted}`
          : `const ${varId} = ${formatted};`;
      const pattern = new RegExp(`^((?:const|let|var)\\s+)?${varId}\\s*=\\s*[^;\\n]+;?`, "m");
      const nextCode = pattern.test(targetNode.code)
        ? targetNode.code.replace(pattern, line)
        : targetNode.code.trim()
          ? `${line}\n${targetNode.code}`
          : line;
      return { targetPatch: { code: nextCode } as Partial<CodeCellNodeData> };
    }

    case "decision": {
      const metricLabel = label || variableName || "Metric";
      const token = variableName ? `{{${variableName}}}` : formatted;
      const suffix = /%|progress|readiness/i.test(metricLabel) && !token.endsWith("%") ? "%" : "";
      const metricLine = `${metricLabel}: ${token}${suffix}`;
      const escapedLabel = metricLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const linePattern = new RegExp(`^${escapedLabel}:.*$`, "m");
      const baseSummary = targetNode.summary ?? "";
      const nextSummary = linePattern.test(baseSummary)
        ? baseSummary.replace(linePattern, metricLine)
        : baseSummary.trim()
          ? `${baseSummary.trimEnd()}\n${metricLine}`
          : metricLine;
      return { targetPatch: { summary: nextSummary } as Partial<DecisionNodeData> };
    }

    default:
      return {};
  }
}

function normTaskTitle(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function matchesTaskLink(
  existingRef: LinkedItemRef | undefined,
  linkRef: LinkedItemRef | undefined,
  taskId: string | undefined
): boolean {
  if (!existingRef || !linkRef) return false;
  if (existingRef.peerNodeId !== linkRef.peerNodeId) return false;
  return Boolean(taskId && existingRef.peerItemId === taskId);
}

function applyTasksToTarget(
  targetNode: CanvasNode,
  tasks: GenericTaskRecord[],
  targetItemId: string | undefined,
  linkRef: LinkedItemRef | undefined
): { targetPatch?: Partial<CanvasNode>; peerItemId?: string } {
  if (tasks.length === 0) return {};
  const first = tasks[0]!;

  switch (targetNode.type) {
    case "checklist": {
      const items: ChecklistItem[] = [...targetNode.items];
      let changed = false;
      let primaryPeerId: string | undefined;

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        const existingIdx = items.findIndex((i) =>
          (tasks.length === 1 && targetItemId && i.id === targetItemId) ||
          matchesTaskLink(i.linkedRef, linkRef, task.id) ||
          (taskNorm && normTaskTitle(i.text) === taskNorm)
        );
        if (existingIdx >= 0) {
          const prev = items[existingIdx]!;
          if (!primaryPeerId) primaryPeerId = prev.id;
          const next: ChecklistItem = {
            ...prev,
            text: task.title,
            done: task.done,
            ...(task.notes !== undefined ? { notes: task.notes } : {}),
            ...(task.dueDate !== undefined ? { dueDate: task.dueDate } : {}),
            ...(task.assignee !== undefined ? { assignee: task.assignee } : {}),
            ...(task.priority !== undefined ? { priority: task.priority } : {}),
            ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
          };
          if (
            prev.text !== next.text ||
            prev.done !== next.done ||
            prev.notes !== next.notes ||
            prev.dueDate !== next.dueDate ||
            prev.assignee !== next.assignee ||
            prev.priority !== next.priority
          ) {
            items[existingIdx] = next;
            changed = true;
          }
          continue;
        }
        const id = task === first && targetItemId ? targetItemId : makeItemId("chk");
        if (!primaryPeerId) primaryPeerId = id;
        items.push({
          id,
          text: task.title,
          done: task.done,
          ...(task.notes ? { notes: task.notes } : {}),
          ...(task.dueDate ? { dueDate: task.dueDate } : {}),
          ...(task.assignee ? { assignee: task.assignee } : {}),
          ...(task.priority ? { priority: task.priority } : {}),
          ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { items } as Partial<ChecklistNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "kanban": {
      const columns: KanbanColumn[] =
        targetNode.columns.length > 0
          ? targetNode.columns.map((c) => ({ ...c, cards: [...c.cards] }))
          : [{ id: "col-todo", title: "To Do", cards: [] }];
      let changed = false;
      let primaryPeerId: string | undefined;
      const doneCol = columns.find((c) => /done|complete|fini/i.test(c.title));

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        let found = false;
        for (const col of columns) {
          const idx = col.cards.findIndex((c) =>
            (tasks.length === 1 && targetItemId && c.id === targetItemId) ||
            matchesTaskLink(c.linkedRef, linkRef, task.id) ||
            (taskNorm && normTaskTitle(c.title) === taskNorm)
          );
          if (idx >= 0) {
            found = true;
            const prev = col.cards[idx]!;
            if (!primaryPeerId) primaryPeerId = prev.id;
            const next: KanbanCard = {
              ...prev,
              title: task.title,
              done: task.done,
              ...(task.notes !== undefined ? { notes: task.notes } : {}),
              ...(task.dueDate !== undefined ? { dueDate: task.dueDate } : {}),
              ...(task.assignee !== undefined ? { assignee: task.assignee } : {}),
              ...(task.priority !== undefined ? { priority: task.priority } : {}),
              ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
            };
            if (
              prev.title !== next.title ||
              prev.done !== next.done ||
              prev.notes !== next.notes ||
              prev.dueDate !== next.dueDate ||
              prev.assignee !== next.assignee ||
              prev.priority !== next.priority
            ) {
              col.cards[idx] = next;
              changed = true;
            }
            break;
          }
        }
        if (found) continue;

        const destCol = task.done && doneCol ? doneCol : columns[0]!;
        const id = task === first && targetItemId ? targetItemId : makeItemId("card");
        if (!primaryPeerId) primaryPeerId = id;
        destCol.cards.push({
          id,
          title: task.title,
          done: task.done,
          ...(task.notes ? { notes: task.notes } : {}),
          ...(task.dueDate ? { dueDate: task.dueDate } : {}),
          ...(task.assignee ? { assignee: task.assignee } : {}),
          ...(task.priority ? { priority: task.priority } : {}),
          ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { columns } as Partial<KanbanNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "gantt": {
      const ganttTasks: GanttTaskItem[] = [...targetNode.tasks];
      let changed = false;
      let primaryPeerId: string | undefined;
      const start = todayIso();

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        const existingIdx = ganttTasks.findIndex((t) =>
          (tasks.length === 1 && targetItemId && t.id === targetItemId) ||
          matchesTaskLink(t.linkedRef, linkRef, task.id) ||
          (taskNorm && normTaskTitle(t.title) === taskNorm)
        );
        if (existingIdx >= 0) {
          const prev = ganttTasks[existingIdx]!;
          if (!primaryPeerId) primaryPeerId = prev.id;
          const next: GanttTaskItem = {
            ...prev,
            title: task.title,
            progress: task.progress,
            ...(task.dueDate ? { endDate: task.dueDate } : {}),
            ...(task.assignee !== undefined ? { assignee: task.assignee } : {}),
            ...(task.color !== undefined ? { color: task.color } : {}),
            ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
          };
          if (
            prev.title !== next.title ||
            prev.progress !== next.progress ||
            prev.endDate !== next.endDate ||
            prev.assignee !== next.assignee ||
            prev.color !== next.color
          ) {
            ganttTasks[existingIdx] = next;
            changed = true;
          }
          continue;
        }
        const id = task === first && targetItemId ? targetItemId : makeItemId("gt");
        if (!primaryPeerId) primaryPeerId = id;
        ganttTasks.push({
          id,
          title: task.title,
          startDate: start,
          endDate: task.dueDate || addDaysIso(start, 7),
          progress: task.progress,
          ...(task.assignee ? { assignee: task.assignee } : {}),
          ...(task.color ? { color: task.color } : {}),
          ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { tasks: ganttTasks } as Partial<GanttNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "table": {
      const columns: TableColumn[] =
        targetNode.columns.length > 0
          ? [...targetNode.columns]
          : [
              { id: "col-title", name: "Task", kind: "text" },
              { id: "col-done", name: "Done", kind: "checkbox" },
              { id: "col-due", name: "Due", kind: "date" },
            ];
      const titleCol = columns.find((c) => c.kind === "text") ?? columns[0]!;
      const doneCol = columns.find((c) => c.kind === "checkbox");
      const dueCol = columns.find((c) => c.kind === "date");
      const rows: TableRow[] = [...targetNode.rows];
      let changed = false;
      let primaryPeerId: string | undefined;

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        const existingIdx = rows.findIndex((r) =>
          (tasks.length === 1 && targetItemId && r.id === targetItemId) ||
          matchesTaskLink(r.linkedRef, linkRef, task.id) ||
          (taskNorm && normTaskTitle(r.cells[titleCol.id]) === taskNorm)
        );
        if (existingIdx >= 0) {
          const prev = rows[existingIdx]!;
          if (!primaryPeerId) primaryPeerId = prev.id;
          const nextCells: Record<string, string | number | boolean> = {
            ...prev.cells,
            [titleCol.id]: task.title,
          };
          if (doneCol) nextCells[doneCol.id] = task.done;
          if (dueCol && task.dueDate) nextCells[dueCol.id] = task.dueDate;
          const cellsChanged =
            prev.cells[titleCol.id] !== nextCells[titleCol.id] ||
            (doneCol ? prev.cells[doneCol.id] !== nextCells[doneCol.id] : false) ||
            (dueCol && task.dueDate ? prev.cells[dueCol.id] !== nextCells[dueCol.id] : false);
          if (cellsChanged) {
            rows[existingIdx] = {
              ...prev,
              cells: nextCells,
              ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
            };
            changed = true;
          }
          continue;
        }
        const id = task === first && targetItemId ? targetItemId : makeItemId("row");
        if (!primaryPeerId) primaryPeerId = id;
        const cells: Record<string, string | number | boolean> = { [titleCol.id]: task.title };
        if (doneCol) cells[doneCol.id] = task.done;
        if (dueCol && task.dueDate) cells[dueCol.id] = task.dueDate;
        rows.push({
          id,
          cells,
          ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { columns, rows } as Partial<TableNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "mindmap": {
      const branches: MindMapBranch[] = [...targetNode.branches];
      let root = branches.find((b) => b.parentId === null);
      let changed = false;
      if (!root) {
        root = { id: makeItemId("mm"), parentId: null, text: targetNode.title || "Root" };
        branches.push(root);
        changed = true;
      }
      let primaryPeerId: string | undefined;

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        const existingIdx = branches.findIndex((b) =>
          (tasks.length === 1 && targetItemId && b.id === targetItemId) ||
          matchesTaskLink(b.linkedRef, linkRef, task.id) ||
          (b.parentId !== null && taskNorm && normTaskTitle(b.text) === taskNorm)
        );
        if (existingIdx >= 0) {
          const prev = branches[existingIdx]!;
          if (!primaryPeerId) primaryPeerId = prev.id;
          const next: MindMapBranch = {
            ...prev,
            text: task.title,
            ...(task.color ? { color: task.color } : {}),
            ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
          };
          if (prev.text !== next.text || prev.color !== next.color) {
            branches[existingIdx] = next;
            changed = true;
          }
          continue;
        }
        const id = task === first && targetItemId ? targetItemId : makeItemId("mm");
        if (!primaryPeerId) primaryPeerId = id;
        branches.push({
          id,
          parentId: root.id,
          text: task.title,
          ...(task.color ? { color: task.color } : {}),
          ...(linkRef && tasks.length === 1 ? { linkedRef: linkRef } : {}),
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { branches } as Partial<MindMapNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "decision": {
      const options: DecisionOption[] = [...targetNode.options];
      let changed = false;
      let primaryPeerId: string | undefined;

      for (const task of tasks) {
        const taskNorm = normTaskTitle(task.title);
        const existingIdx = options.findIndex((o) =>
          (tasks.length === 1 && targetItemId && o.id === targetItemId) ||
          (taskNorm && normTaskTitle(o.title) === taskNorm)
        );
        if (existingIdx >= 0) {
          const prev = options[existingIdx]!;
          if (!primaryPeerId) primaryPeerId = prev.id;
          if (prev.title !== task.title) {
            options[existingIdx] = { ...prev, title: task.title };
            changed = true;
          }
          continue;
        }
        const id = task === first && targetItemId ? targetItemId : makeItemId("opt");
        if (!primaryPeerId) primaryPeerId = id;
        options.push({
          id,
          title: task.title,
          pros: task.notes ? [task.notes] : [],
          cons: [],
        });
        changed = true;
      }
      return changed
        ? { targetPatch: { options } as Partial<DecisionNodeData>, peerItemId: primaryPeerId }
        : { peerItemId: primaryPeerId };
    }

    case "sticky": {
      const existingLines = targetNode.text
        .split("\n")
        .map((l) => l.trim().toLowerCase());
      const missing = tasks
        .filter((t) => !existingLines.some((l) => l.includes(normTaskTitle(t.title))))
        .map((t) => `${t.done ? "☑" : "☐"} ${t.title}`);
      if (missing.length === 0) return {};
      const lines = missing.join("\n");
      const nextText = targetNode.text.trim() ? `${targetNode.text}\n${lines}` : lines;
      return { targetPatch: { text: nextText } as Partial<StickyNodeData> };
    }

    case "markdown": {
      const existingLines = targetNode.markdown
        .split("\n")
        .map((l) => l.trim().toLowerCase());
      const missing = tasks
        .filter((t) => !existingLines.some((l) => l.includes(normTaskTitle(t.title))))
        .map((t) => `- [${t.done ? "x" : " "}] ${t.title}`);
      if (missing.length === 0) return {};
      const lines = missing.join("\n");
      const nextMd = targetNode.markdown.trim() ? `${targetNode.markdown}\n${lines}` : lines;
      return { targetPatch: { markdown: nextMd } as Partial<MarkdownNodeData> };
    }

    case "code": {
      const json = JSON.stringify(
        tasks.length === 1 ? tasks[0] : tasks,
        null,
        2
      );
      if (targetNode.code === json) return {};
      return { targetPatch: { code: json } as Partial<CodeCellNodeData> };
    }

    default:
      return {};
  }
}

function applySameTypeWholeCard(
  sourceNode: CanvasNode,
  targetNode: CanvasNode
): Partial<CanvasNode> {
  switch (sourceNode.type) {
    case "sticky":
      return { text: sourceNode.text } as Partial<StickyNodeData>;
    case "markdown":
      return { markdown: sourceNode.markdown } as Partial<MarkdownNodeData>;
    case "checklist":
      return { items: structuredClone(sourceNode.items) } as Partial<ChecklistNodeData>;
    case "kanban":
      return { columns: structuredClone(sourceNode.columns) } as Partial<KanbanNodeData>;
    case "gantt":
      return {
        tasks: structuredClone(sourceNode.tasks),
        zoomScale: sourceNode.zoomScale,
      } as Partial<GanttNodeData>;
    case "table":
      return {
        columns: structuredClone(sourceNode.columns),
        rows: structuredClone(sourceNode.rows),
      } as Partial<TableNodeData>;
    case "chart":
      return {
        chartKind: sourceNode.chartKind,
        series: structuredClone(sourceNode.series),
        unit: sourceNode.unit,
        targetValue: sourceNode.targetValue,
      } as Partial<ChartNodeData>;
    case "mindmap":
      return {
        layout: sourceNode.layout,
        branches: structuredClone(sourceNode.branches),
      } as Partial<MindMapNodeData>;
    case "decision":
      return {
        status: sourceNode.status,
        owner: sourceNode.owner,
        summary: sourceNode.summary,
        options: structuredClone(sourceNode.options),
        chosenOptionId: sourceNode.chosenOptionId,
        stamp: sourceNode.stamp ? structuredClone(sourceNode.stamp) : undefined,
      } as Partial<DecisionNodeData>;
    case "code":
      return {
        language: sourceNode.language,
        code: sourceNode.code,
        lastOutput: sourceNode.lastOutput,
      } as Partial<CodeCellNodeData>;
    case "miniapp":
      return {
        appKind: sourceNode.appKind,
        state: structuredClone(sourceNode.state ?? {}),
      } as Partial<MiniAppNodeData>;
    case "pdf":
      return {
        blobHash: sourceNode.blobHash,
        fileName: sourceNode.fileName,
        pageCount: sourceNode.pageCount,
        currentPage: sourceNode.currentPage,
        extractedText: sourceNode.extractedText,
      } as Partial<CanvasNode>;
    case "video":
      return {
        blobHash: sourceNode.blobHash,
        srcUrl: sourceNode.srcUrl,
        fileName: sourceNode.fileName,
        bookmarks: structuredClone(sourceNode.bookmarks),
      } as Partial<CanvasNode>;
    case "image":
      return {
        src: sourceNode.src,
        blobHash: sourceNode.blobHash,
        fileName: sourceNode.fileName,
        caption: sourceNode.caption,
        markers: sourceNode.markers ? structuredClone(sourceNode.markers) : [],
      } as Partial<CanvasNode>;
    case "frame":
      return {
        title: sourceNode.title || targetNode.title,
        aspectRatio: sourceNode.aspectRatio,
      } as Partial<CanvasNode>;
  }
}

/**
 * Pure adapter that computes source/target patches and variable updates for BOTH
 * initial sends (`copy`, `move`, `one-way`, `two-way`) and ongoing reactive binding syncs.
 * Never deletes a peer item if the linked item disappeared on one side — returns `{ unlinked: true }`.
 */
export function applyTransferBetweenNodes(
  sourceNode: CanvasNode,
  targetNode: CanvasNode,
  input: TransferApplyInput | EdgeTransferBinding,
  variables: Record<string, BoardVariable> = {}
): NodeTransferApplyResult {
  const isBindingObj = "sourceSelector" in input && "targetSelector" in input;
  const binding: EdgeTransferBinding | undefined = isBindingObj ? input : input.binding;
  const isSync = isBindingObj ? true : Boolean(input.isSync);
  const mode: TransferActionMode = isBindingObj ? input.mode : input.mode;
  const direction = isBindingObj ? "source-to-target" : input.direction ?? "source-to-target";
  const bindingId = isBindingObj
    ? input.id
    : input.bindingId ?? input.binding?.id ?? buildEdgeBindingId();
  const edgeId = isBindingObj ? "" : input.edgeId ?? "";
  const requestedVarName = isBindingObj ? input.variableName : input.variableName ?? input.binding?.variableName;
  const cleanVarName = requestedVarName ? sanitizeVariableName(requestedVarName) : undefined;

  if (targetNode.locked) {
    return {
      error: makeDiagnostic("TARGET_LOCKED", {
        sourceLabel: getNodeDisplayLabel(sourceNode),
        targetLabel: getNodeDisplayLabel(targetNode),
      }),
    };
  }

  // Build effective selection from either initial request or existing binding
  const selection: DataSelection = !isBindingObj && input.selection
    ? input.selection
    : (() => {
        const sel = direction === "source-to-target" ? binding!.sourceSelector : binding!.targetSelector;
        const itemId = sel.itemId ?? sel.rowId;
        const rawFromItem = itemId ? findTaskByIdInNode(sourceNode, itemId) : null;
        let numericValue: number | undefined;
        if (sel.kind === "number" || sel.kind === "variable") {
          const fromVar = sel.variableName ? variables[sel.variableName]?.value : undefined;
          const num =
            fromVar !== undefined
              ? fromVar
              : sel.itemId && sourceNode.type === "miniapp" && sourceNode.appKind === "slider"
                ? ((sourceNode.state?.params as SliderParam[] | undefined)?.find((p) => p.id === sel.itemId)
                    ?.value ?? getNodePrimaryNumericValue(sourceNode))
                : sel.itemId && sourceNode.type === "chart"
                  ? (sourceNode.series.find((p) => p.id === sel.itemId)?.value ??
                    getNodePrimaryNumericValue(sourceNode))
                  : getNodePrimaryNumericValue(sourceNode);
          if (num !== null && Number.isFinite(num)) numericValue = num;
        }
        return {
          nodeId: sourceNode.id,
          nodeType: sourceNode.type,
          kind: sel.kind,
          label: sel.label ?? getNodeDisplayLabel(sourceNode),
          rawValue: rawFromItem ?? (numericValue !== undefined ? numericValue : getNodeDisplayLabel(sourceNode)),
          numericValue,
          itemId: sel.itemId,
          columnId: sel.columnId,
          rowId: sel.rowId,
          field: sel.field,
          suggestedVarName: sel.variableName,
        };
      })();

  // Safe unlink-on-delete check during ongoing sync
  if (isSync && binding) {
    const sourceSel = direction === "source-to-target" ? binding.sourceSelector : binding.targetSelector;
    const targetSel = direction === "source-to-target" ? binding.targetSelector : binding.sourceSelector;
    const srcItemId = sourceSel.itemId ?? sourceSel.rowId;
    const tgtItemId = targetSel.itemId ?? targetSel.rowId;
    const hasSrcCheck =
      srcItemId &&
      sourceNode.type !== "sticky" &&
      sourceNode.type !== "markdown" &&
      sourceNode.type !== "code" &&
      sourceNode.type !== "miniapp";
    const hasTgtCheck =
      tgtItemId &&
      targetNode.type !== "sticky" &&
      targetNode.type !== "markdown" &&
      targetNode.type !== "code" &&
      targetNode.type !== "miniapp";
    if ((hasSrcCheck && !hasItemInNode(sourceNode, srcItemId)) || (hasTgtCheck && !hasItemInNode(targetNode, tgtItemId))) {
      return { unlinked: true };
    }
  }

  // Compatibility guard
  const compat = checkTransferCompatibility(selection, sourceNode, targetNode);
  if (!compat.compatible && compat.diagnostic) {
    return { error: compat.diagnostic };
  }

  const targetItemId = binding
    ? (direction === "source-to-target" ? binding.targetSelector.itemId : binding.sourceSelector.itemId) ??
      (direction === "source-to-target" ? binding.targetSelector.rowId : binding.sourceSelector.rowId)
    : undefined;
  const targetColumnId = binding
    ? direction === "source-to-target"
      ? binding.targetSelector.columnId
      : binding.sourceSelector.columnId
    : undefined;

  const linkMode: "one-way" | "two-way" | undefined =
    mode === "one-way" || mode === "two-way" ? mode : undefined;

  // Same-type whole-card lossless sync
  if (selection.kind === "whole-card" && sourceNode.type === targetNode.type) {
    const targetPatch = applySameTypeWholeCard(sourceNode, targetNode);
    const result: NodeTransferApplyResult = { targetPatch };
    if (cleanVarName) {
      const num = getSelectionNumericValue(selection, sourceNode);
      if (num !== null) {
        result.variableUpdate = {
          name: cleanVarName,
          value: num,
          sourceNodeId: sourceNode.id,
          sourceSelector: {
            kind: "number",
            label: selection.label,
            variableName: cleanVarName,
          },
          updatedAt: Date.now(),
        };
      }
    }
    return result;
  }

  // Numeric / Variable transfer
  const numericValue = getSelectionNumericValue(selection, sourceNode);
  if (
    numericValue !== null &&
    (selection.kind === "number" ||
      selection.kind === "variable" ||
      cleanVarName !== undefined ||
      targetNode.type === "chart" ||
      targetNode.type === "miniapp")
  ) {
    const applied = applyNumericToTarget(
      targetNode,
      numericValue,
      cleanVarName,
      selection.label,
      targetItemId,
      targetColumnId,
      variables
    );
    const result: NodeTransferApplyResult = {
      targetPatch: applied.targetPatch,
      peerItemId: applied.peerItemId,
    };
    if (cleanVarName) {
      result.variableUpdate = {
        name: cleanVarName,
        value: numericValue,
        sourceNodeId: sourceNode.id,
        sourceSelector: {
          kind: "number",
          itemId: selection.itemId,
          field: selection.field,
          variableName: cleanVarName,
          label: selection.label,
        },
        updatedAt: Date.now(),
      };
    }
    return result;
  }

  // Structured Task / Option / Row / Branch / Text transfer
  const tasks = extractTaskRecordsFromSelection(selection, sourceNode);
  const srcItemId = selection.itemId ?? selection.rowId;
  const targetRef =
    linkMode && edgeId
      ? makeLinkedRef(bindingId, edgeId, sourceNode.id, linkMode, srcItemId, cleanVarName)
      : undefined;

  if (tasks.length > 0 && STRUCTURED_TASK_TYPES.has(targetNode.type)) {
    const applied = applyTasksToTarget(targetNode, tasks, targetItemId, targetRef);
    const result: NodeTransferApplyResult = {
      targetPatch: applied.targetPatch,
      peerItemId: applied.peerItemId,
      sourceItemId: srcItemId,
    };
    if (mode === "move" && !isSync) {
      result.sourcePatch = removeItemFromSource(sourceNode, selection);
    } else if (mode === "two-way" && !isSync && srcItemId && applied.peerItemId && edgeId) {
      result.sourcePatch = attachSourceLinkedRef(
        sourceNode,
        srcItemId,
        makeLinkedRef(bindingId, edgeId, targetNode.id, "two-way", applied.peerItemId, cleanVarName)
      );
    }
    return result;
  }

  // Text fallback -> Sticky / Markdown / Code / Decision
  const text = getSelectionText(selection, sourceNode);
  let targetPatch: Partial<CanvasNode> | undefined;
  if (targetNode.type === "sticky") {
    const nextText = isSync
      ? text
      : targetNode.text.trim()
        ? `${targetNode.text}\n${text}`
        : text;
    targetPatch = { text: nextText } as Partial<StickyNodeData>;
  } else if (targetNode.type === "markdown") {
    const nextMd = isSync
      ? text
      : targetNode.markdown.trim()
        ? `${targetNode.markdown}\n\n${text}`
        : text;
    targetPatch = { markdown: nextMd } as Partial<MarkdownNodeData>;
  } else if (targetNode.type === "code") {
    targetPatch = { code: text } as Partial<CodeCellNodeData>;
  } else if (targetNode.type === "decision" && tasks.length > 0) {
    const applied = applyTasksToTarget(targetNode, tasks, targetItemId, targetRef);
    targetPatch = applied.targetPatch;
  } else if (tasks.length > 0) {
    const applied = applyTasksToTarget(targetNode, tasks, targetItemId, targetRef);
    targetPatch = applied.targetPatch;
  }

  const result: NodeTransferApplyResult = {
    targetPatch,
    sourceItemId: srcItemId,
  };
  if (mode === "move" && !isSync) {
    result.sourcePatch = removeItemFromSource(sourceNode, selection);
  }
  return result;
}

/**
 * Reactively synchronizes a single `EdgeTransferBinding` starting from `changedNodeId`.
 * Updates edge binding diagnostics (`lastSyncedAt`, `lastWriterNodeId`, `error`) and
 * auto-unlinks safely if a linked item was deleted on either side.
 */
export function syncBinding(
  doc: VeloCanvasDoc,
  edge: CanvasEdge,
  binding: EdgeTransferBinding,
  changedNodeId: string,
  variables: Record<string, BoardVariable>
): BindingSyncResult {
  if (binding.paused) {
    return { applied: false, unlinked: false, writtenNodeIds: [] };
  }

  const isSourceChanged = changedNodeId === edge.fromNodeId;
  const isTargetChanged = changedNodeId === edge.toNodeId;
  if (!isSourceChanged && !isTargetChanged) {
    return { applied: false, unlinked: false, writtenNodeIds: [] };
  }
  if (isTargetChanged && binding.mode !== "two-way") {
    return { applied: false, unlinked: false, writtenNodeIds: [] };
  }

  const direction = isSourceChanged ? "source-to-target" : "target-to-source";
  const srcNode = doc.getNode(isSourceChanged ? edge.fromNodeId : edge.toNodeId);
  const tgtNode = doc.getNode(isSourceChanged ? edge.toNodeId : edge.fromNodeId);

  if (!srcNode || !tgtNode) {
    return { applied: false, unlinked: true, writtenNodeIds: [] };
  }

  const res = applyTransferBetweenNodes(
    srcNode,
    tgtNode,
    {
      mode: binding.mode,
      binding,
      edgeId: edge.id,
      bindingId: binding.id,
      variableName: binding.variableName,
      isSync: true,
      direction,
    },
    variables
  );

  const patchEdgeBindings = (nextBindings: EdgeTransferBinding[], ensureBothHead = false): void => {
    const edgePatch: Partial<CanvasEdge> = { bindings: nextBindings };
    if (ensureBothHead && edge.arrowHead !== "both") {
      edgePatch.arrowHead = "both";
    }
    doc.patchEdge(edge.id, edgePatch, "dataflow");
  };

  if (res.unlinked) {
    const remaining = (edge.bindings ?? []).filter((b) => b.id !== binding.id);
    patchEdgeBindings(remaining);
    return { applied: false, unlinked: true, writtenNodeIds: [] };
  }

  if (res.error) {
    const nextBindings = (edge.bindings ?? []).map((b) =>
      b.id === binding.id ? { ...b, error: res.error } : b
    );
    patchEdgeBindings(nextBindings);
    return { applied: false, unlinked: false, error: res.error, writtenNodeIds: [] };
  }

  const writtenNodeIds: string[] = [];
  if (res.targetPatch && Object.keys(res.targetPatch).length > 0) {
    doc.patchNode(tgtNode.id, res.targetPatch, "dataflow");
    writtenNodeIds.push(tgtNode.id);
  }
  if (res.sourcePatch && Object.keys(res.sourcePatch).length > 0) {
    doc.patchNode(srcNode.id, res.sourcePatch, "dataflow");
    writtenNodeIds.push(srcNode.id);
  }

  let variableUpdated: string | undefined;
  if (res.variableUpdate) {
    doc.setVariable(res.variableUpdate, "dataflow");
    variableUpdated = res.variableUpdate.name;
  }

  const now = Date.now();
  const nextBindings = (edge.bindings ?? []).map((b) =>
    b.id === binding.id
      ? {
          ...b,
          lastSyncedAt: now,
          lastWriterNodeId: changedNodeId,
          error: undefined,
        }
      : b
  );
  patchEdgeBindings(nextBindings, binding.mode === "two-way");

  return {
    applied: writtenNodeIds.length > 0 || Boolean(variableUpdated),
    unlinked: false,
    writtenNodeIds,
    variableUpdated,
  };
}
