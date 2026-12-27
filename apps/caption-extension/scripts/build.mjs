import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "dist");

await mkdir(outDir, { recursive: true });

const common = {
  bundle: true,
  minify: false,
  sourcemap: true,
  target: ["es2022"],
  platform: "browser",
  logLevel: "info",
};

// Content scripts and popup execute in classic script / isolated-world contexts,
// so emit self-contained IIFE bundles with zero top-level imports.
await Promise.all([
  build({
    ...common,
    entryPoints: [path.join(rootDir, "src/content-meet.ts")],
    outfile: path.join(outDir, "content-meet.js"),
    format: "iife",
  }),
  build({
    ...common,
    entryPoints: [path.join(rootDir, "src/content-teams.ts")],
    outfile: path.join(outDir, "content-teams.js"),
    format: "iife",
  }),
  build({
    ...common,
    entryPoints: [path.join(rootDir, "src/content-velocanvas.ts")],
    outfile: path.join(outDir, "content-velocanvas.js"),
    format: "iife",
  }),
  build({
    ...common,
    entryPoints: [path.join(rootDir, "src/popup.ts")],
    outfile: path.join(outDir, "popup.js"),
    format: "iife",
  }),
  // Service worker is declared with "type": "module" in manifest.json.
  build({
    ...common,
    entryPoints: [path.join(rootDir, "src/background.ts")],
    outfile: path.join(outDir, "background.js"),
    format: "esm",
  }),
]);
