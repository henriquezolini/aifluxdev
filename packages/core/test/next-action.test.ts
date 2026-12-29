import { describe, expect, test } from "vitest";
import {
  type Action,
  type Bug,
  epicDecisions,
  type NextActionSnapshot,
  nextAction,
  nextActionReference,
  nextReleaseAction,
  type Phase,
  type PhaseState,
  type PrComment,
  type Release,
  type Session,
} from "../src/index.ts";
import {
  analysis,
  bug,
  epic,
  globalEpic,
  NOW,
  pendency,
  pr,
  prComment,
  release,
  releaseSnapshot,
  request,
  snapshot,
  step,
  task,
} from "./support.ts";

const view = (patch: Partial<NextActionSnapshot> = {}): NextActionSnapshot => ({
  ...snapshot(),
  requests: [],
  sessions: [],
  releases: [],
  ...patch,
});
const at = (
  phase: Phase,
  phaseState: PhaseState,
  patch: Partial<NextActionSnapshot> = {},
): NextActionSnapshot => view({ ...patch, epic: epic({ ...patch.epic, phase, phaseState }) });
const onGlobal = (patch: Partial<NextActionSnapshot>) => view({ ...patch, epic: globalEpic() });

const seen = new Set<string>();
const actions = (state: NextActionSnapshot): Action[] => {
  const found = nextAction(state, NOW);
  for (const action of found) {
    seen.add(action.code);
    expect(action.title.trim(), action.code).not.toBe("");
    expect(action.detail.trim(), action.code).not.toBe("");
  }
  return found;
};
const codes = (state: NextActionSnapshot) =>
  actions(state).map(({ actor, code }) => `${actor}:${code}`);

const minutesAgo = (minutes: number) => new Date(Date.parse(NOW) - minutes * 60_000).toISOString();
const live = (id: string, role: Session["role"], patch: Partial<Session> = {}): Session => ({
  id,
  companyId: "exemplo",
  cwd: "/tmp/exemplo",
  epicKey: "EP-1",
  role,
  startedAt: minutesAgo(60),
  lastSeenAt: minutesAgo(1),
  endedAt: null,
  ...patch,
});

const done = { doneAt: NOW };
const checked = { ...done, checkedAt: NOW };
const globalBug = (n: number, patch: Partial<Bug> = {}): Bug =>
  bug({ key: `B-${n}`, epicKey: "EP-0", origin: "global", order: n, ...patch });

test("resposta de pedido espera a sua leitura, depois da decisão e sem tirar a vez do Claude", () => {
  const requests = [
    request({ status: "respondido", answer: "Pronto", answeredAt: NOW }),
    request({ key: "S-2" }),
    request({ key: "S-3", status: "concluido" }),
  ];
  const found = actions(
    at("conferir", "trabalho", {
      requests,
      pendencies: [pendency({ blocks: { scope: "publicacao" } })],
    }),
  );
  expect(found.map(({ code }) => code)).toEqual(["responder_pendencia", "ler_pedido", "conferir"]);
  expect(found[1]).toMatchObject({ actor: "voce", target: { kind: "pedido", ref: "S-1" } });
  const closed = at("encerrado", "trabalho", {
    requests,
    epic: epic({ phase: "encerrado", closedAt: NOW }),
  });
  expect(actions(closed)).toEqual([]);
});

describe("pendências", () => {
  const scopes = ["inicio", "tarefa", "publicacao", "subida", "nada"] as const;
  const all = scopes.flatMap((scope, index) => [
    pendency({ key: `P-${index + 1}`, title: scope, blocks: { scope } }),
    pendency({
      key: `P-${index + 11}`,
      title: `pergunta ${scope}`,
      kind: "pergunta",
      blocks: { scope },
    }),
  ]);
  const asked = (state: NextActionSnapshot) =>
    actions(state)
      .filter(({ code }) => code === "responder_pendencia")
      .map(({ target }) => target?.ref);

  test("decisão e pergunta viram ação sua quando seguram a fase atual ou a seguinte", () => {
    const byPhase = (phase: Phase) => asked(at(phase, "trabalho", { pendencies: all }));
    expect(byPhase("planejar")).toEqual(["P-1", "P-11"]);
    expect(byPhase("revisar")).toEqual(["P-1", "P-11"]);
    expect(byPhase("executar")).toEqual(["P-2", "P-12"]);
    expect(byPhase("conferir")).toEqual(["P-3", "P-13"]);
    expect(byPhase("publicar")).toEqual(["P-3", "P-13", "P-4", "P-14"]);
    expect(byPhase("subir")).toEqual(["P-4", "P-14"]);
    expect(byPhase("encerrado")).toEqual([]);
    const simple = at("conferir", "trabalho", {
      pendencies: all,
      epic: epic({ track: "simples" }),
    });
    expect(asked(simple)).toEqual([]);
    expect(asked(onGlobal({ pendencies: all }))).toHaveLength(8);
    const answered = all.map((item) => ({ ...item, status: "resolvida" as const }));
    expect(asked(at("planejar", "trabalho", { pendencies: answered }))).toEqual([]);
  });

  test("dependência externa espera terceiros, em qualquer escopo e por último", () => {
    const external = pendency({
      kind: "dependencia",
      whoDecides: "Fornecedor",
      blocks: { scope: "nada" },
    });
    const found = actions(at("planejar", "entregue", { pendencies: [external] }));
    expect(found.at(-1)).toMatchObject({
      actor: "terceiros",
      code: "aguardar_terceiros",
      detail: "Depende de Fornecedor.",
      target: { kind: "pendencia", ref: "P-1" },
    });
    const bare = { ...external, whoDecides: null };
    expect(actions(at("subir", "trabalho", { pendencies: [bare] })).at(-1)?.detail).toBe(
      "Depende de alguém de fora.",
    );
  });

  test("a que bloqueia aparece antes da ação do Claude, com a recomendação", () => {
    const pendencies = [pendency({ recommendation: "CSV" })];
    const found = actions(at("planejar", "trabalho", { pendencies }));
    expect(found.map(({ code }) => code)).toEqual(["responder_pendencia", "planejar"]);
    expect(found[0]).toMatchObject({
      title: "Responder P-1: Qual formato?",
      detail: "Recomendação: CSV",
    });
  });
});

describe("planejar e revisar", () => {
  test("planejar / trabalho", () => {
    expect(actions(at("planejar", "trabalho"))).toEqual([
      {
        actor: "claude",
        code: "planejar",
        title: "Planejar o épico",
        detail: "Escrever o plano, o plano executivo e as tarefas.",
        command: "/flux:seguir EP-1",
      },
    ]);
  });

  test("planejar / entregue", () => {
    const state = at("planejar", "entregue");
    expect(codes(state)).toEqual([
      "voce:ler_plano",
      "voce:pedir_revisao",
      "voce:aprovar_sem_revisao",
    ]);
    expect(actions(state)[0]?.target).toEqual({ kind: "documento", ref: "EP-1/plano-executivo" });
    expect(codes({ ...state, pendencies: [pendency()] })).toEqual([
      "voce:responder_pendencia",
      "voce:ler_plano",
      "voce:pedir_revisao",
    ]);
  });

  test("revisar / trabalho pede conversa nova", () => {
    expect(actions(at("revisar", "trabalho"))).toMatchObject([
      { code: "revisar", command: "/flux:seguir EP-1", newConversation: true },
    ]);
  });

  test("revisar / entregue só pede aprovação sem pendência de início", () => {
    expect(codes(at("revisar", "entregue"))).toEqual(["voce:aprovar_plano"]);
    expect(codes(at("revisar", "entregue", { pendencies: [pendency()] }))).toEqual([
      "voce:responder_pendencia",
    ]);
    const external = pendency({ kind: "dependencia" });
    expect(codes(at("revisar", "entregue", { pendencies: [external] }))).toEqual([
      "terceiros:aguardar_terceiros",
    ]);
  });
});

describe("executar", () => {
  const execute = (patch: Partial<NextActionSnapshot>) => at("executar", "trabalho", patch);

  test("cita a próxima tarefa que pode ser assumida, na ordem", () => {
    const tasks = [
      task({ key: "T-3", order: 3 }),
      task({ key: "T-1", order: 1, dependsOn: ["T-3"] }),
      task({ key: "T-2", order: 2 }),
    ];
    expect(actions(execute({ tasks }))).toMatchObject([
      {
        code: "executar",
        title: "Executar T-2",
        command: "/flux:seguir EP-1",
        target: { kind: "tarefa", ref: "T-2" },
      },
    ]);
    const held = pendency({ blocks: { scope: "tarefa", ref: "T-2" } });
    expect(actions(execute({ tasks, pendencies: [held] })).at(-1)?.title).toBe("Executar T-3");
  });

  test("tarefa em andamento vem antes da próxima", () => {
    const tasks = [task(), task({ key: "T-2", order: 2, status: "doing", ownerSessionId: "A" })];
    expect(actions(execute({ tasks }))[0]?.title).toBe("Continuar T-2");
  });

  test("todas bloqueadas: só as pendências, ou destravar", () => {
    const tasks = [task({ status: "blocked" }), task({ key: "T-2", order: 2, dependsOn: ["T-1"] })];
    const held = pendency({ blocks: { scope: "tarefa", ref: "T-1" } });
    expect(codes(execute({ tasks, pendencies: [held] }))).toEqual(["voce:responder_pendencia"]);
    expect(codes(execute({ tasks, pendencies: [{ ...held, kind: "dependencia" }] }))).toEqual([
      "terceiros:aguardar_terceiros",
    ]);
    expect(actions(execute({ tasks }))).toMatchObject([
      { code: "destravar", detail: "Nenhuma tarefa pode andar: T-1, T-2." },
    ]);
  });

  test("nada a fazer: fechar a execução", () => {
    const tasks = [task({ status: "review" }), task({ key: "T-2", status: "discarded" })];
    expect(actions(execute({ tasks }))).toMatchObject([
      { code: "fechar_execucao", detail: expect.stringContaining("roteiro de deploy") },
    ]);
    const simple = actions(execute({ tasks, epic: epic({ track: "simples" }) }));
    expect(simple[0]?.detail).not.toContain("roteiro");
  });
});

describe("bugs depois da conferência", () => {
  const high = bug({ key: "B-2", order: 2, criticality: "alta" });
  const low = bug({ key: "B-1", order: 1, criticality: "baixa" });
  const round = (tasks: NextActionSnapshot["tasks"], number = 2) =>
    at("executar", "trabalho", { tasks, epic: epic({ round: number }) });

  test("o que impede a entrega vem antes, e o resto espera a sua escolha", () => {
    expect(actions(round([low, high]))).toMatchObject([
      {
        actor: "voce",
        code: "escolher_bugs",
        title: "Escolher o que corrigir agora: 1 bug opcional",
        detail: "B-2 impede a entrega e fica com o Claude. Este pode ficar para depois: B-1.",
      },
      { actor: "claude", code: "executar", title: "Executar B-2" },
    ]);
    expect(codes(round([low]))).toEqual(["voce:escolher_bugs"]);
  });

  test("escolhido para agora vai para o Claude; o que ele já começou não volta a perguntar", () => {
    expect(codes(round([{ ...low, queued: true }]))).toEqual(["claude:executar"]);
    expect(codes(round([{ ...low, workedSessionIds: ["A"] }]))).toEqual(["claude:executar"]);
  });

  test("na primeira rodada nada muda, a não ser a ordem", () => {
    expect(codes(round([low], 1))).toEqual(["claude:executar"]);
    expect(actions(round([low, high], 1))[0]?.title).toBe("Executar B-2");
  });
});

describe("conferir e publicar", () => {
  test("conferir / trabalho pede conversa nova", () => {
    expect(actions(at("conferir", "trabalho"))).toMatchObject([
      { code: "conferir", command: "/flux:seguir EP-1", newConversation: true },
    ]);
  });

  test("conferir / entregue, e na trilha simples os bugs antes da aprovação", () => {
    const tasks = [bug()];
    expect(codes(at("conferir", "entregue", { tasks }))).toEqual([
      "voce:ler_conferencia",
      "voce:aprovar_conferencia",
    ]);
    const simple = { tasks, epic: epic({ track: "simples" }) };
    expect(codes(at("conferir", "entregue", simple))).toEqual([
      "voce:ler_conferencia",
      "voce:decidir_bugs_abertos",
      "voce:aprovar_conferencia",
    ]);
  });

  test("publicar / trabalho e entregue", () => {
    expect(codes(at("publicar", "trabalho"))).toEqual(["claude:publicar"]);
    const delivered = at("publicar", "entregue");
    expect(codes(delivered)).toEqual(["voce:enviar_pedido", "voce:iniciar_subida"]);
    expect(actions(delivered)[0]?.target?.ref).toBe("EP-1/pedido-aprovacao");
    const pendencies = [pendency({ blocks: { scope: "subida" } })];
    expect(codes({ ...delivered, pendencies })).toEqual([
      "voce:responder_pendencia",
      "voce:enviar_pedido",
    ]);
  });

  test("comentário de PR: o Claude analisa, você revisa, e só então a subida é sugerida", () => {
    const withComments = (...comments: PrComment[]) => ({
      pullRequests: [pr({ reviewState: "mudancas_pedidas", comments })],
    });
    const fresh = withComments(prComment());
    const reviewed = withComments(prComment({ analysis: analysis() }));
    const closed = withComments(prComment({ analysis: analysis({ status: "encerrada" }) }));
    expect(codes(at("publicar", "entregue", fresh))).toEqual(["claude:analisar_comentarios"]);
    expect(codes(at("publicar", "entregue", reviewed))).toEqual(["voce:revisar_comentarios"]);
    expect(codes(at("publicar", "entregue", closed))[0]).toBe("voce:voltar_para_execucao");
    expect(codes(at("subir", "trabalho", fresh))).toContain("claude:analisar_comentarios");
    const bugs = { tasks: [bug()] };
    expect(codes(at("executar", "trabalho", { ...fresh, ...bugs }))[0]).toBe(
      "claude:analisar_comentarios",
    );
    const running = { tasks: [bug({ status: "doing" })] };
    expect(codes(at("executar", "trabalho", { ...fresh, ...running }))).not.toContain(
      "claude:analisar_comentarios",
    );
    expect(codes(at("conferir", "trabalho", reviewed))).toEqual(["claude:conferir"]);
    const merged = { pullRequests: [pr({ state: "mergeado", comments: [prComment()] })] };
    expect(codes(at("publicar", "entregue", merged))).toEqual([
      "voce:enviar_pedido",
      "voce:iniciar_subida",
    ]);
  });

  test("com comentário a tratar, iniciar a subida deixa de ser o botão principal", () => {
    const placeOf = (comments: PrComment[]) =>
      epicDecisions(
        at("publicar", "entregue", { pullRequests: [pr({ comments })] }),
        NOW,
      ).available.find(({ name }) => name === "iniciar-subida")?.place;
    expect(placeOf([])).toBe("principal");
    expect(placeOf([prComment()])).toBe("secundaria");
    expect(placeOf([prComment({ analysis: analysis() })])).toBe("secundaria");
  });

  test("PR com problema oferece voltar para execução, com o motivo", () => {
    const pullRequests = [
      pr({ reviewState: "mudancas_pedidas" }),
      pr({ id: "2", number: null, repo: "web", checks: "falhando", hasConflict: true }),
      pr({ id: "3", number: 3, reviewState: "sem_revisao", checks: "pendente" }),
      pr({ id: "4", number: 4, state: "mergeado", checks: "falhando" }),
    ];
    const returned = (state: NextActionSnapshot) =>
      actions(state).find(({ code }) => code === "voltar_para_execucao")?.detail;
    const reason =
      "PR #1: mudanças pedidas; PR de web: verificação falhando, conflito com a principal";
    expect(returned(at("publicar", "entregue", { pullRequests }))).toBe(reason);
    expect(returned(at("subir", "trabalho", { pullRequests }))).toBe(reason);
    expect(returned(at("publicar", "trabalho", { pullRequests }))).toBeUndefined();
    expect(returned(at("subir", "trabalho", { pullRequests: pullRequests.slice(2) }))).toBe(
      undefined,
    );
  });
});

describe("subir", () => {
  const deploy = (steps: NextActionSnapshot["steps"], patch: Partial<NextActionSnapshot> = {}) =>
    at("subir", "trabalho", { steps, ...patch });

  test("preparo, fazer e conferir se alternam", () => {
    const prep = step(1, { kind: "preparo", title: "Avisar" });
    expect(actions(deploy([prep, step(1)]))).toMatchObject([
      { code: "fazer_preparo", detail: expect.stringContaining("Avisar") },
    ]);
    const ready = { ...prep, ...done };
    expect(actions(deploy([ready, step(1, checked), step(2)]))).toMatchObject([
      { actor: "voce", code: "fazer_passo", target: { kind: "passo", ref: "EP-1 passo 2" } },
    ]);
    expect(actions(deploy([step(1, done), step(2)]))).toMatchObject([
      { actor: "claude", code: "conferir_passo", command: "/flux:seguir EP-1" },
    ]);
  });

  test("tudo conferido: decidir os bugs abertos ou encerrar", () => {
    const tasks = Array.from({ length: 7 }, (_, index) => bug({ key: `B-${index + 1}` }));
    expect(actions(deploy([step(1, checked)], { tasks }))).toMatchObject([
      { code: "decidir_bugs_abertos", detail: expect.stringContaining("B-5 e mais 2") },
    ]);
    expect(codes(deploy([step(1, checked)]))).toEqual(["voce:encerrar"]);
  });

  test("sem passos registrados, o Claude define", () => {
    expect(codes(deploy([]))).toEqual(["claude:definir_passos"]);
  });

  test("épico encerrado não pede nada", () => {
    expect(codes(at("encerrado", "entregue"))).toEqual([]);
  });
});

describe("bugs globais", () => {
  test("fila: só bug marcado que pode ser assumido", () => {
    const tasks = [
      globalBug(1),
      globalBug(2, { queued: true, waitingOn: "acesso" }),
      globalBug(3, { queued: true }),
      globalBug(4, { queued: true, criticality: "critica" }),
    ];
    expect(actions(onGlobal({ tasks }))).toMatchObject([
      {
        code: "corrigir_bugs",
        command: "/flux:bugs",
        detail: expect.stringContaining("2 bugs na fila. Próximo: B-4"),
      },
    ]);
    expect(codes(onGlobal({ tasks: tasks.slice(0, 2) }))).toEqual([]);
    const running = [globalBug(5, { status: "doing", ownerSessionId: "A" })];
    expect(actions(onGlobal({ tasks: running }))[0]?.title).toBe("Continuar B-5");
  });

  test("conferência: conversa nova, até 10 por vez, na ordem de publicação", () => {
    const tasks = Array.from({ length: 12 }, (_, index) =>
      globalBug(index + 1, {
        status: "review",
        criticality: index === 11 ? "critica" : "media",
        workedSessionIds: ["A"],
      }),
    );
    const [action] = actions(onGlobal({ tasks }));
    expect(action).toMatchObject({
      code: "conferir_bugs",
      command: "/flux:bugs conferir",
      newConversation: true,
      title: "Conferir 12 bugs",
    });
    expect(action?.detail).toContain("Agora: B-12, B-1, ");
    expect(action?.detail).toContain("B-9 e mais 2");
    const worker = live("A", "conferir", { epicKey: "EP-0" });
    const other = live("B", "conferir", { epicKey: "EP-0" });
    expect(actions(onGlobal({ tasks, sessions: [worker] }))[0]?.working).toBeUndefined();
    expect(actions(onGlobal({ tasks, sessions: [other] }))[0]?.working?.sessionId).toBe("B");
    const cycle = [
      globalBug(1, { status: "review", dependsOn: ["B-2"] }),
      globalBug(2, { status: "review", dependsOn: ["B-1"] }),
    ];
    expect(actions(onGlobal({ tasks: cycle }))[0]?.detail).toContain("B-1, B-2");
  });

  test("aprovar os conferidos e montar lote com os aprovados livres", () => {
    const tasks = [
      globalBug(1, { status: "verified" }),
      globalBug(2, { status: "done" }),
      globalBug(3, { status: "done" }),
      globalBug(4, { status: "done" }),
    ];
    const releases = [releaseSnapshot({ release: release({ taskKeys: ["B-3"] }), tasks })];
    const pullRequests = [pr({ taskKeys: ["B-4"], state: "em_producao" })];
    const found = actions(onGlobal({ tasks, releases, pullRequests }));
    expect(found.map(({ code }) => code)).toEqual(["aprovar_bugs", "montar_lote", "publicar_lote"]);
    expect(found[1]?.detail).toBe("1 bug aprovado e sem lote: B-2.");
  });
});

describe("lote", () => {
  const inStatus = (status: Release["status"], steps: NextActionSnapshot["steps"] = []) =>
    onGlobal({ releases: [releaseSnapshot({ release: release({ status }), steps })] });

  test("publicar e publicado", () => {
    expect(actions(inStatus("publicar"))).toMatchObject([
      { code: "publicar_lote", command: "/flux:bugs publicar L-1" },
    ]);
    expect(actions(inStatus("publicado"))).toMatchObject([
      { code: "enviar_pedido", target: { kind: "documento", ref: "L-1/pedido-aprovacao" } },
      { code: "iniciar_subida" },
    ]);
  });

  test("subindo e encerrado", () => {
    expect(codes(inStatus("subindo", [step(1, { kind: "preparo" }), step(1)]))).toEqual([
      "voce:fazer_preparo",
    ]);
    expect(actions(inStatus("subindo", [step(1)]))).toMatchObject([
      { code: "fazer_passo", target: { ref: "L-1 passo 1" } },
    ]);
    expect(actions(inStatus("subindo", [step(1, done)]))).toMatchObject([
      { code: "conferir_passo", command: "/flux:bugs subir L-1" },
    ]);
    expect(codes(inStatus("subindo", [step(1, checked)]))).toEqual(["voce:encerrar_lote"]);
    expect(codes(inStatus("encerrado", [step(1, checked)]))).toEqual([]);
  });

  test("sozinho, com a sessão que publica", () => {
    const sessions = [live("P", "publicar", { epicKey: "EP-0" })];
    const [action] = nextReleaseAction(releaseSnapshot(), sessions, NOW);
    expect(action).toMatchObject({ code: "publicar_lote", working: { sessionId: "P" } });
  });
});

describe("sessão ativa", () => {
  const tasks = [task({ status: "doing", ownerSessionId: "A" })];
  const executing = (sessions: Session[]) =>
    actions(at("executar", "trabalho", { tasks, sessions }))[0];

  test("troca o atalho por working, com a tarefa e o último sinal", () => {
    const action = executing([
      live("B", "executar", { lastSeenAt: minutesAgo(5) }),
      live("A", "executar"),
    ]);
    expect(action?.working).toEqual({
      sessionId: "A",
      taskKeys: ["T-1"],
      lastSeenAt: minutesAgo(1),
    });
    expect(action).not.toHaveProperty("command");
    const verifying = at("conferir", "trabalho", { sessions: [live("C", "conferir")] });
    expect(actions(verifying)[0]).toMatchObject({ working: { sessionId: "C", taskKeys: [] } });
    expect(actions(verifying)[0]).not.toHaveProperty("newConversation");
  });

  test("16 minutos sem sinal, encerrada, de outro épico ou de outro papel não conta", () => {
    expect(
      executing([live("A", "executar", { lastSeenAt: minutesAgo(14) })])?.working,
    ).toBeDefined();
    for (const session of [
      live("A", "executar", { lastSeenAt: minutesAgo(15) }),
      live("A", "executar", { lastSeenAt: minutesAgo(16) }),
      live("A", "executar", { endedAt: NOW }),
      live("A", "executar", { epicKey: "EP-2" }),
      live("A", "livre"),
    ]) {
      expect(executing([session])).toMatchObject({ command: "/flux:seguir EP-1" });
      expect(executing([session])).not.toHaveProperty("working");
    }
  });

  test("quem executou a rodada não faz a conferência aparecer como trabalhando", () => {
    const state = (sessions: Session[]) =>
      actions(at("conferir", "trabalho", { sessions, roundExecutionSessionIds: ["A"] }))[0];
    for (const session of [live("A", "executar"), live("A", "conferir")]) {
      expect(state([session])).toMatchObject({ newConversation: true });
      expect(state([session])).not.toHaveProperty("working");
    }
    expect(state([live("B", "conferir")])?.working?.sessionId).toBe("B");
  });
});

test("toda ação da tabela aparece em algum teste", () => {
  const documented = nextActionReference().flatMap(({ actions: list }) =>
    list.map(({ code }) => code),
  );
  expect([...seen].sort()).toEqual([...new Set(documented)].sort());
});
