import type { TransferErrorCode, TransferErrorDiagnostic } from "@velocanvas/sync";

export interface DiagnosticContext {
  sourceLabel?: string;
  targetLabel?: string;
  variableName?: string;
  detail?: string;
  suggestedAction?: string;
}

/**
 * Builds a structured, user-friendly diagnostic with a concrete remediation tip
 * for every transfer and formula error code.
 */
export function makeDiagnostic(
  code: TransferErrorCode,
  context: DiagnosticContext = {}
): TransferErrorDiagnostic {
  const src = context.sourceLabel ? `"${context.sourceLabel}"` : "the source card";
  const tgt = context.targetLabel ? `"${context.targetLabel}"` : "the target card";
  const varTag = context.variableName ? `{{${context.variableName}}}` : "the variable";
  const detailSuffix = context.detail ? ` (${context.detail})` : "";

  switch (code) {
    case "TYPE_MISMATCH":
      return {
        code,
        message: `Cannot send ${src} directly into ${tgt}${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Select a specific compatible item or connect to a Sticky, Markdown, Table, Checklist, Kanban, Gantt, Mind-Map, or Code card instead.",
        suggestedAction:
          context.suggestedAction ?? "Pick a compatible destination card or send a smaller field.",
      };

    case "NO_NUMERIC_VALUE":
      return {
        code,
        message: `${src} does not contain a numeric value for ${tgt}${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Select just the number inside the card or connect a Checklist % instead.",
        suggestedAction:
          context.suggestedAction ?? "Select a number, Counter, Slider, or Checklist %.",
      };

    case "UNKNOWN_VARIABLE":
      return {
        code,
        message: `Unknown variable ${varTag}${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          `Define ${varTag} via "Save as named variable" on an arrow transfer, or open the Variables drawer to create it.`,
        suggestedAction:
          context.suggestedAction ?? `Create variable ${varTag} in the Variables drawer.`,
      };

    case "FORMULA_SYNTAX":
      return {
        code,
        message: `Formula syntax error${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Check matching parentheses, operators (+ - * / % ^), and function arguments such as SUM(a, b) or IF(a > 0, a, 0).",
        suggestedAction:
          context.suggestedAction ?? "Fix the expression syntax and try again.",
      };

    case "DIV_BY_ZERO":
      return {
        code,
        message: `Cannot divide by zero${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Guard the denominator with IF(denom == 0, 0, num / denom) or adjust the source variable to a non-zero value.",
        suggestedAction:
          context.suggestedAction ?? "Wrap the division in IF(denom == 0, 0, num / denom).",
      };

    case "CYCLE_DETECTED":
      return {
        code,
        message: `Circular data-flow loop detected involving ${src} and ${tgt}${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Remove one arrow in the loop, switch a link to Copy, or use a single Two-Way (↔) link instead of opposing One-Way arrows.",
        suggestedAction:
          context.suggestedAction ?? "Unlink one edge in the cycle to resume auto-sync.",
      };

    case "TARGET_LOCKED":
      return {
        code,
        message: `Cannot update ${tgt} because it is locked${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Unlock the destination card from its header menu or choose a different unlocked arrow target.",
        suggestedAction:
          context.suggestedAction ?? "Unlock the target card first.",
      };

    case "MISSING_ITEM":
      return {
        code,
        message: `The linked item inside ${src} or ${tgt} was deleted${detailSuffix}.`,
        tip:
          context.suggestedAction ??
          "Safe unlink kept the peer item intact. Re-link a new item via Send via Arrow if you still want live sync.",
        suggestedAction:
          context.suggestedAction ?? "Unlink or re-bind to an existing item.",
      };
  }
}

/**
 * Normalizes any label into a valid formula/template variable name matching
 * `/^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/`.
 */
export function sanitizeVariableName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!cleaned) return "value";
  const prefixed = /^[0-9]/.test(cleaned) ? `v_${cleaned}` : cleaned;
  const sliced = prefixed.slice(0, 32).replace(/_+$/g, "");
  return sliced || "value";
}

/**
 * Extracts the first finite number from raw text or numeric values,
 * handling labels such as `"€120/mo"`, `"$1,250.50"`, `"50 seats"`, `"15%"`, and `"12,5%"`.
 */
export function extractFirstNumber(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== "string") {
    return null;
  }
  const trimmed = val.trim();
  if (!trimmed) return null;

  // Match optional sign, digits with optional thousands separators or decimal part
  const match = trimmed.match(/[-+]?\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d+)?|[-+]?\d+(?:[.,]\d+)?/);
  const rawMatch = match?.[0];
  if (!rawMatch) return null;

  let token = rawMatch.replace(/\s+/g, "");
  const lastComma = token.lastIndexOf(",");
  const lastDot = token.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // Whichever separator appears last is the decimal separator
    if (lastComma > lastDot) {
      token = token.replace(/\./g, "").replace(",", ".");
    } else {
      token = token.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    const after = token.slice(lastComma + 1);
    if (after.length === 3 && /^\d+$/.test(after) && token.indexOf(",") === lastComma) {
      // Ambiguous thousands separator like "1,250"
      const intPart = token.slice(0, lastComma).replace(/^[-+]/, "");
      token = intPart.length >= 1 && intPart.length <= 3
        ? token.replace(/,/g, "")
        : token.replace(",", ".");
    } else {
      token = token.replace(",", ".");
    }
  }

  const parsed = Number(token);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formats a number cleanly for display, removing floating-point noise and `-0`.
 */
export function formatNumberCompact(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const normalized = Math.abs(value) < 1e-12 ? 0 : value;
  if (Number.isInteger(normalized)) return String(normalized);
  const rounded = Number(normalized.toFixed(6));
  return String(Math.abs(rounded) < 1e-12 ? 0 : rounded);
}

/**
 * Display-only currency formatter for EUR amounts (never feed into formulas).
 */
export function formatCurrencyEUR(value: number, locale: string = "en-IE"): string {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    }).format(safe);
  } catch {
    return `€${Math.round(safe).toLocaleString("en-IE")}`;
  }
}

/**
 * Display-only number formatter with locale thousands separators (never feed into formulas).
 */
export function formatNumberDisplay(value: number, locale: string = "en-IE"): string {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    }).format(safe);
  } catch {
    return formatNumberCompact(safe);
  }
}
