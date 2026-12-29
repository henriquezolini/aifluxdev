import { expect, test } from "vitest";
import { fill } from "../src/orders/template.ts";

test("valor, bloco, lista e escopo do item", () => {
  const modelo = `Oi {{nome}}{{#se cargo}}, {{cargo}}{{/se}}
{{#cada itens}}
- {{titulo}} de {{nome}}{{#se nova}} nova{{/se}}
{{/cada}}
{{#se vazio}}
some
{{/se}}
fim`;
  const itens = [
    { titulo: "a", nova: true },
    { titulo: "b", nova: false },
  ];
  expect(fill(modelo, { nome: "Ana", cargo: "chefe", itens, vazio: "" })).toBe(
    "Oi Ana, chefe\n- a de Ana nova\n- b de Ana\nfim",
  );
  expect(fill("{{n}}", { n: 0 })).toBe("0");
});

test("o texto que entra não é lido como modelo, e linhas em branco não se acumulam", () => {
  expect(fill("{{texto}}", { texto: "{{outro}} $& $1" })).toBe("{{outro}} $& $1");
  expect(fill("a\n\n{{#se x}}\nb\n{{/se}}\n\nc", { x: false })).toBe("a\n\nc");
});

test.each([
  ["marcador sem valor", "{{falta}}", "falta"],
  ["marcador vazio", "{{vazio}}", "vazio"],
  ["bloco sem valor", "{{#se falta}}x{{/se}}", "falta"],
  ["lista que não é lista", "{{#cada vazio}}x{{/cada}}", "vazio"],
  ["bloco aberto", "{{#se vazio}}x", "vazio"],
  ["fechamento trocado", "{{#se vazio}}x{{/cada}}", "Sobra"],
  ["fechamento sem abertura", "x{{/se}}", "Sobra"],
])("erro: %s", (_nome, modelo, motivo) => {
  expect(() => fill(modelo, { vazio: "" })).toThrow(motivo);
});
