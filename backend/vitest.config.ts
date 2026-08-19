import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
    // Test files share one Postgres test DB and one Redis DB index — run
    // them one at a time so they can't race each other's writes.
    fileParallelism: false,
  },
});
