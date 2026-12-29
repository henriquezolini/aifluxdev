import type { Action, DocumentMeta, PullRequest, RepoUsage, Task } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  bug,
  type Cena,
  codigos,
  conferirTarefa,
  dadosDoPr,
  documento,
  EVIDENCIA,
  entregarBugGlobal,
  montarCena,
  type Resposta,
  registrarPr,
} from "./apoio.ts";
import { criarRepositorio } from "./repositorios.ts";

type Lote = Resposta & { bugs: Task[]; documents: DocumentMeta[] };
const branchDe = (chave: string) => `fix/${chave}-ajuste`;
const prDe = (chave: string, repo: string, numero: number) => ({
  repo,
  branch: branchDe(chave),
  title: `Corrige ${chave}`,
  url: `https://github.com/exemplo/${repo}/pull/${numero}`,
});

let cena: Cena;

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(() => cena.servidor.parar());

async function criarBugs(): Promise<void> {
  const { a, voce } = cena;
  await voce.editar("/empresas/exemplo", { branchPatternBug: "fix/{codigo}-{slug}" });
  const global = { happensOnMain: true };
  await a.criar("/epicos/EP-0/bugs", bug("Base errada", global));
  await a.criar("/epicos/EP-0/bugs", bug("Tela errada", { ...global, dependsOn: ["B-1"] }));
  await a.criar("/epicos/EP-0/bugs", bug("Texto errado", global));
}

async function concluirBugs(): Promise<void> {
  await criarBugs();
  const { a, b, voce } = cena;
  for (const [chave, repo] of [
    ["B-1", "api"],
    ["B-2", "web"],
    ["B-3", "api"],
  ] as const) {
    await entregarBugGlobal(a, chave, repo, branchDe(chave));
    await conferirTarefa(b, chave);
    await voce.criar(`/tarefas/${chave}/aprovar`);
  }
}

const montar = (taskKeys: string[], extra: object = {}) =>
  cena.voce.criar("/empresas/exemplo/lotes", { taskKeys, ...extra });

const passo = (taskKey: string, title: string, kind = "passo") => ({ kind, title, taskKey });

test("bugs globais: do registro ao lote encerrado, com os PRs em produção", async () => {
  await criarBugs();
  const { a, b, voce } = cena;
  await a.criar("/tarefas/B-1/assumir");
  await a.criar("/tarefas/B-1/commit", { repo: "api", branch: branchDe("B-1"), hash: "abcdef1" });
  await a.criar("/tarefas/B-1/criterio", { n: 1, evidence: EVIDENCIA });
  await a.recusado("roteiro_obrigatorio", "POST", "/tarefas/B-1/entregar", { note: "Pronto" });
  await a.criar("/epicos/EP-0/documentos", { ...documento("roteiro-deploy"), taskKey: "B-1" });
  await a.criar("/tarefas/B-1/entregar", { note: "Pronto" });
  await entregarBugGlobal(a, "B-2", "web", branchDe("B-2"));
  await entregarBugGlobal(a, "B-3", "api", branchDe("B-3"));
  for (const chave of ["B-1", "B-2", "B-3"]) {
    await a.recusado("conferente_trabalhou", "POST", `/tarefas/${chave}/conferir`, {
      result: "aprovar",
      evidence: EVIDENCIA,
    });
    await conferirTarefa(b, chave);
  }
  const lotes = "/empresas/exemplo/lotes";
  const cedo = await voce.recusado("bug_fora_do_lote", "POST", lotes, { taskKeys: ["B-1"] });
  expect(cedo.message).toContain("B-1");
  for (const chave of ["B-1", "B-2", "B-3"]) await voce.criar(`/tarefas/${chave}/aprovar`);

  await a.recusado("so_voce", "POST", lotes, { taskKeys: ["B-1"] }, 403);
  await voce.recusado("lote_sem_bug", "POST", lotes, { taskKeys: [] });
  const sozinho = await voce.recusado("dependencia_fora_do_lote", "POST", lotes, {
    taskKeys: ["B-2"],
  });
  expect(sozinho.message).toContain("B-2 depende de B-1");
  expect(await voce.ler(lotes)).toEqual([]);

  const criado = await montar(["B-1", "B-2", "B-3"], { window: "Terça, 22h" });
  expect(criado.release).toMatchObject({ key: "L-1", status: "publicar", window: "Terça, 22h" });
  expect(codigos(criado)).toEqual(["claude:publicar_lote"]);
  await voce.recusado("bug_fora_do_lote", "POST", lotes, { taskKeys: ["B-3"] });

  await a.recusado("lote_incompleto", "POST", "/lotes/L-1/entregar");
  await a.recusado("pr_so_em_lote", "POST", "/epicos/EP-0/prs", dadosDoPr(prDe("B-1", "api", 1)));
  await a.recusado("pr_fora_do_padrao", "POST", "/lotes/L-1/prs", {
    ...dadosDoPr(prDe("B-1", "api", 1)),
    description: "",
  });
  for (const [chave, repo, numero] of [
    ["B-1", "api", 1],
    ["B-2", "web", 2],
    ["B-3", "api", 3],
  ] as const) {
    const pr = await registrarPr(a, "L-1", prDe(chave, repo, numero));
    expect(pr.pullRequest).toMatchObject({ releaseKey: "L-1", epicKey: null, taskKeys: [chave] });
    expect(codigos(pr)).toEqual(["claude:publicar_lote"]);
  }
  const semResto = await a.recusado("lote_incompleto", "POST", "/lotes/L-1/entregar");
  expect(semResto.message).toContain("Pedido de aprovação");
  expect(semResto.message).toContain("passos de B-2");
  expect(semResto.message).not.toContain("PR de");
  expect(codigos(await a.criar("/lotes/L-1/documentos", documento("pedido-aprovacao")))).toEqual([
    "claude:publicar_lote",
  ]);
  await a.recusado("passo_sem_dono", "PUT", "/lotes/L-1/passos", {
    steps: [passo("B-9", "Subir")],
  });
  const definidos = await a.definir("/lotes/L-1/passos", {
    steps: [
      passo("B-2", "Subir a web"),
      passo("B-1", "Avisar o grupo", "preparo"),
      passo("B-1", "Subir a api"),
      passo("B-3", "Trocar o texto"),
    ],
  });
  expect(codigos(definidos)).toEqual(["claude:publicar_lote"]);
  const ordem = definidos.steps
    .filter(({ kind }) => kind === "passo")
    .map(({ taskKey }) => taskKey);
  expect(ordem.indexOf("B-1")).toBeLessThan(ordem.indexOf("B-2"));
  await voce.recusado("transicao_invalida", "POST", "/lotes/L-1/iniciar-subida");
  const entregue = await a.criar("/lotes/L-1/entregar", { note: "PRs abertos" });
  expect(entregue.release.status).toBe("publicado");
  expect(codigos(entregue)).toEqual(["voce:enviar_pedido", "voce:iniciar_subida"]);

  await a.recusado("so_voce", "POST", "/lotes/L-1/iniciar-subida", {}, 403);
  const subindo = await voce.criar("/lotes/L-1/iniciar-subida");
  expect(codigos(subindo)).toEqual(["voce:fazer_preparo"]);
  await voce.recusado("preparo_pendente", "POST", "/lotes/L-1/passos/1/feito");
  expect(codigos(await voce.criar("/lotes/L-1/passos/1/feito", { kind: "preparo" }))).toEqual([
    "voce:fazer_passo",
  ]);
  await a.recusado("so_voce", "POST", "/lotes/L-1/passos/1/feito", {}, 403);

  const estados = async () =>
    Object.fromEntries(
      (await voce.ler<PullRequest[]>("/lotes/L-1/prs")).map((pr) => [pr.taskKeys[0], pr.state]),
    );
  const emProducao = new Set<string>();
  for (const [indice, chave] of ordem.entries()) {
    const rota = `/lotes/L-1/passos/${indice + 1}`;
    await b.recusado("passo_nao_feito", "POST", `${rota}/conferir`, { evidence: EVIDENCIA });
    expect(codigos(await voce.criar(`${rota}/feito`))).toEqual(["claude:conferir_passo"]);
    await voce.recusado("lote_nao_encerravel", "POST", "/lotes/L-1/encerrar");
    await b.recusado("evidencia_insuficiente", "POST", `${rota}/conferir`, { evidence: "ok" });
    const conferido = await b.criar(`${rota}/conferir`, { evidence: EVIDENCIA });
    expect(codigos(conferido)).toEqual([
      indice === ordem.length - 1 ? "voce:encerrar_lote" : "voce:fazer_passo",
    ]);
    emProducao.add(chave ?? "");
    expect(await estados()).toEqual(
      Object.fromEntries(
        ["B-1", "B-2", "B-3"].map((key) => [key, emProducao.has(key) ? "em_producao" : "aberto"]),
      ),
    );
  }
  await a.recusado("so_voce", "POST", "/lotes/L-1/encerrar", {}, 403);
  const fim = await voce.criar("/lotes/L-1/encerrar");
  expect(fim.release).toMatchObject({ status: "encerrado" });
  expect(fim.nextActions).toEqual([]);
  expect((await voce.criar("/lotes/L-1/encerrar")).changed).toBe(false);
  await a.recusado("lote_encerrado", "POST", "/lotes/L-1/prs", dadosDoPr(prDe("B-1", "api", 9)));

  const { events } = await voce.ler("/epicos/EP-0/eventos?limite=200");
  const doLote = events.filter(({ after }) => after?.releaseKey === "L-1");
  expect(doLote.every(({ summary }) => summary.startsWith("L-1: "))).toBe(true);
  expect([...new Set(doLote.map(({ type }) => type))].sort()).toEqual(
    [
      "documento_gravado",
      "lote_criado",
      "lote_encerrado",
      "lote_entregue",
      "lote_passos_definidos",
      "lote_subida_iniciada",
      "passo_conferido",
      "passo_feito",
      "preparo_feito",
      "pr_em_producao",
      "pr_registrado",
    ].sort(),
  );
});

test("GET do lote traz bugs, PRs, pedido, passos e próximas ações; documento só o pedido", async () => {
  await concluirBugs();
  await montar(["B-1", "B-3"]);
  const { a, voce } = cena;
  await registrarPr(a, "L-1", prDe("B-1", "api", 1));
  const { path } = await a.criar<{ path: string }>("/lotes/L-1/documentos/rascunho", {
    type: "pedido-aprovacao",
  });
  expect(path).toContain("/rascunhos/A/L-1/pedido-aprovacao.md");
  await a.criar("/lotes/L-1/documentos", documento("pedido-aprovacao", "Aprovem."));
  await a.recusado("documento_fora_do_lote", "POST", "/lotes/L-1/documentos", documento("plano"));
  await a.definir("/lotes/L-1/passos", { steps: [passo("B-1", "Subir")] });
  const lote = await voce.ler<Lote>("/lotes/L-1");
  expect(lote.bugs.map(({ key }) => key)).toEqual(["B-1", "B-3"]);
  expect(lote.pullRequests).toMatchObject([{ taskKeys: ["B-1"] }]);
  expect(lote.documents).toMatchObject([{ type: "pedido-aprovacao", releaseKey: "L-1" }]);
  expect(lote.steps).toMatchObject([{ title: "Subir", taskKey: "B-1", releaseKey: "L-1" }]);
  expect(lote.nextActions).not.toEqual([]);
  expect(await voce.ler("/lotes/L-1/documentos")).toEqual(lote.documents);
  const conteudo = await fetch(
    `${cena.servidor.url}/api/documentos/${lote.documents[0]?.id}/conteudo`,
  );
  expect(await conteudo.text()).toContain("Aprovem.");
  expect((await voce.ler<{ nextActions: Action[] }[]>("/empresas/exemplo/lotes"))[0]).toMatchObject(
    {
      key: "L-1",
      nextActions: lote.nextActions,
    },
  );
  await voce.recusado("nao_encontrado", "GET", "/lotes/L-9", undefined, 404);
});

test("incluir, retirar e cancelar: só você, sem quebrar dependência nem perder PR", async () => {
  await concluirBugs();
  const { a, voce } = cena;
  await montar(["B-1"]);
  const [incluir, retirar] = ["/lotes/L-1/incluir", "/lotes/L-1/retirar"];
  await a.recusado("so_voce", "POST", incluir, { taskKeys: ["B-2"] }, 403);
  const incluido = await voce.criar(incluir, { taskKeys: ["B-2"] });
  expect(incluido.release.taskKeys).toEqual(["B-1", "B-2"]);
  expect((await voce.criar(incluir, { taskKeys: ["B-2"] })).changed).toBe(false);
  await voce.recusado("dependencia_fora_do_lote", "POST", retirar, { taskKeys: ["B-1"] });
  await voce.criar(retirar, { taskKeys: ["B-2"] });
  await voce.recusado("lote_sem_bug", "POST", retirar, { taskKeys: ["B-1"] });
  await a.criar("/lotes/L-1/documentos", documento("pedido-aprovacao"));
  await a.definir("/lotes/L-1/passos", { steps: [passo("B-1", "Subir")] });
  await a.recusado("so_voce", "POST", "/lotes/L-1/cancelar", {}, 403);
  const cancelado = await voce.criar<{ freedTaskKeys: string[] }>("/lotes/L-1/cancelar");
  expect(cancelado.freedTaskKeys).toEqual(["B-1"]);
  await voce.recusado("nao_encontrado", "GET", "/lotes/L-1", undefined, 404);
  const { events } = await voce.ler("/epicos/EP-0/eventos?limite=200");
  expect(events.map(({ type }) => type)).toEqual(
    expect.arrayContaining(["lote_criado", "lote_bug_incluido", "lote_cancelado"]),
  );

  expect((await montar(["B-1"])).release.key).toBe("L-2");
  const { pullRequest } = await registrarPr(a, "L-2", prDe("B-1", "api", 1));
  await voce.criar("/lotes/L-2/incluir", { taskKeys: ["B-3"] });
  await voce.recusado("bug_com_pr", "POST", "/lotes/L-2/retirar", { taskKeys: ["B-1"] });
  await voce.recusado("lote_com_pr", "POST", "/lotes/L-2/cancelar");
  await a.recusado("producao_pelos_passos", "PATCH", `/prs/${pullRequest.id}`, {
    state: "em_producao",
  });
});

test("regra 11d: bug devolvido depois da entrega do lote segura a subida", async () => {
  await concluirBugs();
  const { a, voce } = cena;
  await montar(["B-1"]);
  await registrarPr(a, "L-1", prDe("B-1", "api", 1));
  await a.criar("/lotes/L-1/documentos", documento("pedido-aprovacao"));
  await a.definir("/lotes/L-1/passos", { steps: [passo("B-1", "Subir")] });
  await a.criar("/lotes/L-1/entregar");
  await voce.criar("/tarefas/B-1/devolver", { reason: "Faltou um caso" });
  const recusa = await voce.recusado("lote_com_bug_devolvido", "POST", "/lotes/L-1/iniciar-subida");
  expect(recusa.message).toContain("B-1");
});

test("lote com bug que não é global ou não existe diz qual e por quê", async () => {
  const { a, voce } = cena;
  await voce.criar("/empresas/exemplo/epicos", { title: "Exportar" });
  await a.criar("/epicos/EP-1/bugs", bug("Do épico"));
  const recusa = await voce.recusado("bug_fora_do_lote", "POST", "/empresas/exemplo/lotes", {
    taskKeys: ["B-1", "B-9"],
  });
  expect(recusa.message).toContain("B-1 não é bug global");
  expect(recusa.message).toContain("B-9 não foi encontrado");
  expect(await voce.ler("/empresas/exemplo/lotes")).toEqual([]);
});

test("PR que já existia vale para o bug global e, em produção, libera quem depende dele", async () => {
  await concluirBugs();
  const { a, voce } = cena;
  const { pullRequest } = await registrarPr(a, "EP-0", {
    ...prDe("B-1", "api", 1),
    existing: true,
  });
  expect(pullRequest).toMatchObject({ epicKey: "EP-0", releaseKey: null, taskKeys: ["B-1"] });
  await a.editar(`/prs/${pullRequest.id}`, { state: "em_producao" });
  expect((await montar(["B-2"])).release.taskKeys).toEqual(["B-2"]);
  expect(await voce.ler("/lotes/L-1/prs")).toEqual([]);
});

test("repositórios do lote: só os dos bugs dele, com os fatos do git", async () => {
  const api = criarRepositorio(`${cena.pasta}/api`);
  api.mexer("branch", branchDe("B-1"));
  api.mexer("branch", branchDe("B-3"));
  await criarBugs();
  const { a, b, voce } = cena;
  for (const chave of ["B-1", "B-3"]) {
    api.ir(branchDe(chave));
    await entregarBugGlobal(a, chave, "api", branchDe(chave), api.commit(chave));
    await conferirTarefa(b, chave);
    await voce.criar(`/tarefas/${chave}/aprovar`);
  }
  await montar(["B-1"]);
  const uso = await voce.ler<RepoUsage[]>("/lotes/L-1/repositorios");
  expect(uso).toMatchObject([
    {
      repo: "api",
      taskKeys: ["B-1"],
      verifiedInGit: true,
      branches: [{ branch: branchDe("B-1"), ahead: 1, behind: 0, commits: [{ message: "B-1" }] }],
    },
  ]);
  expect(uso[0]?.branches).toHaveLength(1);
  api.conferirIntacto();
});
