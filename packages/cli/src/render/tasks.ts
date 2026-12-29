import {
  type BugCard,
  CRITICALITY_LABELS,
  type Event,
  isQueued,
  PENDENCY_KIND_LABELS,
  PENDENCY_STATUS_LABELS,
  type Pendency,
  REPRODUCED_LABELS,
  stateLabel,
  type Task,
  type TaskSummary,
  withAgent,
} from "@flux/core";
import { oneLine } from "./output.ts";

export const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const joined = (...parts: (string | null | undefined | false)[]): string =>
  parts.filter(Boolean).join(" · ");

export function criteriaCount({ criteria }: Pick<Task, "criteria">): string {
  const checked = criteria.filter((criterion) => criterion.checked).length;
  return `${checked} de ${plural(criteria.length, "critério", "critérios")}`;
}

const targetsOf = ({ targets }: Task): string =>
  targets.map(({ repo, branch }) => `${repo}, ${branch}`).join("; ");

export function taskState(task: Task): string {
  const targets = targetsOf(task);
  const agent = task.status === "doing" ? withAgent(task) : "";
  return `${stateLabel(task).toLowerCase()}${agent}${targets ? ` (${targets})` : ""}`;
}

export function holderOf({
  agent,
  ownerSessionId,
}: Pick<Task, "agent" | "ownerSessionId">): string | null {
  if (ownerSessionId === null) return null;
  const session = `sessão ${ownerSessionId.slice(0, 8)}`;
  return agent === null ? session : `agente ${agent}, lançado pela ${session}`;
}

const bugMarks = (bug: Extract<TaskSummary, { type: "bug" }>): string =>
  joined(
    CRITICALITY_LABELS[bug.criticality].toLowerCase(),
    bug.category === "seguranca" && "segurança",
    bug.reproduced !== "sim" && REPRODUCED_LABELS[bug.reproduced].toLowerCase(),
    isQueued(bug) && "corrigir agora",
    bug.waitingOn && `esperando ${oneLine(bug.waitingOn, 60)}`,
  );

export function taskLine(task: TaskSummary): string {
  return joined(
    task.key,
    stateLabel(task),
    oneLine(task.title, 100),
    task.type === "bug" ? bugMarks(task) : criteriaCount(task),
    [...new Set(task.targets.map(({ repo }) => repo))].join(", "),
    task.status === "doing" && holderOf(task),
  );
}

export const bugLine = (bug: BugCard): string =>
  joined(
    taskLine(bug),
    bug.pullRequests
      .map(({ repo, number }) => (number === null ? `PR em ${repo}` : `${repo} #${number}`))
      .join(", "),
  );

export function eventLine({ at, actor, summary }: Event): string {
  const when = new Date(at).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const who =
    actor.kind === "voce"
      ? "você"
      : actor.kind === "sessao"
        ? `sessão ${actor.sessionId.slice(0, 8)}`
        : actor.name;
  return joined(when.replace(",", ""), who, oneLine(summary, 160));
}

export function taskPage(task: Task, events: readonly Event[]): string[] {
  const holder = holderOf(task);
  const { criteria, commits, dependsOn, description, blockedReason, deliveryNote } = task;
  return [
    joined(task.key, oneLine(task.title), task.epicKey, task.code),
    joined(
      `Situação: ${stateLabel(task)}`,
      task.type === "bug"
        ? bugMarks(task)
        : `criticidade ${CRITICALITY_LABELS[task.criticality].toLowerCase()}`,
    ),
    ...(holder ? [`Com quem: ${holder}`] : []),
    `Repositório e branch: ${targetsOf(task) || "nenhum"}`,
    ...(commits.length > 0
      ? [`Commits: ${commits.map(({ repo, hash }) => `${hash.slice(0, 7)} (${repo})`).join(", ")}`]
      : []),
    `Depende de: ${dependsOn.join(", ") || "nada"}`,
    ...(blockedReason ? [`Bloqueio: ${oneLine(blockedReason)}`] : []),
    ...(deliveryNote ? [`Nota de entrega: ${oneLine(deliveryNote, 400)}`] : []),
    ...(description.trim() ? ["", description.trim()] : []),
    "",
    "Critérios:",
    ...criteria.flatMap(({ n, text, howToVerify, checked, evidence }) => [
      `[${checked ? "x" : " "}] #${n} ${oneLine(text, 400)} (como verificar: ${oneLine(howToVerify, 400)})`,
      ...(evidence ? [`    evidência: ${oneLine(evidence, 1000)}`] : []),
    ]),
    "",
    "Últimos eventos:",
    ...events.map(eventLine),
  ];
}

export function pendencyLine(pendency: Pendency): string {
  const { key, kind, status, title, blocks, options, recommendation, answer } = pendency;
  return joined(
    key,
    PENDENCY_STATUS_LABELS[status],
    PENDENCY_KIND_LABELS[kind],
    oneLine(title, 120),
    status === "aberta" && `segura: ${blocks.ref ?? blocks.scope}`,
    status === "aberta" && options.length > 0 && `opções: ${oneLine(options.join(" | "), 120)}`,
    status === "aberta" && recommendation && `recomendação: ${oneLine(recommendation, 80)}`,
    answer && `resposta: ${oneLine(answer, 160)}`,
  );
}
