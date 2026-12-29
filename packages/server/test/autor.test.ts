import { mkdir } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { bug, type Cena, criarCliente, criarEpico, etapa, montarCena } from "./apoio.ts";

let cena: Cena;

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(() => cena.servidor.parar());

type Cabecalhos = Record<string, string>;

function chamar(metodo: string, rota: string, headers: Cabecalhos, corpo = "{}") {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const pedido = request(
      `${cena.servidor.url}${rota}`,
      { method: metodo, headers },
      (resposta) => {
        let body = "";
        resposta.on("data", (parte) => {
          body += parte;
        });
        resposta.on("end", () => resolve({ status: resposta.statusCode ?? 0, body }));
      },
    );
    pedido.on("error", reject);
    pedido.end(metodo === "GET" ? undefined : corpo);
  });
}

const JSON_TYPE = { "Content-Type": "application/json" };
const recusa = async (
  metodo: string,
  rota: string,
  headers: Cabecalhos,
): Promise<[number, string]> => {
  const { status, body } = await chamar(metodo, rota, headers);
  return [status, JSON.parse(body).code];
};

test("sessão tentando o que é só seu recebe 403 e onde fazer na tela", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa("Uma")] });
  await a.criar(`/epicos/${epico}/pendencias`, {
    kind: "decisao",
    title: "Qual?",
    blocks: { scope: "inicio" },
  });
  for (const [rota, corpo] of [
    ["/tarefas/T-1/aprovar", { reason: "x" }],
    ["/tarefas/T-1/devolver", { reason: "x" }],
    ["/tarefas/T-1/descartar", { reason: "x" }],
    ["/tarefas/T-1/restaurar", {}],
    ["/tarefas/T-1/fila", {}],
    ["/tarefas/T-1/transferir-para-global", {}],
    ["/pendencias/P-1/resolver", { answer: "x" }],
    [`/epicos/${epico}/fase/pedir-revisao`, {}],
    [`/epicos/${epico}/fase/aprovar-plano`, {}],
    [`/epicos/${epico}/fase/aprovar-sem-revisao`, { reason: "x" }],
    [`/epicos/${epico}/fase/pedir-ajustes`, { text: "x" }],
    [`/epicos/${epico}/fase/aprovar-conferencia`, {}],
    [`/epicos/${epico}/fase/devolver-conferencia`, { reason: "x" }],
    [`/epicos/${epico}/fase/voltar-para-execucao`, { reason: "x" }],
    [`/epicos/${epico}/fase/iniciar-subida`, {}],
    [`/epicos/${epico}/fase/encerrar`, {}],
    [`/epicos/${epico}/fase/reabrir`, { phase: "executar", reason: "x" }],
    [`/epicos/${epico}/passos/1/feito`, {}],
  ] as const) {
    const erro = await a.recusado("so_voce", "POST", rota, corpo, 403);
    expect(erro.next, rota).toContain("na tela");
  }
  await a.recusado("so_voce", "PATCH", "/empresas/exemplo", { scale: "x" }, 403);
  await a.recusado("so_voce", "PATCH", `/epicos/${epico}`, { track: "simples" }, 403);
  const { tasks } = await voce.ler(`/epicos/${epico}`);
  expect(tasks[0]).toMatchObject({ status: "todo", version: 1 });
});

test("o que é da sessão é recusado quando vem de você", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa("Uma")] });
  await voce.recusado("so_sessao", "POST", "/tarefas/T-1/assumir");
  await voce.recusado("so_sessao", "POST", `/epicos/${epico}/fase/entregar`);
  await voce.recusado("so_sessao", "POST", "/sessoes", { id: "X", cwd: cena.pasta });
});

test("autor ausente, inválido, sem token ou não registrado é recusado", async () => {
  const rota = "/api/empresas/exemplo/epicos";
  const { token } = cena.servidor;
  const com = (autor: string, extra: Cabecalhos = {}) => ({
    ...JSON_TYPE,
    "X-Flux-Actor": autor,
    ...extra,
  });
  expect(await recusa("POST", rota, JSON_TYPE)).toEqual([400, "autor_ausente"]);
  expect(await recusa("POST", rota, com("fulano"))).toEqual([400, "autor_invalido"]);
  expect(await recusa("POST", rota, com("sessao:"))).toEqual([400, "autor_invalido"]);
  expect(await recusa("POST", rota, com("voce"))).toEqual([403, "token_invalido"]);
  expect(await recusa("GET", "/api/empresas", com("voce"))).toEqual([403, "token_invalido"]);
  expect(await recusa("POST", rota, com("voce", { "X-Flux-Token": "a".repeat(64) }))).toEqual([
    403,
    "token_invalido",
  ]);
  expect(await recusa("POST", rota, com("sessao:Z"))).toEqual([403, "sessao_nao_registrada"]);
  expect(await recusa("POST", rota, com("sistema:x"))).toEqual([400, "autor_invalido"]);
  expect(
    await recusa("POST", rota, {
      "Content-Type": "text/plain",
      "X-Flux-Actor": "voce",
      "X-Flux-Token": token,
    }),
  ).toEqual([415, "tipo_de_conteudo"]);
  expect(await cena.voce.ler<unknown[]>("/empresas/exemplo/epicos")).toHaveLength(1);
});

test("endereço ou origem de fora recebe 403, em leitura e escrita", async () => {
  const fora = { Host: "exemplo.com" };
  for (const rota of ["/", "/api/empresas", "/api/saude", "/api/eventos/stream?empresa=exemplo"]) {
    expect(await recusa("GET", rota, fora), rota).toEqual([403, "origem_recusada"]);
  }
  const { host, port } = new URL(cena.servidor.url);
  expect(await recusa("GET", "/api/empresas", { Host: "127.0.0.1:1" })).toEqual([
    403,
    "origem_recusada",
  ]);
  const cabecalhos = {
    ...JSON_TYPE,
    "X-Flux-Actor": "voce",
    "X-Flux-Token": cena.servidor.token,
  };
  for (const origem of ["https://exemplo.com", "null", `https://${host}`]) {
    expect(
      await recusa("POST", "/api/empresas/exemplo/epicos", { ...cabecalhos, Origin: origem }),
    ).toEqual([403, "origem_recusada"]);
  }
  const daTela = { ...cabecalhos, Origin: `http://localhost:${port}`, Host: `localhost:${port}` };
  const { status } = await chamar("POST", "/api/empresas/exemplo/epicos", daTela, '{"title":"X"}');
  expect(status).toBe(201);
});

test("a sessão só responde por ela mesma e só escreve na própria empresa", async () => {
  const { a, voce } = cena;
  await a.recusado("sessao_de_outro", "POST", "/sessoes/B/fim", {}, 403);
  await a.recusado("sessao_de_outro", "POST", "/sessoes", { id: "B", cwd: cena.pasta }, 403);

  const outra = join(cena.servidor.home, "outra");
  await mkdir(outra);
  await voce.criar("/empresas", { name: "Outra", rootPath: outra });
  await voce.criar("/empresas/exemplo/epicos", { title: "Do exemplo" });
  await voce.criar("/empresas/outra/epicos", { title: "Da outra" });
  await a.recusado(
    "sessao_de_outra_empresa",
    "POST",
    "/empresas/outra/epicos",
    { title: "x" },
    403,
  );
  await a.recusado("sessao_de_outra_empresa", "PATCH", "/epicos/EP-1?empresa=outra", {}, 403);
  expect((await a.ler("/epicos/EP-1")).epic.title).toBe("Do exemplo");
  expect((await a.ler("/epicos/EP-1?empresa=outra")).epic.title).toBe("Da outra");
  const ambigua = await voce.recusado("empresa_ambigua", "GET", "/epicos/EP-1", undefined, 400);
  expect(ambigua.message).toMatch(/exemplo.*outra|outra.*exemplo/);
  expect((await criarCliente(cena.servidor, "voce", "outra").ler("/epicos/EP-1")).epic.title).toBe(
    "Da outra",
  );
});

test("encerrar a sessão com tarefa em andamento deixa isso no histórico", async () => {
  const { a, voce } = cena;
  await a.criar("/epicos/EP-0/bugs", bug("Falha antiga", { happensOnMain: true }));
  await a.criar("/tarefas/B-1/assumir");
  expect((await a.criar("/sessoes/A/fim")).session.endedAt).not.toBeNull();
  expect((await a.criar("/sessoes/A/fim")).changed).toBe(false);
  const { events } = await voce.ler("/tarefas/B-1/eventos");
  expect(events[0]).toMatchObject({
    type: "sessao_encerrada",
    summary: "Sessão encerrada com B-1 em andamento",
  });
  const retomada = await a.criar("/sessoes", { id: "A", cwd: cena.pasta });
  expect(retomada.session.endedAt).toBeNull();
});

test("toda chamada da sessão atualiza o último sinal", async () => {
  await cena.servidor.parar();
  let hora = new Date("2026-12-28T12:00:00.000Z");
  cena = await montarCena({ agora: () => hora });
  hora = new Date("2026-12-28T12:05:00.000Z");
  await cena.a.ler("/empresas");
  const lida = async (id: string) =>
    (await cena.voce.ler<{ lastSeenAt: string }>(`/sessoes/${id}`)).lastSeenAt;
  expect(await lida("A")).toBe("2026-12-28T12:05:00.000Z");
  expect(await lida("B")).toBe("2026-12-28T12:00:00.000Z");
});
