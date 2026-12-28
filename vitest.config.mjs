import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["grader/**/*.test.mjs"],
    environment: "node",
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 120000,
    hookTimeout: 120000,
    sequence: { concurrent: false },
    reporters: ["default"],
  },
});
