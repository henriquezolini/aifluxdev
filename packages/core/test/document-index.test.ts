import { expect, test } from "vitest";
import {
  branchOf,
  type DocumentMeta,
  describeReference,
  documentIndex,
  documentName,
  documentNotes,
  documentTitle,
  documentTree,
  filterIndex,
  foldersOf,
  mainDocuments,
  openingDocument,
  removeReference,
  stepNumberOf,
  type TreeNode,
  viewOf,
} from "../src/index.ts";
import { accepted, doc, epic, NOW, refused, session, you } from "./support.ts";

const outline = (nodes: readonly TreeNode[]): unknown[] =>
  nodes.map((node) =>
    node.kind === "pasta"
      ? { [`${node.name} (${node.count})`]: outline(node.children) }
      : node.name,
  );

const from = (path: string, patch: Partial<DocumentMeta> = {}) =>
  doc("anexo", {
    id: path,
    title: path.split("/").slice(1).join("/"),
    description: `Origem: ${path}`,
    ...patch,
  });

test("principais: ordem fixa, nome do tipo e uma linha para todas as rodadas", () => {
  const { main, files } = documentIndex(epic(), [
    doc("roteiro-deploy"),
    doc("conferencia", { id: "c1", round: 1 }),
    doc("plano", { title: "Pedidos: plano completo" }),
    doc("conferencia", { id: "c2", round: 2 }),
    doc("plano-executivo"),
    doc("roteiro-deploy", { id: "do-bug", taskKey: "B-1" }),
  ]);
  expect(main.map(({ label, documents }) => [label, documents.map(({ id }) => id)])).toEqual([
    ["Plano executivo", ["doc-plano-executivo"]],
    ["Plano", ["doc-plano"]],
    ["Conferência", ["c2", "c1"]],
    ["Relatório", []],
    ["Pedido de aprovação", []],
    ["Roteiro de deploy", ["doc-roteiro-deploy"]],
  ]);
  expect(outline(files)).toMatchObject([{ "Tarefas (1)": [{ "B-1 (1)": [expect.any(String)] }] }]);
});

test("principais: a trilha simples não espera o que é de publicação, mas mostra se existir", () => {
  const labels = (documents: DocumentMeta[]) =>
    mainDocuments(epic({ track: "simples" }), documents).map(({ label }) => label);
  expect(labels([])).toEqual(["Plano executivo", "Plano", "Conferência", "Relatório"]);
  expect(labels([doc("roteiro-deploy")])).toContain("Roteiro de deploy");
});

test("abre no plano executivo, senão no primeiro principal escrito", () => {
  const plan = doc("plano");
  const report = doc("relatorio");
  expect(openingDocument(epic(), [report, plan, doc("plano-executivo")])?.type).toBe(
    "plano-executivo",
  );
  expect(openingDocument(epic(), [report, plan])).toBe(plan);
  expect(openingDocument(epic(), [doc("anexo")])).toBeUndefined();
});

test("árvore: pastas pelo caminho de origem, sem a raiz única, pastas antes e números em ordem", () => {
  const tree = documentTree([
    doc("plano", { description: "Origem: pedidos/plano.md" }),
    from("pedidos/notas.md"),
    from("pedidos/consultas/10. por loja.sql"),
    from("pedidos/consultas/2. por dia.sql"),
    from("pedidos/referencias/telas/a.png", { type: "referencia" }),
  ]);
  expect(outline(tree)).toEqual([
    { "consultas (2)": ["2. por dia.sql", "10. por loja.sql"] },
    { "referencias (1)": [{ "telas (1)": ["a.png"] }] },
    "notas.md",
  ]);
});

test("árvore: com mais de uma raiz, todas aparecem", () => {
  const tree = documentTree([from("pedidos/a.md"), from("estoque/b.md")]);
  expect(outline(tree)).toEqual([{ "estoque (1)": ["b.md"] }, { "pedidos (1)": ["a.md"] }]);
});

test("árvore: sem origem vale o título com caminho; sem caminho, pasta do tipo ou da tarefa", () => {
  const tree = documentTree([
    from("pedidos/referencias/a.md", { type: "referencia" }),
    doc("referencia", { id: "r2", title: "referencias/b.md", description: "Editada por você" }),
    doc("referencia", { id: "r3", title: "c.md" }),
    doc("anexo", { id: "a1", title: "solto.csv" }),
    doc("anexo", { id: "t10", title: "dez.sql", taskKey: "T-10" }),
    doc("anexo", { id: "t9", title: "nove.sql", taskKey: "T-9" }),
  ]);
  expect(outline(tree)).toEqual([
    { "Anexos (1)": ["solto.csv"] },
    { "referencias (3)": ["a.md", "b.md", "c.md"] },
    { "Tarefas (2)": [{ "T-9 (1)": ["nove.sql"] }, { "T-10 (1)": ["dez.sql"] }] },
  ]);
  expect(branchOf(tree, "t9")).toEqual(["Tarefas/", "Tarefas/T-9/"]);
  expect(branchOf(tree, "nenhum")).toEqual([]);
});

test("filtro procura nos principais e nos arquivos, sem acento, e guarda as pastas", () => {
  const index = documentIndex(epic(), [
    doc("conferencia", { round: 1 }),
    from("pedidos/consultas/conferência.sql"),
    from("pedidos/consultas/outra.sql"),
    from("pedidos/telas/a.png"),
  ]);
  const found = filterIndex(index, " CONFERENCIA ");
  expect(found.main.map(({ label }) => label)).toEqual(["Conferência"]);
  expect(outline(found.files)).toEqual([{ "consultas (1)": ["conferência.sql"] }]);
  expect(foldersOf(found.files)).toEqual(["consultas/"]);
  expect(outline(filterIndex(index, "telas").files)).toEqual([{ "telas (1)": ["a.png"] }]);
  expect(filterIndex(index, " ")).toEqual(index);
});

test("a descrição importada se separa em resumo, aviso e origem", () => {
  const description = "Fora do padrão. Falta o título.\nConsulta do dia\nOrigem: pedidos/a.md";
  expect(documentNotes({ description })).toEqual({
    summary: "Consulta do dia",
    offStandard: "Falta o título.",
    origin: "pedidos/a.md",
  });
  expect(documentNotes({ description: "Uma\nduas" }).summary).toBe("Uma\nduas");
  expect(documentName(from("pedidos/telas/a.png"))).toBe("a.png");
  expect(documentName(doc("plano", { title: "Entrada/saída" }))).toBe("Entrada/saída");
});

test("título da conferência diz a rodada, salvo quando já tem nome próprio", () => {
  const title = "Conferência";
  expect(documentTitle(doc("conferencia", { title, round: 2 }))).toBe("Conferência, rodada 2");
  expect(documentTitle(doc("conferencia", { title: "Carga", round: 2 }))).toBe("Carga");
  expect(documentTitle(doc("plano", { title: "Plano", round: 2 }))).toBe("Plano");
});

test("só você descreve e remove, e só referência", () => {
  const image = doc("referencia", { title: "tela.png", description: "Tela" });
  const edit = { description: "Tela atual" };
  const changed = accepted(describeReference(image, edit, you, NOW));
  expect(changed.document.description).toBe("Tela atual");
  expect(changed.events).toMatchObject([
    {
      type: "referencia_descrita",
      epicKey: "EP-1",
      summary: 'tela.png: a descrição agora é "Tela atual"',
      before: { description: "Tela" },
    },
  ]);
  expect(accepted(describeReference(image, { description: "Tela" }, you, NOW)).events).toEqual([]);
  expect(accepted(describeReference(image, { description: "" }, you, NOW)).events[0]?.summary).toBe(
    "tela.png ficou sem descrição",
  );
  expect(accepted(removeReference(image, you, NOW)).events).toMatchObject([
    {
      type: "referencia_removida",
      summary: "tela.png removida das referências",
      before: { documentId: image.id, title: "tela.png", description: "Tela" },
      after: null,
    },
  ]);
  refused(describeReference(image, edit, session("A"), NOW), "so_voce");
  refused(removeReference(image, session("A"), NOW), "so_voce");
  expect(refused(describeReference(doc("plano"), edit, you, NOW), "so_referencia").next).toBe(
    "peça a mudança no Claude Code: /flux:mudar EP-1",
  );
  const ofCompany = doc("regras", { epicKey: null });
  expect(refused(removeReference(ofCompany, you, NOW), "so_referencia").next).toMatch(/mudar$/);
});

test("cada extensão abre do jeito certo; o que pode rodar código só é baixado", () => {
  const views = ["md", "png", "webp", "pdf", "sql", "csv", "log", "svg", "html", "xlsx", "exe"];
  expect(views.map((extension) => `${extension} ${viewOf(extension)}`)).toEqual([
    "md markdown",
    "png imagem",
    "webp imagem",
    "pdf pdf",
    "sql texto",
    "csv texto",
    "log texto",
    "svg baixar",
    "html baixar",
    "xlsx baixar",
    "exe baixar",
  ]);
});

test("título de passo do roteiro diz o número", () => {
  expect(stepNumberOf("Passo 12: publicar a api")).toBe(12);
  expect(stepNumberOf("Passo 3")).toBe(3);
  expect(stepNumberOf("Passos seguintes")).toBeNull();
  expect(stepNumberOf("Antes do passo 1")).toBeNull();
});
