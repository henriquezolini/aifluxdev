import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { renderReadme } from "../scripts/render-readme.ts";

test("o README gravado é o que o código gera", () => {
  const saved = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  expect(saved).toBe(renderReadme());
});
