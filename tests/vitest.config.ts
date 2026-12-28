import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    benchmark: {
      include: ["tests/benchmarks/**/*.bench.ts"],
    },
    environment: "node",
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
  resolve: {
    alias: {
      "@velocanvas/sync": path.resolve(__dirname, "../packages/sync/src/index.ts"),
      "@velocanvas/db": path.resolve(__dirname, "../packages/db/src/index.ts"),
      "@": path.resolve(__dirname, "../apps/web/src"),
    },
  },
});
