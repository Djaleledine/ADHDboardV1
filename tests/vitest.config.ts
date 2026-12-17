import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    benchmark: {
      include: ["tests/benchmarks/**/*.bench.ts"],
    },
    environment: "node",
  },
  resolve: {
    alias: {
      "@velocanvas/sync": path.resolve(__dirname, "../packages/sync/src/index.ts"),
    },
  },
});
