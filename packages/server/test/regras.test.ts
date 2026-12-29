import type { Event, TaskCard } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  bug,
  type Cena,
  conferirTarefa,
  criarEpico,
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

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(() => cena.servidor.parar());

const eventos = async (): Promise<Event[]> =>
  (await cena.voce.ler("/epicos/EP-1/eventos?limite=200")).events;

test("regra 1: tarefa de sessão exige critério, e critério diz como verificar", async () => {
  const epico = await criarEpico(cena);
  const rota = `/epicos/${epico}/tarefas`;
  await cena.a.recusado("criterio_obrigatorio", "POST", rota, { tasks: [{ title: "Sem" }] });
  await cena.a.recusado("criterio_sem_verificacao", "POST", rota, {
    tasks: [etapa("Boa"), { title: "Ruim", criteria: [{ text: "Funciona" }] }],
  });
  expect(await cena.voce.ler(rota)).toEqual([]);
  const { tasks } = await cena.a.criar(rota, { tasks: [etapa("Primeira")] });
  expect(tasks[0]?.key).toBe("T-1");
});

test("regras 2 e 3: assumir exige fase, dependências e sessão livre; tomar exige motivo", async () => {
  const { a, b } = cena;
  const parado = await criarEpico(cena);
  await a.criar(`/epicos/${parado}/tarefas`, { tasks: [etapa("Cedo")] });
  await a.recusado("fase_nao_executa", "POST", "/tarefas/T-1/assumir");

  await levarParaExecucao(cena, [
    etapa("Um"),
    etapa("Dois", { dependsOn: ["#1"] }),
    etapa("Final", { isFinalValidation: true }),
  ]);
  await a.recusado("dependencias_pendentes", "POST", "/tarefas/T-3/assumir");
  await a.criar("/tarefas/T-2/assumir");
  await a.recusado("sessao_ocupada", "POST", "/tarefas/T-4/assumir");
  await b.recusado("tarefa_de_outra_sessao", "POST", "/tarefas/T-2/assumir");
  const tomada = await b.criar("/tarefas/T-2/assumir", { forceReason: "A conversa caiu" });
  expect(tomada.task).toMatchObject({ ownerSessionId: "B", workedSessionIds: ["A", "B"] });
});

const daTarefa = (corpo: object) => ({ ...corpo, noCommitReason: "Só texto" });

test("agente é conversa: três em paralelo, retomada, entrega e conferência", async () => {
  const { a, b, voce } = cena;
  await levarParaExecucao(cena, [
    ...["Um", "Dois", "Três", "Quatro"].map((nome) => etapa(nome)),
    etapa("Final", { isFinalValidation: true }),
  ]);
  const assumir = (chave: string) => `/tarefas/${chave}/assumir`;
  const agentes = { "T-1": "ana", "T-2": "rui", "T-3": "eva" };
  for (const [chave, agent] of Object.entries(agentes)) await a.criar(assumir(chave), { agent });
  const cartoes = await voce.ler<TaskCard[]>("/epicos/EP-1/tarefas");
  const andando = cartoes.filter(({ situation }) => situation === "em_andamento");
  expect(andando.map(({ key, agent, ownerSessionId }) => [key, agent, ownerSessionId])).toEqual(
    Object.entries(agentes).map(([chave, agent]) => [chave, agent, "A"]),
  );
  await a.recusado("agente_ocupado", "POST", assumir("T-4"), { agent: "ana" });
  await a.recusado("dados_invalidos", "POST", assumir("T-4"), { agent: "--x" }, 400);
  await a.criar(assumir("T-4"));
  await a.recusado("sessao_ocupada", "POST", assumir("T-5"));
  await b.recusado("tarefa_de_outra_sessao", "POST", assumir("T-1"));
  await b.recusado("tarefa_de_outra_sessao", "POST", assumir("T-1"), { agent: "ana" });
  for (const [rota, corpo] of [
    ["entregar", daTarefa({ note: "x" })],
    ["soltar", { reason: "x" }],
    ["bloquear", { reason: "x" }],
    ["criterio", { n: 1, evidence: EVIDENCIA }],
  ] as const) {
    await b.recusado("tarefa_de_outra_sessao", "POST", `/tarefas/T-1/${rota}`, corpo);
  }

  await a.criar("/sessoes/A/fim");
  const [encerrada] = await eventos();
  expect(encerrada?.summary).toContain(
    "T-4, T-1 (agente ana), T-2 (agente rui) e T-3 (agente eva)",
  );
  const { text } = await b.ler<{ text: string }>("/epicos/EP-1/ordem");
  for (const chave of ["T-1", "T-2", "T-3", "T-4"]) {
    expect(text).toMatch(new RegExp(`^- ${chave} · .* · conversa A · sem sinal$`, "m"));
  }
  expect(text).toContain('flux assumir T-n --agente nome --forcar "retomada"');
  await b.criar(assumir("T-4"), { forceReason: "retomada" });
  const depois = await b.ler<{ text: string }>("/epicos/EP-1/ordem");
  expect(depois.text).toContain("Agora: T-4 já está com esta conversa");
  expect(depois.text).toMatch(/^- T-1 · .* · agente ana · conversa A · sem sinal$/m);
  await b.criar("/tarefas/T-4/soltar", { reason: "Volta para a primeira" });
  await a.criar("/sessoes", { id: "A", cwd: cena.pasta });

  for (const chave of Object.keys(agentes)) {
    await a.criar(`/tarefas/${chave}/criterio`, { n: 1, evidence: EVIDENCIA });
    await a.criar(`/tarefas/${chave}/entregar`, daTarefa({ note: "Pronto" }));
  }
  for (const chave of ["T-4", "T-5"]) await entregarTarefa(await cena.sessao("C"), chave);
  const conferencia = { result: "aprovar", evidence: EVIDENCIA };
  const c = await cena.sessao("C");
  await entregarExecucao(c, "EP-1");
  await a.recusado("conferente_trabalhou", "POST", "/tarefas/T-1/conferir", conferencia);
  const d = await cena.sessao("D");
  for (const n of [1, 2, 3, 4, 5]) await conferirTarefa(d, `T-${n}`);
  await d.criar("/epicos/EP-1/documentos", documento("conferencia"));
  const veredito = { verdict: "pode-subir", reason: "Conferido" };
  await a.recusado("conferente_executou", "POST", "/epicos/EP-1/fase/veredito", veredito);
  await d.criar("/epicos/EP-1/fase/veredito", veredito);
});

test("regra 2: bug global sem código é recusado na empresa que exige", async () => {
  const { a, voce } = cena;
  await voce.editar("/empresas/exemplo", { bugRequiresCode: true });
  await a.criar("/epicos/EP-0/bugs", bug("Falha", { happensOnMain: true }));
  await a.recusado("bug_sem_codigo", "POST", "/tarefas/B-1/assumir");
  await voce.editar("/tarefas/B-1", { code: "TS-9" });
  await a.criar("/tarefas/B-1/assumir");
});

test("regras 4 e 4a: entregar exige critérios com evidência de verdade, nota e commit", async () => {
  const { a } = cena;
  await levarParaExecucao(cena, [
    etapa("Final", {
      isFinalValidation: true,
      targets: [
        { repo: "api", branch: "feat/TS-1-x" },
        { repo: "web", branch: "feat/TS-1-x" },
      ],
    }),
  ]);
  await a.criar("/tarefas/T-1/assumir");
  const entregar = "/tarefas/T-1/entregar";
  await a.recusado("criterios_pendentes", "POST", entregar, { note: "Pronto" });
  for (const evidence of ["ok", "funciona conforme esperado", "x".repeat(39)]) {
    await a.recusado("evidencia_insuficiente", "POST", "/tarefas/T-1/criterio", { n: 1, evidence });
  }
  await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  await a.recusado("nota_obrigatoria", "POST", entregar);
  await a.criar("/tarefas/T-1/commit", { repo: "api", hash: "abcdef1" });
  const faltou = await a.recusado("commit_pendente", "POST", entregar, { note: "Pronto" });
  expect(faltou.message).toContain("web");
  await a.criar("/tarefas/T-1/commit", { repo: "web", hash: "abcdef2" });
  await a.criar(entregar, { note: "Pronto" });
});

test("regra 4b: branch fora do padrão é recusada; no padrão, fica como não conferida no git", async () => {
  const { a } = cena;
  await levarParaExecucao(cena);
  await a.criar("/tarefas/T-1/assumir");
  await a.recusado("branch_fora_do_padrao", "POST", "/tarefas/T-1/commit", {
    repo: "api",
    branch: "minha-branch",
  });
  await a.recusado("sem_repositorio", "POST", "/tarefas/T-1/commit", { hash: "abcdef1" });
  const { task } = await a.criar("/tarefas/T-1/commit", {
    repo: "api",
    branch: "feat/TS-1-x",
    hash: "abcdef1",
  });
  expect(task).toMatchObject({
    targets: [{ repo: "api", branch: "feat/TS-1-x" }],
    commits: [{ repo: "api", hash: "abcdef1" }],
  });
  expect((await eventos()).slice(0, 2).map(({ summary }) => summary)).toEqual([
    "T-1: commit abcdef1 em api (não conferido no git)",
    "T-1: branch feat/TS-1-x em api (não conferido no git)",
  ]);
});

test("regra 5: bloquear exige motivo e, se depende de você, a pendência", async () => {
  const { a } = cena;
  await levarParaExecucao(cena);
  await a.criar("/tarefas/T-1/assumir");
  const rota = "/tarefas/T-1/bloquear";
  await a.recusado("motivo_obrigatorio", "POST", rota);
  await a.recusado("pendencia_obrigatoria", "POST", rota, { reason: "x", dependsOnYou: true });
  await a.recusado("pendencia_sem_tarefa", "POST", "/epicos/EP-1/pendencias", {
    kind: "pergunta",
    title: "Qual?",
    blocks: { scope: "tarefa" },
  });
  await a.criar("/epicos/EP-1/pendencias", {
    kind: "pergunta",
    title: "Qual?",
    blocks: { scope: "tarefa", ref: "T-1" },
  });
  await a.criar(rota, { reason: "Espera resposta", pendencyKey: "P-1" });
  expect((await a.criar("/tarefas/T-1/retomar")).task.blockedReason).toBeNull();
  await a.recusado("motivo_obrigatorio", "POST", "/tarefas/T-1/soltar");
  await a.criar("/tarefas/T-1/soltar", { reason: "Outra prioridade" });
});

test("regra 6: aprovar exige evidência; reprovar exige motivo e bug que exista", async () => {
  const { a, b } = cena;
  await levarParaExecucao(cena);
  await entregarTarefa(a, "T-1");
  const rota = "/tarefas/T-1/conferir";
  await a.recusado("conferente_trabalhou", "POST", rota, {
    result: "aprovar",
    evidence: EVIDENCIA,
  });
  await b.recusado("evidencia_insuficiente", "POST", rota, { result: "aprovar", evidence: "ok" });
  await b.recusado("motivo_obrigatorio", "POST", rota, { result: "reprovar", hasDefect: false });
  const defeito = { result: "reprovar", reason: "Falhou", hasDefect: true };
  await b.recusado("bug_obrigatorio", "POST", rota, defeito);
  await b.recusado("nao_encontrado", "POST", rota, { ...defeito, bugKey: "B-9" }, 404);
});

test("regra 7: sessão não conclui, não descarta e não responde; você sim, com motivo", async () => {
  const { a, voce } = cena;
  await levarParaExecucao(cena);
  await entregarTarefa(a, "T-1");
  await a.recusado("so_voce", "POST", "/tarefas/T-1/aprovar", {}, 403);
  await voce.recusado("motivo_obrigatorio", "POST", "/tarefas/T-1/aprovar");
  expect((await voce.criar("/tarefas/T-1/aprovar", { reason: "Urgente" })).task.status).toBe(
    "done",
  );
  await voce.criar("/tarefas/T-1/devolver", { reason: "Faltou" });
  await voce.criar("/tarefas/T-1/descartar", { reason: "Não precisa" });
  expect((await voce.criar("/tarefas/T-1/restaurar")).task.status).toBe("todo");
  await voce.recusado("transicao_invalida", "POST", "/tarefas/T-1/aprovar", { reason: "x" });
});

test("regra 8: repetir devolve 200 e não cria evento", async () => {
  const { a, b, voce } = cena;
  await levarParaExecucao(cena);
  const repetir = async (cliente: typeof a, rota: string, corpo: object = {}) => {
    const antes = (await eventos()).length;
    expect((await cliente.criar(rota, corpo)).changed, rota).toBe(false);
    expect(await eventos(), rota).toHaveLength(antes);
  };
  await a.criar("/tarefas/T-1/assumir");
  await repetir(a, "/tarefas/T-1/assumir");
  await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  await repetir(a, "/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  await a.criar("/tarefas/T-1/entregar", { note: "Pronto" });
  await repetir(a, "/tarefas/T-1/entregar", { note: "Pronto" });
  await conferirTarefa(b, "T-1");
  await repetir(b, "/tarefas/T-1/conferir", { result: "aprovar", evidence: EVIDENCIA });
  await voce.criar("/tarefas/T-1/aprovar");
  await repetir(voce, "/tarefas/T-1/aprovar");
});

test("regra 9: bug sem a resposta sobre a principal é recusado", async () => {
  const { happensOnMain: _, ...semResposta } = bug("Sem classificar");
  const rota = `/epicos/${await criarEpico(cena)}/bugs`;
  const recusa = await cena.a.recusado("dados_invalidos", "POST", rota, semResposta, 400);
  expect(recusa.message).toContain("happensOnMain");
  expect(await cena.voce.ler("/epicos/EP-0/tarefas")).toEqual([]);
});

test("regra 11: bug alto aberto impede entregar a execução e o veredito positivo", async () => {
  const { a, b } = cena;
  await levarParaExecucao(cena);
  await entregarTarefa(a, "T-1");
  await a.criar("/epicos/EP-1/bugs", bug("Grave", { criticality: "alta" }));
  for (const tipo of ["relatorio", "roteiro-deploy"]) {
    await a.criar("/epicos/EP-1/documentos", documento(tipo));
  }
  const rota = "/epicos/EP-1/fase/entregar";
  expect((await a.recusado("fase_incompleta", "POST", rota)).message).toContain("B-1");
  await entregarTarefa(a, "B-1");
  await a.criar(rota);
  await conferirTarefa(b, "T-1");
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  const veredito = await b.recusado(
    "veredito_positivo_impedido",
    "POST",
    "/epicos/EP-1/fase/veredito",
    { verdict: "ressalvas", reason: "Quase" },
  );
  expect(veredito.message).toContain("B-1");
});

test("regra 11a: bug global só é entregue com o roteiro dele", async () => {
  const { a, voce } = cena;
  await a.criar("/epicos/EP-0/bugs", bug("Falha", { happensOnMain: true }));
  await a.criar("/tarefas/B-1/assumir");
  await a.criar("/tarefas/B-1/criterio", { n: 1, evidence: EVIDENCIA });
  const entrega = { note: "Pronto" };
  await a.recusado("roteiro_obrigatorio", "POST", "/tarefas/B-1/entregar", entrega);
  await a.recusado(
    "tarefa_obrigatoria",
    "POST",
    "/epicos/EP-0/documentos",
    documento("roteiro-deploy"),
  );
  await a.criar("/epicos/EP-0/documentos", { ...documento("roteiro-deploy"), taskKey: "B-1" });
  await a.criar("/tarefas/B-1/entregar", entrega);
  await conferirTarefa(cena.b, "B-1");
  const { nextActions } = await voce.criar("/tarefas/B-1/aprovar");
  expect(nextActions[0]).toMatchObject({ actor: "voce", code: "montar_lote" });
  await a.recusado("epico_global_sem_fase", "POST", "/epicos/EP-0/fase/entregar");
});

test("regras 12 e 14: a recusa da entrega lista tudo o que falta", async () => {
  const { a } = cena;
  const epico = await criarEpico(cena);
  const plano = await a.recusado("fase_incompleta", "POST", `/epicos/${epico}/fase/entregar`);
  for (const falta of ["Plano", "Plano executivo", "ao menos uma tarefa", "tarefa final"]) {
    expect(plano.message).toContain(falta);
  }
  const { epico: outro } = await levarParaExecucao(cena, [
    etapa("Um"),
    etapa("Final", { isFinalValidation: true }),
  ]);
  await a.criar("/tarefas/T-1/assumir");
  const execucao = await a.recusado("fase_incompleta", "POST", `/epicos/${outro}/fase/entregar`);
  for (const falta of ["T-1", "T-2", "Relatório", "Roteiro de deploy"]) {
    expect(execucao.message).toContain(falta);
  }
});

test("regra 15: veredito exige o documento da rodada, e a fase não é entregue sem ele", async () => {
  const { a, b, voce } = cena;
  await levarParaExecucao(cena);
  await entregarTarefa(a, "T-1");
  await entregarExecucao(a, "EP-1");
  await b.recusado("conferencia_pede_veredito", "POST", "/epicos/EP-1/fase/entregar");
  const rota = "/epicos/EP-1/fase/veredito";
  const veredito = { verdict: "pode-subir", reason: "Certo" };
  await b.recusado("conferencia_sem_documento", "POST", rota, veredito);
  await conferirTarefa(b, "T-1");
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  await b.recusado("motivo_obrigatorio", "POST", rota, { verdict: "pode-subir" });
  await b.criar(rota, veredito);
  const devolver = "/epicos/EP-1/fase/devolver-conferencia";
  await voce.recusado("motivo_obrigatorio", "POST", devolver);
  expect((await voce.criar(devolver, { reason: "Faltou um caso" })).epic).toMatchObject({
    phase: "executar",
    round: 2,
  });
});

test("regra 18: subida espera a pendência, o preparo, a ordem e a evidência", async () => {
  const { a, b, voce } = cena;
  const targets = [{ repo: "api", branch: "feat/TS-1-exportar" }];
  await levarParaExecucao(cena, [etapa("Final", { isFinalValidation: true, targets })]);
  await entregarTarefa(a, "T-1");
  await entregarExecucao(a, "EP-1");
  await conferirTarefa(b, "T-1");
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  await b.criar("/epicos/EP-1/fase/veredito", { verdict: "pode-subir", reason: "Certo" });
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  await a.criar("/epicos/EP-1/documentos", documento("pedido-aprovacao"));
  await a.criar("/epicos/EP-1/fase/entregar");
  await a.criar("/epicos/EP-1/pendencias", {
    kind: "decisao",
    title: "Que horas subir?",
    blocks: { scope: "subida" },
  });
  const iniciar = "/epicos/EP-1/fase/iniciar-subida";
  await voce.recusado("pendencia_de_subida", "POST", iniciar);
  await voce.criar("/pendencias/P-1/resolver", { answer: "22h" });
  await voce.criar(iniciar);

  const passos = "/epicos/EP-1/passos";
  await voce.recusado("so_sessao", "PUT", passos, { steps: [{ kind: "passo", title: "x" }] });
  await a.recusado("sem_passos", "PUT", passos, { steps: [] });
  const steps = [
    { kind: "preparo", title: "Avisar" },
    { kind: "passo", title: "Banco" },
    { kind: "passo", title: "Api" },
  ];
  await a.definir(passos, { steps });
  expect((await a.definir(passos, { steps })).changed).toBe(false);
  await voce.recusado("preparo_pendente", "POST", `${passos}/1/feito`);
  await voce.criar(`${passos}/1/feito`, { kind: "preparo" });
  await voce.recusado("passo_fora_de_ordem", "POST", `${passos}/2/feito`);
  await voce.recusado("passo_inexistente", "POST", `${passos}/9/feito`);
  await voce.recusado("dados_invalidos", "POST", `${passos}/x/feito`, {}, 400);
  await a.recusado("passo_nao_feito", "POST", `${passos}/1/conferir`, { evidence: EVIDENCIA });
  await voce.criar(`${passos}/1/feito`);
  await a.recusado("evidencia_insuficiente", "POST", `${passos}/1/conferir`, { evidence: "ok" });
  const conferido = await a.criar(`${passos}/1/conferir`, { evidence: EVIDENCIA });
  expect(
    conferido.steps.map(({ doneAt, checkedAt }) => [doneAt !== null, checkedAt !== null]),
  ).toEqual([
    [true, false],
    [true, true],
    [false, false],
  ]);
  await a.recusado("passo_ja_feito", "PUT", passos, { steps: [{ kind: "passo", title: "Outro" }] });
  const { pullRequest } = await registrarPr(a, "EP-1");
  await a.editar(`/prs/${pullRequest.id}`, { hasConflict: true });
  expect((await voce.ler("/epicos/EP-1")).nextActions[0]).toMatchObject({
    code: "voltar_para_execucao",
  });
});

test("PATCH: campos livres, critérios só em A fazer e campo desconhecido recusado", async () => {
  const { a, b, voce } = cena;
  await levarParaExecucao(cena, [etapa("Um"), etapa("Final", { isFinalValidation: true })]);
  const { task } = await a.editar("/tarefas/T-1", {
    title: "Um, revisto",
    dependsOn: ["T-2"],
    order: 9,
    criteria: [{ text: "Outro", howToVerify: "curl" }],
  });
  expect(task).toMatchObject({ title: "Um, revisto", dependsOn: ["T-2"], order: 9, version: 2 });
  await a.recusado("ciclo_de_dependencias", "PATCH", "/tarefas/T-2", { dependsOn: ["T-1"] });
  await a.recusado("dados_invalidos", "PATCH", "/tarefas/T-1", { status: "done" }, 400);
  await a.criar("/tarefas/T-2/assumir");
  await a.recusado("edicao_so_a_fazer", "PATCH", "/tarefas/T-2", {
    criteria: [{ text: "x", howToVerify: "y" }],
  });
  await b.recusado("tarefa_de_outra_sessao", "PATCH", "/tarefas/T-2", { title: "x" });
  await voce.editar("/tarefas/T-2", { criticality: "alta" });
  expect((await voce.editar("/epicos/EP-1", { window: "Terça, 22h" })).epic.window).toBe(
    "Terça, 22h",
  );
  const filtradas = async (filtro: string) =>
    (await voce.ler<{ key: string }[]>(`/epicos/EP-1/tarefas?${filtro}`)).map(({ key }) => key);
  expect(await filtradas("status=doing")).toEqual(["T-2"]);
  expect(await filtradas("tipo=bug")).toEqual([]);
});

test("não encontrado, JSON quebrado e dados inválidos seguem o formato de erro", async () => {
  const { voce, a, servidor } = cena;
  await voce.recusado("nao_encontrado", "GET", "/epicos/EP-9", undefined, 404);
  await voce.recusado("nao_encontrado", "GET", "/tarefas/T-9", undefined, 404);
  await voce.recusado("nao_encontrado", "GET", "/empresas/nada", undefined, 404);
  await a.recusado("nao_encontrado", "POST", "/tarefas/T-9/assumir", {}, 404);
  await voce.recusado("dados_invalidos", "POST", "/empresas/exemplo/epicos", {}, 400);
  const quebrado = await fetch(`${servidor.url}/api/empresas/exemplo/epicos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Flux-Actor": "voce",
      "X-Flux-Token": servidor.token,
    },
    body: "{",
  });
  expect(quebrado.status).toBe(400);
  expect(await quebrado.json()).toMatchObject({ code: "json_invalido" });
});

test("ordem: por fase e por nome, e recusa de fase errada", async () => {
  const { a } = cena;
  await criarEpico(cena);
  const { text } = await a.ler<{ text: string }>("/epicos/EP-1/ordem");
  expect(text).toContain("EP-1 · Exportar · fase Planejar, rodada 1");
  expect(text).toContain("flux fase entregar EP-1");
  await a.ler("/epicos/EP-1/ordem?fase=planejar");
  await a.recusado("fase_diferente", "GET", "/epicos/EP-1/ordem?fase=executar");
  const ordem = (consulta: string) => `/empresas/exemplo/ordem?${consulta}`;
  for (const nome of ["novo", "bug", "bugs-globais", "bugs-conferir", "mudar&epico=EP-1"]) {
    expect((await a.ler<{ text: string }>(ordem(`nome=${nome}`))).text).not.toBe("");
  }
  await a.recusado("dados_invalidos", "GET", ordem("nome=outra"), undefined, 400);
  await a.recusado("dados_invalidos", "GET", ordem("nome=bugs-subir"), undefined, 400);
  await a.recusado("nao_encontrado", "GET", ordem("nome=bugs-subir&lote=L-1"), undefined, 404);
});
