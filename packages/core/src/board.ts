import { awaitsChoice } from "./bug-rules.ts";
import type { Epic } from "./model/epic.ts";
import type { Event } from "./model/event.ts";
import type { Pendency } from "./model/pendency.ts";
import type { Timestamp } from "./model/shared.ts";
import {
  type Criticality,
  TASK_STATUSES,
  type Task,
  type TaskStatus,
  type TaskSummary,
} from "./model/task.ts";
import { byOrder, nextToStart } from "./next-action.ts";
import { holdsTask } from "./pendency-rules.ts";
import { boardSituations, type Situation } from "./situation.ts";
import { type TaskDecision, taskDecisions } from "./task-decisions.ts";
import { unreadyDependencies } from "./task-machine.ts";

export type TaskCard = TaskSummary & {
  since: Timestamp | null;
  whyHere: string | null;
  choices: TaskDecision[];
  situation: Situation;
};
export type Refused = { text: string; criteria: number[] };
export type Delivery = { at: Timestamp; sessionId: string | null; round: number };
export type Registration = { at: Timestamp; sessionId: string | null };
export type Verification = { at: Timestamp; sessionId: string | null; evidence: string };
export type TaskDetail = Task &
  Pick<TaskCard, "whyHere" | "choices" | "situation"> & {
    registered: Registration | null;
    refused: Refused | null;
    delivery: Delivery | null;
    verification: Verification | null;
  };

const EXPLAINED_EVENTS: readonly string[] = [
  "tarefa_reprovada",
  "tarefa_devolvida",
  "tarefa_solta",
  "tarefa_descartada",
];
const REFUSALS: readonly string[] = ["tarefa_reprovada", "tarefa_devolvida"];
const STATUSES: readonly unknown[] = TASK_STATUSES;

function textOf({ summary, taskKey }: Event): string {
  const text =
    taskKey && summary.startsWith(`${taskKey} `) ? summary.slice(taskKey.length + 1) : summary;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const sessionOf = ({ actor }: Event): string | null =>
  actor.kind === "sessao" ? actor.sessionId : null;

export const isStatusChange = ({ after }: Event): boolean => STATUSES.includes(after?.status);

export function taskCard(
  { description: _, ...task }: Task,
  epic: Epic,
  epicTasks: readonly Task[],
  lastChange: Event | undefined,
  now: Timestamp,
  situation: Situation,
): TaskCard {
  const isExplained = lastChange !== undefined && EXPLAINED_EVENTS.includes(lastChange.type);
  return {
    ...task,
    since: lastChange?.at ?? null,
    whyHere: isExplained ? textOf(lastChange) : null,
    choices: taskDecisions({ ...task, description: "" }, epic, epicTasks, now),
    situation,
  };
}

function checkedIn(change: Event["after"]): number[] {
  const criteria = Array.isArray(change?.criteria) ? (change.criteria as Task["criteria"]) : [];
  return criteria.filter(({ checked }) => checked).map(({ n }) => n);
}

function refusedIn(newestFirst: readonly Event[]): Refused | null {
  const last = newestFirst.find(
    ({ type }) => REFUSALS.includes(type) || type === "tarefa_entregue",
  );
  if (!last || last.type === "tarefa_entregue") return null;
  const kept = checkedIn(last.after);
  const criteria = checkedIn(last.before).filter((n) => !kept.includes(n));
  return { text: textOf(last), criteria };
}

function discardOf({ status }: Task, newestFirst: readonly Event[]): string | null {
  const event =
    status === "discarded" && newestFirst.find(({ type }) => type === "tarefa_descartada");
  return event ? textOf(event) : null;
}

const roundOf = (event: Event): number => Number(event.after?.round ?? 1);

export function taskDetail(
  task: Task,
  epic: Epic,
  epicTasks: readonly Task[],
  newestFirst: readonly Event[],
  phaseChanges: readonly Event[],
  now: Timestamp,
  situation: Situation,
): TaskDetail {
  const changes = newestFirst.filter(isStatusChange);
  const delivered = changes.find(({ type }) => type === "tarefa_entregue");
  const verified = changes.find(({ type }) => type === "tarefa_conferida");
  const isVerified =
    verified &&
    (delivered ? verified.id > delivered.id : task.status === "verified" || task.status === "done");
  const first = newestFirst.at(-1);
  const roundStart =
    delivered && phaseChanges.find(({ id, after }) => id < delivered.id && after?.round);
  return {
    ...task,
    situation,
    whyHere:
      taskCard(task, epic, epicTasks, changes[0], now, situation).whyHere ??
      discardOf(task, newestFirst),
    choices: taskDecisions(task, epic, epicTasks, now),
    registered:
      first?.type === "tarefa_criada" ? { at: first.at, sessionId: sessionOf(first) } : null,
    refused: refusedIn(changes),
    delivery: delivered
      ? {
          at: delivered.at,
          sessionId: sessionOf(delivered),
          round: roundStart ? roundOf(roundStart) : 1,
        }
      : null,
    verification: isVerified
      ? {
          at: verified.at,
          sessionId: sessionOf(verified),
          evidence: verified.summary.replace(/^\S+ conferida(, já corrigida na branch)?: /, ""),
        }
      : null,
  };
}

export type Mover = "voce" | "claude" | "outra_conversa" | "terceiros";
export type BoardItem<Card extends TaskCard = TaskCard> = {
  card: Card;
  isNext: boolean;
  waitsFor: string[];
  pendency: Pendency | null;
  mover: Mover | null;
};

const MOVERS: Record<TaskStatus, Mover | null> = {
  todo: "claude",
  doing: "claude",
  blocked: "claude",
  review: "outra_conversa",
  verified: "voce",
  done: null,
  discarded: null,
};

function moverOf(status: TaskStatus, pendency: Pendency | null): Mover | null {
  const isHeld = pendency !== null && (status === "todo" || status === "blocked");
  if (!isHeld) return MOVERS[status];
  return pendency.kind === "dependencia" ? "terceiros" : "voce";
}

const newestFirst = (a: BoardItem, b: BoardItem) =>
  (b.card.since ?? "").localeCompare(a.card.since ?? "") || byOrder(a.card, b.card);

export type BoardColumn<Card extends TaskCard = TaskCard> = {
  situation: Situation;
  items: BoardItem<Card>[];
};

function itemsOf<Card extends TaskCard>(
  epic: Epic,
  cards: readonly Card[],
  pendencies: readonly Pendency[],
  tasks: readonly TaskSummary[],
): BoardItem<Card>[] {
  const next = nextToStart(epic, { tasks, pendencies });
  return cards.map((card) => {
    const pendency = pendencies.find((item) => holdsTask(item, card.key)) ?? null;
    return {
      card,
      pendency,
      isNext: card.key === next,
      waitsFor: card.status === "todo" ? unreadyDependencies(card, tasks) : [],
      mover: awaitsChoice(epic, card) ? "voce" : moverOf(card.status, pendency),
    };
  });
}

export function boardOf<Card extends TaskCard>(
  epic: Epic,
  cards: readonly Card[],
  pendencies: readonly Pendency[],
  tasks: readonly TaskSummary[] = cards,
): BoardColumn<Card>[] {
  const all = itemsOf(epic, cards, pendencies, tasks);
  return boardSituations(epic).map((situation) => {
    const items = all.filter(({ card }) => card.situation === situation);
    if (situation !== "a_fazer") items.sort(newestFirst);
    else if (epic.kind === "normal") items.sort((a, b) => byOrder(a.card, b.card));
    return { situation, items };
  });
}

export type BoardFilter = {
  type: Task["type"] | null;
  repo: string | null;
  criticality: Criticality | null;
  onlyYours: boolean;
};

export function matchesFilter(
  { card, pendency }: BoardItem,
  { type, repo, criticality, onlyYours }: BoardFilter,
): boolean {
  return (
    (type === null || card.type === type) &&
    (repo === null || card.targets.some((target) => target.repo === repo)) &&
    (criticality === null || card.criticality === criticality) &&
    (!onlyYours || card.status === "verified" || pendency !== null)
  );
}
