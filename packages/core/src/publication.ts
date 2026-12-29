import type { DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import type { PullRequest } from "./model/pull-request.ts";
import { CRITICALITIES, type TaskSummary } from "./model/task.ts";
import { ok, type Result, refuse } from "./result.ts";

type Unit = { tasks: TaskSummary[]; level: number };

function repoOf(task: TaskSummary): string {
  return task.targets[0]?.repo ?? "";
}

function compareTasks(a: TaskSummary, b: TaskSummary): number {
  return (
    CRITICALITIES.indexOf(a.criticality) - CRITICALITIES.indexOf(b.criticality) ||
    (a.priority ?? 5) - (b.priority ?? 5) ||
    repoOf(a).localeCompare(repoOf(b)) ||
    a.order - b.order ||
    a.key.localeCompare(b.key, "en", { numeric: true })
  );
}

function groupOf(task: TaskSummary): string | null {
  return task.type === "bug" ? task.group : null;
}

function unitsOf(tasks: readonly TaskSummary[]): TaskSummary[][] {
  const units = new Map<string, TaskSummary[]>();
  for (const task of tasks) {
    const group = groupOf(task);
    const name = group === null ? `task:${task.key}` : `group:${group}`;
    units.set(name, [...(units.get(name) ?? []), task]);
  }
  return [...units.values()];
}

function levelsOf(units: TaskSummary[][]): Result<Unit[]> {
  const unitByKey = new Map(units.flatMap((unit) => unit.map((task) => [task.key, unit] as const)));
  const requires = new Map(
    units.map((unit) => {
      const needed = unit
        .flatMap((task) => task.dependsOn)
        .map((key) => unitByKey.get(key))
        .filter((other) => other !== undefined && (other !== unit || unit.length === 1));
      return [unit, [...new Set(needed as TaskSummary[][])]] as const;
    }),
  );
  const levels = new Map<TaskSummary[], number>();
  let waiting = units;
  while (waiting.length > 0) {
    const ready = waiting.filter((unit) => requires.get(unit)?.every((other) => levels.has(other)));
    if (ready.length === 0) break;
    for (const unit of ready) {
      const below = (requires.get(unit) ?? []).map((other) => levels.get(other) ?? 0);
      levels.set(unit, Math.max(-1, ...below) + 1);
    }
    waiting = waiting.filter((unit) => !levels.has(unit));
  }
  if (waiting.length === 0) {
    return ok(units.map((unit) => ({ tasks: unit, level: levels.get(unit) ?? 0 })));
  }

  const reaches = (from: TaskSummary[]): boolean => {
    const seen = new Set<TaskSummary[]>();
    const pending = [...(requires.get(from) ?? [])];
    for (let next = pending.pop(); next; next = pending.pop()) {
      if (next === from) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...(requires.get(next) ?? []));
    }
    return false;
  };
  const keys = waiting
    .filter(reaches)
    .flat()
    .map((task) => task.key);
  return refuse(
    "ciclo_de_dependencias",
    `Há dependência em ciclo entre: ${keys.join(", ")}.`,
    `corrija as dependências ou o grupo: flux tarefa editar ${keys[0]} --arquivo tarefa.json`,
  );
}

function orderedUnits(bugs: readonly TaskSummary[]): Result<Unit[]> {
  const plain = levelsOf(bugs.map((bug) => [bug]));
  if (!plain.ok) return plain;
  const depth = new Map(plain.value.map(({ tasks, level }) => [tasks[0]?.key, level]));
  const units = levelsOf(unitsOf(bugs));
  if (!units.ok) return units;
  const first = (unit: Unit): TaskSummary => [...unit.tasks].sort(compareTasks)[0] as TaskSummary;
  return ok(
    units.value
      .map(({ tasks, level }) => ({
        level,
        tasks: [...tasks].sort(
          (a, b) => (depth.get(a.key) ?? 0) - (depth.get(b.key) ?? 0) || compareTasks(a, b),
        ),
      }))
      .sort((a, b) => a.level - b.level || compareTasks(first(a), first(b))),
  );
}

export function publicationOrder<T extends TaskSummary>(bugs: readonly T[]): Result<T[]> {
  const units = orderedUnits(bugs);
  if (!units.ok) return units;
  return ok(units.value.flatMap((unit) => unit.tasks as T[]));
}

export function releaseStepOrder<Step>(
  bugs: readonly TaskSummary[],
  stepsByBug: Readonly<Record<string, readonly Step[]>>,
): Result<Step[]> {
  const units = orderedUnits(bugs);
  if (!units.ok) return units;
  const repoOfUnit = (unit: Unit) => repoOf(unit.tasks[0] as TaskSummary);
  const byRepo = units.value
    .map((unit) => ({
      unit,
      repoRank: units.value.findIndex(
        (other) => other.level === unit.level && repoOfUnit(other) === repoOfUnit(unit),
      ),
    }))
    .sort((a, b) => a.unit.level - b.unit.level || a.repoRank - b.repoRank);
  return ok(byRepo.flatMap(({ unit }) => unit.tasks.flatMap((task) => stepsByBug[task.key] ?? [])));
}

export function sameGroup(a: TaskSummary, b: TaskSummary): boolean {
  return a.key === b.key || (groupOf(a) !== null && groupOf(a) === groupOf(b));
}

export function pullRequestsOf(
  task: TaskSummary,
  tasks: readonly TaskSummary[],
  pullRequests: readonly PullRequest[],
): PullRequest[] {
  const open = pullRequests.filter((pr) => pr.state !== "fechado");
  const own = open.filter((pr) => pr.taskKeys.includes(task.key));
  if (own.length > 0) return own;
  const mates = tasks.filter((other) => sameGroup(task, other)).map((other) => other.key);
  return open.filter((pr) => pr.taskKeys.some((key) => mates.includes(key)));
}

export const PUBLICATIONS = ["sem_pr", "pr_aberto", "mergeado", "em_producao"] as const;
export type Publication = (typeof PUBLICATIONS)[number];

function leastAdvanced(pullRequests: readonly PullRequest[]): Publication {
  const states = pullRequests.map(({ state }) => state);
  if (states.length === 0) return "sem_pr";
  if (states.includes("aberto")) return "pr_aberto";
  return states.includes("mergeado") ? "mergeado" : "em_producao";
}

export function publicationOf(
  task: TaskSummary,
  tasks: readonly TaskSummary[],
  pullRequests: readonly PullRequest[],
): Publication {
  return leastAdvanced(pullRequestsOf(task, tasks, pullRequests));
}

export function reposWithoutPullRequest(
  tasks: readonly TaskSummary[],
  pullRequests: readonly PullRequest[],
): string[] {
  const repos = tasks
    .filter(({ status }) => status !== "discarded")
    .flatMap(({ commits }) => commits.map(({ repo }) => repo));
  return [...new Set(repos)].filter(
    (repo) => !pullRequests.some((pr) => pr.repo === repo && pr.state !== "fechado"),
  );
}

export type EpicPublicationScene = {
  epic: Pick<Epic, "track" | "phase">;
  tasks: readonly TaskSummary[];
  pullRequests: readonly PullRequest[];
};

export function epicPublicationOf({
  epic: { track, phase },
  tasks,
  pullRequests,
}: EpicPublicationScene): Publication {
  if (track === "simples" || phase === "encerrado") return "em_producao";
  if (reposWithoutPullRequest(tasks, pullRequests).length > 0) return "sem_pr";
  const publication = leastAdvanced(pullRequests.filter(({ state }) => state !== "fechado"));
  const isReopened = publication === "em_producao" && phase !== "subir";
  return isReopened ? "mergeado" : publication;
}

export function isInProduction(
  task: TaskSummary,
  tasks: readonly TaskSummary[],
  pullRequests: readonly PullRequest[],
): boolean {
  return task.status === "done" && publicationOf(task, tasks, pullRequests) === "em_producao";
}

export function hasDeployGuide(
  task: TaskSummary,
  tasks: readonly TaskSummary[],
  documents: readonly DocumentMeta[],
): boolean {
  const owners = new Set([
    task.key,
    ...tasks.filter((other) => sameGroup(task, other)).map(({ key }) => key),
  ]);
  return documents.some(
    ({ type, versions, taskKey }) =>
      type === "roteiro-deploy" && versions.length > 0 && taskKey !== null && owners.has(taskKey),
  );
}

export type PublicationRun<T> = { repo: string; bugs: T[] };

export function publicationPlan<T extends TaskSummary>(
  bugs: readonly T[],
): Result<PublicationRun<T>[]> {
  const ordered = releaseStepOrder(bugs, Object.fromEntries(bugs.map((bug) => [bug.key, [bug]])));
  if (!ordered.ok) return ordered;
  const runs: PublicationRun<T>[] = [];
  for (const bug of ordered.value) {
    const repo = repoOf(bug);
    const current = runs.at(-1);
    if (current?.repo === repo) current.bugs.push(bug);
    else runs.push({ repo, bugs: [bug] });
  }
  return ok(runs);
}
