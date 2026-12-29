import { describe, expect, test } from "vitest";
import {
  addReference,
  baseNameOf,
  companyDocumentInputSchema,
  type DocumentBody,
  type DocumentMeta,
  type DocumentOwner,
  documentInputSchema,
  documentPlace,
  draftDocument,
  draftFileName,
  identifyFile,
  MAX_FILE_BYTES,
  opensInBrowser,
  parseInput,
  requireSize,
  resolveDocumentLink,
  rewriteDocumentLinks,
  saveDocument,
  sessionIdSchema,
} from "../src/index.ts";
import { accepted, company, doc, epic, NOW, refused, release, session, you } from "./support.ts";

const bytes = (content: string) => Uint8Array.from(content, (char) => char.charCodeAt(0));
const PNG = bytes("\x89PNG\r\n\x1a\n\0\0");
const ELF = bytes("\x7fELF\x02\x01\x01\0");
const A = session("A");
const inEpic: DocumentOwner = { kind: "epico", epic: epic(), tasks: [] };
const inCompany: DocumentOwner = { kind: "empresa", company: company() };
const file = (name: string, data: Uint8Array): DocumentBody => ({ kind: "arquivo", name, data });
const text = (content: string): DocumentBody => ({
  kind: "texto",
  text: content,
  bytes: content.length,
});

describe("tipo real do arquivo", () => {
  test.each([
    ["a.png", PNG, "png", "image/png"],
    ["a.JPEG", bytes("\xff\xd8\xff\xe0"), "jpg", "image/jpeg"],
    ["a.gif", bytes("GIF89a.."), "gif", "image/gif"],
    ["a.webp", bytes("RIFF\0\0\0\0WEBPVP8 "), "webp", "image/webp"],
    ["a.pdf", bytes("%PDF-1.7\n\0"), "pdf", "application/pdf"],
    [
      "a.xlsx",
      bytes("PK\x03\x04\0\0x xl/workbook.xml"),
      "xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    ["a.svg", bytes('<?xml version="1.0"?><svg/>'), "svg", "image/svg+xml"],
    ["a.md", bytes("# T\xc3\xadtulo\r\n"), "md", "text/markdown"],
    ["a.csv", bytes("nome;pre\xe7o\n"), "csv", "text/csv"],
    ["a.htm", bytes("<p>oi</p>"), "html", "text/html"],
  ])("%s é aceito como referência", (name, data, extension, mime) => {
    expect(accepted(identifyFile("referencia", name, data))).toEqual({ extension, mime });
  });

  test.each(["png", "jpg", "gif", "webp", "pdf", "xlsx", "svg", "md", "txt", "json", "sql"])(
    "executável com extensão .%s é recusado",
    (extension) => {
      refused(identifyFile("referencia", `a.${extension}`, ELF), "conteudo_diferente");
      refused(identifyFile("anexo", `a.${extension}`, ELF), "conteudo_diferente");
    },
  );

  test("imagem com extensão de texto, zip comum e texto sem <svg são recusados", () => {
    refused(identifyFile("referencia", "a.txt", bytes("GIF89a")), "conteudo_diferente");
    refused(identifyFile("referencia", "a.xlsx", bytes("PK\x03\x04 x")), "conteudo_diferente");
    refused(identifyFile("referencia", "a.svg", bytes("texto")), "conteudo_diferente");
    refused(identifyFile("referencia", "a.png", bytes("\x89PN")), "conteudo_diferente");
  });

  test("referência só nos formatos da lista; anexo aceita outros, sem abrir no navegador", () => {
    for (const name of ["a.mp4", "a.exe", "a.log", "sem-extensao", "a.constructor"]) {
      refused(identifyFile("referencia", name, ELF), "formato_nao_aceito");
    }
    refused(identifyFile("anexo", "a.mp4", new Uint8Array()), "arquivo_vazio");
    expect(accepted(identifyFile("anexo", "a.mp4", ELF)).extension).toBe("mp4");
    expect(accepted(identifyFile("anexo", "a.constructor", ELF)).extension).toBe("constructor");
    expect(accepted(identifyFile("anexo", "sem-extensao", ELF))).toEqual({
      extension: "bin",
      mime: "application/octet-stream",
    });
    expect(["png", "pdf", "md"].every(opensInBrowser)).toBe(true);
    expect(["svg", "html", "xlsx", "mp4", "constructor"].some(opensInBrowser)).toBe(false);
  });

  test("o limite é 25 MB", () => {
    expect(MAX_FILE_BYTES).toBe(26_214_400);
    accepted(requireSize(MAX_FILE_BYTES));
    refused(requireSize(MAX_FILE_BYTES + 1), "arquivo_grande");
  });

  test("do nome só fica a última parte, sem caractere de controle", () => {
    expect(baseNameOf("../../etc/tela.png")).toBe("tela.png");
    expect(baseNameOf("C:\\fora\\tela.png")).toBe("tela.png");
    expect(baseNameOf("te\u0000la\u202e.png\n")).toBe("tela.png");
    for (const name of ["", "..", "a/..", "/", "."]) expect(baseNameOf(name)).toBe("");
  });

  test("id de sessão serve de nome de pasta", () => {
    for (const id of ["A", "0f8c-1", "a.b_c"]) {
      expect(sessionIdSchema.safeParse(id).success).toBe(true);
    }
    for (const id of ["", "..", ".x", "a/b", "../a", "a\\b", "a b", "a\n", "x".repeat(201)]) {
      expect(sessionIdSchema.safeParse(id).success).toBe(false);
    }
  });
});

describe("gravar arquivo e documento da empresa", () => {
  const state = (owner: DocumentOwner, documents: DocumentMeta[] = []) => ({
    owner,
    documents,
    id: "novo",
  });

  test("anexo guarda formato e tamanho; versão em outro formato é recusada", () => {
    const save = (body: DocumentBody, documents: DocumentMeta[] = [], type = "anexo" as const) =>
      saveDocument(state(inEpic, documents), { type, title: "Tela", body }, A, NOW);
    const { document } = accepted(save(file("x/tela.png", PNG)));
    expect(document).toMatchObject({ title: "Tela", mime: "image/png", extension: "png" });
    expect(document.versions[0]?.bytes).toBe(PNG.length);
    expect(accepted(save(file("b.png", PNG), [document])).version).toBe(2);
    refused(save(file("b.pdf", bytes("%PDF-1")), [document]), "formato_diferente");
    refused(save(text("texto"), [document]), "formato_diferente");
  });

  test("tipo de texto não aceita arquivo, e texto acima do limite é recusado", () => {
    const save = (type: "plano" | "anexo", body: DocumentBody) =>
      saveDocument(state(inEpic), { type, body }, A, NOW);
    refused(save("plano", file("a.md", bytes("x"))), "arquivo_nao_aceito");
    refused(
      save("anexo", { kind: "texto", text: "x", bytes: MAX_FILE_BYTES + 1 }),
      "arquivo_grande",
    );
  });

  test("cada referência enviada é um documento, mesmo com nome repetido", () => {
    const add = (name: string, documents: DocumentMeta[]) =>
      addReference(state(inEpic, documents), { name, data: PNG, description: "Tela" }, you, NOW);
    const first = accepted(add("../image.png", [])).document;
    expect(first).toMatchObject({ title: "image.png", description: "Tela", type: "referencia" });
    const second = accepted(add("image.png", [first])).document;
    expect(second.title).toBe("image (2).png");
    expect(accepted(add("image.png", [first, second])).document.title).toBe("image (3).png");
    refused(add("..", []), "dados_invalidos");
  });

  test("documento da empresa tem versões e não se mistura com o do épico", () => {
    const save = (type: "regras" | "plano", content: string, documents: DocumentMeta[] = []) =>
      saveDocument(state(inCompany, documents), { type, body: text(content) }, you, NOW);
    const first = accepted(save("regras", "Sem push."));
    expect(first).toMatchObject({
      version: 1,
      document: { epicKey: null, phase: null, round: null, companyId: "exemplo" },
      events: [{ epicKey: null, taskKey: null }],
    });
    expect(accepted(save("regras", "Outra.", [first.document])).version).toBe(2);
    refused(save("plano", "x"), "documento_do_epico");
    refused(save("regras", "<preencher: Git>"), "documento_invalido");
  });

  test("a entrada leva um conteúdo só, e arquivo leva nome", () => {
    const epicInput = (input: object) =>
      parseInput(documentInputSchema, { type: "anexo", ...input });
    accepted(epicInput({ content: "x" }));
    accepted(epicInput({ content: "x", fileName: "a.sql" }));
    accepted(epicInput({ contentBase64: "eA==", fileName: "a.bin" }));
    accepted(epicInput({ draft: "EP-1/anexo.md" }));
    refused(epicInput({}), "dados_invalidos");
    refused(epicInput({ content: "x", draft: "EP-1/anexo.md" }), "dados_invalidos");
    refused(epicInput({ contentBase64: "eA==" }), "dados_invalidos");
    refused(epicInput({ draft: "EP-1/anexo.md", fileName: "a.md" }), "dados_invalidos");
    const companyInput = (input: object) =>
      parseInput(companyDocumentInputSchema, { type: "regras", ...input });
    accepted(companyInput({ content: "x" }));
    refused(companyInput({}), "dados_invalidos");
    refused(companyInput({ content: "x", draft: "y" }), "dados_invalidos");
  });
});

test("rascunho: nome pelo tipo, tarefa e título; só sessão, e só de texto", () => {
  const draft = (
    request: Parameters<typeof draftDocument>[1],
    documents: DocumentMeta[] = [],
    actor: Parameters<typeof draftDocument>[2] = A,
    owner: DocumentOwner = inEpic,
  ) => draftDocument({ owner, documents }, request, actor);
  expect(accepted(draft({ type: "plano" }))).toEqual({
    existing: null,
    name: "EP-1/plano.md",
    saveCommand: "flux doc gravar EP-1 plano",
  });
  expect(accepted(draft({ type: "anexo", title: "../Medição de carga" })).name).toBe(
    "EP-1/anexo-medicao-de-carga.md",
  );
  expect(accepted(draft({ type: "plano" }, [doc("plano")])).existing?.id).toBe("doc-plano");
  expect(accepted(draft({ type: "regras" }, [], A, inCompany))).toMatchObject({
    name: "empresa/regras.md",
    saveCommand: "flux doc empresa gravar regras",
  });
  refused(draft({ type: "plano" }, [], you), "so_sessao");
  refused(draft({ type: "regras" }), "documento_da_empresa");
  const image = doc("anexo", { title: "Tela", extension: "png", mime: "image/png" });
  refused(draft({ type: "anexo", title: "Tela" }, [image]), "rascunho_so_de_texto");
  expect(draftFileName({ type: "roteiro-deploy", taskKey: "B-3", title: "x" })).toBe(
    "roteiro-deploy-b-3.md",
  );
  expect(documentPlace({ epicKey: null, releaseKey: "L-1" })).toBe("L-1");
});

describe("links relativos", () => {
  const plan = doc("plano");
  const other = doc("plano", { id: "plano-2", epicKey: "EP-2" });
  const guide = doc("guia-testes", { id: "guia", epicKey: null });
  const image = doc("anexo", { id: "tela", title: "Tela nova.png", extension: "png" });
  const script = doc("roteiro-deploy", { id: "r3", taskKey: "T-3", title: "Roteiro" });
  const foreign = doc("relatorio", { id: "fora", companyId: "outra" });
  const all = [plan, other, guide, image, script, foreign];

  test.each([
    ["plano.md", "doc-plano"],
    ["./plano.md#deploy", "doc-plano"],
    ["../EP-2/plano.md", "plano-2"],
    ["../empresa/guia-testes.md", "guia"],
    ["Tela%20nova.png", "tela"],
    ["tela-nova-png.png", "tela"],
    ["roteiro-deploy-t-3.md", "r3"],
    ["roteiro-deploy.md", undefined],
    ["relatorio.md", undefined],
    ["../../plano.md", undefined],
    ["../../../etc/passwd", undefined],
    ["a/b/plano.md", undefined],
    ["..", undefined],
    ["%E0%A4%A", undefined],
    ["#deploy", undefined],
    ["/etc/passwd", undefined],
    ["https://exemplo.com/plano.md", undefined],
    ["javascript:plano.md", undefined],
  ])("%s", (href, id) => {
    expect(resolveDocumentLink(plan, href, all)?.id).toBe(id);
  });

  test("documento da mesma tarefa vence o de mesmo nome", () => {
    const [a, b] = ["T-1", "T-2"].map((taskKey) => doc("anexo", { id: taskKey, taskKey }));
    if (!a || !b) throw new Error("faltou documento");
    expect(resolveDocumentLink(a, "anexo.md", [a, b])?.id).toBe("T-1");
    expect(resolveDocumentLink(plan, "anexo.md", [a, b])?.id).toBe("T-2");
  });

  test("só o endereço do link muda; código, link de fora e fim de linha ficam", () => {
    const source = [
      'Veja [o plano](plano.md#deploy "Plano") e ![tela](<Tela nova.png>).\r',
      "Código `[x](plano.md)` e [fora](https://exemplo.com/a.md) e [nada](nada.md).",
      "[ref]: ../EP-2/plano.md",
      "```md\r",
      "[x](plano.md)",
      "```\r",
      "[y]( plano.md )",
    ].join("\n");
    expect(rewriteDocumentLinks(source, plan, all, ({ id }) => `/${id}`)).toBe(
      [
        'Veja [o plano](/doc-plano#deploy "Plano") e ![tela](/tela).\r',
        "Código `[x](plano.md)` e [fora](https://exemplo.com/a.md) e [nada](nada.md).",
        "[ref]: /plano-2",
        "```md\r",
        "[x](plano.md)",
        "```\r",
        "[y]( /doc-plano )",
      ].join("\n"),
    );
  });
});

test("o lote só tem o pedido de aprovação, na pasta e no histórico dele", () => {
  const owner: DocumentOwner = { kind: "lote", release: release() };
  const save = (input: object, documents: DocumentMeta[] = []) =>
    saveDocument(
      { owner, documents, id: "novo" },
      { type: "pedido-aprovacao", body: text("Aprovem."), ...input },
      A,
      NOW,
    );
  const { document, events } = accepted(save({}));
  expect(document).toMatchObject({ epicKey: null, releaseKey: "L-1", phase: null, round: null });
  expect(documentPlace(document)).toBe("L-1");
  expect(events[0]).toMatchObject({
    epicKey: "EP-0",
    summary: "L-1: Pedido de aprovação gravado, versão 1",
    after: { releaseKey: "L-1" },
  });
  expect(accepted(save({}, [document]))).toMatchObject({ version: 2, document: { id: "novo" } });
  const draft = draftDocument({ owner, documents: [document] }, { type: "pedido-aprovacao" }, A);
  expect(accepted(draft).name).toBe("L-1/pedido-aprovacao.md");
  expect(refused(save({ type: "roteiro-deploy" }), "documento_fora_do_lote").next).toContain("B-n");
  refused(save({ taskKey: "B-1" }), "documento_fora_do_lote");
  refused(save({ type: "regras" }), "documento_da_empresa");
});
