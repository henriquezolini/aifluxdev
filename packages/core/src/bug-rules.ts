import { isInGlobalEpic } from "./global-epic.ts";
import type { BugOrigin, Reproduced } from "./model/bug.ts";
import type { Company } from "./model/company.ts";
import type { Epic } from "./model/epic.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Bug, Criticality, Task, TaskSummary } from "./model/task.ts";
import { ok, type Result, refuse } from "./result.ts";
import { bugSituation, OPEN_SITUATIONS, stateLabel } from "./situation.ts";
import { plainWords } from "./text.ts";

export type BugClassificationInput = {
  happensOnMain: boolean | null;
  seenOnlyInCode?: boolean;
};

export function classifyBug(input: BugClassificationInput): {
  origin: BugOrigin;
  reproduced: Reproduced;
} {
  if (input.happensOnMain === null) return { origin: "epico", reproduced: "nao_conferido" };
  return {
    origin: input.happensOnMain ? "global" : "epico",
    reproduced: input.seenOnlyInCode ? "so_codigo" : "sim",
  };
}

export function isOpenTask(task: Pick<Task, "status">): boolean {
  return (
    task.status === "todo" ||
    task.status === "doing" ||
    task.status === "blocked" ||
    task.status === "review"
  );
}

export const isClosedTask = ({ status }: Pick<Task, "status">): boolean =>
  status === "done" || status === "discarded";

export type BugCount = Record<Criticality, number>;

export function openBugsByCriticality(tasks: readonly Task[]): BugCount {
  const count: BugCount = { critica: 0, alta: 0, media: 0, baixa: 0 };
  for (const task of tasks) {
    if (task.type === "bug" && isOpenTask(task)) count[task.criticality] += 1;
  }
  return count;
}

export function countOpenBugs(
  tasks: readonly Task[],
  pullRequests: readonly PullRequest[],
): number {
  const isOpen = (task: Task) =>
    isInGlobalEpic(task)
      ? OPEN_SITUATIONS.includes(bugSituation(task, tasks, pullRequests))
      : isOpenTask(task);
  return tasks.filter((task) => task.type === "bug" && isOpen(task)).length;
}

export function isOpenEpicBug<T extends TaskSummary>(task: T): task is T & { type: "bug" } {
  return task.type === "bug" && task.origin === "epico" && isOpenTask(task);
}

export function isBlocking(bug: TaskSummary): boolean {
  return isOpenEpicBug(bug) && (bug.criticality === "critica" || bug.criticality === "alta");
}

export const canQueue = ({ status }: Pick<TaskSummary, "status">): boolean => status === "todo";

export const isQueued = (task: TaskSummary): boolean =>
  task.type === "bug" && task.queued && task.status === "todo";

export const holdsDelivery = (task: TaskSummary): boolean =>
  isBlocking(task) || (isOpenEpicBug(task) && isQueued(task));

export function awaitsChoice(epic: Epic, task: TaskSummary): boolean {
  return (
    epic.kind === "normal" &&
    epic.phase === "executar" &&
    epic.round > 1 &&
    task.status === "todo" &&
    task.workedSessionIds.length === 0 &&
    isOpenEpicBug(task) &&
    !holdsDelivery(task)
  );
}

export const isWaiting = (task: TaskSummary): boolean =>
  task.type === "bug" && Boolean(task.waitingOn?.trim());

export function canClaimGlobalBug(bug: Bug, company: Company): Result<Bug> {
  if (bug.waitingOn?.trim()) {
    return refuse(
      "bug_esperando",
      `${bug.key} está esperando: ${bug.waitingOn.trim()}.`,
      "assuma outro bug da fila: flux bug fila",
    );
  }
  if (company.bugRequiresCode && !bug.code?.trim()) {
    return refuse(
      "bug_sem_codigo",
      `${company.name} exige o código da tarefa para corrigir um bug global, e ${bug.key} não tem.`,
      `peça o código e grave: flux tarefa editar ${bug.key} --arquivo tarefa.json`,
    );
  }
  return ok(bug);
}

export type SimilarBug = Pick<Task, "key" | "epicKey" | "title" | "status"> & { excerpt: string };

const SIMILAR_SHARE = 0.5;
const STEM_LENGTH = 5;

function stems(text: string): Set<string> {
  const words = plainWords(text).split(" ");
  return new Set(words.filter((word) => word.length > 3).map((word) => word.slice(0, STEM_LENGTH)));
}

export function similarBugs<Candidate extends SimilarBug>(
  title: string,
  candidates: readonly Candidate[],
): Candidate[] {
  const wanted = stems(title);
  return candidates.filter((candidate) => {
    const known = stems(`${candidate.title} ${candidate.excerpt}`);
    const shared = [...wanted].filter((stem) => known.has(stem)).length;
    return shared > 0 && shared / wanted.size >= SIMILAR_SHARE;
  });
}

export function requireNewBug(title: string, candidates: readonly SimilarBug[]): Result<true> {
  const similar = similarBugs(title, candidates);
  const first = similar[0];
  if (!first) return ok(true);
  const list = similar
    .map((bug) => `${bug.key} (${bug.epicKey}, ${stateLabel(bug)}): ${bug.title}`)
    .join("; ");
  return refuse(
    "bug_parecido",
    `Já há bug parecido. ${list}.`,
    `compare: flux tarefa ver ${first.key}. Se for outro problema, repita o comando com --novo`,
  );
}
