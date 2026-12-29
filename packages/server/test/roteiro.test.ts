import type { Event, Session, TaskCard } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  bug,
  type Cena,
  codigos,
  conferirTarefa,
  criarEpico,
  darVeredito,
  documento,
  EVIDENCIA,
  entregarExecucao,
  entregarTarefa,
  etapa,
  levarParaExecucao,
  montarCena,
  type Resposta,
  registrarPr,
} from "./apoio.ts";

let cena: Cena;

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(() => cena.servidor.parar());

const BRANCH = "feat/TS-1-exportar";

test("roteiro completo: do épico criado ao encerrado", async () => {
  const { voce, a, b } = cena;
  const agora = async () => codigos(await voce.ler("/epicos/EP-1"));

  const criado = await voce.criar("/empresas/exemplo/epicos", { title: "Exportar em CSV" });
  expect(criado.epic).toMatchObject({ key: "EP-1", phase: "planejar", phaseState: "trabalho" });
  expect(codigos(criado)).toEqual(["claude:planejar"]);

  const criadas = await a.criar("/epicos/EP-1/tarefas", {
    tasks: [
      etapa("Gerar o arquivo", { targets: [{ repo: "api", branch: BRANCH }] }),
      etapa("Mostrar o botão", { dependsOn: ["#1"] }),
      etapa("Escrever a ajuda"),
      etapa("Validar o conjunto", { isFinalValidation: true, dependsOn: ["#1", "#2", "#3"] }),
    ],
  });
  expect(codigos(criadas)).toEqual(["claude:planejar"]);
  expect(criadas.tasks.map(({ key, dependsOn }) => [key, dependsOn])).toEqual([
    ["T-1", []],
    ["T-2", ["T-1"]],
    ["T-3", []],
    ["T-4", ["T-1", "T-2", "T-3"]],
  ]);

  await a.recusado("fase_incompleta", "POST", "/epicos/EP-1/fase/entregar", { note: "Pronto" });
  const pendencia = await a.criar("/epicos/EP-1/pendencias", {
    kind: "decisao",
    title: "Qual separador?",
    options: [";", ","],
    recommendation: ";",
    blocks: { scope: "inicio" },
  });
  expect(pendencia.pendency.key).toBe("P-1");
  expect(codigos(pendencia)).toEqual(["voce:responder_pendencia", "claude:planejar"]);
  for (const tipo of ["plano", "plano-executivo"]) {
    expect(codigos(await a.criar("/epicos/EP-1/documentos", documento(tipo)))).toEqual([
      "voce:responder_pendencia",
      "claude:planejar",
    ]);
  }
  expect(codigos(await a.criar("/epicos/EP-1/fase/entregar", { note: "Plano pronto" }))).toEqual([
    "voce:responder_pendencia",
    "voce:ler_plano",
    "voce:pedir_revisao",
  ]);

  expect(codigos(await voce.criar("/epicos/EP-1/fase/pedir-revisao"))).toEqual([
    "voce:responder_pendencia",
    "claude:revisar",
  ]);
  await a.recusado("fase_incompleta", "POST", "/epicos/EP-1/fase/entregar", { note: "Revisto" });
  const resolvida = await voce.criar("/pendencias/P-1/resolver", { answer: ";" });
  expect(resolvida.decision).toMatchObject({ key: "D-1", source: "pendencia", pendencyKey: "P-1" });
  expect(codigos(resolvida)).toEqual(["claude:revisar"]);
  expect(codigos(await a.criar("/epicos/EP-1/fase/entregar", { note: "Revisto" }))).toEqual([
    "voce:aprovar_plano",
  ]);
  expect(codigos(await voce.criar("/epicos/EP-1/fase/aprovar-plano"))).toEqual(["claude:executar"]);

  const assumida = await a.criar("/tarefas/T-1/assumir");
  expect(assumida.task).toMatchObject({ status: "doing", ownerSessionId: "A" });
  expect(assumida.nextActions[0]).toMatchObject({ title: "Continuar T-1" });
  const marcada = await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  expect(marcada.nextActions).toMatchObject([{ code: "executar", title: "Continuar T-1" }]);
  const commit = await a.criar("/tarefas/T-1/commit", { hash: "abcdef1", message: "feat: csv" });
  expect(commit.task.commits).toEqual([{ repo: "api", hash: "abcdef1", message: "feat: csv" }]);
  expect(commit.nextActions).toMatchObject([{ code: "executar", title: "Continuar T-1" }]);
  const entregue = await a.criar("/tarefas/T-1/entregar", { note: "Arquivo gerado" });
  expect(entregue.task.status).toBe("review");
  expect(entregue.nextActions[0]).toMatchObject({ code: "executar", title: "Executar T-2" });
  for (const [chave, seguinte] of [
    ["T-2", "Executar T-3"],
    ["T-3", "Executar T-4"],
    ["T-4", "Fechar a execução"],
  ] as const) {
    await entregarTarefa(a, chave);
    expect((await voce.ler("/epicos/EP-1")).nextActions).toMatchObject([{ title: seguinte }]);
  }
  expect(await agora()).toEqual(["claude:fechar_execucao"]);

  const conferir = await entregarExecucao(a, "EP-1");
  expect(conferir.epic).toMatchObject({
    phase: "conferir",
    phaseState: "trabalho",
    branchHeads: [{ repo: "api", branch: BRANCH, hash: null }],
  });
  expect(conferir.nextActions).toMatchObject([{ code: "conferir", newConversation: true }]);

  for (const chave of ["T-1", "T-2", "T-3", "T-4"]) {
    await conferirTarefa(b, chave);
    expect(await agora()).toEqual(["claude:conferir"]);
  }
  expect(codigos(await darVeredito(b, "EP-1", "pode-subir"))).toEqual([
    "voce:ler_conferencia",
    "voce:aprovar_conferencia",
  ]);
  const aprovada = await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  expect(aprovada.epic.phase).toBe("publicar");
  expect(codigos(aprovada)).toEqual(["claude:publicar"]);
  expect(
    (await voce.ler<{ status: string }[]>("/epicos/EP-1/tarefas")).map((t) => t.status),
  ).toEqual(["done", "done", "done", "done"]);
  const situacoes = async () => [
    ...new Set(
      (await voce.ler<TaskCard[]>("/epicos/EP-1/tarefas")).map(({ situation }) => situation),
    ),
  ];
  expect(await situacoes()).toEqual(["pronto_para_pr"]);

  expect(codigos(await a.criar("/epicos/EP-1/documentos", documento("pedido-aprovacao")))).toEqual([
    "claude:publicar",
  ]);
  const semPr = await a.recusado("fase_incompleta", "POST", "/epicos/EP-1/fase/entregar");
  expect(semPr.message).toContain("PR de api");
  const registrado = await registrarPr(a, "EP-1");
  expect(registrado.pullRequest).toMatchObject({ epicKey: "EP-1", taskKeys: ["T-1"], number: 1 });
  expect(await situacoes()).toEqual(["pr_aberto"]);
  expect(await voce.ler("/tarefas/T-1")).toMatchObject({ situation: "pr_aberto" });
  expect(codigos(registrado)).toEqual(["claude:publicar"]);
  const definidos = await a.definir("/epicos/EP-1/passos", {
    steps: [
      { kind: "preparo", title: "Avisar o grupo" },
      { kind: "passo", title: "Subir a api" },
    ],
  });
  expect(codigos(definidos)).toEqual(["claude:publicar"]);
  expect(codigos(await a.criar("/epicos/EP-1/fase/entregar", { note: "PR aberto" }))).toEqual([
    "voce:enviar_pedido",
    "voce:iniciar_subida",
  ]);

  expect(codigos(await voce.criar("/epicos/EP-1/fase/iniciar-subida"))).toEqual([
    "voce:fazer_preparo",
  ]);
  expect(codigos(await voce.criar("/epicos/EP-1/passos/1/feito", { kind: "preparo" }))).toEqual([
    "voce:fazer_passo",
  ]);
  expect(codigos(await voce.criar("/epicos/EP-1/passos/1/feito"))).toEqual([
    "claude:conferir_passo",
  ]);
  await voce.recusado("encerramento_impedido", "POST", "/epicos/EP-1/fase/encerrar");
  const conferido = await b.criar("/epicos/EP-1/passos/1/conferir", { evidence: EVIDENCIA });
  expect(conferido.steps.at(-1)).toMatchObject({ checkedBySessionId: "B", evidence: EVIDENCIA });
  expect(codigos(conferido)).toEqual(["voce:encerrar"]);
  const rotaDoPr = `/prs/${registrado.pullRequest.id}`;
  await a.editar(rotaDoPr, { state: "mergeado" });
  expect(await situacoes()).toEqual(["aguardando_deploy"]);
  await a.editar(rotaDoPr, { state: "em_producao" });
  expect(await situacoes()).toEqual(["concluido"]);
  const fim = await voce.criar("/epicos/EP-1/fase/encerrar");
  expect(fim.epic).toMatchObject({ phase: "encerrado" });
  expect(fim.nextActions).toEqual([]);

  const { events } = await voce.ler("/epicos/EP-1/eventos?limite=200");
  const autores = (tipo: string) => [
    ...new Set(
      events
        .filter((event) => event.type === tipo)
        .map(({ actor }) => (actor.kind === "sessao" ? actor.sessionId : actor.kind)),
    ),
  ];
  const esperado: Record<string, string[]> = {
    epico_criado: ["voce"],
    sessao_ligada: ["A", "B"],
    tarefa_criada: ["A"],
    pendencia_criada: ["A"],
    documento_gravado: ["B", "A"],
    fase_entregue: ["A"],
    revisao_pedida: ["voce"],
    pendencia_resolvida: ["voce"],
    decisao_registrada: ["voce"],
    plano_aprovado: ["voce"],
    tarefa_assumida: ["A"],
    criterio_marcado: ["A"],
    commit_registrado: ["A"],
    tarefa_entregue: ["A"],
    tarefa_conferida: ["B"],
    veredito: ["B"],
    conferencia_aprovada: ["voce"],
    tarefa_aprovada: ["voce"],
    pr_registrado: ["A"],
    pr_editado: ["A"],
    passos_definidos: ["A"],
    subida_iniciada: ["voce"],
    preparo_feito: ["voce"],
    passo_feito: ["voce"],
    passo_conferido: ["B"],
    epico_encerrado: ["voce"],
  };
  expect([...new Set(events.map((event) => event.type))].sort()).toEqual(
    Object.keys(esperado).sort(),
  );
  for (const [tipo, quem] of Object.entries(esperado)) {
    expect(autores(tipo).sort(), tipo).toEqual([...quem].sort());
  }
  expect(events.filter((event) => event.type === "tarefa_criada")).toHaveLength(4);
  expect(events.find((event) => event.type === "commit_registrado")?.summary).toContain(
    "não conferido no git",
  );
  expect(events.find((event) => event.type === "subida_iniciada")).toMatchObject({
    before: { phase: "publicar" },
    after: { phase: "subir" },
  });
});

test("reprovação: volta para executar, rodada 2, e quem corrigiu não confere", async () => {
  const { a, b, sessao } = cena;
  const { epico, chaves } = await levarParaExecucao(cena);
  const [final = ""] = chaves;
  await entregarTarefa(a, final);
  await entregarExecucao(a, epico);

  await a.recusado("conferente_trabalhou", "POST", `/tarefas/${final}/conferir`, {
    result: "aprovar",
    evidence: EVIDENCIA,
  });
  await a.criar(`/epicos/${epico}/documentos`, documento("conferencia"));
  await a.recusado("conferente_executou", "POST", `/epicos/${epico}/fase/veredito`, {
    verdict: "nao-pode",
    reason: "Falhou",
  });

  const { bug: defeito } = await b.criar(
    `/epicos/${epico}/bugs`,
    bug("Cabeçalho some", { criticality: "alta" }),
  );
  expect(defeito).toMatchObject({ key: "B-1", epicKey: epico, origin: "epico" });
  await b.criar(`/tarefas/${final}/conferir`, {
    result: "reprovar",
    reason: "Sem cabeçalho",
    hasDefect: true,
    bugKey: "B-1",
    criteria: [1],
  });
  const reprovado = await darVeredito(b, epico, "nao-pode");
  expect(reprovado.epic).toMatchObject({ phase: "executar", phaseState: "trabalho", round: 2 });

  await entregarTarefa(a, "B-1");
  await entregarTarefa(b, final);
  await entregarExecucao(a, epico);
  await b.criar(`/epicos/${epico}/documentos`, documento("conferencia"));
  await b.recusado("conferente_executou", "POST", `/epicos/${epico}/fase/veredito`, {
    verdict: "pode-subir",
    reason: "Certo",
  });

  const c = await sessao("C");
  await c.recusado("veredito_positivo_impedido", "POST", `/epicos/${epico}/fase/veredito`, {
    verdict: "pode-subir",
    reason: "Certo",
  });
  await conferirTarefa(c, "B-1");
  await conferirTarefa(c, final);
  const aprovado = await darVeredito(c, epico, "pode-subir");
  expect(aprovado.epic).toMatchObject({ phaseState: "entregue", verdict: "pode-subir" });
  const conferencias = (
    await c.ler<{ type: string; round: number }[]>(`/epicos/${epico}/documentos`)
  )
    .filter(({ type }) => type === "conferencia")
    .map(({ round }) => round);
  expect(conferencias).toEqual([1, 2]);
});

async function publicar({ a, b, voce }: Cena, epico: string, veredito: string): Promise<void> {
  await entregarExecucao(a, epico);
  for (const { key, status } of await b.ler<{ key: string; status: string }[]>(
    `/epicos/${epico}/tarefas`,
  )) {
    if (status === "review") await conferirTarefa(b, key);
  }
  await darVeredito(b, epico, veredito);
  await voce.criar(`/epicos/${epico}/fase/aprovar-conferencia`);
}

test("volta depois da conferência, com o mesmo PR e um bug baixo aberto", async () => {
  const { a, b, voce } = cena;
  const { epico, chaves } = await levarParaExecucao(cena, [
    etapa("Validação final", {
      isFinalValidation: true,
      targets: [{ repo: "api", branch: BRANCH }],
    }),
  ]);
  const [final = ""] = chaves;
  await a.criar(`/tarefas/${final}/assumir`);
  await a.criar(`/tarefas/${final}/criterio`, { n: 1, evidence: EVIDENCIA });
  await a.criar(`/tarefas/${final}/commit`, { hash: "abcdef1" });
  await a.criar(`/tarefas/${final}/entregar`, { note: "Pronto" });
  await publicar(cena, epico, "pode-subir");
  await a.criar(`/epicos/${epico}/documentos`, documento("pedido-aprovacao"));
  const { pullRequest } = await registrarPr(a, "EP-1");
  await a.editar(`/prs/${pullRequest.id}`, { reviewState: "mudancas_pedidas" });
  const publicado = await a.criar(`/epicos/${epico}/fase/entregar`);
  expect(codigos(publicado)).toEqual([
    "voce:voltar_para_execucao",
    "voce:enviar_pedido",
    "voce:iniciar_subida",
  ]);

  await a.criar(`/epicos/${epico}/bugs`, bug("Espaço sobrando"));
  const recusa = await a.recusado("fase_nao_executa", "POST", "/tarefas/B-1/assumir");
  expect(recusa.next).toContain('"Voltar para execução" na tela');
  await a.recusado("fase_sem_trabalho_novo", "POST", `/epicos/${epico}/tarefas`, {
    tasks: [etapa("Atender o PR")],
  });
  await a.recusado(
    "so_voce",
    "POST",
    `/epicos/${epico}/fase/voltar-para-execucao`,
    { reason: "PR" },
    403,
  );
  await voce.recusado("motivo_obrigatorio", "POST", `/epicos/${epico}/fase/voltar-para-execucao`);
  const volta = await voce.criar(`/epicos/${epico}/fase/voltar-para-execucao`, {
    reason: "PR #1: mudanças pedidas",
  });
  expect(volta.epic).toMatchObject({ phase: "executar", round: 2 });

  const { tasks } = await a.criar(`/epicos/${epico}/tarefas`, { tasks: [etapa("Atender o PR")] });
  await entregarTarefa(a, tasks[0]?.key ?? "");
  await entregarExecucao(a, epico);
  await conferirTarefa(b, tasks[0]?.key ?? "");
  await b.criar(`/epicos/${epico}/documentos`, documento("conferencia"));
  await b.recusado("bugs_abertos_pedem_ressalvas", "POST", `/epicos/${epico}/fase/veredito`, {
    verdict: "pode-subir",
    reason: "Certo",
  });
  await b.criar(`/epicos/${epico}/fase/veredito`, { verdict: "ressalvas", reason: "Bug baixo" });
  await voce.criar(`/epicos/${epico}/fase/aprovar-conferencia`);
  const { pullRequests } = await a.ler<{ pullRequests: { id: string }[] }>(`/epicos/${epico}`);
  expect(pullRequests.map(({ id }) => id)).toEqual([pullRequest.id]);
  await a.definir(`/epicos/${epico}/passos`, { steps: [{ kind: "passo", title: "Subir a api" }] });
  await a.criar(`/epicos/${epico}/fase/entregar`);

  await voce.criar(`/epicos/${epico}/fase/iniciar-subida`);
  await voce.criar(`/epicos/${epico}/passos/1/feito`);
  const feito = await b.criar(`/epicos/${epico}/passos/1/conferir`, { evidence: EVIDENCIA });
  expect(codigos(feito)).toContain("voce:decidir_bugs_abertos");
  const impedido = await voce.recusado(
    "encerramento_impedido",
    "POST",
    `/epicos/${epico}/fase/encerrar`,
  );
  expect(impedido.message).toContain("B-1");
  await a.recusado("so_voce", "POST", "/tarefas/B-1/transferir-para-global", {}, 403);
  const { task } = await voce.criar("/tarefas/B-1/transferir-para-global");
  expect(task).toMatchObject({ epicKey: "EP-0", origin: "global", foundInEpicKey: epico });
  expect((await voce.criar(`/epicos/${epico}/fase/encerrar`)).epic.phase).toBe("encerrado");
});

test("plano aprovado sem revisão exige o motivo e nenhuma pendência de início", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/tarefas`, {
    tasks: [etapa("Final", { isFinalValidation: true })],
  });
  for (const tipo of ["plano", "plano-executivo"]) {
    await a.criar(`/epicos/${epico}/documentos`, documento(tipo));
  }
  const { pendency } = await a.criar(`/epicos/${epico}/pendencias`, {
    kind: "pergunta",
    title: "Qual formato?",
    blocks: { scope: "inicio" },
  });
  await a.criar(`/epicos/${epico}/fase/entregar`);
  const rota = `/epicos/${epico}/fase/aprovar-sem-revisao`;
  await voce.recusado("motivo_obrigatorio", "POST", rota);
  await voce.recusado("pendencia_de_inicio", "POST", rota, { reason: "Pequeno" });
  await voce.criar(`/pendencias/${pendency.key}/resolver`, { answer: "CSV" });
  expect((await voce.criar(rota, { reason: "Pequeno" })).epic.phase).toBe("executar");
});

test("trilha simples: a conferência aprovada encerra, e bug aberto impede", async () => {
  const { a, b, voce } = cena;
  const { epico, chaves } = await levarParaExecucao(cena, undefined, { track: "simples" });
  await a.criar(`/epicos/${epico}/bugs`, bug("Detalhe"));
  await entregarTarefa(a, chaves[0] ?? "");
  await a.criar(`/epicos/${epico}/documentos`, documento("relatorio"));
  await a.criar(`/epicos/${epico}/fase/entregar`);
  await conferirTarefa(b, chaves[0] ?? "");
  expect(codigos(await darVeredito(b, epico, "ressalvas"))).toEqual([
    "voce:ler_conferencia",
    "voce:decidir_bugs_abertos",
    "voce:aprovar_conferencia",
  ]);
  const rota = `/epicos/${epico}/fase/aprovar-conferencia`;
  await voce.recusado("conferencia_nao_aprovavel", "POST", rota);
  await voce.criar("/tarefas/B-1/descartar", { reason: "Não vale a pena" });
  expect((await voce.criar(rota)).epic).toMatchObject({ phase: "encerrado" });
  expect(await voce.ler(`/tarefas/${chaves[0]}`)).toMatchObject({ situation: "concluido" });
  await voce.criar(`/epicos/${epico}/fase/reabrir`, { phase: "executar", reason: "Faltou algo" });
});

test("pendência externa é de terceiros; a de publicação só aparece e segura na hora dela", async () => {
  const { a, b, voce } = cena;
  const { epico, chaves } = await levarParaExecucao(cena);
  await a.criar(`/epicos/${epico}/pendencias`, {
    kind: "dependencia",
    title: "Credencial do parceiro",
    whoDecides: "Parceiro",
    blocks: { scope: "nada" },
  });
  const criada = await a.criar(`/epicos/${epico}/pendencias`, {
    kind: "decisao",
    title: "Em que dia publicar?",
    blocks: { scope: "publicacao" },
  });
  expect(codigos(criada)).toEqual(["claude:executar", "terceiros:aguardar_terceiros"]);
  type Inicio = Record<"yours" | "waitingOthers", { epic: { key: string } }[]>;
  const inicio = await voce.ler<Inicio>("/empresas/exemplo/inicio");
  expect(inicio.yours).toEqual([]);
  expect(inicio.waitingOthers.map(({ epic }) => epic.key)).toEqual([epico]);

  await entregarTarefa(a, chaves[0] ?? "");
  await publicar(cena, epico, "pode-subir");
  await a.criar(`/epicos/${epico}/documentos`, documento("pedido-aprovacao"));
  const rota = `/epicos/${epico}/fase/entregar`;
  expect((await a.recusado("fase_incompleta", "POST", rota)).message).toContain("P-2");
  expect(codigos(await b.ler(`/epicos/${epico}`))).toContain("voce:responder_pendencia");
  await voce.criar("/pendencias/P-2/resolver", { answer: "Terça" });
  await a.criar(rota);
});

test("relógio: a sessão que executou não conta como conferindo, e silêncio de 16 min não conta", async () => {
  await cena.servidor.parar();
  let hora = new Date("2026-12-28T12:00:00.000Z");
  cena = await montarCena({ agora: () => hora });
  const { a, voce, sessao } = cena;
  const { epico, chaves } = await levarParaExecucao(cena);
  await a.criar("/sessoes", { id: "A", cwd: cena.pasta, epicKey: epico, role: "executar" });
  await a.criar(`/tarefas/${chaves[0]}/assumir`);
  const acao = async () => (await voce.ler(`/epicos/${epico}`)).nextActions[0];
  expect(await acao()).toMatchObject({ code: "executar", working: { sessionId: "A" } });

  hora = new Date("2026-12-28T12:16:00.000Z");
  expect(await acao()).toMatchObject({ code: "executar", command: `/flux:seguir ${epico}` });
  await a.criar("/sessoes/A/sinal");
  expect(await acao()).toMatchObject({ working: { lastSeenAt: hora.toISOString() } });

  await a.criar(`/tarefas/${chaves[0]}/criterio`, { n: 1, evidence: EVIDENCIA });
  await a.criar(`/tarefas/${chaves[0]}/entregar`, { note: "Pronto" });
  const entregue: Resposta = await entregarExecucao(a, epico);
  await a.criar("/sessoes", { id: "A", cwd: cena.pasta, role: "conferir" });
  expect(entregue.nextActions[0]).toMatchObject({ code: "conferir", newConversation: true });
  const daExecutora = await acao();
  expect(daExecutora).toMatchObject({ code: "conferir", newConversation: true });
  expect(daExecutora).not.toHaveProperty("working");

  await sessao("C", { epicKey: epico, role: "conferir" });
  expect(await acao()).toMatchObject({ code: "conferir", working: { sessionId: "C" } });
  const { activeSessions } = await voce.ler<{ activeSessions: Session[] }>(
    "/empresas/exemplo/inicio",
  );
  expect(activeSessions.map(({ id }) => id).sort()).toEqual(["A", "C"]);
});

test("histórico: paginado, com antes e depois, e nenhuma rota ou comando apaga evento", async () => {
  const { a, voce, servidor } = cena;
  const { epico, chaves } = await levarParaExecucao(cena);
  await a.criar(`/tarefas/${chaves[0]}/assumir`);
  const tarefa = await voce.ler(`/tarefas/${chaves[0]}/eventos`);
  expect(tarefa.events.map(({ type }) => type)).toEqual(["tarefa_assumida", "tarefa_criada"]);
  expect(tarefa.events[0]).toMatchObject({
    actor: { kind: "sessao", sessionId: "A" },
    companyId: "exemplo",
    before: { status: "todo" },
    after: { status: "doing" },
  });

  const todos = (await voce.ler(`/epicos/${epico}/eventos`)).events;
  const paginas: Event[] = [];
  let antes: number | null = null;
  do {
    const pagina: Resposta = await voce.ler(
      `/epicos/${epico}/eventos?limite=3${antes === null ? "" : `&antes=${antes}`}`,
    );
    paginas.push(...pagina.events);
    antes = pagina.next;
  } while (antes !== null);
  expect(paginas).toEqual(todos);
  await voce.recusado(
    "dados_invalidos",
    "GET",
    `/epicos/${epico}/eventos?limite=x`,
    undefined,
    400,
  );

  const { ROUTES } = await import("../src/routes/index.ts");
  expect(ROUTES.map(({ method }) => method as string)).not.toContain("DELETE");
  const { DatabaseSync } = await import("node:sqlite");
  const { join } = await import("node:path");
  const banco = new DatabaseSync(join(servidor.home, "flux.db"));
  expect(() => banco.exec("DELETE FROM events")).toThrow("não é apagado");
  expect(() => banco.exec("UPDATE events SET summary = ''")).toThrow("não muda");
  banco.close();
});

test("nota entra no histórico sem mudar a tarefa, e todo sucesso diz o próximo passo", async () => {
  const { a, voce, servidor } = cena;
  const { chaves } = await levarParaExecucao(cena);
  const [chave = ""] = chaves;
  const antes = await a.ler<{ version: number }>(`/tarefas/${chave}`);
  const texto = 'com "aspas" e\nlinha 2';
  expect(await a.criar(`/tarefas/${chave}/notas`, { text: texto })).toEqual({
    note: texto,
    epicKey: "EP-1",
    taskKey: chave,
  });
  await voce.criar("/epicos/EP-1/notas", { text: "do épico" });
  await a.recusado("texto_obrigatorio", "POST", "/epicos/EP-1/notas", { text: " " });
  expect(await a.ler(`/tarefas/${chave}`)).toEqual(antes);
  const { events } = await a.ler("/epicos/EP-1/eventos?limite=2");
  expect(events.map(({ type, taskKey }) => [type, taskKey])).toEqual([
    ["nota", null],
    ["nota", chave],
  ]);

  for (const rota of ["/empresas", "/epicos/EP-1", `/tarefas/${chave}`, "/epicos/EP-1/prs"]) {
    const resposta = await fetch(`${servidor.url}/api${rota}?empresa=exemplo`);
    const passo = decodeURIComponent(resposta.headers.get("X-Flux-Proximo") ?? "");
    expect(passo, rota).toMatch(/\bflux [a-z]/);
  }
});
