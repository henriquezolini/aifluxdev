import { defineConfig } from "vitest/config";

export default defineConfig({
  ssr: { resolve: { conditions: ["flux-source", "module", "node", "development|production"] } },
  test: { name: "plugin", include: ["test/**/*.test.ts"] },
});
