import {
  type Action,
  type Company,
  type Decision,
  type DocType,
  type DocumentMeta,
  type Epic,
  type EpicRequest,
  type Event,
  type LeftTask,
  type NextActionSnapshot,
  type ReleaseSnapshot,
  type RepoUsage,
  stateLabel,
  type Task,
  taskSituation,
  type WorkOrderQuery,
} from "@flux/core";
import type { Values } from "./template.ts";

export type OrderScene = {
  company: Company;
  overview: string;
  rules: string;
  testGuidePath: string | null;
  snapshot: NextActionSnapshot;
  decisions: Decision[];
  events: Event[];
  repositories: RepoUsage[];
  openEpics: Epic[];
  sessionId: string | null;
  sessionEpicKey: string | null;
  now: string;
  pathOf: (document: DocumentMeta) => string;
};

export type OrderRequest = Partial<Omit<WorkOrderQuery, "bugs">> & {
  bugs?: string[];
  release?: ReleaseSnapshot;
  request?: EpicRequest;
};

export const NOT_WRITTEN = "ainda não foi escrito.";
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
export const joined = (...parts: (string | null | false | undefined)[]): string =>
  parts.filter(Boolean).join(" · ");
export const asLines = (lines: readonly string[]) => lines.map((linha) => ({ linha }));
export const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export function lastDocument(
  documents: readonly DocumentMeta[],
  type: DocType,
  matches: (document: DocumentMeta) => boolean = ({ taskKey }) => taskKey === null,
): DocumentMeta | undefined {
  return documents.findLast(
    (document) => document.type === type && document.versions.length > 0 && matches(document),
  );
}

export function documentPathOf(scene: OrderScene, type: DocType): string | null {
  const found = lastDocument(scene.snapshot.documents, type);
  return found ? scene.pathOf(found) : null;
}

export function taskLine(
  { snapshot }: Pick<OrderScene, "snapshot">,
  task: Task,
  ...extra: (string | null | false)[]
): string {
  const repos = [...new Set(task.targets.map(({ repo }) => repo))].join(", ");
  return joined(
    task.key,
    stateLabel({ ...task, situation: taskSituation(task, snapshot) }),
    oneLine(task.title),
    repos,
    task.dependsOn.length > 0 && `depende de ${task.dependsOn.join(", ")}`,
    ...extra,
  );
}

export function leftValues(left: readonly LeftTask[]): Values {
  return {
    retomada: left[0]?.task.key,
    retomadas: asLines(
      left.map(({ task: { key, title, agent, ownerSessionId }, isActive }) =>
        joined(
          key,
          oneLine(title),
          agent !== null && `agente ${agent}`,
          `conversa ${ownerSessionId?.slice(0, 8)}`,
          isActive ? "deu sinal há menos de 15 minutos" : "sem sinal",
        ),
      ),
    ),
    retomadaAtiva: left.some(({ isActive }) => isActive),
    variasRetomadas: left.length > 1,
  };
}

export const byOrder = (a: Task, b: Task): number => a.order - b.order;
export const active = (tasks: readonly Task[]): Task[] =>
  tasks.filter((task) => task.status !== "discarded").sort(byOrder);

export const claudeAction = (actions: readonly Action[]): Action | undefined =>
  actions.find((action) => action.actor === "claude");

export function repositoryNames(scene: OrderScene, tasks: readonly Task[]): string {
  const targets = [...tasks.flatMap((task) => task.targets), ...scene.snapshot.pullRequests];
  return [...new Set(targets.map(({ repo }) => repo))].join(", ") || "nenhum registrado";
}
