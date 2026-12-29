import type { EpicDetail, EpicRequest, HomeReport } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { bug, type Cena, criarEpico, montarCena } from "./apoio.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
  await criarEpico(cena);
  for (const title of ["Um?", "Dois?", "Três?", "Quatro?"]) {
    await cena.a.criar("/epicos/EP-1/pendencias", {
      kind: "pergunta",
      title,
      detail: `Sobre ${title}`,
      blocks: { scope: "inicio" },
    });
  }
});
afterEach(() => cena.servidor.parar());

const reason = "Conferido";
const propostas = [
  { pendencyKey: "P-1", action: "juntar", into: "P-2", reason },
  { pendencyKey: "P-2", action: "reescrever", changes: { title: "Dois, e um?" }, reason },
  { pendencyKey: "P-3", action: "responder", answer: "Sim", reason },
  { pendencyKey: "P-4", action: "encerrar", reason },
];
const epico = () => cena.voce.ler<EpicDetail>("/epicos/EP-1");
const inicio = () => cena.voce.ler<HomeReport>("/empresas/exemplo/inicio");
const pedir = async (text = "Revise") =>
  (await cena.voce.criar<{ request: EpicRequest }>("/epicos/EP-1/pedidos", { text })).request;

test("do pedido na tela à aprovação em lote", async () => {
  const { a, voce } = cena;
  expect(await pedir()).toMatchObject({ key: "S-1", status: "aberto", sessionId: null });
  expect((await inicio()).idleRequests).toMatchObject([{ requests: [{ key: "S-1" }] }]);

  const { text } = await a.ler<{ text: string }>("/empresas/exemplo/ordem?nome=pedir&pedido=S-1");
  expect(text).toContain("O pedido S-1, sobre EP-1");
  const atendendo = await inicio();
  expect(atendendo.idleRequests).toEqual([]);
  expect(atendendo.activeSessions).toContainEqual(
    expect.objectContaining({ id: "A", request: { key: "S-1", text: "Revise" } }),
  );

  await a.criar("/pedidos/S-1/responder", { answer: "Quatro propostas", proposals: propostas });
  const respondido = await epico();
  expect(respondido.pendencies.map(({ status }) => status)).toEqual(Array(4).fill("aberta"));
  expect(respondido.nextActions).toContainEqual(
    expect.objectContaining({ code: "ler_pedido", target: { kind: "pedido", ref: "S-1" } }),
  );

  const { answeredAt } = await voce.ler<EpicRequest>("/pedidos/S-1");
  const accepted = ["P-1", "P-2", "P-3"];
  await a.recusado("so_voce", "POST", "/pedidos/S-1/concluir", { accepted, answeredAt }, 403);
  await voce.recusado("mudou", "POST", "/pedidos/S-1/concluir", {
    accepted,
    answeredAt: "2020-01-01T00:00:00.000Z",
  });
  await voce.criar("/pedidos/S-1/concluir", { accepted, answeredAt });
  const fim = await epico();
  expect(fim.pendencies).toMatchObject([
    { key: "P-1", status: "resolvida", answer: "Juntada com P-2. Conferido" },
    { key: "P-2", status: "aberta", title: "Dois, e um?", detail: "Sobre Dois?" },
    { key: "P-3", status: "resolvida", answer: "Sim" },
    { key: "P-4", status: "aberta" },
  ]);
  expect(fim.decisions).toMatchObject([{ key: "D-1", pendencyKey: "P-3", source: "pendencia" }]);
  expect(fim.requests[0]?.proposals.map(({ outcome }) => outcome)).toEqual([
    "aplicada",
    "aplicada",
    "aplicada",
    "recusada",
  ]);
  expect(fim.nextActions.map(({ code }) => code)).not.toContain("ler_pedido");
});

test("proposta inválida não grava nada, e pendência respondida no meio não é tocada", async () => {
  const { a, voce } = cena;
  await pedir();
  await a.recusado("proposta_invalida", "POST", "/pedidos/S-1/responder", {
    answer: "x",
    proposals: [{ pendencyKey: "P-9", action: "encerrar", reason }],
  });
  expect((await epico()).requests[0]?.status).toBe("aberto");
  await voce.recusado("so_sessao", "POST", "/pedidos/S-1/responder", { answer: "x" });
  await a.criar("/pedidos/S-1/responder", { answer: "x", proposals: propostas });
  await voce.criar("/pendencias/P-4/resolver", { answer: "Minha resposta" });
  const { answeredAt } = await voce.ler<EpicRequest>("/pedidos/S-1");
  await voce.criar("/pedidos/S-1/concluir", { accepted: ["P-3", "P-4"], answeredAt });
  const { pendencies, requests } = await epico();
  expect(pendencies[3]).toMatchObject({ answer: "Minha resposta" });
  expect(requests[0]?.proposals.at(-1)?.outcome).toBe("desatualizada");
});

test("retirar, repetir e pedir onde não cabe", async () => {
  const { a, voce } = cena;
  await pedir();
  await a.recusado("so_voce", "POST", "/pedidos/S-1/retirar", {}, 403);
  expect(await voce.criar("/pedidos/S-1/retirar")).toMatchObject({ changed: true });
  expect(await voce.criar("/pedidos/S-1/retirar")).toMatchObject({ changed: false });
  await a.recusado("pedido_encerrado", "POST", "/pedidos/S-1/responder", { answer: "x" });
  await voce.recusado("texto_obrigatorio", "POST", "/epicos/EP-1/pedidos", { text: " " });
  await a.recusado(
    "nao_encontrado",
    "GET",
    "/empresas/exemplo/ordem?nome=pedir&pedido=S-9",
    undefined,
    404,
  );
  const { text } = await a.ler<{ text: string }>("/empresas/exemplo/ordem?nome=pedir&pedido=S-1");
  expect(text).toContain("este pedido já está retirado");
});

test("bugs globais: do pedido ao descarte em lote", async () => {
  const { a, voce } = cena;
  for (const titulo of ["Um", "Dois", "Três"]) {
    await a.criar("/epicos/EP-0/bugs", bug(titulo, { happensOnMain: true }));
  }
  await voce.criar("/epicos/EP-0/pedidos", { text: "Descarte os bugs da v1" });
  const { text } = await a.ler<{ text: string }>("/empresas/exemplo/ordem?nome=pedir&pedido=S-1");
  expect(text).toContain("O pedido S-1, sobre Bugs globais");
  expect(text).toContain("São 3 bugs abertos");
  expect(text).not.toContain("As tarefas:");

  const discards = ["B-1", "B-2", "B-3"].map((bugKey) => ({ bugKey, reason: "Só na v1" }));
  await a.criar("/pedidos/S-1/responder", { answer: "Três são da v1", discards });
  const bugs = async () => (await voce.ler<EpicDetail>("/epicos/EP-0")).tasks;
  expect((await bugs()).map(({ status }) => status)).toEqual(["todo", "todo", "todo"]);
  expect((await inicio()).yours).toContainEqual(
    expect.objectContaining({
      epic: expect.objectContaining({ key: "EP-0" }),
      actions: [expect.objectContaining({ code: "ler_pedido" })],
    }),
  );

  await voce.criar("/tarefas/B-2/fila", { queued: true });
  const { answeredAt } = await voce.ler<EpicRequest>("/pedidos/S-1");
  const accepted = ["B-1", "B-2"];
  await a.recusado("so_voce", "POST", "/pedidos/S-1/concluir", { accepted, answeredAt }, 403);
  await voce.criar("/pedidos/S-1/concluir", { accepted, answeredAt });
  expect((await bugs()).map(({ status }) => status)).toEqual(["discarded", "todo", "todo"]);
  const { discards: fim } = await voce.ler<EpicRequest>("/pedidos/S-1");
  expect(fim.map(({ outcome }) => outcome)).toEqual(["aplicada", "desatualizada", "recusada"]);
  await voce.criar("/tarefas/B-1/restaurar");
  expect((await bugs())[0]?.status).toBe("todo");
});
