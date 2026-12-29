import type { z } from "zod";
import { requireYou } from "./actor-rules.ts";
import { canQueue, isClosedTask, isOpenEpicBug } from "./bug-rules.ts";
import { changedFields } from "./changes.ts";
import type { taskBatchItemSchema, taskEditSchema } from "./commands.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import { SITUATION_LABELS } from "./labels.ts";
import type { Actor } from "./model/actor.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Bug, Task, TaskInput } from "./model/task.ts";
import { requireOperator } from "./operations.ts";
import { publicationOrder } from "./publication.ts";
import { ok, type Result, refuse } from "./result.ts";
import { stateLabel } from "./situation.ts";
import {
  changeTask,
  createTask,
  notOwner,
  prepareCriteria,
  type TaskChange,
} from "./task-machine.ts";

export type TaskEdit = Omit<z.infer<typeof taskEditSchema>, "version">;
export type TaskBatchItem = z.infer<typeof taskBatchItemSchema>;

export function checkVersion(task: Task, expected: number | undefined): Result<true> {
  if (expected === undefined || expected === task.version) return ok(true);
  return refuse(
    "mudou",
    `${task.key} mudou desde a última leitura.`,
    `rode flux tarefa ver ${task.key} e repita.`,
  );
}

function checkDependencies(changed: Task[], tasks: Task[]): Result<true> {
  for (const task of changed) {
    const wrong = task.dependsOn.filter(
      (key) => !tasks.some((other) => other.key === key && other.epicKey === task.epicKey),
    );
    if (wrong.length > 0) {
      return refuse(
        "dependencia_invalida",
        `${task.key} depende de tarefa que não está em ${task.epicKey}: ${wrong.join(", ")}.`,
        `veja as chaves: flux tarefa listar ${task.epicKey}`,
      );
    }
  }
  const ungrouped = tasks.map((task) => (task.type === "bug" ? { ...task, group: null } : task));
  const ordered = publicationOrder(ungrouped);
  return ordered.ok ? ok(true) : ordered;
}

export type TaskBatchState = { epic: Epic; tasks: Task[]; keys: string[]; firstOrder: number };

export function createTasks(
  state: TaskBatchState,
  inputs: (TaskInput | TaskBatchItem)[],
  actor: Actor,
  now: Timestamp,
): Result<{ tasks: Task[]; events: NewEvent[] }> {
  const { epic, keys, firstOrder } = state;
  const tasks: Task[] = [];
  const events: NewEvent[] = [];
  for (const [index, input] of inputs.entries()) {
    const dependsOn = input.dependsOn.map((key) =>
      key.startsWith("#") ? (keys[Number(key.slice(1)) - 1] ?? key) : key,
    );
    const created = createTask(
      { epic, key: keys[index] as string, order: firstOrder + index },
      { ...input, dependsOn },
      actor,
      now,
    );
    if (!created.ok) return created;
    tasks.push(created.value.task);
    events.push(...created.value.events);
  }
  const valid = checkDependencies(tasks, [...state.tasks, ...tasks]);
  return valid.ok ? ok({ tasks, events }) : valid;
}

function requireEditable(task: Task, actor: Actor): Result<true> {
  if (isClosedTask(task)) {
    return refuse(
      "tarefa_fechada",
      `${task.key} está em "${stateLabel(task)}" e não é editada.`,
      `antes, use "${task.status === "done" ? "Devolver" : "Restaurar"}" na tela, em ${task.key}.`,
    );
  }
  if (actor.kind !== "sessao" || task.status === "todo") return ok(true);
  if (task.status === "doing" || task.status === "blocked") {
    return task.ownerSessionId === actor.sessionId ? ok(true) : notOwner(task);
  }
  return refuse(
    "tarefa_entregue",
    `${task.key} já foi entregue, e a sessão não a edita mais.`,
    `se falta algo, reprove: flux conferir ${task.key} reprovar "motivo"`,
  );
}

const PLANNING_FIELDS = ["priority", "waitingOn", "group"] as const;

function requirePlanning(task: Task, edit: TaskEdit, actor: Actor): Result<true> {
  if (PLANNING_FIELDS.every((field) => edit[field] === undefined)) return ok(true);
  const you = requireYou(actor, "Definir prioridade, grupo e o que segura", task.key);
  if (!you.ok || isGlobalBug(task)) return you;
  return refuse(
    "planejamento_so_bug_global",
    `${task.key} não é bug global: prioridade, grupo e o que segura só valem em Bugs globais.`,
    `veja a tarefa na tela, em ${task.key}.`,
  );
}

const isGlobalBug = (task: Task): task is Bug => task.type === "bug" && task.origin === "global";

export function editTask(
  state: { task: Task; tasks: Task[] },
  edit: TaskEdit,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const { task } = state;
  const allowed = requireOperator("editTask", actor, task.key);
  if (!allowed.ok) return allowed;
  const editable = requireEditable(task, actor);
  if (!editable.ok) return editable;
  const planning = requirePlanning(task, edit, actor);
  if (!planning.ok) return planning;

  const { criteria, ...fields } = edit;
  let wanted = fields as Partial<Bug>;
  if (edit.criticality !== undefined && actor.kind === "voce" && isGlobalBug(task)) {
    wanted = { ...wanted, severityConfirmed: true };
  }
  if (criteria !== undefined) {
    const prepared = prepareCriteria(edit.title ?? task.title, criteria, actor);
    if (!prepared.ok) return prepared;
    wanted = {
      ...wanted,
      criteria: prepared.value.map((criterion) => {
        const same = task.criteria.find(
          (item) => item.text === criterion.text && item.howToVerify === criterion.howToVerify,
        );
        return same ? { ...same, n: criterion.n } : criterion;
      }),
    };
  }
  const patch = changedFields<Bug>(task as Bug, wanted);
  if (Object.keys(patch).length === 0) return ok({ task, events: [] });
  if (task.status !== "todo" && (patch.criteria || patch.targets)) {
    return refuse(
      "edicao_so_a_fazer",
      `Critérios e branches de ${task.key} só são editados em "${SITUATION_LABELS.a_fazer}".`,
      `solte antes: flux soltar ${task.key} "motivo". Branch nova: flux tarefa registrar ${task.key} --repo repositorio --branch branch`,
    );
  }
  if (patch.targets) {
    const kept = new Set(patch.targets.map((target) => target.repo));
    const orphan = task.commits.find((commit) => !kept.has(commit.repo));
    if (orphan) {
      return refuse(
        "repositorio_com_commit",
        `${task.key} tem commit registrado em ${orphan.repo}, que não pode sair da tarefa.`,
        `mantenha ${orphan.repo} e repita: flux tarefa editar ${task.key} --arquivo tarefa.json`,
      );
    }
  }
  if (patch.dependsOn) {
    const edited = { ...task, dependsOn: patch.dependsOn };
    const valid = checkDependencies(
      [edited],
      state.tasks.map((other) => (other.key === task.key ? edited : other)),
    );
    if (!valid.ok) return valid;
  }
  return changeTask(
    task,
    patch,
    { type: "tarefa_editada", summary: `${task.key} editada` },
    actor,
    now,
  );
}

export function queueBug(
  task: Task,
  command: { queued: boolean },
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const allowed = requireOperator("queueBug", actor, task.key);
  if (!allowed.ok) return allowed;
  if (task.type !== "bug") {
    return refuse(
      "fila_so_bug",
      `${task.key} não é bug.`,
      `veja a tarefa na tela, em ${task.key}.`,
    );
  }
  if (task.queued === command.queued) return ok({ task, events: [] });
  if (command.queued && !canQueue(task)) {
    return refuse(
      "fila_so_a_fazer",
      `${task.key} está em "${stateLabel(task)}" e não entra na fila.`,
      `veja o bug na tela, em ${task.key}.`,
    );
  }
  const { queued } = command;
  return changeTask(
    task,
    { queued },
    {
      type: queued ? "bug_na_fila" : "bug_fora_da_fila",
      summary: `${task.key} ${queued ? "marcado para corrigir agora" : "saiu da fila"}`,
    },
    actor,
    now,
  );
}

export function transferBug(
  state: { task: Task; epicTasks: Task[]; order: number },
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const { task, epicTasks, order } = state;
  const allowed = requireOperator("transferBug", actor, task.key);
  if (!allowed.ok) return allowed;
  if (task.type === "bug" && task.origin === "global") return ok({ task, events: [] });
  if (!isOpenEpicBug(task)) {
    return refuse(
      "transferencia_so_bug_aberto",
      `${task.key} não é um bug aberto do épico: está em "${stateLabel(task)}".`,
      `veja a tarefa na tela, em ${task.key}.`,
    );
  }
  const dependents = epicTasks.filter(
    (other) => other.dependsOn.includes(task.key) && other.status !== "discarded",
  );
  if (dependents.length > 0) {
    return refuse(
      "bug_com_dependentes",
      `Outras tarefas do épico dependem de ${task.key}: ${dependents.map((other) => other.key).join(", ")}.`,
      `retire a dependência antes: flux tarefa editar ${dependents[0]?.key} --arquivo tarefa.json`,
    );
  }
  const patch = {
    epicKey: GLOBAL_EPIC_KEY,
    origin: "global",
    queued: false,
    foundInEpicKey: task.epicKey,
    status: "todo",
    order,
    dependsOn: [],
    targets: [],
    commits: [],
    ownerSessionId: null,
    agent: null,
    blockedReason: null,
  } satisfies Partial<Bug>;
  return changeTask(
    task,
    patch,
    {
      type: "bug_transferido",
      summary: `${task.key} transferido de ${task.epicKey} para Bugs globais`,
    },
    actor,
    now,
  );
}
