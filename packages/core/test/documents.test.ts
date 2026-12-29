import { describe, expect, test } from "vitest";
import { DOC_SPECS, DOC_TYPES, type DocType, validateDocument } from "../src/index.ts";
import { slugify } from "../src/text.ts";
import { accepted, expectActionableRefusals, refused } from "./support.ts";

const example = (type: DocType) =>
  `# Documento\n\n${DOC_SPECS[type].requiredHeadings
    .map((title) => `## ${title}\n\nConteúdo.`)
    .join("\n\n")}`;

test.each(DOC_TYPES)("aceita um exemplo válido de %s e recusa o vazio", (type) => {
  accepted(validateDocument(type, example(type)));
  refused(validateDocument(type, " \n\t\n"), "documento_vazio");
});

test("título faltando é listado, e só ele", () => {
  for (const type of DOC_TYPES) {
    for (const title of DOC_SPECS[type].requiredHeadings) {
      const { message } = refused(
        validateDocument(type, example(type).replace(`## ${title}\n`, "")),
        "documento_invalido",
      );
      expect(message).toContain(`Falta o título: "## ${title}".`);
    }
  }
});

describe("títulos", () => {
  const plan = example("plano");
  const verdict = example("conferencia");

  test("aceita numeração na frente, texto depois, e ignora acento e caixa", () => {
    accepted(validateDocument("conferencia", verdict.replace("## Veredito", "## 1. Veredito")));
    accepted(validateDocument("conferencia", verdict.replace("## Veredito", "## 1.2) VEREDITO")));
    accepted(
      validateDocument(
        "plano",
        plan.replace("## Situação atual", "## Situação atual (17/12/2026)"),
      ),
    );
    accepted(validateDocument("plano", plan.replace("## Solução", "## solucao")));
    accepted(validateDocument("plano", plan.replaceAll("\n", "\r\n")));
  });

  test("outro nível, bloco de código e prefixo parecido não contam", () => {
    refused(
      validateDocument("plano", plan.replace("## Impacto", "### Impacto")),
      "documento_invalido",
    );
    refused(
      validateDocument("plano", plan.replace("## Impacto", "```\n## Impacto\n```")),
      "documento_invalido",
    );
    const guide = example("roteiro-deploy");
    refused(
      validateDocument("roteiro-deploy", guide.replace("## Passo 1", "## Passo 10")),
      "documento_invalido",
    );
    accepted(
      validateDocument("roteiro-deploy", guide.replace("## Passo 1", "## Passo 1: migração")),
    );
  });
});

describe("marcador de modelo", () => {
  const withText = (text: string) => validateDocument("anexo", `Texto.\n\n${text}\n`);

  test.each(["<nome>", "<título do épico>", "<a definir>", "<link do PR>", "`<comando>`"])(
    "recusa %s",
    (marker) => {
      const { message } = refused(withText(marker), "documento_invalido");
      expect(message).toContain(marker.replaceAll("`", ""));
    },
  );

  test.each([
    "linha<br>outra<br/>e<br />fim",
    '<a href="https://exemplo.com">link</a>',
    "<details open><summary>Mais</summary></details>",
    "<https://exemplo.com/a> e <time@exemplo.com>",
    "<!-- nota -->",
    "se a < b e c > d",
    "```ts\nconst x: Array<T> = [];\n```",
    "~~~\n<nome>\n```\n<outro>\n~~~",
    "- item\n  ```\n  <nome>\n  ```",
    "````\n```\n<nome>\n```\n````",
  ])("não recusa %j", (text) => {
    accepted(withText(text));
  });

  test("marcador depois de um bloco fechado é visto", () => {
    refused(withText("```\ncódigo\n```\n\n<nome>"), "documento_invalido");
    refused(withText("```código``` e <nome>"), "documento_invalido");
  });

  test("a recusa traz o comando com a referência", () => {
    expect(refused(validateDocument("plano", "<x>", "EP-3"), "documento_invalido").next).toContain(
      "flux doc gravar EP-3 plano",
    );
    expect(refused(validateDocument("regras", ""), "documento_vazio").next).toContain(
      "flux doc empresa gravar regras",
    );
  });
});

test("especificação dos tipos", () => {
  const multiple = DOC_TYPES.filter((type) => DOC_SPECS[type].multiple);
  expect(multiple).toEqual(["conferencia", "referencia", "anexo"]);
  const ofCompany = DOC_TYPES.filter((type) => DOC_SPECS[type].maxPerEpic === 0);
  expect(ofCompany).toEqual(["visao-geral", "regras", "guia-testes"]);
});

test("slugify corta em palavra inteira", () => {
  expect(slugify("  Ação: já! ")).toBe("acao-ja");
  expect(slugify("a".repeat(50))).toHaveLength(40);
  expect(slugify("um dois tres", 9)).toBe("um-dois");
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(40));
