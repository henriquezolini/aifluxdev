import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DocumentMeta } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { renderReadme } from "../scripts/render-readme.ts";
import { BACKUPS_KEPT, backupOfTheDay } from "../src/db/backup.ts";
import { MIGRATIONS_DIR, openDatabase } from "../src/db/database.ts";
import { createLog, MAX_LOG_BYTES } from "../src/logger.ts";
import {
  bug,
  type Cena,
  codigos,
  criarCliente,
  criarEpico,
  documento,
  entregarTarefa,
  etapa,
  iniciarServidorDeTeste,
  levarParaExecucao,
  montarCena,
} from "./apoio.ts";

let cena: Cena;

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(() => cena.servidor.parar());

test("concorrência: duas escritas com a mesma versão, uma passa e a outra recebe mudou", async () => {
  await levarParaExecucao(cena);
  const respostas = await Promise.all([
    cena.a.enviar("PATCH", "/tarefas/T-1", { title: "De A", version: 1 }),
    cena.b.enviar("PATCH", "/tarefas/T-1", { title: "De B", version: 1 }),
  ]);
  expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
  const recusada = respostas.find(({ status }) => status === 409);
  expect(await recusada?.json()).toMatchObject({
    code: "mudou",
    next: "rode flux tarefa ver T-1 e repita.",
  });
  const comandos = await Promise.all([
    cena.a.enviar("POST", "/tarefas/T-1/assumir", { version: 2 }),
    cena.b.enviar("POST", "/tarefas/T-1/assumir", { version: 2 }),
  ]);
  expect(comandos.map(({ status }) => status).sort()).toEqual([200, 409]);
});

test("cem criações em paralelo geram cem chaves distintas e contínuas", async () => {
  const epico = await criarEpico(cena);
  const criadas = await Promise.all(
    Array.from({ length: 100 }, (_, indice) =>
      cena.a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa(`Tarefa ${indice}`)] }),
    ),
  );
  const numeros = criadas.map(({ tasks }) => Number(tasks[0]?.key.slice(2)));
  expect(numeros.sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
});

test("recusa não gasta chave nem grava nada", async () => {
  const epico = await criarEpico(cena);
  await cena.a.recusado("dependencia_invalida", "POST", `/epicos/${epico}/tarefas`, {
    tasks: [etapa("Um"), etapa("Dois", { dependsOn: ["T-50"] })],
  });
  const { tasks } = await cena.a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa("Um")] });
  expect(tasks[0]).toMatchObject({ key: "T-1", order: 1 });
  expect((await cena.voce.ler(`/tarefas/T-1/eventos`)).events).toHaveLength(1);
});

test("bugs: a busca acha por título e descrição, sem acento, com trecho, até cinco", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/bugs`, bug("Relatório não abre", { description: "Erro 500." }));
  await a.criar(
    `/epicos/${epico}/bugs`,
    bug("Tela lenta", { description: "A consulta de veículos demora." }),
  );
  type Candidato = { key: string; excerpt: string; status: string };
  const buscar = (q: string) =>
    voce.ler<Candidato[]>(`/empresas/exemplo/bugs/buscar?q=${encodeURIComponent(q)}`);
  expect((await buscar("relatorio")).map(({ key }) => key)).toEqual(["B-1"]);
  const [porDescricao] = await buscar("veículo");
  expect(porDescricao).toMatchObject({ key: "B-2", status: "todo", situation: "a_fazer" });
  expect(porDescricao?.excerpt).toContain("veículos");
  expect(await buscar('inexistente" OR (')).toEqual([]);
  expect(await buscar("")).toEqual([]);

  await a.editar("/tarefas/B-2", { title: "Mapa lento" });
  expect((await buscar("mapa")).map(({ key }) => key)).toEqual(["B-2"]);
  expect(await buscar("tela")).toEqual([]);
  for (let i = 0; i < 6; i++) await a.criar(`/epicos/${epico}/bugs`, bug(`Mapa ${i}`));
  expect(await buscar("mapa")).toHaveLength(5);
});

test("bugs: o que acontece na principal nasce no EP-0; sem conferir, fica no épico", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa("Uma")] });
  const global = await a.criar(
    `/epicos/${epico}/bugs`,
    bug("Falha antiga", { happensOnMain: true, foundInTaskKey: "T-1" }),
  );
  expect(global.bug).toMatchObject({
    key: "B-1",
    epicKey: "EP-0",
    origin: "global",
    foundInEpicKey: epico,
    foundInTaskKey: "T-1",
    reproduced: "sim",
  });
  const duvida = await a.criar(`/epicos/${epico}/bugs`, bug("Dúvida", { happensOnMain: null }));
  expect(duvida.bug).toMatchObject({ epicKey: epico, reproduced: "nao_conferido" });
  const semEpico = await a.criar("/epicos/EP-0/bugs", bug("Solto", { happensOnMain: null }));
  expect(semEpico.bug).toMatchObject({ epicKey: "EP-0", foundInEpicKey: null });
  const globais = await voce.ler<{ key: string }[]>("/epicos/EP-0/tarefas");
  expect(globais.map(({ key }) => key)).toEqual(["B-1", "B-3"]);

  const naFila = await voce.criar("/tarefas/B-1/fila");
  expect(codigos(naFila)).toEqual(["claude:corrigir_bugs"]);
  expect(await voce.ler("/epicos/EP-0/tarefas?fila=1")).toHaveLength(1);
  await voce.criar("/tarefas/B-1/fila", { queued: false });
  await voce.recusado("fila_so_bug", "POST", "/tarefas/T-1/fila");
});

test("SSE: o cliente recebe a mudança da empresa dele em até 1 s", async () => {
  const controle = new AbortController();
  const resposta = await fetch(`${cena.servidor.url}/api/eventos/stream?empresa=exemplo`, {
    signal: controle.signal,
  });
  expect(resposta.headers.get("content-type")).toContain("text/event-stream");
  const leitor = resposta.body?.pipeThrough(new TextDecoderStream()).getReader();
  let texto = "";
  const lido = (async () => {
    while (!texto.includes("epico_criado")) texto += (await leitor?.read())?.value ?? "";
  })();
  const inicio = performance.now();
  await criarEpico(cena);
  await lido;
  expect(performance.now() - inicio).toBeLessThan(1000);
  const dados = texto.split("\n").find((linha) => linha.startsWith("data: ")) ?? "";
  expect(JSON.parse(dados.slice(6))).toEqual({
    id: expect.any(Number),
    type: "epico_criado",
    epicKey: "EP-1",
    taskKey: null,
  });
  controle.abort();
  await cena.voce.recusado("nao_encontrado", "GET", "/eventos/stream?empresa=x", undefined, 404);
});

test("documento: versões gravadas em arquivo, lidas de volta, e inválido recusado", async () => {
  const { a, voce, servidor } = cena;
  const epico = await criarEpico(cena);
  const rota = `/epicos/${epico}/documentos`;
  const primeira = documento("plano", "Primeira versão.");
  const segunda = documento("plano", "Segunda versão, com ação.");
  const { document } = await a.criar(rota, primeira);
  expect(await a.criar(rota, segunda)).toMatchObject({ version: 2, document: { id: document.id } });
  const conteudo = async (versao = "") => {
    const resposta = await voce.enviar("GET", `/documentos/${document.id}/conteudo${versao}`);
    expect(resposta.headers.get("content-type")).toContain("text/markdown");
    return resposta.text();
  };
  expect(await conteudo()).toBe(segunda.content);
  expect(await conteudo("?v=1")).toBe(primeira.content);
  const lido = await voce.ler<DocumentMeta>(`/documentos/${document.id}`);
  expect(lido.versions.map(({ n, bytes }) => [n, bytes])).toEqual([
    [1, Buffer.byteLength(primeira.content)],
    [2, Buffer.byteLength(segunda.content)],
  ]);
  const pasta = join(servidor.home, "arquivos", "exemplo", epico, document.id);
  expect((await readdir(pasta)).sort()).toEqual(["v1.md", "v2.md"]);

  const invalido = await a.recusado("documento_invalido", "POST", rota, {
    type: "relatorio",
    content: "## Em resumo\n\ntexto\n",
  });
  for (const titulo of ["O que foi feito", "Como foi testado", "O que falta"]) {
    expect(invalido.message).toContain(titulo);
  }
  for (const id of ["nada", "..%2F..%2Fflux.db"]) {
    await voce.recusado("nao_encontrado", "GET", `/documentos/${id}/conteudo`, undefined, 404);
  }
  await voce.recusado(
    "nao_encontrado",
    "GET",
    `/documentos/${document.id}/conteudo?v=9`,
    undefined,
    404,
  );
});

test("empresa: a pasta tem de existir, e resolver acha a mais específica", async () => {
  const { voce, pasta, servidor } = cena;
  const criar = (name: string, rootPath: string) => ["/empresas", { name, rootPath }] as const;
  await voce.recusado("pasta_inexistente", "POST", ...criar("X", join(pasta, "nada")));
  await voce.recusado("pasta_inexistente", "POST", ...criar("X", "relativa"));
  await writeFile(join(pasta, "arquivo"), "");
  await voce.recusado("pasta_inexistente", "POST", ...criar("X", join(pasta, "arquivo")));
  await voce.recusado("pasta_ja_usada", "POST", ...criar("X", pasta));
  await mkdir(join(pasta, "dentro", "repo"), { recursive: true });
  await mkdir(join(servidor.home, "empresa-vizinha"));
  await voce.criar(...criar("Dentro", join(pasta, "dentro")));
  await symlink(join(pasta, "dentro"), join(servidor.home, "atalho"));

  const resolver = (cwd: string) =>
    voce.ler<{ id: string }>(`/empresas/resolver?cwd=${encodeURIComponent(cwd)}`);
  expect((await resolver(pasta)).id).toBe("exemplo");
  expect((await resolver(join(pasta, "outro"))).id).toBe("exemplo");
  expect((await resolver(join(pasta, "dentro", "repo"))).id).toBe("dentro");
  expect((await resolver(join(servidor.home, "atalho", "repo"))).id).toBe("dentro");
  const vizinha = `/empresas/resolver?cwd=${encodeURIComponent(join(servidor.home, "empresa-vizinha"))}`;
  await voce.recusado("nao_encontrado", "GET", vizinha, undefined, 404);
  const epicos = await voce.ler<{ key: string; kind: string }[]>("/empresas/dentro/epicos");
  expect(epicos).toMatchObject([{ key: "EP-0", kind: "global", title: "Bugs globais" }]);
});

test("épico criado por sessão liga a sessão a ele", async () => {
  await cena.a.criar("/empresas/exemplo/epicos", { title: "Da sessão" });
  expect(await cena.voce.ler("/sessoes/A")).toMatchObject({ epicKey: "EP-1", role: "planejar" });
});

test("migrações: banco do zero, segunda partida não reaplica, e os dados ficam", async () => {
  const home = await mkdtemp(join(tmpdir(), "flux-teste-"));
  try {
    const aplicadas = () => {
      const banco = new DatabaseSync(join(home, "flux.db"));
      const linhas = banco.prepare("SELECT * FROM schema_migrations").all();
      const [modo] = banco.prepare("PRAGMA journal_mode").all();
      banco.close();
      return { linhas, modo };
    };
    const primeiro = await iniciarServidorDeTeste({ home });
    await primeiro.parar();
    const antes = aplicadas();
    expect(antes.linhas).toMatchObject([
      { name: "001-inicial.sql" },
      { name: "002-documentos.sql" },
      { name: "003-empresa-arquivada.sql" },
      { name: "004-referencia-removida.sql" },
      { name: "005-importacao.sql" },
      { name: "006-oraculo.sql" },
      { name: "007-agente.sql" },
      { name: "008-pedidos.sql" },
      { name: "009-descartes.sql" },
      { name: "010-comentarios-de-pr.sql" },
    ]);
    expect(antes.modo).toMatchObject({ journal_mode: "wal" });
    const segundo = await iniciarServidorDeTeste({ home });
    await segundo.parar();
    expect(aplicadas()).toEqual(antes);
    const hoje = new Date();
    const dia = [hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate()]
      .map((parte) => String(parte).padStart(2, "0"))
      .join("-");
    expect(await readdir(join(home, "backups"))).toEqual([`flux-${dia}.db`]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("migração nova copia o banco antes, e a que falha é desfeita", async () => {
  const home = await mkdtemp(join(tmpdir(), "flux-teste-"));
  try {
    const pasta = join(home, "migracoes");
    await mkdir(pasta);
    await writeFile(join(pasta, "001-a.sql"), "CREATE TABLE a (x); INSERT INTO a VALUES (1);");
    openDatabase(home, pasta).close();
    expect(await readdir(join(home, "backups"))).toEqual([]);

    await writeFile(join(pasta, "002-b.sql"), "UPDATE a SET x = 2; SELECT nada FROM b;");
    expect(() => openDatabase(home, pasta)).toThrow("002-b.sql falhou");
    await writeFile(join(pasta, "002-b.sql"), "UPDATE a SET x = 2;");
    const db = openDatabase(home, pasta);
    expect(db.get("SELECT x FROM a")).toEqual({ x: 2 });
    db.close();
    const copia = new DatabaseSync(join(home, "backups", "antes-da-migracao-002.db"));
    expect(copia.prepare("SELECT x FROM a").get()).toEqual({ x: 1 });
    copia.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("banco de antes dos agentes: a tarefa já assumida continua com a conversa", async () => {
  const home = await mkdtemp(join(tmpdir(), "flux-teste-"));
  try {
    const antiga = await montarCena({ home });
    await levarParaExecucao(antiga, [etapa("Um"), etapa("Final", { isFinalValidation: true })]);
    await antiga.a.criar("/tarefas/T-1/assumir");
    await antiga.servidor.parar();
    const banco = new DatabaseSync(join(home, "flux.db"));
    banco.exec("ALTER TABLE tasks DROP COLUMN agent");
    banco.exec("DROP TABLE requests");
    banco.exec("ALTER TABLE pull_requests DROP COLUMN comments");
    banco.exec("ALTER TABLE companies DROP COLUMN github_account");
    banco.exec("DELETE FROM schema_migrations WHERE name >= '007'");
    banco.close();

    const novo = await iniciarServidorDeTeste({ home });
    const a = criarCliente(novo, "sessao:A");
    const { task, changed } = await a.criar("/tarefas/T-1/assumir");
    expect(changed).toBe(false);
    expect(task).toMatchObject({ status: "doing", agent: null, ownerSessionId: "A" });
    await a.criar("/tarefas/T-2/assumir", { agent: "ana" });
    await entregarTarefa(a, "T-1");
    await novo.parar();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("backup: um por dia, com os dados, e só os 14 últimos ficam", async () => {
  const home = await mkdtemp(join(tmpdir(), "flux-teste-"));
  const db = openDatabase(home, MIGRATIONS_DIR);
  try {
    await writeFile(join(home, "backups", "antes-da-migracao-010.db"), "");
    for (let dia = 1; dia <= 16; dia++) backupOfTheDay(db, home, new Date(2026, 0, dia, 12));
    const caminho = backupOfTheDay(db, home, new Date(2026, 0, 16, 18));
    const nomes = (await readdir(join(home, "backups"))).sort();
    expect(nomes).toHaveLength(BACKUPS_KEPT + 1);
    expect(nomes).toContain("antes-da-migracao-010.db");
    expect(nomes[1]).toBe("flux-2026-01-03.db");
    const copia = new DatabaseSync(caminho);
    expect(copia.prepare("SELECT count(*) AS n FROM schema_migrations").get()).toEqual({ n: 10 });
    copia.close();
  } finally {
    db.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("log: uma linha por escrita, nenhuma por leitura, e gira em 5 MB", async () => {
  const { servidor, voce } = cena;
  const caminho = join(servidor.home, "painel.log");
  await criarEpico(cena);
  await voce.ler("/empresas");
  const linhas = readFileSync(caminho, "utf8").trim().split("\n");
  expect(linhas.at(-1)).toMatch(/^\S+Z POST \/api\/empresas\/exemplo\/epicos 201 voce$/);
  expect(linhas.join("\n")).not.toContain("GET");
  expect(linhas.join("\n")).not.toContain(servidor.token);

  await writeFile(caminho, "x".repeat(MAX_LOG_BYTES));
  createLog(servidor.home, () => "agora")("linha\nquebrada");
  expect(readFileSync(caminho, "utf8")).toBe("agora linha quebrada\n");
  expect((await stat(`${caminho}.1`)).size).toBe(MAX_LOG_BYTES);
  expect(existsSync(`${caminho}.2`)).toBe(false);
});

test("o README gravado é o que o registro de rotas gera", () => {
  const gravado = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  expect(gravado).toBe(renderReadme());
});
