import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const webPkgPath = path.join(repoRoot, "apps", "web", "package.json");
const outDir = path.join(repoRoot, "apps", "web", "public", "pdfjs");
const outFile = path.join(outDir, "pdf.worker.min.mjs");

const require = createRequire(webPkgPath);

function resolvePdfWorker() {
  try {
    return require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
  } catch {
    const rootRequire = createRequire(path.join(repoRoot, "package.json"));
    return rootRequire.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
  }
}

try {
  const srcFile = resolvePdfWorker();
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(srcFile, outFile);
  console.log(`[copy-pdf-worker] Copied ${srcFile} -> ${outFile}`);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  if (fs.existsSync(outFile)) {
    console.warn(`[copy-pdf-worker] Keeping existing ${outFile} (${message})`);
  } else {
    console.error(`[copy-pdf-worker] Failed to locate pdfjs-dist worker: ${message}`);
    process.exitCode = 1;
  }
}
