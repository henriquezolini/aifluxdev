import { describe, expect, test } from "vitest";
import {
  type Actor,
  approve,
  block,
  type Criterion,
  checkCriterion,
  claim,
  createTask,
  deliver,
  discard,
  type Epic,
  type GitFacts,
  PHASES_COMPLETA,
  type Result,
  recordCommit,
  recordTarget,
  release,
  restore,
  resume,
  type StageTask,
  sendBack,
  TASK_STATUSES,
  type TaskChange,
  type TaskState,
  type TaskStatus,
  taskInputSchema,
  uncheckCriterion,
  verify,
} from "../src/index.ts";
import {
  accepted,
  bug,
  checked,
  collectedRefusals,
  company,
  criterion,
  doc,
  EVIDENCE,
  epic,
  expectActionableRefusals,
  gitFacts,
  globalEpic,
  NOW,
  pendency,
  refused,
  session,
  system,
  task,
  taskState,
  you,
} from "./support.ts";

const A = session("A");
const B = session("B");
const C = session("C");

const inStatus = (status: TaskStatus, patch: Partial<StageTask> = {}): StageTask => {
  const worked = status !== "todo" && status !== "discarded";
  const delivered = status === "review" || status === "verified" || status === "done";
  return task({
    status,
    criteria: [checked(1)],
    ownerSessionId: status === "doing" || status === "blocked" ? "A" : null,
    workedSessionIds: worked ? ["A"] : [],
    deliveredBySessionId: delivered ? "A" : null,
    blockedReason: status === "blocked" ? "esperando" : null,
    ...patch,
  });
};

const BRANCH = "feat/TS-1-x";
const factsOf = (repo: string, patch: Partial<GitFacts> = {}) =>
  gitFacts({ targets: [{ repo, branch: BRANCH }], commits: [] }, ["abcdef1"]).map((fact) => ({
    ...fact,
    ...patch,
  }));

const commands: Record<string, (state: TaskState, actor: Actor) => Result<TaskChange>> = {
  claim: (s, a) => claim(s, {}, a, NOW),
  checkCriterion: (s, a) => checkCriterion(s, { n: 1, evidence: `${EVIDENCE} de novo` }, a, NOW),
  uncheckCriterion: (s, a) => uncheckCriterion(s, { n: 1 }, a, NOW),
  recordTarget: (s, a) =>
    recordTarget({ ...s, gitFacts: factsOf("web") }, { repo: "web", branch: BRANCH }, a, NOW),
  recordCommit: (s, a) => recordCommit(s, { hash: "abcdef1", message: "m" }, a, NOW),
  deliver: (s, a) => deliver(s, { note: "pronto", noCommitReason: "só texto" }, a, NOW),
  block: (s, a) => block(s, { reason: "travou" }, a, NOW),
  resume: (s, a) => resume(s, {}, a, NOW),
  release: (s, a) => release(s, { reason: "outra prioridade" }, a, NOW),
  verifyApprove: (s, a) => verify(s, { result: "aprovar", evidence: EVIDENCE }, a, NOW),
  verifyReject: (s, a) =>
    verify(s, { result: "reprovar", reason: "falhou", hasDefect: false }, a, NOW),
  approve: (s, a) => approve(s, { reason: "urgente" }, a, NOW),
  sendBack: (s, a) => sendBack(s, { reason: "refazer" }, a, NOW),
  discard: (s, a) => discard(s, { reason: "não precisa" }, a, NOW),
  restore: (s, a) => restore(s, {}, a, NOW),
};

const actors: Record<string, Actor> = { voce: you, dona: A, outra: B, sistema: system };

const EXPECTED = `
claim            | todo      | voce:so_sessao | dona:doing | outra:doing | sistema:so_sessao
claim            | doing     | voce:so_sessao | dona:= | outra:tarefa_de_outra_sessao | sistema:so_sessao
claim            | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
claim            | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
claim            | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
claim            | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
claim            | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | doing     | voce:so_sessao | dona:doing | outra:tarefa_de_outra_sessao | sistema:so_sessao
checkCriterion   | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
checkCriterion   | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | doing     | voce:so_sessao | dona:doing | outra:tarefa_de_outra_sessao | sistema:so_sessao
uncheckCriterion | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
uncheckCriterion | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | doing     | voce:so_sessao | dona:doing | outra:tarefa_de_outra_sessao | sistema:so_sessao
recordTarget     | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordTarget     | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | doing     | voce:so_sessao | dona:doing | outra:tarefa_de_outra_sessao | sistema:so_sessao
recordCommit     | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
recordCommit     | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
deliver          | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
deliver          | doing     | voce:so_sessao | dona:review | outra:tarefa_de_outra_sessao | sistema:so_sessao
deliver          | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
deliver          | review    | voce:so_sessao | dona:= | outra:tarefa_de_outra_sessao | sistema:so_sessao
deliver          | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
deliver          | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
deliver          | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
block            | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
block            | doing     | voce:so_sessao | dona:blocked | outra:tarefa_de_outra_sessao | sistema:so_sessao
block            | blocked   | voce:so_sessao | dona:= | outra:tarefa_de_outra_sessao | sistema:so_sessao
block            | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
block            | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
block            | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
block            | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
resume           | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
resume           | doing     | voce:so_sessao | dona:= | outra:tarefa_de_outra_sessao | sistema:so_sessao
resume           | blocked   | voce:so_sessao | dona:doing | outra:doing | sistema:so_sessao
resume           | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
resume           | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
resume           | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
resume           | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
release          | todo      | voce:so_sessao | dona:= | outra:= | sistema:so_sessao
release          | doing     | voce:so_sessao | dona:todo | outra:tarefa_de_outra_sessao | sistema:so_sessao
release          | blocked   | voce:so_sessao | dona:todo | outra:tarefa_de_outra_sessao | sistema:so_sessao
release          | review    | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
release          | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
release          | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
release          | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyApprove    | todo      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyApprove    | doing     | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyApprove    | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyApprove    | review    | voce:so_sessao | dona:conferente_trabalhou | outra:verified | sistema:so_sessao
verifyApprove    | verified  | voce:so_sessao | dona:conferente_trabalhou | outra:= | sistema:so_sessao
verifyApprove    | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyApprove    | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyReject     | todo      | voce:so_sessao | dona:conferente_trabalhou | outra:= | sistema:so_sessao
verifyReject     | doing     | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyReject     | blocked   | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyReject     | review    | voce:so_sessao | dona:conferente_trabalhou | outra:todo | sistema:so_sessao
verifyReject     | verified  | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyReject     | done      | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
verifyReject     | discarded | voce:so_sessao | dona:transicao_invalida | outra:transicao_invalida | sistema:so_sessao
approve          | todo      | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | doing     | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | blocked   | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | review    | voce:done | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | verified  | voce:done | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | done      | voce:= | dona:so_voce | outra:so_voce | sistema:so_voce
approve          | discarded | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | todo      | voce:= | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | doing     | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | blocked   | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | review    | voce:todo | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | verified  | voce:todo | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | done      | voce:todo | dona:so_voce | outra:so_voce | sistema:so_voce
sendBack         | discarded | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | todo      | voce:discarded | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | doing     | voce:discarded | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | blocked   | voce:discarded | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | review    | voce:discarded | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | verified  | voce:discarded | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | done      | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
discard          | discarded | voce:= | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | todo      | voce:= | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | doing     | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | blocked   | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | review    | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | verified  | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | done      | voce:transicao_invalida | dona:so_voce | outra:so_voce | sistema:so_voce
restore          | discarded | voce:todo | dona:so_voce | outra:so_voce | sistema:so_voce
`;

test("tabela de transições completa: status, comando e ator", () => {
  const rows = Object.entries(commands).flatMap(([name, run]) =>
    TASK_STATUSES.map((status) => {
      const cells = Object.entries(actors).map(([actorName, actor]) => {
        const result = run(
          taskState({
            task: inStatus(status, { targets: [{ repo: "api", branch: "feat/TS-1-x" }] }),
          }),
          actor,
        );
        if (!result.ok) {
          collectedRefusals.push(result);
          return `${actorName}:${result.code}`;
        }
        return `${actorName}:${result.value.events.length === 0 ? "=" : result.value.task.status}`;
      });
      return [name, status, ...cells].join("|");
    }),
  );
  const expected = EXPECTED.trim()
    .split("\n")
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .join("|"),
    );
  expect(rows).toHaveLength(15 * 7);
  expect(rows).toEqual(expected);
});

test("transição inválida lista as opções do status atual", () => {
  const refusal = refused(
    claim(taskState({ task: inStatus("review") }), {}, B, NOW),
    "transicao_invalida",
  );
  expect(refusal.next).toContain('flux conferir T-1 aprovar "evidência"');
  expect(refusal.next).toContain("na tela: Aprovar, Devolver, Descartar");
});

describe("regra 1: criação", () => {
  const input = (patch: object = {}) =>
    taskInputSchema.parse({
      type: "etapa",
      title: "Criar rota",
      criteria: [{ text: "Responde 200", howToVerify: "curl" }],
      ...patch,
    });
  const create = (value: object, actor: Actor, target: Epic = epic()) =>
    createTask({ epic: target, key: "T-9", order: 1 }, input(value), actor, NOW);

  test("sessão cria com critério e a tarefa nasce em todo", () => {
    const { task: created, events } = accepted(create({}, A));
    expect(created).toMatchObject({ key: "T-9", status: "todo", version: 1, type: "etapa" });
    expect(created.criteria).toEqual([criterion(1, { text: "Responde 200", howToVerify: "curl" })]);
    expect(events).toHaveLength(1);
  });

  test("sessão sem critério, ou critério sem como verificar, é recusada", () => {
    refused(create({ criteria: [] }, A), "criterio_obrigatorio");
    refused(create({ criteria: [{ text: "Responde" }] }, A), "criterio_sem_verificacao");
    refused(create({ criteria: [{ text: "Responde" }] }, you), "criterio_sem_verificacao");
    refused(create({}, system), "autor_nao_permitido");
  });

  test("você cria sem critério", () => {
    accepted(create({ criteria: [] }, you));
  });

  test("bug recebe a origem do épico em que é criado", () => {
    const value = { type: "bug", reproduced: "sim" };
    expect(accepted(create(value, A)).task).toMatchObject({ origin: "epico", queued: false });
    expect(accepted(create(value, A, globalEpic())).task).toMatchObject({ origin: "global" });
    refused(create({}, A, globalEpic()), "epico_global_so_bug");
  });

  test("etapa nova só entra até executar; bug entra até o encerramento", () => {
    const outcome = PHASES_COMPLETA.map((phase) => {
      const stage = create({}, A, epic({ phase }));
      const defect = create({ type: "bug", reproduced: "sim" }, A, epic({ phase }));
      for (const result of [stage, defect]) if (!result.ok) collectedRefusals.push(result);
      return [phase, stage.ok, defect.ok];
    });
    expect(outcome).toEqual([
      ["planejar", true, true],
      ["revisar", true, true],
      ["executar", true, true],
      ["conferir", false, true],
      ["publicar", false, true],
      ["subir", false, true],
      ["encerrado", false, false],
    ]);
  });
});

describe("regra 2: assumir", () => {
  test("só com o épico em executar", () => {
    for (const phase of PHASES_COMPLETA) {
      const result = claim(taskState({ epic: epic({ phase }) }), {}, A, NOW);
      if (phase === "executar") accepted(result);
      else refused(result, "fase_nao_executa");
    }
    const refusal = refused(
      claim(taskState({ epic: epic({ phase: "publicar" }) }), {}, A, NOW),
      "fase_nao_executa",
    );
    expect(refusal.next).toContain("Voltar para execução");
  });

  test("dependência precisa estar em review, verified ou done", () => {
    for (const status of TASK_STATUSES) {
      const state = taskState({
        task: task({ dependsOn: ["T-2"] }),
        dependencies: [task({ key: "T-2", status })],
      });
      const result = claim(state, {}, A, NOW);
      if (["review", "verified", "done"].includes(status)) accepted(result);
      else refused(result, "dependencias_pendentes");
    }
    refused(
      claim(taskState({ task: task({ dependsOn: ["T-2"] }) }), {}, A, NOW),
      "dependencias_pendentes",
    );
  });

  test("uma tarefa em andamento por sessão, ao assumir e ao retomar", () => {
    const sessionTasks = [task({ key: "T-2", status: "doing", ownerSessionId: "A" })];
    refused(claim(taskState({ sessionTasks }), {}, A, NOW), "sessao_ocupada");
    refused(
      resume(taskState({ task: inStatus("blocked"), sessionTasks }), {}, A, NOW),
      "sessao_ocupada",
    );
    accepted(claim(taskState({ sessionTasks }), {}, B, NOW));
  });

  test("retomar também exige o épico em executar", () => {
    const state = taskState({ task: inStatus("blocked"), epic: epic({ phase: "conferir" }) });
    refused(resume(state, {}, A, NOW), "fase_nao_executa");
  });

  test("bug global sem código é recusado em empresa que exige", () => {
    const state = taskState({
      epic: globalEpic(),
      company: company({ bugRequiresCode: true }),
      task: bug({ origin: "global", epicKey: "EP-0" }),
    });
    refused(claim(state, {}, A, NOW), "bug_sem_codigo");
    accepted(claim({ ...state, task: { ...state.task, code: "TS-1" } }, {}, A, NOW));
    accepted(claim({ ...state, company: company() }, {}, A, NOW));
  });
});

describe("agente conta como conversa", () => {
  const held = (key: string, agent: string | null) =>
    task({ key, status: "doing", ownerSessionId: "A", workedSessionIds: ["A"], agent });
  const sessionTasks = [held("T-7", null), held("T-8", "ana")];
  const own = (agent: string | null) =>
    taskState({ task: inStatus("doing", { agent }), sessionTasks });

  test("cada agente tem uma tarefa, e a conversa que lançou continua com uma dela", () => {
    const state = taskState({ sessionTasks });
    const { task: taken, events } = accepted(claim(state, { agent: "rui" }, A, NOW));
    expect(taken).toMatchObject({ status: "doing", ownerSessionId: "A", agent: "rui" });
    expect(events[0]?.summary).toBe("T-1 em andamento com o agente rui");
    const busy = refused(claim(state, { agent: "ana" }, A, NOW), "agente_ocupado");
    expect(busy.message).toBe("O agente ana já tem T-8 em andamento.");
    expect(refused(claim(state, {}, A, NOW), "sessao_ocupada").next).toContain("--agente");
    accepted(claim(state, { agent: "ana" }, B, NOW));
  });

  test("assumir de novo mantém o agente, e com outro nome passa a tarefa", () => {
    expect(accepted(claim(own("rui"), {}, A, NOW)).events).toEqual([]);
    expect(accepted(claim(own("rui"), { agent: "rui" }, A, NOW)).events).toEqual([]);
    const passed = accepted(claim(own(null), { agent: "rui" }, A, NOW));
    expect(passed.task.agent).toBe("rui");
    expect(passed.events[0]?.type).toBe("tarefa_passada_a_agente");
    refused(claim(own(null), { agent: "ana" }, A, NOW), "agente_ocupado");
  });

  test("outra conversa só toma com motivo, e o agente antigo sai", () => {
    refused(claim(own("rui"), { agent: "rui" }, B, NOW), "tarefa_de_outra_sessao");
    const alone = taskState({ task: inStatus("doing", { agent: "rui" }) });
    const taken = accepted(claim(alone, { forceReason: "caiu" }, B, NOW)).task;
    expect(taken).toMatchObject({ ownerSessionId: "B", agent: null });
    const again = accepted(claim(alone, { forceReason: "caiu", agent: "eva" }, B, NOW)).task;
    expect(again).toMatchObject({ ownerSessionId: "B", agent: "eva" });
  });

  test("bloquear guarda o agente, retomar volta com ele, e soltar o tira", () => {
    const blocked = accepted(block(own("rui"), { reason: "travou" }, A, NOW)).task;
    expect(blocked.agent).toBe("rui");
    const state = taskState({ task: blocked, sessionTasks });
    expect(accepted(resume(state, {}, A, NOW)).task.agent).toBe("rui");
    refused(resume(state, { agent: "ana" }, A, NOW), "agente_ocupado");
    expect(accepted(resume({ ...state, sessionTasks: [] }, {}, B, NOW)).task.agent).toBeNull();
    expect(accepted(release(own("rui"), { reason: "parei" }, A, NOW)).task.agent).toBeNull();
  });

  test("regra 6: quem lançou o agente entrega por ele e não confere", () => {
    const { task: delivered } = accepted(deliver(own("rui"), { note: "pronto" }, A, NOW));
    expect(delivered).toMatchObject({ status: "review", deliveredBySessionId: "A", agent: "rui" });
    const state = taskState({ task: delivered });
    const approve = { result: "aprovar", evidence: EVIDENCE } as const;
    refused(verify(state, approve, A, NOW), "conferente_trabalhou");
    accepted(verify(state, approve, B, NOW));
  });
});

test("regra 3: outra sessão só assume com motivo, e isso fica no histórico", () => {
  const state = taskState({ task: inStatus("doing") });
  refused(claim(state, {}, B, NOW), "tarefa_de_outra_sessao");
  refused(claim(state, { forceReason: "  " }, B, NOW), "tarefa_de_outra_sessao");
  const { task: taken, events } = accepted(claim(state, { forceReason: "conversa caiu" }, B, NOW));
  expect(taken).toMatchObject({ ownerSessionId: "B", workedSessionIds: ["A", "B"], version: 2 });
  expect(events[0]).toMatchObject({
    type: "tarefa_assumida_a_forca",
    actor: B,
    at: NOW,
    before: { ownerSessionId: "A" },
    after: { ownerSessionId: "B" },
  });
  expect(events[0]?.summary).toContain("conversa caiu");
});

describe("regra 4: entregar", () => {
  const doing = (patch: Partial<StageTask> = {}) => taskState({ task: inStatus("doing", patch) });

  test("critério sem marcar é recusado com a lista", () => {
    const criteria: Criterion[] = [checked(1), criterion(2), checked(3), criterion(4)];
    const refusal = refused(
      deliver(doing({ criteria }), { note: "ok" }, A, NOW),
      "criterios_pendentes",
    );
    expect(refusal.message).toBe("T-1 tem 2 critérios sem marcar: #2 e #4.");
    expect(refusal.next).toBe('valide cada um e rode: flux criterio T-1 2 --evidencia "..."');
    const one = refused(
      deliver(doing({ criteria: [criterion(1)] }), { note: "ok" }, A, NOW),
      "criterios_pendentes",
    );
    expect(one.message).toBe("T-1 tem 1 critério sem marcar: #1.");
  });

  test("nota é obrigatória", () => {
    refused(deliver(doing(), { note: " " }, A, NOW), "nota_obrigatoria");
  });

  test("dois repositórios exigem commit nos dois, ou o motivo", () => {
    const targets = [
      { repo: "api", branch: "feat/TS-1-x" },
      { repo: "web", branch: "feat/TS-1-x" },
      { repo: "web", branch: "feat/TS-1-y" },
    ];
    const commits = [{ repo: "api", hash: "abcdef1", message: "m" }];
    const refusal = refused(
      deliver(doing({ targets, commits }), { note: "pronto" }, A, NOW),
      "commit_pendente",
    );
    expect(refusal.message).toContain("em: web.");
    const both = [...commits, { repo: "web", hash: "abcdef2", message: "m" }];
    expect(
      accepted(deliver(doing({ targets, commits: both }), { note: "pronto" }, A, NOW)).task,
    ).toMatchObject({ status: "review", deliveredBySessionId: "A", ownerSessionId: null });
    const excused = accepted(
      deliver(
        doing({ targets, commits }),
        { note: "pronto", noCommitReason: "sem código" },
        A,
        NOW,
      ),
    );
    expect(excused.task.deliveryNote).toBe("pronto. Sem commit: sem código");
  });

  test.each([
    ["Pronto, com testes", "Pronto, com testes. Sem commit: sem código"],
    ["Pronto, com testes.", "Pronto, com testes. Sem commit: sem código"],
    ["Ficou pronto!", "Ficou pronto! Sem commit: sem código"],
    ["Pronto (com testes.)", "Pronto (com testes.) Sem commit: sem código"],
  ])("a nota %j não ganha ponto repetido", (note, expected) => {
    const state = doing({ targets: [{ repo: "api", branch: "feat/TS-1-x" }] });
    const change = accepted(deliver(state, { note, noCommitReason: "sem código" }, A, NOW));
    expect(change.task.deliveryNote).toBe(expected);
    expect(change.events[0]?.summary).toContain(expected);
  });
});

test("regra 4: commit entra só em repositório da tarefa, com hash válido", () => {
  const targets = [
    { repo: "api", branch: "feat/TS-1-x" },
    { repo: "web", branch: "feat/TS-1-x" },
  ];
  const record = (patch: Partial<StageTask>, command: { repo?: string; hash?: string }) =>
    recordCommit(
      taskState({ task: inStatus("doing", patch) }),
      { hash: "abcdef1", message: "m", ...command },
      A,
      NOW,
    );
  refused(record({}, {}), "sem_repositorio");
  refused(record({ targets }, {}), "repositorio_invalido");
  refused(record({ targets }, { repo: "outro" }), "repositorio_invalido");
  refused(record({ targets }, { repo: "api", hash: "--all" }), "commit_invalido");
  expect(accepted(record({ targets }, { repo: "web" })).task.commits).toEqual([
    { repo: "web", hash: "abcdef1", message: "m" },
  ]);
  const repeated = accepted(
    record({ targets, commits: [{ repo: "web", hash: "abcdef1", message: "m" }] }, { repo: "web" }),
  );
  expect(repeated.events).toEqual([]);
});

describe("regra 4b: branch e commit conferidos no git", () => {
  const target = { repo: "api", branch: BRANCH };
  const commits = [{ repo: "api", hash: "abcdef1", message: "m" }];
  const doing = (patch: Partial<TaskState> = {}, own: Partial<StageTask> = {}) =>
    taskState({ task: inStatus("doing", own), ...patch });
  const register = (state: TaskState, value = target) => recordTarget(state, value, A, NOW);

  test("registrar aceita a branch que existe e segue o padrão", () => {
    const { task: after, events } = accepted(register(doing({ gitFacts: factsOf("api") })));
    expect(after.targets).toEqual([target]);
    expect(events[0]?.summary).toBe(`T-1: branch ${BRANCH} em api`);
    expect(accepted(register(doing({}, { targets: [target] }))).events).toEqual([]);
  });

  test("registrar recusa branch inexistente, fora do padrão, vazia ou não lida", () => {
    const absent = factsOf("api", { branchExists: false });
    refused(register(doing({ gitFacts: absent })), "git_nao_confere");
    refused(
      register(doing({ gitFacts: factsOf("api") }), { ...target, branch: "minha-branch" }),
      "branch_fora_do_padrao",
    );
    refused(register(doing(), { repo: " ", branch: "" }), "repositorio_e_branch_obrigatorios");
    refused(register(doing({ gitFacts: [] })), "git_nao_lido");
  });

  test("repositório não encontrado é aceito com a marca", () => {
    const lost = factsOf("api", { repoFound: false, branchExists: false, commitExists: false });
    const own = { targets: [target], commits };
    const mark = "(não conferido no git)";
    expect(accepted(register(doing({ gitFacts: lost }))).events[0]?.summary).toContain(mark);
    const commit = recordCommit(
      doing({ gitFacts: lost }, { targets: [target] }),
      { hash: "abcdef1", message: "m" },
      A,
      NOW,
    );
    expect(accepted(commit).events[0]?.summary).toContain(mark);
    const delivered = deliver(doing({ gitFacts: lost }, own), { note: "pronto" }, A, NOW);
    expect(accepted(delivered).events[0]?.summary).toContain(mark);
  });

  test("commit inexistente ou fora da branch é recusado ao registrar e ao entregar", () => {
    for (const patch of [{ commitExists: false }, { commitOnBranch: false }]) {
      const facts = factsOf("api", patch);
      refused(
        recordCommit(
          doing({ gitFacts: facts }, { targets: [target] }),
          { hash: "abcdef1", message: "m" },
          A,
          NOW,
        ),
        "git_nao_confere",
      );
      refused(
        deliver(doing({ gitFacts: facts }, { targets: [target], commits }), { note: "x" }, A, NOW),
        "git_nao_confere",
      );
    }
  });

  test("entregar recusa branch apagada ou fora do padrão", () => {
    const facts = factsOf("api", { branchExists: false });
    refused(
      deliver(doing({ gitFacts: facts }, { targets: [target], commits }), { note: "x" }, A, NOW),
      "git_nao_confere",
    );
    const odd = { targets: [{ repo: "api", branch: "minha-branch" }], commits };
    refused(deliver(doing({}, odd), { note: "x" }, A, NOW), "branch_fora_do_padrao");
  });

  test("bug global segue o padrão de branch de bug", () => {
    const globalBug = bug({
      origin: "global",
      epicKey: "EP-0",
      status: "doing",
      ownerSessionId: "A",
    });
    const branch = "hotfix/erro-no-envio";
    const state = taskState({
      epic: globalEpic(),
      task: globalBug,
      gitFacts: factsOf("api", { branch }),
    });
    accepted(register(state, { repo: "api", branch }));
    const refusal = refused(register(state), "branch_fora_do_padrao");
    expect(refusal.next).toContain("hotfix/bug");
    expect(refusal.next).toContain("registrar B-1");
  });
});

describe("regra 11a: roteiro de deploy do bug global", () => {
  const globalBug = bug({
    origin: "global",
    epicKey: "EP-0",
    status: "doing",
    ownerSessionId: "A",
    criteria: [checked(1)],
    group: "envio",
  });
  const guide = (taskKey: string | null, patch = {}) =>
    doc("roteiro-deploy", { taskKey, ...patch });
  const deliverBug = (patch: Partial<TaskState>) =>
    deliver(
      taskState({ epic: globalEpic(), task: globalBug, ...patch }),
      { note: "corrigido" },
      A,
      NOW,
    );

  test("sem roteiro é recusado, e roteiro de outro bug, do épico ou vazio não conta", () => {
    refused(deliverBug({}), "roteiro_obrigatorio");
    refused(deliverBug({ documents: [guide("B-2")] }), "roteiro_obrigatorio");
    refused(deliverBug({ documents: [guide(null)] }), "roteiro_obrigatorio");
    refused(deliverBug({ documents: [guide("B-1", { versions: [] })] }), "roteiro_obrigatorio");
    const other = bug({ key: "B-2", group: "outro" });
    refused(deliverBug({ documents: [guide("B-2")], groupTasks: [other] }), "roteiro_obrigatorio");
    const alone = { task: { ...globalBug, group: null } };
    refused(
      deliverBug({ ...alone, documents: [guide("B-2")], groupTasks: [bug({ key: "B-2" })] }),
      "roteiro_obrigatorio",
    );
  });

  test("com roteiro no próprio bug ou em outro do grupo é aceito", () => {
    accepted(deliverBug({ documents: [guide("B-1")] }));
    const mate = bug({ key: "B-2", group: "envio" });
    accepted(deliverBug({ documents: [guide("B-2")], groupTasks: [mate] }));
  });

  test("bug do épico não exige", () => {
    accepted(deliverBug({ epic: epic(), task: { ...globalBug, origin: "epico" } }));
  });
});

test("regra 4a: critério e conferência pedem evidência com conteúdo", () => {
  const doing = taskState({ task: inStatus("doing", { criteria: [criterion(1)] }) });
  refused(checkCriterion(doing, { n: 1, evidence: "ok" }, A, NOW), "evidencia_insuficiente");
  refused(checkCriterion(doing, { n: 7, evidence: EVIDENCE }, A, NOW), "criterio_inexistente");
  const marked = accepted(checkCriterion(doing, { n: 1, evidence: EVIDENCE }, A, NOW)).task;
  expect(marked.criteria).toEqual([checked(1)]);
  const review = taskState({ task: inStatus("review") });
  refused(
    verify(review, { result: "aprovar", evidence: "Testado." }, B, NOW),
    "evidencia_insuficiente",
  );
});

test("regra 5: bloquear exige motivo e, se depende de você, a pendência ligada", () => {
  const state = taskState({ task: inStatus("doing") });
  const linked = pendency({ blocks: { scope: "tarefa", ref: "T-1" } });
  const dependsOnYou = { reason: "falta decidir", dependsOnYou: true };
  refused(block(state, { reason: "" }, A, NOW), "motivo_obrigatorio");
  refused(block(state, dependsOnYou, A, NOW), "pendencia_obrigatoria");
  refused(
    block({ ...state, pendencies: [pendency()] }, { reason: "x", pendencyKey: "P-1" }, A, NOW),
    "pendencia_obrigatoria",
  );
  refused(
    block({ ...state, pendencies: [{ ...linked, status: "resolvida" }] }, dependsOnYou, A, NOW),
    "pendencia_obrigatoria",
  );
  accepted(block({ ...state, pendencies: [linked] }, dependsOnYou, A, NOW));
  const { task: blocked, events } = accepted(
    block({ ...state, pendencies: [linked] }, { reason: "falta", pendencyKey: "P-1" }, A, NOW),
  );
  expect(blocked).toMatchObject({ status: "blocked", blockedReason: "falta" });
  expect(events[0]?.summary).toContain("P-1");
});

describe("regra 6: conferir", () => {
  test("quem entregou não confere, quem só marcou um critério também não, a terceira confere", () => {
    let state = taskState({ task: task({ criteria: [criterion(1), criterion(2)] }) });
    const apply = (result: Result<TaskChange>) => {
      state = { ...state, task: accepted(result).task };
    };
    apply(claim(state, {}, B, NOW));
    apply(checkCriterion(state, { n: 1, evidence: EVIDENCE }, B, NOW));
    apply(claim(state, { forceReason: "assumindo" }, A, NOW));
    apply(checkCriterion(state, { n: 2, evidence: EVIDENCE }, A, NOW));
    apply(deliver(state, { note: "pronto" }, A, NOW));
    const command = { result: "aprovar", evidence: EVIDENCE } as const;
    const refusal = refused(verify(state, command, A, NOW), "conferente_trabalhou");
    expect(refusal.next).toContain("/flux:seguir EP-1");
    refused(verify(state, command, B, NOW), "conferente_trabalhou");
    expect(accepted(verify(state, command, C, NOW)).task.status).toBe("verified");
  });

  test("reprovar exige motivo e o bug do defeito, e desmarca só os critérios citados", () => {
    const state = taskState({ task: inStatus("review", { criteria: [checked(1), checked(2)] }) });
    const reject = (patch: object) =>
      verify(state, { result: "reprovar", reason: "falhou", hasDefect: false, ...patch }, B, NOW);
    refused(reject({ reason: "" }), "motivo_obrigatorio");
    refused(reject({ hasDefect: true }), "bug_obrigatorio");
    expect(refused(reject({ hasDefect: undefined }), "defeito_nao_dito").next).toContain(
      "--sem-defeito",
    );
    expect(accepted(reject({ hasDefect: undefined, bugKey: "B-3" })).task.status).toBe("todo");
    expect(accepted(reject({})).events[0]?.summary).toContain("(sem defeito)");
    refused(reject({ criteria: [5] }), "criterio_inexistente");
    const { task: rejected, events } = accepted(
      reject({ hasDefect: true, bugKey: "B-3", criteria: [2] }),
    );
    expect(rejected.status).toBe("todo");
    expect(rejected.criteria).toEqual([checked(1), criterion(2)]);
    expect(events[0]?.summary).toContain("B-3");
  });
});

test("regra 7: sessão nunca conclui nem descarta; você aprova com motivo se não houve conferência", () => {
  const review = taskState({ task: inStatus("review") });
  const verified = taskState({ task: inStatus("verified") });
  refused(approve(verified, {}, B, NOW), "so_voce");
  refused(discard(verified, { reason: "x" }, B, NOW), "so_voce");
  refused(approve(review, {}, you, NOW), "motivo_obrigatorio");
  expect(accepted(approve(review, { reason: "urgente" }, you, NOW)).events[0]?.type).toBe(
    "tarefa_aprovada_sem_conferencia",
  );
  expect(accepted(approve(verified, {}, you, NOW)).task.status).toBe("done");
});

test("devolver, descartar e soltar exigem motivo", () => {
  refused(
    sendBack(taskState({ task: inStatus("done") }), { reason: "" }, you, NOW),
    "motivo_obrigatorio",
  );
  refused(discard(taskState(), { reason: "" }, you, NOW), "motivo_obrigatorio");
  const state = taskState({ task: inStatus("doing") });
  refused(release(state, { reason: "" }, A, NOW), "motivo_obrigatorio");
  const released = accepted(release(state, { reason: "pausa" }, A, NOW)).task;
  expect(released).toMatchObject({ status: "todo", ownerSessionId: null, criteria: [checked(1)] });
});

test.each([
  ["publicar", "Voltar para execução"],
  ["subir", "Voltar para execução"],
  ["encerrado", "Reabrir"],
] as const)("regra 18a: com o épico em %s, devolver e restaurar são recusados", (phase, button) => {
  const returns = [
    ["done", commands.sendBack],
    ["discarded", commands.restore],
  ] as const;
  for (const [status, run] of returns) {
    if (!run) throw new Error(`sem comando para ${status}`);
    for (const item of [inStatus(status), bug({ status })]) {
      const state = taskState({ task: item, epic: epic({ phase }) });
      const refusal = refused(run(state, you), "fase_nao_executa");
      expect(refusal.next).toContain(`"${button}"`);
    }
    const global = bug({ status, origin: "global", epicKey: "EP-0" });
    const state = taskState({ task: global, epic: globalEpic() });
    expect(accepted(run(state, you)).task.status).toBe("todo");
  }
});

test.each(["planejar", "revisar", "executar", "conferir"] as const)(
  "em %s, restaurar continua valendo",
  (phase) => {
    const state = taskState({ task: inStatus("discarded"), epic: epic({ phase }) });
    expect(accepted(restore(state, {}, you, NOW)).task.status).toBe("todo");
  },
);

test("regra 8: repetir o status atual não muda nada e não gera evento", () => {
  const cases: [string, TaskStatus, Actor][] = [
    ["claim", "doing", A],
    ["deliver", "review", A],
    ["block", "blocked", A],
    ["resume", "doing", A],
    ["release", "todo", A],
    ["verifyApprove", "verified", B],
    ["verifyReject", "todo", B],
    ["approve", "done", you],
    ["sendBack", "todo", you],
    ["discard", "discarded", you],
    ["restore", "todo", you],
  ];
  for (const [name, status, actor] of cases) {
    const state = taskState({ task: inStatus(status, { criteria: [] }) });
    const change = accepted(commands[name]?.(state, actor) as Result<TaskChange>);
    expect(change, name).toEqual({ task: state.task, events: [] });
  }
  const doing = taskState({ task: inStatus("doing", { criteria: [checked(1), criterion(2)] }) });
  expect(accepted(checkCriterion(doing, { n: 1, evidence: EVIDENCE }, A, NOW)).events).toEqual([]);
  expect(accepted(uncheckCriterion(doing, { n: 2 }, A, NOW)).events).toEqual([]);
  refused(uncheckCriterion(doing, { n: 9 }, A, NOW), "criterio_inexistente");
});

test("as funções não alteram o estado recebido", () => {
  const state = taskState({ task: inStatus("doing") });
  const copy = structuredClone(state);
  accepted(deliver(state, { note: "pronto" }, A, NOW));
  expect(state).toEqual(copy);
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(300));

test("conferente aprova o bug a fazer que já não acontece na branch, só em Conferir", () => {
  const open = bug({ criteria: [criterion(1)] });
  const state = (phase: Epic["phase"]) => taskState({ task: open, epic: epic({ phase }) });
  const approve = { result: "aprovar", evidence: EVIDENCE } as const;
  const { task: fixed } = accepted(verify(state("conferir"), approve, B, NOW));
  expect(fixed.status).toBe("verified");
  expect(fixed.criteria.every(({ checked, evidence }) => checked && evidence)).toBe(true);
  refused(verify(state("executar"), approve, B, NOW), "transicao_invalida");
  const worked = { ...state("conferir"), task: { ...open, workedSessionIds: ["B"] } };
  refused(verify(worked, approve, B, NOW), "conferente_trabalhou");
});
