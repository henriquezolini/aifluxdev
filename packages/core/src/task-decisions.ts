import type { DecisionPlace } from "./epic-decisions.ts";
import type { Actor } from "./model/actor.ts";
import type { Epic } from "./model/epic.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task, TaskStatus } from "./model/task.ts";
import type { Result } from "./result.ts";
import { transferBug } from "./task-edit.ts";
import { approve, discard, restore, sendBack, type TaskChange } from "./task-machine.ts";

const YOU: Actor = { kind: "voce" };
const ANY_REASON = { reason: "motivo" };

type Scene = { task: Task; epic: Epic; epicTasks: Task[] };
type DecisionSpec = {
  label: string;
  command: string;
  needsReason: boolean;
  places: Partial<Record<TaskStatus, DecisionPlace>>;
  attempt: (scene: Scene, now: Timestamp) => Result<TaskChange>;
};

const TASK_DECISIONS = {
  aprovar: {
    label: "Aprovar",
    command: "aprovar",
    needsReason: false,
    places: { verified: "principal" },
    attempt: (scene, now) => approve(scene, {}, YOU, now),
  },
  restaurar: {
    label: "Restaurar",
    command: "restaurar",
    needsReason: false,
    places: { discarded: "principal" },
    attempt: (scene, now) => restore(scene, {}, YOU, now),
  },
  devolver: {
    label: "Devolver",
    command: "devolver",
    needsReason: true,
    places: { review: "secundaria", verified: "secundaria", done: "menu" },
    attempt: (scene, now) => sendBack(scene, ANY_REASON, YOU, now),
  },
  "transferir-para-global": {
    label: "Transferir para bugs globais",
    command: "transferir-para-global",
    needsReason: false,
    places: {
      todo: "secundaria",
      doing: "secundaria",
      blocked: "secundaria",
      review: "secundaria",
    },
    attempt: ({ task, epicTasks }, now) =>
      transferBug({ task, epicTasks, order: task.order }, YOU, now),
  },
  "aprovar-sem-conferencia": {
    label: "Aprovar sem conferência",
    command: "aprovar",
    needsReason: true,
    places: { review: "menu" },
    attempt: (scene, now) => approve(scene, ANY_REASON, YOU, now),
  },
  descartar: {
    label: "Descartar",
    command: "descartar",
    needsReason: true,
    places: { todo: "menu", doing: "menu", blocked: "menu" },
    attempt: (scene, now) => discard(scene, ANY_REASON, YOU, now),
  },
} satisfies Record<string, DecisionSpec>;

export type TaskDecisionName = keyof typeof TASK_DECISIONS;
export type TaskDecision = Pick<DecisionSpec, "label" | "command" | "needsReason"> & {
  name: TaskDecisionName;
  place: DecisionPlace;
  blocked: string | null;
};

const ENTRIES = Object.entries(TASK_DECISIONS) as [TaskDecisionName, DecisionSpec][];

export function taskDecisions(
  task: Task,
  epic: Epic,
  epicTasks: readonly Task[],
  now: Timestamp,
): TaskDecision[] {
  const isEpicBug = task.type === "bug" && task.origin === "epico";
  return ENTRIES.flatMap(([name, { places, attempt, label, command, needsReason }]) => {
    const place = places[task.status];
    if (!place || (name === "transferir-para-global" && !isEpicBug)) return [];
    const tried = attempt({ task, epic, epicTasks: [...epicTasks] }, now);
    const blocked = tried.ok ? null : tried.message;
    return [{ name, label, command, needsReason, place, blocked }];
  });
}
