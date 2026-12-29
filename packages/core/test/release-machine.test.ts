import { describe, expect, test } from "vitest";
import {
  type Actor,
  addToRelease,
  type Bug,
  cancelRelease,
  checkReleaseStep,
  closeRelease,
  createRelease,
  type DeployStep,
  defineReleaseSteps,
  deliverRelease,
  deployStepSchema,
  eventSchema,
  markReleasePrepDone,
  markReleaseStepDone,
  missingDependencies,
  type NewReleaseState,
  RELEASE_STATUSES,
  RELEASE_TRANSITIONS,
  type ReleaseSnapshot,
  type ReleaseStepInput,
  type Result,
  releaseSchema,
  removeFromRelease,
  startReleaseDeploy,
} from "../src/index.ts";
import {
  accepted,
  bug,
  collectedRefusals,
  doc,
  EVIDENCE,
  expectActionableRefusals,
  NOW,
  pr,
  refused,
  release,
  releaseSnapshot,
  session,
  step,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const doneBug = (n: number, patch: Partial<Bug> = {}): Bug =>
  bug({
    key: `B-${n}`,
    epicKey: "EP-0",
    origin: "global",
    status: "done",
    order: n,
    targets: [{ repo: "api", branch: `hotfix/b-${n}` }],
    commits: [{ repo: "api", hash: `abcdef${n}`, message: "m" }],
    ...patch,
  });
const bugPr = (n: number, patch = {}) =>
  pr({
    id: `pr-${n}`,
    number: n,
    epicKey: null,
    releaseKey: "L-1",
    taskKeys: [`B-${n}`],
    ...patch,
  });
const request = doc("pedido-aprovacao", { epicKey: null, releaseKey: "L-1" });
const releaseStep = (n: number, taskKey: string, patch: Partial<DeployStep> = {}) =>
  step(n, { epicKey: null, releaseKey: "L-1", taskKey, ...patch });
const done = { doneAt: NOW };
const verified = { ...done, checkedAt: NOW, checkedBySessionId: "A", evidence: EVIDENCE };

const bugs = [doneBug(1), doneBug(2), doneBug(3)];
const state = (patch: Partial<ReleaseSnapshot> = {}): ReleaseSnapshot =>
  releaseSnapshot({
    release: release({ taskKeys: ["B-1", "B-2"] }),
    tasks: bugs,
    pullRequests: [bugPr(1), bugPr(2)],
    documents: [request],
    steps: [releaseStep(1, "B-1", verified), releaseStep(2, "B-2", verified)],
    ...patch,
  });

const commands: Record<
  Exclude<keyof typeof RELEASE_TRANSITIONS, "createRelease">,
  (s: ReleaseSnapshot, a: Actor) => Result<{ release?: { status: string }; events: unknown[] }>
> = {
  addToRelease: (s, a) => addToRelease(s, { taskKeys: ["B-3"] }, a, NOW),
  removeFromRelease: (s, a) =>
    removeFromRelease({ ...s, pullRequests: [] }, { taskKeys: ["B-2"] }, a, NOW),
  defineReleaseSteps: (s, a) =>
    defineReleaseSteps(s, { steps: [{ kind: "passo", title: "Migrar", taskKey: "B-1" }] }, a, NOW),
  deliverRelease: (s, a) => deliverRelease(s, { note: "pronto" }, a, NOW),
  cancelRelease: (s, a) => cancelRelease({ ...s, pullRequests: [] }, {}, a, NOW),
  startReleaseDeploy: (s, a) => startReleaseDeploy(s, {}, a, NOW),
  markReleasePrepDone: (s, a) =>
    markReleasePrepDone(
      { ...s, steps: [releaseStep(1, "B-1", { kind: "preparo" })] },
      { n: 1 },
      a,
      NOW,
    ),
  markReleaseStepDone: (s, a) =>
    markReleaseStepDone({ ...s, steps: [releaseStep(1, "B-1")] }, { n: 1 }, a, NOW),
  checkReleaseStep: (s, a) =>
    checkReleaseStep(
      { ...s, steps: [releaseStep(1, "B-1", done)] },
      { n: 1, evidence: EVIDENCE },
      a,
      NOW,
    ),
  closeRelease: (s, a) => closeRelease(s, {}, a, NOW),
};

const EXPECTED: Record<string, Record<string, string>> = {
  addToRelease: { publicar: "publicar" },
  removeFromRelease: { publicar: "publicar" },
  defineReleaseSteps: { publicar: "publicar" },
  deliverRelease: { publicar: "publicado", publicado: "=" },
  cancelRelease: { publicar: "desfeito" },
  startReleaseDeploy: { publicado: "subindo", subindo: "=" },
  markReleasePrepDone: { subindo: "subindo" },
  markReleaseStepDone: { subindo: "subindo" },
  checkReleaseStep: { subindo: "subindo" },
  closeRelease: { subindo: "encerrado", encerrado: "=" },
};

test("cada comando do lote só vale no status e com o ator da tabela", () => {
  const outcomes: Record<string, Record<string, string>> = {};
  for (const [name, run] of Object.entries(commands)) {
    const forYou = RELEASE_TRANSITIONS[name as keyof typeof commands].who === "voce";
    outcomes[name] = {};
    for (const status of RELEASE_STATUSES) {
      const current = state({ release: release({ taskKeys: ["B-1", "B-2"], status }) });
      const result = run(current, forYou ? you : A);
      if (result.ok) {
        const after = result.value.release?.status ?? "desfeito";
        (outcomes[name] as Record<string, string>)[status] =
          result.value.events.length === 0 ? "=" : after;
      } else {
        expect(result.code, `${name} ${status}`).toBe("transicao_invalida");
        collectedRefusals.push(result);
      }
      for (const wrong of forYou ? [A, system] : [you, system]) {
        refused(run(current, wrong), forYou ? "so_voce" : "so_sessao");
      }
    }
  }
  expect(outcomes).toEqual(EXPECTED);
});

describe("regra 11b: montar o lote", () => {
  const base = (patch: Partial<NewReleaseState> = {}): NewReleaseState => ({
    key: "L-1",
    companyId: "exemplo",
    tasks: bugs,
    pullRequests: [],
    otherReleases: [],
    ...patch,
  });
  const create = (taskKeys: string[], patch: Partial<NewReleaseState> = {}, actor: Actor = you) =>
    createRelease(base(patch), { taskKeys }, actor, NOW);

  test("só você cria, e o lote nasce em publicar", () => {
    refused(create(["B-1"], {}, A), "so_voce");
    const { release: created, events } = accepted(create(["B-1", "B-1", "B-2"]));
    releaseSchema.parse(created);
    expect(created).toMatchObject({
      key: "L-1",
      title: "Lote L-1",
      status: "publicar",
      taskKeys: ["B-1", "B-2"],
    });
    eventSchema.parse({ ...events[0], id: 1, companyId: "exemplo" });
    const named = createRelease(
      base(),
      { taskKeys: ["B-1"], title: " Envio ", window: "terça, 22h" },
      you,
      NOW,
    );
    expect(accepted(named).release).toMatchObject({ title: "Envio", window: "terça, 22h" });
  });

  test("só bug global aprovado e livre", () => {
    refused(create([]), "lote_sem_bug");
    const tasks = [
      doneBug(1, { status: "verified" }),
      doneBug(2, { origin: "epico" }),
      task({ status: "done" }),
      doneBug(4),
    ];
    const otherReleases = [release({ key: "L-9", taskKeys: ["B-4"], status: "subindo" })];
    const refusal = refused(
      create(["B-1", "B-2", "T-1", "B-4", "B-77"], { tasks, otherReleases }),
      "bug_fora_do_lote",
    );
    for (const item of [
      'B-1 está em "Conferido"',
      "B-2 não é bug global",
      "T-1 não é bug global",
      "B-4 já está no lote L-9",
      "B-77 não foi encontrado",
    ]) {
      expect(refusal.message).toContain(item);
    }
    const closed = [release({ key: "L-9", taskKeys: ["B-4"], status: "encerrado" })];
    accepted(create(["B-4"], { tasks, otherReleases: closed }));
  });

  test("dependência fora do lote e de produção é recusada com a lista", () => {
    const tasks = [doneBug(1, { dependsOn: ["B-2", "B-3"] }), doneBug(2), doneBug(3)];
    const refusal = refused(create(["B-1"], { tasks }), "dependencia_fora_do_lote");
    expect(refusal.message).toContain("B-1 depende de B-2; B-1 depende de B-3");
    expect(refusal.next).toContain("B-2, B-3");
    accepted(create(["B-1", "B-2", "B-3"], { tasks }));
    const live = [bugPr(2, { state: "em_producao" }), bugPr(3, { state: "mergeado" })];
    const partial = refused(
      create(["B-1"], { tasks, pullRequests: live }),
      "dependencia_fora_do_lote",
    );
    expect(partial.message).not.toContain("B-2");
    accepted(create(["B-1", "B-3"], { tasks, pullRequests: live }));
    refused(
      create(["B-1"], { tasks: [doneBug(1, { dependsOn: ["B-9"] })] }),
      "dependencia_fora_do_lote",
    );
  });

  test("a lista do que incluir também segue a cadeia até o que já está em produção", () => {
    const tasks = [
      doneBug(1, { dependsOn: ["B-2"] }),
      doneBug(2, { dependsOn: ["B-3"] }),
      doneBug(3, { dependsOn: ["B-4"] }),
      doneBug(4, { dependsOn: ["B-5"] }),
      doneBug(5),
    ];
    const pullRequests = [bugPr(4, { state: "em_producao" })];
    expect(missingDependencies({ tasks, pullRequests }, ["B-1"])).toEqual([
      { bug: "B-1", key: "B-2" },
      { bug: "B-2", key: "B-3" },
    ]);
    expect(missingDependencies({ tasks, pullRequests }, ["B-1", "B-2", "B-3"])).toEqual([]);
    expect(missingDependencies({ tasks: [], pullRequests }, ["B-9"])).toEqual([]);
  });

  test("ciclo de dependências é recusado", () => {
    const tasks = [doneBug(1, { dependsOn: ["B-2"] }), doneBug(2, { dependsOn: ["B-1"] })];
    refused(create(["B-1", "B-2"], { tasks }), "ciclo_de_dependencias");
  });
});

describe("incluir, retirar e cancelar", () => {
  test("incluir aplica as mesmas regras e repetir não faz nada", () => {
    expect(
      accepted(addToRelease(state(), { taskKeys: ["B-3"] }, you, NOW)).release.taskKeys,
    ).toEqual(["B-1", "B-2", "B-3"]);
    expect(accepted(addToRelease(state(), { taskKeys: ["B-1"] }, you, NOW)).events).toEqual([]);
    refused(addToRelease(state(), { taskKeys: ["B-8"] }, you, NOW), "bug_fora_do_lote");
    const tasks = [...bugs.slice(0, 2), doneBug(3, { dependsOn: ["B-4"] }), doneBug(4)];
    refused(
      addToRelease(state({ tasks }), { taskKeys: ["B-3"] }, you, NOW),
      "dependencia_fora_do_lote",
    );
  });

  test("retirar leva os passos do bug e renumera", () => {
    const current = state({
      pullRequests: [bugPr(2)],
      steps: [releaseStep(1, "B-1"), releaseStep(2, "B-2"), releaseStep(3, "B-2")],
    });
    const change = accepted(removeFromRelease(current, { taskKeys: ["B-1"] }, you, NOW));
    expect(change.release.taskKeys).toEqual(["B-2"]);
    expect(change.steps.map(({ n, taskKey }) => [n, taskKey])).toEqual([
      [1, "B-2"],
      [2, "B-2"],
    ]);
    expect(accepted(removeFromRelease(current, { taskKeys: ["B-7"] }, you, NOW)).events).toEqual(
      [],
    );
  });

  test("retirar é recusado com PR, se esvazia o lote ou se outro bug depende dele", () => {
    refused(removeFromRelease(state(), { taskKeys: ["B-1"] }, you, NOW), "bug_com_pr");
    const free = state({ pullRequests: [] });
    refused(removeFromRelease(free, { taskKeys: ["B-1", "B-2"] }, you, NOW), "lote_sem_bug");
    const tasks = [doneBug(1), doneBug(2, { dependsOn: ["B-1"] })];
    refused(
      removeFromRelease({ ...free, tasks }, { taskKeys: ["B-1"] }, you, NOW),
      "dependencia_fora_do_lote",
    );
  });

  test("cancelar libera os bugs, só sem PR registrado", () => {
    refused(cancelRelease(state(), {}, you, NOW), "lote_com_pr");
    expect(accepted(cancelRelease(state({ pullRequests: [] }), {}, you, NOW))).toMatchObject({
      cancelledKey: "L-1",
      freedTaskKeys: ["B-1", "B-2"],
    });
  });
});

describe("regra 11c: entregar o lote", () => {
  const deliver = (patch: Partial<ReleaseSnapshot>) =>
    deliverRelease(state(patch), { note: "" }, A, NOW);

  test("com PR por bug, pedido e passos é aceito", () => {
    expect(accepted(deliver({})).release.status).toBe("publicado");
  });

  test("recusa lista tudo o que falta", () => {
    const { message } = refused(
      deliver({ pullRequests: [bugPr(1)], documents: [], steps: [releaseStep(1, "B-1")] }),
      "lote_incompleto",
    );
    expect(message).toContain(
      "PR de B-2 em api; documento Pedido de aprovação do lote; passos de B-2.",
    );
    expect(message).not.toContain("B-1");
  });

  test("PR fechado ou de outro lote e pedido de outro lote não contam", () => {
    refused(
      deliver({ pullRequests: [bugPr(1), bugPr(2, { state: "fechado" })] }),
      "lote_incompleto",
    );
    refused(
      deliver({ pullRequests: [bugPr(1), bugPr(2, { releaseKey: "L-0" })] }),
      "lote_incompleto",
    );
    accepted(deliver({ pullRequests: [bugPr(1), bugPr(2, { releaseKey: null })] }));
    refused(deliver({ documents: [{ ...request, releaseKey: "L-0" }] }), "lote_incompleto");
    refused(deliver({ documents: [{ ...request, versions: [] }] }), "lote_incompleto");
  });

  test("bug em dois repositórios precisa de PR nos dois, e bug sem commit de ao menos um", () => {
    const commits = [
      { repo: "api", hash: "abcdef1", message: "m" },
      { repo: "web", hash: "abcdef2", message: "m" },
    ];
    const tasks = [doneBug(1, { commits }), doneBug(2, { commits: [] })];
    const refusal = refused(deliver({ tasks, pullRequests: [bugPr(1)] }), "lote_incompleto");
    expect(refusal.message).toContain("PR de B-1 em web; PR de B-2");
    accepted(
      deliver({ tasks, pullRequests: [bugPr(1), bugPr(2), bugPr(1, { id: "w", repo: "web" })] }),
    );
  });

  test("bug devolvido depois de entrar no lote impede entregar e iniciar a subida", () => {
    const tasks = [doneBug(1), doneBug(2, { status: "todo" })];
    expect(refused(deliver({ tasks }), "lote_incompleto").message).toContain(
      'aprovar B-2, que está em "A fazer"',
    );
    const published = release({ taskKeys: ["B-1", "B-2"], status: "publicado" });
    refused(
      startReleaseDeploy(state({ tasks, release: published }), {}, you, NOW),
      "lote_com_bug_devolvido",
    );
  });

  test("bugs do grupo dividem o PR e o roteiro", () => {
    const tasks = [doneBug(1, { group: "g" }), doneBug(2, { group: "g" })];
    accepted(deliver({ tasks, pullRequests: [bugPr(1)], steps: [releaseStep(1, "B-1")] }));
  });
});

describe("regra 11d: passos do lote", () => {
  const define = (steps: ReleaseStepInput[], patch: Partial<ReleaseSnapshot> = {}) =>
    defineReleaseSteps(state(patch), { steps }, A, NOW);
  const input = (taskKey: string, title: string, kind: DeployStep["kind"] = "passo") => ({
    kind,
    title,
    taskKey,
  });

  test("saem na ordem das dependências, numerados por tipo", () => {
    const tasks = [doneBug(1, { dependsOn: ["B-2"] }), doneBug(2)];
    const change = accepted(
      define(
        [
          input("B-1", "Avisar", "preparo"),
          input("B-1", "Publicar api"),
          input("B-1", "Limpar"),
          input("B-2", "Migrar"),
          input("B-2", "Cópia", "preparo"),
        ],
        { tasks },
      ),
    );
    for (const item of change.steps) deployStepSchema.parse(item);
    expect(change.steps.map(({ kind, n, title }) => `${kind} ${n} ${title}`)).toEqual([
      "preparo 1 Cópia",
      "preparo 2 Avisar",
      "passo 1 Migrar",
      "passo 2 Publicar api",
      "passo 3 Limpar",
    ]);
    const again = define([input("B-1", "Publicar api")], {
      steps: [releaseStep(1, "B-1", { title: "Publicar api" })],
    });
    expect(accepted(again).events).toEqual([]);
  });

  test("passo sem título, sem dono do lote ou lista sem passo é recusado", () => {
    refused(define([]), "sem_passos");
    refused(define([input("B-1", "Avisar", "preparo")]), "sem_passos");
    const refusal = refused(define([input("B-1", " "), input("B-3", "Migrar")]), "passo_sem_dono");
    expect(refusal.message).toContain('o item 1 está sem título; "Migrar" é de B-3');
    refused(define([input("", "Migrar")]), "passo_sem_dono");
    const tasks = [doneBug(1, { dependsOn: ["B-2"] }), doneBug(2, { dependsOn: ["B-1"] })];
    refused(define([input("B-1", "Migrar")], { tasks }), "ciclo_de_dependencias");
  });

  const deploying = (steps: DeployStep[], patch: Partial<ReleaseSnapshot> = {}) =>
    state({ release: release({ taskKeys: ["B-1", "B-2"], status: "subindo" }), steps, ...patch });
  const check = (current: ReleaseSnapshot, n: number, evidence = EVIDENCE) =>
    checkReleaseStep(current, { n, evidence }, A, NOW);

  test("você marca em ordem, depois do preparo; a sessão confere com evidência", () => {
    const prep = releaseStep(1, "B-1", { kind: "preparo" });
    const steps = [prep, releaseStep(1, "B-1"), releaseStep(2, "B-2")];
    const mark = (list: DeployStep[], n: number) =>
      markReleaseStepDone(deploying(list), { n }, you, NOW);
    refused(mark(steps, 1), "preparo_pendente");
    const ready = accepted(markReleasePrepDone(deploying(steps), { n: 1 }, you, NOW)).steps;
    expect(ready).toHaveLength(3);
    refused(mark(ready, 2), "passo_fora_de_ordem");
    refused(mark(ready, 9), "passo_inexistente");
    const marked = accepted(mark(ready, 1));
    expect(marked.steps[1]).toEqual(releaseStep(1, "B-1", done));
    expect(marked.events[0]).toMatchObject({ epicKey: "EP-0", taskKey: "B-1" });
    expect(marked.events[0]?.summary).toBe("L-1: Passo 1 feito: Passo 1");
    refused(check(deploying(ready), 1), "passo_nao_feito");
    refused(check(deploying(marked.steps), 1, "ok"), "evidencia_insuficiente");
    accepted(check(deploying(marked.steps), 1));
  });

  test("o último passo de um bug leva os PRs dele a em_producao, sem mexer nos outros", () => {
    const steps = [
      releaseStep(1, "B-1", done),
      releaseStep(2, "B-1", done),
      releaseStep(3, "B-2", done),
    ];
    const pullRequests = [bugPr(1), bugPr(1, { id: "web", repo: "web" }), bugPr(2)];
    const first = accepted(check(deploying(steps, { pullRequests }), 1));
    expect(first.changedPullRequests).toEqual([]);
    const second = accepted(check(deploying(first.steps, { pullRequests }), 2));
    expect(second.changedPullRequests.map(({ id, state: s }) => [id, s])).toEqual([
      ["pr-1", "em_producao"],
      ["web", "em_producao"],
    ]);
    expect(second.events.map(({ type }) => type)).toEqual([
      "passo_conferido",
      "pr_em_producao",
      "pr_em_producao",
    ]);
    const repeated = accepted(check(deploying(second.steps, { pullRequests }), 2));
    expect(repeated).toMatchObject({ events: [], changedPullRequests: [] });
  });

  test("PR dividido pelo grupo espera os passos de todos; PR fechado não muda", () => {
    const tasks = [doneBug(1, { group: "g" }), doneBug(2, { group: "g" })];
    const shared = bugPr(1, { taskKeys: ["B-1", "B-2"], number: null });
    const pullRequests = [shared, bugPr(2, { state: "fechado" })];
    const both = [releaseStep(1, "B-1", done), releaseStep(2, "B-2", done)];
    const first = accepted(check(deploying(both, { tasks, pullRequests }), 1));
    expect(first.changedPullRequests).toEqual([]);
    const second = accepted(check(deploying(first.steps, { tasks, pullRequests }), 2));
    expect(second.changedPullRequests.map(({ id }) => id)).toEqual(["pr-1"]);
    const onlyOne = deploying([releaseStep(1, "B-1", done)], { tasks, pullRequests });
    expect(accepted(check(onlyOne, 1)).changedPullRequests).toHaveLength(1);
  });

  test("encerrar exige todos os passos conferidos", () => {
    const refusal = refused(
      closeRelease(deploying([releaseStep(1, "B-1", done), releaseStep(2, "B-2")]), {}, you, NOW),
      "lote_nao_encerravel",
    );
    expect(refusal.next).toContain("flux subida conferir L-1 1");
    expect(
      accepted(closeRelease(deploying([releaseStep(1, "B-1", verified)]), {}, you, NOW)).release,
    ).toMatchObject({ status: "encerrado", closedAt: NOW });
  });
});

test("as funções não alteram o lote recebido", () => {
  const current = state();
  const copy = structuredClone(current);
  accepted(addToRelease(current, { taskKeys: ["B-3"] }, you, NOW));
  accepted(deliverRelease(current, { note: "x" }, A, NOW));
  expect(current).toEqual(copy);
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(100));
