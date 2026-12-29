import { defineConfig } from "vitest/config";

export default defineConfig({
  ssr: { resolve: { conditions: ["flux-source", "module", "node", "development|production"] } },
  test: {
    name: "core",
    include: ["test/**/*.test.ts"],
    coverage: {
      enabled: process.argv.includes("--coverage"),
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text"],
      thresholds: { lines: 95 },
    },
  },
});
