import { expect, test } from "vitest";
import { isMeaningfulEvidence } from "../src/index.ts";
import { EVIDENCE } from "./support.ts";

const text39 = "GET /v1/itens devolveu 200 com 3 itens.";

test.each([
  "",
  "ok",
  "Testado.",
  "funciona conforme esperado",
  text39,
  `${text39}          `,
  "GET /v1/itens          devolveu 200",
  "OK, testado, funciona conforme esperado, passou.",
  "Está tudo certo, foi testado e validado, funcionou muito bem",
  "ok ok ok ok ok ok ok ok ok ok ok ok ok ok ok ok ok",
])("regra 4a: recusa a evidência %j", (text) => {
  expect(isMeaningfulEvidence(text)).toBe(false);
});

test.each([EVIDENCE, `${text39}!`])("regra 4a: aceita a evidência %j", (text) => {
  expect(isMeaningfulEvidence(text)).toBe(true);
});

test("regra 4a: o texto de limite tem 39 caracteres", () => {
  expect(text39).toHaveLength(39);
});
