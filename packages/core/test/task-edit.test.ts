import { expect, test } from "vitest";
import {
  checkVersion,
  createTasks,
  editTask,
  queueBug,
  type TaskEdit,
  taskBatchItemSchema,
  transferBug,
} from "../src/index.ts";
import {
  accepted,
  bug,
  checked,
  criterion,
  epic,
  expectActionableRefusals,
  NOW,
  refused,
  session,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const B = session("B");
const item = (title: string, dependsOn: string[] = []) =>
  taskBatchItemSchema.parse({
    title,
    dependsOn,
    criteria: [{ text: "Funciona", howToVerify: "pnpm test" }],
  });
const batch = (inputs: ReturnType<typeof item>[], tasks = [task()]) =>
  createTasks(
    { epic: epic(), tasks, keys: inputs.map((_, index) => `T-${index + 2}`), firstOrder: 2 },
    inputs,
    A,
    NOW,
  );
const edit = (current: ReturnType<typeof task>, patch: TaskEdit, actor = A, others = [current]) =>
  editTask({ task: current, tasks: others }, patch, actor, NOW);

test("lote de tarefas: #n aponta para outra do mesmo pedido", () => {
  const { tasks, events } = accepted(batch([item("Um", ["T-1"]), item("Dois", ["#1"])]));
  expect(tasks.map((created) => [created.key, created.order, created.dependsOn])).toEqual([
    ["T-2", 2, ["T-1"]],
    ["T-3", 3, ["T-2"]],
  ]);
  expect(events).toHaveLength(2);
});

test("lote com dependência inexistente, de outro épico, em ciclo ou sem critério é recusado", () => {
  refused(batch([item("Um", ["#9"])]), "dependencia_invalida");
  refused(batch([item("Um", ["T-1"])], [task({ epicKey: "EP-2" })]), "dependencia_invalida");
  refused(batch([item("Um", ["#2"]), item("Dois", ["#1"])]), "ciclo_de_dependencias");
  refused(batch([{ ...item("Um"), criteria: [] }]), "criterio_obrigatorio");
});

test("versão antiga é recusada; igual ou ausente passa", () => {
  accepted(checkVersion(task(), undefined));
  accepted(checkVersion(task(), 1));
  expect(refused(checkVersion(task({ version: 2 }), 1), "mudou").next).toBe(
    "rode flux tarefa ver T-1 e repita.",
  );
});

test("editar muda só o que mudou e guarda o antes e o depois", () => {
  const { task: edited, events } = accepted(edit(task(), { title: "Novo", criticality: "media" }));
  expect(edited).toMatchObject({ title: "Novo", version: 2 });
  expect(events[0]).toMatchObject({ before: { title: "Tarefa" }, after: { title: "Novo" } });
  expect(accepted(edit(task(), { title: "Tarefa" })).events).toEqual([]);
});

test("critério mantido conserva a marca; critério novo nasce desmarcado", () => {
  const current = task({ criteria: [checked(1), criterion(2)] });
  const { task: edited } = accepted(
    edit(current, {
      criteria: [
        { text: "Novo", howToVerify: "curl" },
        { text: "Critério 1", howToVerify: "Rodar os testes" },
      ],
    }),
  );
  expect(edited.criteria.map(({ n, text, checked: mark }) => [n, text, mark])).toEqual([
    [1, "Novo", false],
    [2, "Critério 1", true],
  ]);
  refused(edit(task(), { criteria: [] }), "criterio_obrigatorio");
  refused(edit(task(), { criteria: [{ text: "x", howToVerify: "" }] }), "criterio_sem_verificacao");
});

test("critérios e branches só mudam em A fazer", () => {
  const doing = task({ status: "doing", ownerSessionId: "A" });
  refused(edit(doing, { criteria: [{ text: "x", howToVerify: "y" }] }), "edicao_so_a_fazer");
  refused(edit(doing, { targets: [{ repo: "api", branch: "b" }] }), "edicao_so_a_fazer");
  accepted(edit(task(), { targets: [{ repo: "api", branch: "b" }] }));
  const withCommit = task({
    targets: [{ repo: "api", branch: "b" }],
    commits: [{ repo: "api", hash: "abcdef1", message: "" }],
  });
  refused(edit(withCommit, { targets: [] }), "repositorio_com_commit");
});

test("quem pode editar", () => {
  const doing = task({ status: "doing", ownerSessionId: "A" });
  accepted(edit(doing, { title: "x" }, A));
  refused(edit(doing, { title: "x" }, B), "tarefa_de_outra_sessao");
  refused(edit(task({ status: "review" }), { title: "x" }, A), "tarefa_entregue");
  accepted(edit(task({ status: "review" }), { title: "x" }, you));
  refused(edit(task({ status: "done" }), { title: "x" }, you), "tarefa_fechada");
  refused(edit(task({ status: "discarded" }), { title: "x" }, you), "tarefa_fechada");
  refused(edit(task(), { title: "x" }, system), "autor_nao_permitido");
});

test("editar dependências confere existência e ciclo", () => {
  const first = task();
  const second = task({ key: "T-2", dependsOn: ["T-1"] });
  accepted(edit(second, { dependsOn: [] }, A, [first, second]));
  refused(edit(first, { dependsOn: ["T-2"] }, A, [first, second]), "ciclo_de_dependencias");
  refused(edit(first, { dependsOn: ["T-8"] }, A, [first, second]), "dependencia_invalida");
});

test("planejar o bug global é decisão sua, e informar a criticidade a confirma", () => {
  const global = bug({ origin: "global", epicKey: "EP-0" });
  const plan = (current: typeof global, patch: TaskEdit, actor = you) =>
    editTask({ task: current, tasks: [current] }, patch, actor, NOW);
  const planned = accepted(plan(global, { priority: 1, waitingOn: "o parceiro", group: "envio" }));
  expect(planned.task).toMatchObject({ priority: 1, waitingOn: "o parceiro", group: "envio" });
  expect(accepted(plan(planned.task as typeof global, { waitingOn: null })).task).toMatchObject({
    priority: 1,
    waitingOn: null,
  });
  expect(accepted(plan(global, { criticality: "media" })).task).toMatchObject({
    severityConfirmed: true,
  });
  expect(accepted(plan(global, { criticality: "alta" }, A)).task).toMatchObject({
    criticality: "alta",
    severityConfirmed: false,
  });
  expect(accepted(plan(global, { code: "TS-1" }, A)).task.code).toBe("TS-1");
  refused(plan(global, { priority: 1 }, A), "so_voce");
  refused(plan(global, { waitingOn: null }, A), "so_voce");
  refused(plan(bug(), { group: "envio" }), "planejamento_so_bug_global");
  refused(edit(task(), { priority: 1 }, you), "planejamento_so_bug_global");
  refused(plan(bug({ origin: "global", status: "done" }), { priority: 1 }), "tarefa_fechada");
});

test("corrigir agora é decisão sua e só vale para bug a fazer", () => {
  const global = bug({ epicKey: "EP-0", origin: "global" });
  const { task: queued } = accepted(queueBug(global, { queued: true }, you, NOW));
  expect(queued).toMatchObject({ queued: true, version: 2 });
  expect(accepted(queueBug(queued, { queued: true }, you, NOW)).events).toEqual([]);
  accepted(queueBug({ ...queued, status: "done" }, { queued: false }, you, NOW));
  refused(queueBug(global, { queued: true }, A, NOW), "so_voce");
  const { task: chosen } = accepted(queueBug(bug(), { queued: true }, you, NOW));
  expect(chosen).toMatchObject({ origin: "epico", queued: true });
  const moved = accepted(transferBug({ task: chosen, epicTasks: [], order: 1 }, you, NOW)).task;
  expect(moved).toMatchObject({ epicKey: "EP-0", queued: false });
  refused(queueBug(task(), { queued: true }, you, NOW), "fila_so_bug");
  refused(queueBug({ ...global, status: "doing" }, { queued: true }, you, NOW), "fila_so_a_fazer");
});

test("transferir leva o bug aberto para EP-0, a fazer, e guarda de onde veio", () => {
  const current = bug({
    status: "doing",
    ownerSessionId: "A",
    dependsOn: ["T-1"],
    targets: [{ repo: "api", branch: "fix/TS-1-x" }],
  });
  const state = { task: current, epicTasks: [task(), current], order: 7 };
  const { task: moved, events } = accepted(transferBug(state, you, NOW));
  expect(moved).toMatchObject({
    epicKey: "EP-0",
    origin: "global",
    foundInEpicKey: "EP-1",
    status: "todo",
    order: 7,
    dependsOn: [],
    targets: [],
    ownerSessionId: null,
  });
  expect(events[0]).toMatchObject({ epicKey: "EP-1", before: { epicKey: "EP-1" } });
  expect(accepted(transferBug({ ...state, task: moved }, you, NOW)).events).toEqual([]);
});

test("transferir é recusado para sessão, bug fechado, etapa e bug com dependente", () => {
  const state = { task: bug(), epicTasks: [bug()], order: 1 };
  refused(transferBug(state, A, NOW), "so_voce");
  refused(
    transferBug({ ...state, task: bug({ status: "done" }) }, you, NOW),
    "transferencia_so_bug_aberto",
  );
  refused(transferBug({ ...state, task: task() }, you, NOW), "transferencia_so_bug_aberto");
  refused(
    transferBug({ ...state, epicTasks: [bug(), task({ dependsOn: ["B-1"] })] }, you, NOW),
    "bug_com_dependentes",
  );
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(20));
