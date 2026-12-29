import { EVENT_GROUPS } from "./event-groups.ts";
import type { Event } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { type Action, bugsToRelease, type NextActionSnapshot } from "./next-action.ts";

const TASK_TURNS: readonly string[] = [
  "tarefa_conferida",
  "tarefa_aprovada",
  "tarefa_aprovada_sem_conferencia",
];
const { fases, prs, subida } = EVENT_GROUPS;

export const WAITING_EVENT_TYPES: readonly string[] = [
  ...fases.types.filter((type) => type !== "epico_editado"),
  ...prs.types,
  ...subida.types,
  "pendencia_criada",
  "pedido_respondido",
  ...TASK_TURNS,
];

const isOneOf = (types: readonly string[]) => (event: Event) => types.includes(event.type);

export function waitingSince(
  action: Action,
  snapshot: NextActionSnapshot,
  newestFirst: readonly Event[],
): Timestamp {
  const { epic, tasks } = snapshot;
  const last = (matches: (event: Event) => boolean) => newestFirst.find(matches)?.at;
  const oldestOf = (waiting: readonly Task[]) =>
    waiting
      .flatMap(
        ({ key }) => last((event) => event.taskKey === key && isOneOf(TASK_TURNS)(event)) ?? [],
      )
      .sort()[0];
  const found = () => {
    if (action.target?.kind === "pendencia") {
      const { ref } = action.target;
      return last(({ type, after }) => type === "pendencia_criada" && after?.key === ref);
    }
    if (action.target?.kind === "pedido") {
      const { ref } = action.target;
      return last(({ type, after }) => type === "pedido_respondido" && after?.key === ref);
    }
    if (action.code === "aprovar_bugs") {
      return oldestOf(tasks.filter(({ status }) => status === "verified"));
    }
    if (action.code === "montar_lote") return oldestOf(bugsToRelease(snapshot));
    if (action.code === "voltar_para_execucao") return last(isOneOf(prs.types));
    return last(isOneOf([...fases.types, ...subida.types]));
  };
  return found() ?? epic.createdAt;
}
