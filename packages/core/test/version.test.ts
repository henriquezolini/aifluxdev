import { expect, test } from "vitest";
import manifest from "../package.json" with { type: "json" };
import { VERSION } from "../src/index.ts";

test("VERSION acompanha a versão do package.json", () => {
  expect(VERSION).toBe(manifest.version);
});
