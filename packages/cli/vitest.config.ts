import { delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const fakes = fileURLToPath(new URL("../server/test/falsos", import.meta.url));

export default defineConfig({
  ssr: { resolve: { conditions: ["flux-source", "module", "node", "development|production"] } },
  test: {
    name: "cli",
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/compilar.ts"],
    testTimeout: 60_000,
    env: { PATH: `${fakes}${delimiter}${process.env.PATH ?? ""}` },
  },
});
