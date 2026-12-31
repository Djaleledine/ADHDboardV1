import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateTokensCss } from "../../scripts/build-tokens.mjs";

interface ThemeTokens {
  bg: string;
  canvasBg: string;
  surface: string;
  surfaceElevated: string;
  surfaceGlass: string;
  surfacePopover: string;
  surfaceHover: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  dot: string;
  inputCard: string;
  inputCardText: string;
  accent: string;
  accentContrast: string;
  success: string;
  warning: string;
  danger: string;
  focusRing: string;
  focusRingOffset: string;
  shadowGlass: string;
  shadowPopover: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
}

interface TokensJson {
  version: string;
  themes: Record<"dark" | "light" | "amoled", ThemeTokens>;
  radius: Record<string, string>;
  motion: Record<string, string>;
}

const REQUIRED_THEME_KEYS: ReadonlyArray<keyof ThemeTokens> = [
  "bg",
  "canvasBg",
  "surface",
  "surfaceElevated",
  "surfaceGlass",
  "surfacePopover",
  "surfaceHover",
  "border",
  "borderStrong",
  "text",
  "textMuted",
  "dot",
  "inputCard",
  "inputCardText",
  "accent",
  "accentContrast",
  "success",
  "warning",
  "danger",
  "focusRing",
  "focusRingOffset",
  "shadowGlass",
  "shadowPopover",
  "scrollbarThumb",
  "scrollbarThumbHover",
];

function parseHexToLinearLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-digit hex color, received "${hex}"`);
  }
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const linearize = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function wcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = parseHexToLinearLuminance(fgHex);
  const l2 = parseHexToLinearLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const repoRoot = path.resolve(process.cwd());
const tokensJsonPath = path.join(repoRoot, "apps/web/src/styles/tokens.json");
const tokensCssPath = path.join(repoRoot, "apps/web/src/styles/tokens.css");
const globalsCssPath = path.join(repoRoot, "apps/web/src/app/globals.css");

describe("design tokens, deterministic build & WCAG 2.1 AA contrast", () => {
  it("keeps tokens.css byte-for-byte in sync with tokens.json via scripts/build-tokens.mjs", () => {
    const tokens = JSON.parse(fs.readFileSync(tokensJsonPath, "utf8")) as TokensJson;
    const expectedCss = generateTokensCss(tokens);
    const actualCss = fs.readFileSync(tokensCssPath, "utf8");
    expect(actualCss).toBe(expectedCss);
  });

  it("defines every required semantic token across dark, light, and amoled themes", () => {
    const tokens = JSON.parse(fs.readFileSync(tokensJsonPath, "utf8")) as TokensJson;
    for (const themeName of ["dark", "light", "amoled"] as const) {
      const theme = tokens.themes[themeName];
      for (const key of REQUIRED_THEME_KEYS) {
        expect(typeof theme[key]).toBe("string");
        expect(theme[key].trim().length).toBeGreaterThan(0);
      }
    }
    expect(tokens.themes.amoled.bg.toLowerCase()).toBe("#000000");
  });

  it("meets WCAG 2.1 AA contrast (>= 4.5:1) for all foreground/surface pairs across dark, light, and amoled", () => {
    const tokens = JSON.parse(fs.readFileSync(tokensJsonPath, "utf8")) as TokensJson;
    const pairs: ReadonlyArray<[keyof ThemeTokens, keyof ThemeTokens]> = [
      ["text", "bg"],
      ["text", "surface"],
      ["text", "surfaceElevated"],
      ["textMuted", "bg"],
      ["textMuted", "surface"],
      ["textMuted", "surfaceElevated"],
      ["inputCardText", "inputCard"],
      ["accentContrast", "accent"],
      ["accent", "surface"],
      ["success", "surface"],
      ["warning", "surface"],
      ["danger", "surface"],
    ];

    for (const themeName of ["dark", "light", "amoled"] as const) {
      const theme = tokens.themes[themeName];
      for (const [fgKey, bgKey] of pairs) {
        const ratio = wcagContrastRatio(theme[fgKey], theme[bgKey]);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("contains zero !important overrides in globals.css and tokens.css", () => {
    const globalsCss = fs.readFileSync(globalsCssPath, "utf8");
    const tokensCss = fs.readFileSync(tokensCssPath, "utf8");
    expect(globalsCss.includes("!important")).toBe(false);
    expect(tokensCss.includes("!important")).toBe(false);
  });
});
