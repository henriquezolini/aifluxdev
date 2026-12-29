import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Task } from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  bug,
  type Cena,
  codigos,
  darVeredito,
  documento,
  EVIDENCIA,
  entregarExecucao,
  entregarTarefa,
  etapa,
  levarParaExecucao,
  montarCena,
  registrarPr,
} from "./apoio.ts";

let cena: Cena;
let comentarios: string;
let enviadas: string;
let pr: string;

const fala = (databaseId: number, login: string, body: string) => ({
  databaseId,
  author: { login, __typename: "User" },
  body,
  url: `https://github.com/exemplo/api/pull/1#r${databaseId}`,
  createdAt: `2026-05-04T09:0${databaseId}:00Z`,
});
const noGitHub = (linhas: object[][], soltos: object[] = []) =>
  writeFile(
    comentarios,
    JSON.stringify({
      data: {
        viewer: { login: "conta" },
        resource: {
          author: { login: "conta" },
          comments: { nodes: soltos },
          reviews: { nodes: [] },
          reviewThreads: {
            nodes: linhas.map((nodes) => ({
              isResolved: false,
              path: "src/login.ts",
              line: 32,
              comments: { nodes },
            })),
          },
        },
      },
    }),
  );
const publicadas = () =>
  existsSync(enviadas)
    ? readFileSync(enviadas, "utf8")
        .trim()
        .split("\n")
        .map((linha) => linha.split("\t"))
    : [];
const sincronizar = () => cena.voce.criar(`/prs/${pr}/sincronizar`);
const analisar = (comments: object[]) =>
  cena.a.criar("/epicos/EP-1/comentarios/analise", { comments });
const concluir = (decisions: object[]) =>
  cena.voce.criar("/epicos/EP-1/comentarios/concluir", { decisions });
const ordem = async () => (await cena.a.ler<{ text: string }>("/epicos/EP-1/ordem")).text;

beforeEach(async () => {
  cena = await montarCena();
  const { a, b, voce, servidor } = cena;
  comentarios = join(servidor.home, "comentarios.json");
  enviadas = join(servidor.home, "enviadas.log");
  vi.stubEnv("FALSO_GH_COMENTARIOS", comentarios);
  vi.stubEnv("FALSO_GH_ENVIADAS", enviadas);
  vi.stubEnv("FALSO_GH_CONTAS", "pessoal trabalho");
  vi.stubEnv(
    "FALSO_GH_JSON",
    JSON.stringify({
      state: "OPEN",
      title: "Exportar",
      body: "Texto",
      statusCheckRollup: [],
      reviewDecision: "CHANGES_REQUESTED",
      mergeable: "MERGEABLE",
      baseRefName: "main",
      headRefName: "feat/TS-1-exportar",
    }),
  );
  await levarParaExecucao(cena, [
    etapa("Final", {
      isFinalValidation: true,
      targets: [{ repo: "api", branch: "feat/TS-1-exportar" }],
    }),
  ]);
  await entregarTarefa(a, "T-1");
  await entregarExecucao(a, "EP-1");
  await b.criar("/tarefas/T-1/conferir", {
    result: "aprovar",
    evidence: EVIDENCIA,
  });
  await darVeredito(b, "EP-1", "pode-subir");
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  pr = (await registrarPr(a, "EP-1")).pullRequest.id;
  await a.criar("/epicos/EP-1/documentos", documento("pedido-aprovacao"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await cena.servidor.parar();
});

test("do comentário no GitHub à resposta aprovada, com o bug para agora", async () => {
  const { a, voce } = cena;
  await a.criar("/epicos/EP-1/fase/entregar", { note: "PRs abertos" });
  await voce.editar("/empresas/exemplo", { githubAccount: "trabalho" });
  await noGitHub(
    [[fala(1, "revisora", "Falta o limite")]],
    [fala(2, "revisora", "Por que assim?")],
  );
  const lido = await sincronizar();
  expect(lido).toMatchObject({ read: true, changed: true });
  expect(codigos(lido)).toEqual(["claude:analisar_comentarios"]);
  const texto = await ordem();
  expect(texto).toContain("analisar os comentários dos PRs");
  expect(texto).toContain("l1 · PR #1 de api · feat/TS-1-exportar · src/login.ts:32 · de revisora");

  const { bug: novo } = await a.criar("/epicos/EP-1/bugs", bug("Falta o limite"));
  const propostas = [
    {
      id: "l1",
      result: "procede",
      reason: "É só depois da consulta",
      reply: "Procede.",
      bugKey: novo.key,
    },
    { id: "c2", result: "duvida", reason: "Pergunta", reply: "Pelo prazo." },
  ];
  await voce.recusado(
    "so_sessao",
    "POST",
    "/epicos/EP-1/comentarios/analise",
    {
      comments: propostas,
    },
    409,
  );
  expect(codigos(await analisar(propostas))[0]).toBe("voce:revisar_comentarios");
  expect(publicadas()).toEqual([]);

  const decisoes = [
    { id: "l1", action: "responder", bug: "agora" },
    { id: "c2", action: "responder", reply: "Pelo prazo do parceiro." },
  ];
  await a.recusado(
    "so_voce",
    "POST",
    "/epicos/EP-1/comentarios/concluir",
    {
      decisions: decisoes,
    },
    403,
  );
  expect(await concluir(decisoes)).toMatchObject({ published: 1, failed: 0, returned: true });
  expect(publicadas()[0]?.slice(0, 2)).toEqual([
    "token-de-trabalho",
    "repos/exemplo/api/issues/1/comments",
  ]);
  expect(readFileSync(enviadas, "utf8")).toContain("Pelo prazo do parceiro.");
  const detalhe = await voce.ler("/epicos/EP-1");
  expect(detalhe.epic).toMatchObject({ phase: "executar", round: 2 });
  expect(detalhe.tasks.find(({ key }: { key: string }) => key === novo.key)).toMatchObject({
    queued: true,
  });
  const eventos = JSON.stringify(await voce.ler("/epicos/EP-1/eventos?limite=20"));
  expect(eventos).toContain(`comentário de PR a corrigir: ${novo.key}`);
  expect(eventos).not.toContain("token-de");

  await entregarTarefa(a, novo.key);
  await entregarExecucao(a, "EP-1");
  await cena.b.criar(`/tarefas/${novo.key}/conferir`, {
    result: "aprovar",
    evidence: EVIDENCIA,
  });
  await darVeredito(cena.b, "EP-1", "pode-subir");
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  const publicar = await ordem();
  expect(publicar).toContain("Estes comentários esperavam uma correção.");
  expect(publicar).toContain(`de revisora · ${novo.key}`);
  await analisar([{ id: "l1", result: "corrigido", reason: "No PR", reply: "Corrigido." }]);
  expect(await concluir([{ id: "l1", action: "responder" }])).toMatchObject({
    published: 1,
    returned: false,
  });
  expect(readFileSync(enviadas, "utf8")).toContain(
    "token-de-trabalho\trepos/exemplo/api/pulls/1/comments/1/replies\tbody=Corrigido.",
  );
});

test("resposta que o GitHub não aceita continua esperando, e a próxima tentativa publica", async () => {
  const { voce } = cena;
  await noGitHub([[fala(1, "revisora", "Falta o limite")]]);
  await sincronizar();
  await analisar([{ id: "l1", result: "nao_procede", reason: "Já tem", reply: "Já tem." }]);
  vi.stubEnv("FALSO_GH_ENVIADAS", "");
  const decisoes = [{ id: "l1", action: "responder" }];
  expect(await concluir(decisoes)).toMatchObject({ published: 0, failed: 1 });
  const { pullRequests } = await voce.ler("/epicos/EP-1");
  expect(pullRequests[0]?.comments[0]?.analysis?.status).toBe("publicar");
  vi.stubEnv("FALSO_GH_ENVIADAS", enviadas);
  expect(await concluir(decisoes)).toMatchObject({ published: 1, failed: 0 });
  expect(publicadas()).toHaveLength(1);
  await voce.recusado("comentario_mudou", "POST", "/epicos/EP-1/comentarios/concluir", {
    decisions: decisoes,
  });
});

test("dois cliques ao mesmo tempo publicam uma vez só", async () => {
  await noGitHub([[fala(1, "revisora", "Falta o limite")]]);
  await sincronizar();
  await analisar([{ id: "l1", result: "nao_procede", reason: "Já tem", reply: "Já tem." }]);
  const decisoes = [{ id: "l1", action: "responder" }];
  const respostas = await Promise.allSettled([concluir(decisoes), concluir(decisoes)]);
  expect(respostas.some(({ status }) => status === "fulfilled")).toBe(true);
  expect(publicadas()).toHaveLength(1);
});

test("bug para depois vai para Bugs globais, sem voltar o épico", async () => {
  const { a, voce } = cena;
  await noGitHub([[fala(1, "revisora", "Falta o limite")]]);
  await sincronizar();
  const { bug: novo } = await a.criar("/epicos/EP-1/bugs", bug("Falta o limite"));
  await analisar([
    { id: "l1", result: "procede", reason: "Sim", reply: "Fica para depois.", bugKey: novo.key },
  ]);
  expect(await concluir([{ id: "l1", action: "responder", bug: "depois" }])).toMatchObject({
    published: 1,
    returned: false,
  });
  expect((await voce.ler<Task>(`/tarefas/${novo.key}`)).epicKey).toBe("EP-0");
});

test("conta escolhida sem login: nada é lido, e os comentários anteriores ficam", async () => {
  const { voce } = cena;
  await noGitHub([[fala(1, "revisora", "Falta o limite")]]);
  await sincronizar();
  await voce.editar("/empresas/exemplo", { githubAccount: "outra" });
  expect(await sincronizar()).toMatchObject({ read: false });
  await voce.editar("/empresas/exemplo", { githubAccount: null });
  vi.stubEnv("FALSO_GH_COMENTARIOS", "/nada");
  const lido = await sincronizar();
  expect(lido).toMatchObject({ read: true });
  expect(lido.pullRequest.comments).toHaveLength(1);
  await voce.recusado(
    "dados_invalidos",
    "PATCH",
    "/empresas/exemplo",
    { githubAccount: "--user" },
    400,
  );
});
