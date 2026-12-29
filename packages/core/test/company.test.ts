import { expect, test } from "vitest";
import {
  archiveCompany,
  companyInputSchema,
  createCompany,
  DEFAULT_RULES,
  initialCompanyDocuments,
  inputProblems,
  isListed,
  readPluginInstalls,
  restoreCompany,
  templateMarkers,
  validateDocument,
} from "../src/index.ts";
import { accepted, company, NOW, refused, session, you } from "./support.ts";

test("arquivar e restaurar são decisões suas, e repetir não gera evento", () => {
  const archived = accepted(archiveCompany(company(), you, NOW));
  expect(archived.company.archivedAt).toBe(NOW);
  expect(isListed(archived.company)).toBe(false);
  expect(archived.events[0]).toMatchObject({
    type: "empresa_arquivada",
    before: { archivedAt: null },
    after: { archivedAt: NOW },
  });
  expect(accepted(archiveCompany(archived.company, you, "2027-01-01T00:00:00.000Z"))).toEqual({
    company: archived.company,
    events: [],
  });
  const restored = accepted(restoreCompany(archived.company, you, NOW));
  expect(isListed(restored.company)).toBe(true);
  expect(restored.events[0]).toMatchObject({ type: "empresa_restaurada" });
  expect(accepted(restoreCompany(company(), you, NOW)).events).toEqual([]);
  refused(archiveCompany(company(), session("A"), NOW), "so_voce");
  refused(restoreCompany(archived.company, session("A"), NOW), "so_voce");
});

test("pasta de empresa arquivada: a recusa diz como trazer de volta", () => {
  const input = companyInputSchema.parse({ name: "Outra", rootPath: "/tmp/exemplo" });
  const refusal = createCompany([company({ archivedAt: NOW })], input, you, NOW);
  refused(refusal, "pasta_ja_usada");
  expect(refusal).toMatchObject({
    message: expect.stringContaining("arquivada"),
    next: expect.stringContaining("/exemplo/configuracao"),
  });
});

test("padrões do cadastro", () => {
  expect(companyInputSchema.parse({ name: "Outra", rootPath: "/tmp/outra" })).toMatchObject({
    track: "completa",
    mainBranch: "main",
    branchPatternEpic: "{tipo}/{codigo}-{slug}",
    branchPatternBug: "hotfix/{slug}",
    commitPattern: "tipo(codigo): assunto",
    hideToolInArtifacts: true,
    bugRequiresCode: false,
    rules: DEFAULT_RULES,
    overview: "",
  });
  expect(
    inputProblems(companyInputSchema, { name: " ", rootPath: "", archivedAt: NOW }).map(
      ({ path }) => path.join("."),
    ),
  ).toEqual(["name", "rootPath", ""]);
  expect(inputProblems(companyInputSchema, { name: "a", rootPath: "/a" })).toEqual([]);
});

test("os três documentos nascem preenchidos, sem marcador de modelo", () => {
  const template = "## Navegador\n\n<preencher: Navegador>\n\n## Dados\n\n<preencher: Dados>\n";
  const blank = initialCompanyDocuments({ overview: " ", rules: "" }, template);
  expect(blank.map(({ type }) => type)).toEqual(["visao-geral", "regras", "guia-testes"]);
  for (const { type, text } of blank) {
    expect(templateMarkers(text)).toEqual([]);
    accepted(validateDocument(type, text));
  }
  const written = initialCompanyDocuments({ overview: "Frota.", rules: "Sem push." }, template);
  expect(written.slice(0, 2).map(({ text }) => text)).toEqual(["Frota.", "Sem push."]);
});

test("lista de plugins do claude: só o flux, e formato estranho é nulo", () => {
  const list = [
    { id: "outro@x", scope: "user", version: "9" },
    { id: "flux@aiflux", scope: "user", version: "0.1.0", enabled: true, installPath: "/x" },
  ];
  expect(readPluginInstalls(JSON.stringify(list))).toEqual([
    { id: "flux@aiflux", scope: "user", version: "0.1.0", enabled: true },
  ]);
  expect(readPluginInstalls('{"a":1}')).toBeNull();
  expect(readPluginInstalls("não é json")).toBeNull();
});
