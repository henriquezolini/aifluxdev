import { delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const fakes = fileURLToPath(new URL("./test/falsos", import.meta.url));

export default defineConfig({
  ssr: { resolve: { conditions: ["flux-source", "module", "node", "development|production"] } },
  test: {
    name: "server",
    testTimeout: 30_000,
    include: ["test/**/*.test.ts"],
    env: { PATH: `${fakes}${delimiter}${process.env.PATH ?? ""}` },
  },
});
