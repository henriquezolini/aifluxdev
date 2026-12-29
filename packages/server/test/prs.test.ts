import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PullRequest } from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  type Cena,
  criarCliente,
  dadosDoPr,
  descricaoDePr,
  etapa,
  levarParaExecucao,
  montarCena,
  registrarPr,
} from "./apoio.ts";

const URL_DO_PR = "https://github.com/exemplo/api/pull/1";
const LEITURA = {
  state: "MERGED",
  mergedAt: "2026-05-04T10:00:00Z",
  title: "Título no GitHub",
  body: "Texto",
  statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }],
  reviewDecision: "CHANGES_REQUESTED",
  mergeable: "CONFLICTING",
  baseRefName: "develop",
  headRefName: "feat/TS-1-exportar",
};

let cena: Cena;
let registro: string;
let agora: Date;

const chamadas = (): string[] => {
  try {
    return readFileSync(registro, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
};
const responder = (leitura: object) => vi.stubEnv("FALSO_GH_JSON", JSON.stringify(leitura));

beforeEach(async () => {
  agora = new Date("2026-05-04T12:00:00Z");
  cena = await montarCena({ agora: () => agora });
  registro = join(cena.servidor.home, "gh-executado.log");
  vi.stubEnv("FALSO_GH_LOG", registro);
  await levarParaExecucao(cena, [
    etapa("Final", {
      isFinalValidation: true,
      targets: [{ repo: "api", branch: "feat/TS-1-exportar" }],
    }),
  ]);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await cena.servidor.parar();
});

test("regra 4c: a recusa lista a seção que falta, o termo proibido e a branch sem tarefa", async () => {
  const { a, voce } = cena;
  const rota = "/epicos/EP-1/prs";
  const secoes = descricaoDePr().split("\n\n## ");
  const [primeira = ""] = (
    await voce.ler<{ prStandard: { requiredSections: string[] } }>("/empresas/exemplo")
  ).prStandard.requiredSections;
  const semSecao = `## ${secoes.slice(1).join("\n\n## ")}`;
  const recusado = (extra: object) =>
    a.recusado("pr_fora_do_padrao", "POST", rota, dadosDoPr(extra));
  expect((await recusado({ description: semSecao })).message).toContain(`seção "${primeira}"`);
  const coautoria = `${descricaoDePr()}\n\nCo-Authored-By: Alguém <a@example.invalid>`;
  expect((await recusado({ description: coautoria })).message.toLowerCase()).toContain(
    "co-authored-by",
  );
  expect((await recusado({ branch: "feat/TS-1-outra" })).message).toContain("feat/TS-1-outra");
  for (const extra of [{ branch: "--web" }, { repo: "../api" }, { url: "--web" }, { title: "" }]) {
    await recusado(extra);
  }
  expect(await voce.ler(rota)).toEqual([]);
  expect(chamadas()).toEqual([]);
});

test("registrar, repetir, editar e listar; estado de produção só pelos passos", async () => {
  const { a, voce } = cena;
  const { pullRequest } = await registrarPr(a, "EP-1");
  expect(pullRequest).toMatchObject({ number: 1, state: "aberto", syncedAt: null });
  const repetido = await registrarPr(a, "EP-1");
  expect(repetido).toMatchObject({ changed: false, pullRequest: { id: pullRequest.id } });
  const editado = await voce.editar(`/prs/${pullRequest.id}`, { state: "mergeado", order: 1 });
  expect(editado.pullRequest).toMatchObject({ state: "mergeado", order: 1 });
  await a.recusado("producao_pelos_passos", "PATCH", `/prs/${pullRequest.id}`, {
    state: "em_producao",
  });
  await a.recusado("dados_invalidos", "PATCH", `/prs/${pullRequest.id}`, { url: "x" }, 400);
  await a.recusado("nao_encontrado", "PATCH", "/prs/nada", { order: 1 }, 404);
  expect(await voce.ler<PullRequest[]>("/epicos/EP-1/prs")).toEqual([editado.pullRequest]);
});

test("sincronizar grava estado, verificações, revisão, conflito e base", async () => {
  const { a, voce } = cena;
  const { pullRequest } = await registrarPr(a, "EP-1");
  responder(LEITURA);
  const lido = await voce.criar(`/prs/${pullRequest.id}/sincronizar`);
  expect(lido).toMatchObject({
    changed: true,
    read: true,
    pullRequest: {
      state: "mergeado",
      checks: "falhando",
      reviewState: "mudancas_pedidas",
      hasConflict: true,
      baseBranch: "develop",
      title: "Exportar",
      syncedAt: agora.toISOString(),
    },
  });
  expect(chamadas()).toEqual([
    `pr view ${URL_DO_PR} --json state,mergedAt,title,body,statusCheckRollup,reviewDecision,mergeable,baseRefName,headRefName`,
  ]);
  const { events } = await voce.ler("/epicos/EP-1/eventos?limite=1");
  expect(events[0]).toMatchObject({ type: "pr_lido_do_github", actor: { kind: "voce" } });
});

test("sem gh, sem acesso ou com resposta estranha: responde ok e nada muda", async () => {
  const { a, voce } = cena;
  const { pullRequest } = await registrarPr(a, "EP-1");
  const rota = `/prs/${pullRequest.id}/sincronizar`;
  const intacto = { changed: false, read: false, pullRequest };
  expect(await voce.criar(rota)).toMatchObject(intacto);
  responder({ state: "OUTRO" });
  expect(await voce.criar(rota)).toMatchObject(intacto);
  vi.stubEnv("FALSO_GH_JSON", "{");
  expect(await voce.criar(rota)).toMatchObject(intacto);
  expect(chamadas()).toHaveLength(3);
  const vazia = join(cena.servidor.home, "sem-programas");
  mkdirSync(vazia);
  vi.stubEnv("PATH", vazia);
  expect(await voce.criar(rota)).toMatchObject(intacto);
});

test("ao abrir a página, lê no máximo uma vez a cada 2 minutos; o botão lê sempre", async () => {
  const { a } = cena;
  const { pullRequest } = await registrarPr(a, "EP-1");
  const rota = `/prs/${pullRequest.id}/sincronizar`;
  const abrir = () => a.criar(rota, { onlyIfStale: true });
  responder(LEITURA);
  expect((await abrir()).read).toBe(true);
  agora = new Date("2026-05-04T12:01:59Z");
  expect((await abrir()).read).toBe(false);
  expect(await a.criar(rota)).toMatchObject({ read: true, changed: false });
  agora = new Date("2026-05-04T12:03:59Z");
  expect((await abrir()).read).toBe(true);
  expect(chamadas()).toHaveLength(3);
});

test("link fora do GitHub é aceito no registro, mas não é lido", async () => {
  const { a } = cena;
  for (const [indice, url] of [
    "https://git.example.invalid/exemplo/api/pull/1",
    "https://github.com/exemplo/api/pull/1/files",
    "http://github.com/exemplo/api/pull/1",
  ].entries()) {
    const { pullRequest } = await registrarPr(a, "EP-1", { url, title: `PR ${indice}` });
    await a.recusado("pr_fora_do_github", "POST", `/prs/${pullRequest.id}/sincronizar`);
  }
  expect(chamadas()).toEqual([]);
});

test("sessão de outra empresa não edita nem lê o PR", async () => {
  const { a, voce, servidor } = cena;
  const { pullRequest } = await registrarPr(a, "EP-1");
  const outra = join(servidor.home, "outra");
  mkdirSync(outra);
  await voce.criar("/empresas", { id: "outra", name: "Outra", rootPath: outra });
  const c = criarCliente(servidor, "sessao:C");
  await c.criar("/sessoes", { id: "C", cwd: outra });
  const { status } = await c.enviar("PATCH", `/prs/${pullRequest.id}`, { order: 1 });
  expect(status).toBe(403);
  expect((await c.enviar("POST", `/prs/${pullRequest.id}/sincronizar`)).status).toBe(403);
  expect(chamadas()).toEqual([]);
});
