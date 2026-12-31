#!/usr/bin/env node
/**
 * Deterministic zero-dependency design token compiler for VeloCanvas.
 * Reads `apps/web/src/styles/tokens.json` and emits `apps/web/src/styles/tokens.css`.
 *
 * Usage:
 *   node scripts/build-tokens.mjs           # Write apps/web/src/styles/tokens.css
 *   node scripts/build-tokens.mjs --check   # Exit 0 iff tokens.css matches generated output
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const TOKENS_JSON_PATH = path.join(REPO_ROOT, "apps/web/src/styles/tokens.json");
const TOKENS_CSS_PATH = path.join(REPO_ROOT, "apps/web/src/styles/tokens.css");

const THEME_KEYS = [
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

function toKebabCase(value) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

function assertThemeComplete(themeName, theme) {
  if (!theme || typeof theme !== "object") {
    throw new Error(`Missing theme object: "${themeName}"`);
  }
  for (const key of THEME_KEYS) {
    if (typeof theme[key] !== "string" || theme[key].trim().length === 0) {
      throw new Error(`Theme "${themeName}" is missing required token "${key}"`);
    }
  }
}

export function generateTokensCss(tokens) {
  const { themes, radius, motion, z } = tokens;
  assertThemeComplete("dark", themes?.dark);
  assertThemeComplete("light", themes?.light);
  assertThemeComplete("amoled", themes?.amoled);

  const renderPaletteBlock = (theme, indent = "  ") => {
    const core = [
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
    ];
    const status = [
      "accent",
      "accentContrast",
      "success",
      "warning",
      "danger",
      "focusRing",
      "focusRingOffset",
    ];
    const elevation = [
      "shadowGlass",
      "shadowPopover",
      "scrollbarThumb",
      "scrollbarThumbHover",
    ];

    const linesFor = (keys) =>
      keys.map((key) => `${indent}--vc-${toKebabCase(key)}: ${theme[key]};`);

    return [
      ...linesFor(core),
      "",
      ...linesFor(status),
      "",
      ...linesFor(elevation),
    ];
  };

  const radiusKeys = Object.keys(radius);
  const motionKeys = [
    "durationFast",
    "durationBase",
    "durationSlow",
    "durationFloat",
    "easeStandard",
    "easeSpring",
    "easeExit",
    "backdropBlur",
  ];
  const lowPowerDuration = motion.lowPowerDuration ?? "0.01ms";

  const zEntries = z && typeof z === "object" ? Object.entries(z) : [];

  const lines = [
    "/* VeloCanvas Semantic Design Tokens",
    " * Generated from apps/web/src/styles/tokens.json",
    " * Themes: Corporate Dark (:root), Corporate Light (html.light), AMOLED Mobile (html.amoled)",
    " * Modes: Low-Power (html.low-power) & prefers-reduced-motion: reduce",
    " */",
    "",
    ":root {",
    "  color-scheme: dark;",
    "",
    "  /* Core semantic palette — Corporate Dark */",
    ...renderPaletteBlock(themes.dark),
    "",
    "  /* Radius scale */",
    ...radiusKeys.map((key) => `  --vc-radius-${key}: ${radius[key]};`),
    "",
    "  /* Motion & effects scale */",
    ...motionKeys.map((key) => `  --vc-motion-${toKebabCase(key)}: ${motion[key]};`),
    ...(zEntries.length > 0
      ? [
          "",
          "  /* Z-index layering scale */",
          ...zEntries.map(([key, val]) => `  --vc-z-${toKebabCase(key)}: ${val};`),
        ]
      : []),
    "",
    "  /* Legacy --os-* aliases backed by --vc-* tokens */",
    "  --os-bg: var(--vc-bg);",
    "  --os-surface: var(--vc-surface-glass);",
    "  --os-surface-solid: var(--vc-surface);",
    "  --os-border: var(--vc-border);",
    "  --os-text: var(--vc-text);",
    "  --os-muted: var(--vc-text-muted);",
    "  --os-dot: var(--vc-dot);",
    "}",
    "",
    "/* Corporate Light */",
    "html.light {",
    "  color-scheme: light;",
    "",
    ...renderPaletteBlock(themes.light),
    "}",
    "",
    "/* AMOLED Mobile — true black pixels for OLED battery savings */",
    "html.amoled {",
    "  color-scheme: dark;",
    "",
    ...renderPaletteBlock(themes.amoled),
    "}",
    "",
    "/* Low-Power Mode: solid surfaces, zero blur, near-instant motion */",
    "html.low-power {",
    "  --vc-surface-glass: var(--vc-surface);",
    "  --vc-surface-popover: var(--vc-surface);",
    `  --vc-motion-duration-fast: ${lowPowerDuration};`,
    `  --vc-motion-duration-base: ${lowPowerDuration};`,
    `  --vc-motion-duration-slow: ${lowPowerDuration};`,
    `  --vc-motion-duration-float: ${lowPowerDuration};`,
    "  --vc-motion-backdrop-blur: 0px;",
    "}",
    "",
    "/* Respect OS-level reduced motion preference */",
    "@media (prefers-reduced-motion: reduce) {",
    "  :root {",
    `    --vc-motion-duration-fast: ${lowPowerDuration};`,
    `    --vc-motion-duration-base: ${lowPowerDuration};`,
    `    --vc-motion-duration-slow: ${lowPowerDuration};`,
    `    --vc-motion-duration-float: ${lowPowerDuration};`,
    "  }",
    "}",
    "",
  ];

  return lines.join("\n");
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const rawJson = fs.readFileSync(TOKENS_JSON_PATH, "utf8");
  const parsed = JSON.parse(rawJson);
  const generated = generateTokensCss(parsed);

  if (checkOnly) {
    if (!fs.existsSync(TOKENS_CSS_PATH)) {
      console.error("tokens.css does not exist. Run: node scripts/build-tokens.mjs");
      process.exit(1);
    }
    const existing = fs.readFileSync(TOKENS_CSS_PATH, "utf8");
    if (existing !== generated) {
      console.error("tokens.css is out of sync with tokens.json. Run: node scripts/build-tokens.mjs");
      process.exit(1);
    }
    console.log("TOKENS_CSS_IN_SYNC_OK");
    return;
  }

  fs.writeFileSync(TOKENS_CSS_PATH, generated, "utf8");
  console.log(`Wrote ${path.relative(REPO_ROOT, TOKENS_CSS_PATH)} (${Buffer.byteLength(generated, "utf8")} bytes)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
