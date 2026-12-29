import { expect, test } from "vitest";
import { ok, refuse } from "../src/index.ts";

test("ok carrega o valor e refuse carrega código, mensagem e próximo passo", () => {
  expect(ok(3)).toEqual({ ok: true, value: 3 });
  expect(refuse("codigo", "Impedido.", "flux proximo")).toEqual({
    ok: false,
    code: "codigo",
    message: "Impedido.",
    next: "flux proximo",
  });
});
