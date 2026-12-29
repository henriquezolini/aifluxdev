import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DOC_SPECS,
  DOC_TYPES,
  type DocumentMeta,
  MAX_FILE_BYTES,
  validateDocument,
} from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { MAX_JSON_BYTES } from "../src/http/body.ts";
import { readTemplate } from "../src/storage/document-files.ts";
import {
  bug,
  type Cena,
  criarCliente,
  criarEpico,
  documento,
  iniciarServidorDeTeste,
  montarCena,
} from "./apoio.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
});
afterEach(() => cena.servidor.parar());

const hash = (dados: Uint8Array) => createHash("sha256").update(dados).digest("hex");
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), randomBytes(2000)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(2000)]);
const ELF = Buffer.concat([Buffer.from("7f454c46020101", "hex"), Buffer.alloc(100)]);
const DOCUMENTOS = "/epicos/EP-1/documentos";
const REFERENCIAS = "/epicos/EP-1/referencias";

type Rascunho = { path: string; draft: string; from: string };
const baixar = (id: string, busca = "") =>
  fetch(`${cena.servidor.url}/api/documentos/${id}/conteudo${busca}`);
const bytesDe = async (id: string) => Buffer.from(await (await baixar(id)).arrayBuffer());
const erroDe = async (resposta: Response) => {
  const { code } = (await resposta.json()) as { code: string };
  return [resposta.status, code];
};
const enviar = (nome: string, dados: Uint8Array, descricao = "") =>
  cena.voce.enviarArquivo(REFERENCIAS, dados, {
    "X-Flux-Filename": encodeURIComponent(nome),
    "X-Flux-Descricao": encodeURIComponent(descricao),
  });
const pastaDaSessao = (id = "A") => join(cena.servidor.home, "rascunhos", id);
const gravarRascunho = (draft: string, codigo: string, status: number) =>
  cena.a.recusado(codigo, "POST", DOCUMENTOS, { type: "anexo", draft }, status);

test("rascunho: nasce do modelo, é gravado, some, e o próximo nasce da última versão", async () => {
  const { a, voce } = cena;
  await criarEpico(cena);
  const aberto = await a.criar<Rascunho>(`${DOCUMENTOS}/rascunho`, { type: "plano" });
  expect(aberto).toEqual({
    path: join(pastaDaSessao(), "EP-1", "plano.md"),
    draft: "EP-1/plano.md",
    from: "modelo",
    saveCommand: "flux doc gravar EP-1 plano",
  });
  const pedido = { type: "plano", draft: aberto.draft };
  const vazio = await a.recusado("documento_invalido", "POST", DOCUMENTOS, pedido);
  expect(vazio.message).toContain("Marcador de modelo");
  expect(existsSync(aberto.path)).toBe(true);

  const texto = documento("plano", "Com ação.").content;
  await writeFile(aberto.path, texto);
  expect(await a.criar(`${DOCUMENTOS}/rascunho`, { type: "plano" })).toMatchObject({
    from: "rascunho",
  });
  expect(await readFile(aberto.path, "utf8")).toBe(texto);
  const { document, version, nextActions } = await a.criar(DOCUMENTOS, pedido);
  expect(version).toBe(1);
  expect(nextActions).not.toEqual([]);
  expect((await bytesDe(document.id)).toString()).toBe(texto);
  expect(existsSync(aberto.path)).toBe(false);
  await a.recusado("rascunho_inexistente", "POST", DOCUMENTOS, pedido, 404);

  const seguinte = await a.criar<Rascunho>(`${DOCUMENTOS}/rascunho`, { type: "plano" });
  expect(seguinte).toEqual({ ...aberto, from: "versao" });
  expect(await readFile(seguinte.path, "utf8")).toBe(texto);
  expect((await stat(seguinte.path)).mode & 0o777).toBe(0o600);
  expect(
    await voce.ler<DocumentMeta & { path: string }>(`/documentos/${document.id}`),
  ).toMatchObject({
    path: join(cena.servidor.home, "arquivos", "exemplo", "EP-1", document.id, "v1.md"),
  });
  await voce.recusado("so_sessao", "POST", `${DOCUMENTOS}/rascunho`, { type: "plano" }, 409);
  await voce.recusado("rascunho_so_da_sessao", "POST", DOCUMENTOS, pedido);
});

test("rascunho por título e por tarefa tem o próprio arquivo", async () => {
  const { a } = cena;
  await criarEpico(cena);
  await a.criar("/epicos/EP-0/bugs", bug("Falha", { happensOnMain: true }));
  const abrir = async (rota: string, corpo: object) =>
    (await a.criar<Rascunho>(`${rota}/rascunho`, corpo)).draft;
  expect(await abrir(DOCUMENTOS, { type: "anexo", title: "../../Medição" })).toBe(
    "EP-1/anexo-medicao.md",
  );
  const bugs = "/epicos/EP-0/documentos";
  expect(await abrir(bugs, { type: "roteiro-deploy", taskKey: "B-1" })).toBe(
    "EP-0/roteiro-deploy-b-1.md",
  );
  await a.recusado("tarefa_obrigatoria", "POST", `${bugs}/rascunho`, { type: "roteiro-deploy" });
});

test("rascunho: caminho que sai da pasta da sessão é recusado, e nada é gravado", async () => {
  const { a, b, servidor } = cena;
  await criarEpico(cena);
  const doA = await a.criar<Rascunho>(`${DOCUMENTOS}/rascunho`, { type: "anexo" });
  const doB = await b.criar<Rascunho>(`${DOCUMENTOS}/rascunho`, { type: "anexo" });
  await writeFile(doA.path, "segredo de A");
  await writeFile(doB.path, "segredo de B");
  const fora = join(servidor.home, "fora.md");
  await writeFile(fora, "segredo de fora");
  const pasta = pastaDaSessao();
  await symlink(fora, join(pasta, "EP-1", "arquivo.md"));
  await symlink(doB.path, join(pasta, "EP-1", "do-b.md"));
  await symlink(pastaDaSessao("B"), join(pasta, "pasta-b"));
  await symlink(servidor.home, join(pasta, "casa"));
  await mkdir(join(pasta, "EP-1", "pasta.md"));

  for (const draft of [
    "../../fora.md",
    "EP-1/../../../fora.md",
    "../B/EP-1/anexo.md",
    "./EP-1/anexo.md",
    "EP-1/../EP-1/anexo.md",
    "..",
    "",
    "EP-1//anexo.md",
    "EP-1\\anexo.md",
    "EP-1/anexo.md\0",
    fora,
    doA.path,
    doB.path,
    "/etc/passwd",
    "EP-1/anexo.txt",
    "EP-1/arquivo.md",
    "EP-1/do-b.md",
    "EP-1/pasta.md",
    "pasta-b/EP-1/anexo.md",
    "casa/fora.md",
  ]) {
    const { message } = await gravarRascunho(draft, "rascunho_fora_da_sessao", 403);
    expect(message).not.toContain("segredo");
  }
  await gravarRascunho("EP-1/nada.md", "rascunho_inexistente", 404);
  expect(await a.ler<unknown[]>(DOCUMENTOS)).toEqual([]);
  expect(await readFile(fora, "utf8")).toBe("segredo de fora");
  expect(await readFile(doB.path, "utf8")).toBe("segredo de B");

  await rename(pasta, `${pasta}-guardada`);
  await symlink(pastaDaSessao("B"), pasta);
  await gravarRascunho("EP-1/anexo.md", "rascunho_fora_da_sessao", 403);
});

test("abrir rascunho não escreve por link simbólico plantado", async () => {
  const { a, servidor } = cena;
  await criarEpico(cena);
  const abrir = `${DOCUMENTOS}/rascunho`;
  const fora = join(servidor.home, "fora");
  await mkdir(fora);
  await mkdir(pastaDaSessao(), { recursive: true });
  for (const alvo of [fora, join(servidor.home, "nao-existe")]) {
    await symlink(alvo, join(pastaDaSessao(), "EP-1"));
    await a.recusado("rascunho_fora_da_sessao", "POST", abrir, { type: "plano" }, 403);
    await rm(join(pastaDaSessao(), "EP-1"));
  }
  await mkdir(join(pastaDaSessao(), "EP-1"));
  await symlink(join(fora, "plano.md"), join(pastaDaSessao(), "EP-1", "plano.md"));
  await a.recusado("rascunho_fora_da_sessao", "POST", abrir, { type: "plano" }, 403);
  expect(await readdir(fora)).toEqual([]);
});

test("rascunho que não é texto ou passa de 25 MB é recusado", async () => {
  await criarEpico(cena);
  const { path, draft } = await cena.a.criar<Rascunho>(`${DOCUMENTOS}/rascunho`, { type: "anexo" });
  await writeFile(path, Buffer.from([0x61, 0xff, 0xfe]));
  await gravarRascunho(draft, "rascunho_ilegivel", 409);
  await writeFile(path, Buffer.alloc(MAX_FILE_BYTES + 1, "a"));
  await gravarRascunho(draft, "arquivo_grande", 413);
});

test("id de sessão, empresa e épico maliciosos não viram pasta", async () => {
  const { servidor, pasta, voce } = cena;
  for (const id of ["../fora", "..", "a/b", "a\\b", ".oculta"]) {
    const cliente = criarCliente(servidor, `sessao:${id}`);
    await cliente.recusado("dados_invalidos", "POST", "/sessoes", { id, cwd: pasta }, 400);
  }
  for (const id of ["../fora", "..", "a/b", "A"]) {
    const corpo = { id, name: "Fora", rootPath: pasta };
    await voce.recusado("dados_invalidos", "POST", "/empresas", corpo, 400);
  }
  const { store } = servidor;
  const antiga = store.sessions.find("A");
  if (!antiga) throw new Error("a sessão A deveria existir");
  store.sessions.save({ ...antiga, id: "../../fora" });
  await criarEpico(cena);
  const maliciosa = criarCliente(servidor, "sessao:../../fora");
  await maliciosa.recusado(
    "rascunho_fora_da_sessao",
    "POST",
    `${DOCUMENTOS}/rascunho`,
    { type: "plano" },
    403,
  );
  for (const rota of ["..%2F..", "EP-1%2F..%2F..", "%2Fetc"]) {
    await voce.recusado("nao_encontrado", "GET", `/epicos/${rota}/documentos`, undefined, 404);
    await voce.recusado("nao_encontrado", "GET", `/empresas/${rota}/documentos`, undefined, 404);
  }
  expect(existsSync(join(servidor.home, "..", "fora"))).toBe(false);
  expect(existsSync(join(servidor.home, "rascunhos"))).toBe(false);
});

test("anexo binário de 1 MB volta com o mesmo hash, em cada versão", async () => {
  const { a } = cena;
  await criarEpico(cena);
  const versoes = [randomBytes(1024 * 1024), randomBytes(1024 * 1024)];
  let id = "";
  for (const dados of versoes) {
    const { document } = await a.criar(DOCUMENTOS, {
      type: "anexo",
      title: "Carga",
      fileName: "../../carga.dat",
      contentBase64: dados.toString("base64"),
    });
    id = document.id;
  }
  const resposta = await baixar(id, "?v=1");
  expect(hash(Buffer.from(await resposta.arrayBuffer()))).toBe(hash(versoes[0] as Buffer));
  expect(hash(await bytesDe(id))).toBe(hash(versoes[1] as Buffer));
  expect(Object.fromEntries(resposta.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": `attachment; filename="Carga.dat"; filename*=UTF-8''Carga.dat`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  const pasta = join(cena.servidor.home, "arquivos", "exemplo", "EP-1", id);
  expect((await readdir(pasta)).sort()).toEqual(["v1.dat", "v2.dat"]);
});

test("arquivo só em anexo e referência, com base64 válido e conteúdo da extensão", async () => {
  const { a } = cena;
  await criarEpico(cena);
  const corpo = (type: string, fileName: string, dados: Buffer) => ({
    type,
    fileName,
    contentBase64: dados.toString("base64"),
  });
  const recusado = (codigo: string, envio: object, status?: number) =>
    a.recusado(codigo, "POST", DOCUMENTOS, envio, status);
  await recusado("arquivo_nao_aceito", corpo("plano", "plano.md", PNG));
  await recusado("conteudo_diferente", corpo("anexo", "tela.png", ELF));
  await recusado("formato_nao_aceito", corpo("referencia", "video.mp4", ELF));
  await recusado(
    "dados_invalidos",
    { type: "anexo", fileName: "a.bin", contentBase64: "não é base64" },
    400,
  );
  await recusado("arquivo_grande", corpo("anexo", "a.bin", Buffer.alloc(MAX_FILE_BYTES + 1)), 413);
  const { document } = await a.criar(DOCUMENTOS, {
    type: "anexo",
    fileName: "consulta.sql",
    content: "SELECT '<valor>';",
  });
  expect(document).toMatchObject({ title: "consulta.sql", extension: "sql", mime: "text/plain" });
  expect(await a.ler<unknown[]>(DOCUMENTOS)).toHaveLength(1);
});

test("referências: épico sem sessão; PNG, PDF e md voltam com o mesmo hash", async () => {
  await criarEpico(cena);
  const md = Buffer.from("# Pedido\n\n<cliente> e [plano](plano.md)\n");
  const enviados = [
    { nome: "Tela de criação.png", dados: PNG, mime: "image/png", descricao: "protótipo, ação" },
    { nome: "contrato.pdf", dados: PDF, mime: "application/pdf", descricao: "" },
    { nome: "pedido.md", dados: md, mime: "text/markdown; charset=utf-8", descricao: "" },
  ];
  for (const { nome, dados, mime, descricao } of enviados) {
    const resposta = await enviar(nome, dados, descricao);
    expect(resposta.status).toBe(201);
    const { document } = (await resposta.json()) as { document: DocumentMeta };
    expect(document).toMatchObject({
      type: "referencia",
      title: nome,
      description: descricao,
      phase: "planejar",
      deliveredToSessionAt: null,
      versions: [{ n: 1, actor: { kind: "voce" }, bytes: dados.length }],
    });
    const baixado = await baixar(document.id);
    expect(hash(Buffer.from(await baixado.arrayBuffer()))).toBe(hash(dados));
    expect(baixado.headers.get("content-type")).toBe(mime);
    expect(baixado.headers.get("content-disposition")).toMatch(/^inline; /);
  }
  const daSessao = await cena.a.enviarArquivo(REFERENCIAS, PNG, { "X-Flux-Filename": "a.png" });
  expect(daSessao.status).toBe(201);
  expect(await cena.voce.ler<unknown[]>(DOCUMENTOS)).toHaveLength(4);
  const { events } = await cena.voce.ler("/epicos/EP-1/eventos");
  expect(events[0]).toMatchObject({
    type: "documento_gravado",
    actor: { kind: "sessao", sessionId: "A" },
  });
});

test("referências: formato fora da lista e conteúdo trocado são recusados", async () => {
  await criarEpico(cena);
  expect(await erroDe(await enviar("video.mp4", ELF))).toEqual([409, "formato_nao_aceito"]);
  expect(await erroDe(await enviar("tela.png", ELF))).toEqual([409, "conteudo_diferente"]);
  expect(await erroDe(await enviar("notas.md", ELF))).toEqual([409, "conteudo_diferente"]);
  expect(await erroDe(await enviar("tela.png", new Uint8Array()))).toEqual([409, "arquivo_vazio"]);
  expect(await erroDe(await enviar("..", PNG))).toEqual([400, "dados_invalidos"]);
  const quebrado = await cena.voce.enviarArquivo(REFERENCIAS, PNG, { "X-Flux-Filename": "%E0%A" });
  expect(await erroDe(quebrado)).toEqual([400, "dados_invalidos"]);
  expect(await cena.voce.ler<unknown[]>(DOCUMENTOS)).toEqual([]);
  expect(await readdir(join(cena.servidor.home, "arquivos", "exemplo"))).toEqual(["empresa"]);
});

test("referências: 25 MB passa e 26 MB é recusado", async () => {
  await criarEpico(cena);
  const arquivo = (tamanho: number) => {
    const dados = Buffer.alloc(tamanho);
    PNG.copy(dados);
    return dados;
  };
  expect((await enviar("limite.png", arquivo(MAX_FILE_BYTES))).status).toBe(201);
  expect(await erroDe(await enviar("grande.png", arquivo(26 * 1024 * 1024)))).toEqual([
    413,
    "arquivo_grande",
  ]);
  expect(await cena.voce.ler<unknown[]>(DOCUMENTOS)).toHaveLength(1);
});

test("corpo sem fim é cortado no limite, na referência e no JSON", async () => {
  await criarEpico(cena);
  const { url, token } = cena.servidor;
  const enviarSemFim = (rota: string, tipo: string) =>
    new Promise<{ status: number; enviados: number }>((resolve, reject) => {
      const bloco = Buffer.alloc(1024 * 1024, " ");
      let enviados = 0;
      let respondeu = false;
      const pedido = request(
        `${url}/api${rota}`,
        {
          method: "POST",
          headers: {
            "X-Flux-Actor": "voce",
            "X-Flux-Token": token,
            "Content-Type": tipo,
            "X-Flux-Filename": "a.png",
          },
        },
        (resposta) => {
          respondeu = true;
          resolve({ status: resposta.statusCode ?? 0, enviados });
          pedido.destroy();
        },
      );
      pedido.on("error", (erro) => {
        if (!respondeu) reject(erro);
      });
      const escrever = () => {
        if (respondeu) return;
        enviados += bloco.length;
        pedido.write(bloco, () => setImmediate(escrever));
      };
      escrever();
    });
  const folga = 16 * 1024 * 1024;
  const referencia = await enviarSemFim(REFERENCIAS, "application/octet-stream");
  expect(referencia.status).toBe(413);
  expect(referencia.enviados).toBeLessThan(MAX_FILE_BYTES + folga);
  const json = await enviarSemFim(DOCUMENTOS, "application/json");
  expect(json.status).toBe(413);
  expect(json.enviados).toBeLessThan(MAX_JSON_BYTES + folga);
  expect(await cena.voce.ler<unknown[]>(DOCUMENTOS)).toEqual([]);
});

test("referências: nome com ../ fica dentro da pasta do épico, e nome repetido não sobrescreve", async () => {
  await criarEpico(cena);
  const { home } = cena.servidor;
  const antes = await readdir(home);
  const titulos: string[] = [];
  for (const nome of ["../../../tela.png", "..\\..\\tela.png", "/etc/tela.png"]) {
    const { document } = (await (await enviar(nome, PNG)).json()) as { document: DocumentMeta };
    titulos.push(document.title);
  }
  expect(titulos).toEqual(["tela.png", "tela (2).png", "tela (3).png"]);
  expect((await readdir(home)).filter((nome) => !antes.includes(nome))).toEqual([]);
  const arquivos = await readdir(join(home, "arquivos"), { recursive: true, withFileTypes: true });
  const caminhos = arquivos
    .filter((item) => item.isFile() && !item.parentPath.includes("/exemplo/empresa/"))
    .map((item) => relative(home, join(item.parentPath, item.name)));
  expect(caminhos).toHaveLength(3);
  for (const caminho of caminhos) {
    expect(caminho).toMatch(/^arquivos\/exemplo\/EP-1\/[0-9a-f-]{36}\/v1\.png$/);
  }
});

test("referências: as proteções de autor e de origem valem; só o tipo do corpo é livre", async () => {
  await criarEpico(cena);
  const tentar = async (headers: Record<string, string>, rota = REFERENCIAS) =>
    erroDe(await fetch(`${cena.servidor.url}/api${rota}`, { method: "POST", headers, body: PNG }));
  const nome = { "X-Flux-Filename": "a.png" };
  const voce = { "X-Flux-Actor": "voce", "X-Flux-Token": cena.servidor.token };
  expect(await tentar(nome)).toEqual([400, "autor_ausente"]);
  expect(await tentar({ ...nome, "X-Flux-Actor": "voce" })).toEqual([403, "token_invalido"]);
  expect(await tentar({ ...nome, "X-Flux-Actor": "sessao:Z" })).toEqual([
    403,
    "sessao_nao_registrada",
  ]);
  expect(await tentar({ ...nome, ...voce, Origin: "https://exemplo.com" })).toEqual([
    403,
    "origem_recusada",
  ]);
  expect(await tentar({ ...nome, ...voce }, DOCUMENTOS)).toEqual([415, "tipo_de_conteudo"]);
  expect(await tentar({ ...nome, ...voce }, "/epicos/EP-9/referencias")).toEqual([
    404,
    "nao_encontrado",
  ]);
});

test("svg e html são baixados, nunca abertos; título difícil não quebra o cabeçalho", async () => {
  await criarEpico(cena);
  const casos = [
    ['a"; x="\r\nSet-Cookie: b.svg', "<svg onload='alert(1)'/>", "image/svg+xml"],
    ["página.html", "<script>alert(1)</script>", "text/html; charset=utf-8"],
  ] as const;
  for (const [nome, texto, mime] of casos) {
    const resposta = await enviar(nome, Buffer.from(texto));
    const { document } = (await resposta.json()) as { document: DocumentMeta };
    const { headers } = await baixar(document.id);
    expect(headers.get("content-type")).toBe(mime);
    expect(headers.get("content-disposition")).toMatch(/^attachment; filename="[\w. ()-]+"; /);
    expect(headers.get("content-security-policy")).toContain("sandbox");
    expect(headers.get("set-cookie")).toBeNull();
  }
  const { document } = await cena.a.criar(DOCUMENTOS, {
    ...documento("anexo"),
    title: "\ud800 sozinho",
  });
  expect((await baixar(document.id)).status).toBe(200);
  const latin = await enviar("precos.csv", Buffer.from("preço\n", "latin1"));
  const csv = ((await latin.json()) as { document: DocumentMeta }).document;
  expect((await baixar(csv.id)).headers.get("content-type")).toBe("text/csv; charset=windows-1252");
});

test("links relativos viram endereço da API com links=1, e o original não muda", async () => {
  const { a } = cena;
  await criarEpico(cena);
  const plano = (await a.criar(DOCUMENTOS, documento("plano"))).document;
  const tela = ((await (await enviar("tela.png", PNG)).json()) as { document: DocumentMeta })
    .document;
  const guia = await a.criar("/empresas/exemplo/documentos", {
    type: "guia-testes",
    content: "## Ambiente local\n\ndocker\n",
  });
  const texto =
    "[p](plano.md#impacto) ![t](tela.png) [g](../empresa/guia-testes.md) [x](../../../flux.db)";
  const { document } = await a.criar(DOCUMENTOS, { type: "anexo", content: texto });
  const url = (id: string) => `/api/documentos/${id}/conteudo`;
  expect(await (await baixar(document.id)).text()).toBe(texto);
  expect(await (await baixar(document.id, "?links=1")).text()).toBe(
    `[p](${url(plano.id)}#impacto) ![t](${url(tela.id)}) [g](${url(guia.document.id)}) [x](../../../flux.db)`,
  );
  expect(hash(Buffer.from(await (await baixar(tela.id, "?links=1")).arrayBuffer()))).toBe(
    hash(PNG),
  );
});

test("documentos da empresa: rascunho, versões, leitura e recusa entre empresas", async () => {
  const { a, voce, servidor } = cena;
  const rota = "/empresas/exemplo/documentos";
  const aberto = await a.criar<Rascunho>(`${rota}/rascunho`, { type: "guia-testes" });
  expect(aberto).toMatchObject({ draft: "empresa/guia-testes.md", from: "versao" });
  expect(await readFile(aberto.path, "utf8")).toContain("## Armadilhas conhecidas");
  await writeFile(aberto.path, "<preencher: Ambiente local>");
  await a.recusado("documento_invalido", "POST", rota, {
    type: "guia-testes",
    draft: aberto.draft,
  });
  await writeFile(aberto.path, "## Ambiente local\n\ndocker compose up\n");
  const { document } = await a.criar(rota, { type: "guia-testes", draft: aberto.draft });
  expect(document).toMatchObject({
    epicKey: null,
    title: "Guia de testes",
    versions: [{ n: 1 }, { n: 2 }],
  });
  expect(existsSync(join(servidor.home, "arquivos", "exemplo", "empresa", document.id))).toBe(true);
  expect(await voce.criar(rota, { type: "guia-testes", content: "Outro." })).toMatchObject({
    version: 3,
    document: { id: document.id },
  });
  await voce.criar(rota, { type: "regras", content: "Sem push." });
  expect((await voce.ler<DocumentMeta[]>(rota)).map(({ type }) => type)).toEqual([
    "visao-geral",
    "regras",
    "guia-testes",
  ]);
  await a.recusado("documento_do_epico", "POST", rota, documento("plano"));
  await criarEpico(cena);
  await a.recusado("documento_da_empresa", "POST", DOCUMENTOS, documento("regras"));

  const outra = join(servidor.home, "outra");
  await mkdir(outra);
  await voce.criar("/empresas", { id: "outra", name: "Outra", rootPath: outra });
  const deOutra = "/empresas/outra/documentos";
  const regra = { type: "regras", content: "x" };
  await a.recusado("sessao_de_outra_empresa", "POST", deOutra, regra, 403);
  const rascunho = `${deOutra}/rascunho`;
  await a.recusado("sessao_de_outra_empresa", "POST", rascunho, { type: "regras" }, 403);
  expect((await voce.ler<DocumentMeta[]>(deOutra)).map(({ versions }) => versions.length)).toEqual([
    1, 1, 1,
  ]);
});

test("visão geral e regras têm uma fonte só: o documento", async () => {
  const { voce, servidor } = cena;
  const pasta = join(servidor.home, "nova");
  await mkdir(pasta);
  const corpo = { id: "frota", name: "Frota", rootPath: pasta, rules: "Sem push." };
  const invalida = { ...corpo, overview: "<preencher: o que faz>" };
  await voce.recusado("documento_invalido", "POST", "/empresas", invalida);
  await voce.recusado("nao_encontrado", "GET", "/empresas/frota", undefined, 404);
  await voce.recusado("documento_invalido", "POST", "/empresas", {
    ...corpo,
    overview: "Rastreia frota.",
    rules: "<preencher: regras>",
  });
  expect(existsSync(join(servidor.home, "arquivos", "frota"))).toBe(false);
  const { company } = await voce.criar("/empresas", { ...corpo, overview: "Rastreia frota." });
  expect(company).not.toHaveProperty("overview");
  expect(company).not.toHaveProperty("rules");
  const documentos = await voce.ler<DocumentMeta[]>("/empresas/frota/documentos");
  const textos = await Promise.all(documentos.map(async ({ id }) => String(await bytesDe(id))));
  expect(documentos.map(({ type }) => type)).toEqual(["visao-geral", "regras", "guia-testes"]);
  expect(textos.slice(0, 2)).toEqual(["Rastreia frota.", "Sem push."]);
  expect([...(textos[2] ?? "").matchAll(/^## (.+)$/gm)].map(([, titulo]) => titulo)).toEqual([
    "Ambiente local",
    "Como rodar os testes de cada repositório",
    "Navegador",
    "Dados de teste",
    "Armadilhas conhecidas",
  ]);
  await voce.recusado("dados_invalidos", "PATCH", "/empresas/frota", { rules: "x" }, 400);
});

test("migração 002 leva visão geral e regras já gravadas para documentos", async () => {
  const home = await mkdtemp(join(tmpdir(), "flux-teste-"));
  try {
    const banco = new DatabaseSync(join(home, "flux.db"));
    const inicial = new URL("../src/db/migrations/001-inicial.sql", import.meta.url);
    banco.exec(await readFile(inicial, "utf8"));
    banco.exec(`CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT);
      INSERT INTO schema_migrations VALUES ('001-inicial.sql', '');`);
    const inserir = banco.prepare(`INSERT INTO companies VALUES
      (?, ?, ?, ?, '', ?, 'completa', 'main', 0, 'x', 'x', '',
       '{"requiredSections":[],"guidance":"","forbiddenTerms":[]}', 0)`);
    inserir.run("velha", "Velha", "/tmp/velha", "Visão com ação.", "Sem push.");
    inserir.run("vazia", "Vazia", "/tmp/vazia", "", " ");
    banco.close();
    const servidor = await iniciarServidorDeTeste({ home });
    try {
      const voce = criarCliente(servidor, "voce");
      expect(await voce.ler<unknown[]>("/empresas/vazia/documentos")).toEqual([]);
      const documentos = await voce.ler<DocumentMeta[]>("/empresas/velha/documentos");
      const textos = await Promise.all(
        documentos.map(async ({ id }) =>
          (await fetch(`${servidor.url}/api/documentos/${id}/conteudo`)).text(),
        ),
      );
      expect(textos).toEqual(["Visão com ação.", "Sem push."]);
      expect(documentos[0]?.versions[0]?.bytes).toBe(Buffer.byteLength("Visão com ação."));
    } finally {
      await servidor.parar();
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test.each(DOC_TYPES)("modelo de %s: recusado vazio, aceito preenchido", (tipo) => {
  const modelo = readTemplate(tipo);
  expect(validateDocument(tipo, modelo).ok).toBe(false);
  expect(validateDocument(tipo, modelo.replace(/<preencher: .*>/g, "Texto.")).ok).toBe(true);
  for (const titulo of DOC_SPECS[tipo].requiredHeadings) expect(modelo).toContain(`## ${titulo}`);
  for (const secao of modelo.split(/^## /m).slice(1)) {
    expect(secao).toMatch(/^.+\n\n<!-- .{20,} -->\n/);
  }
});
