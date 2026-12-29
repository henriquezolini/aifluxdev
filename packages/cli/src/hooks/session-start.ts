import { appendFileSync } from "node:fs";
import { SESSION_RULES, type Task } from "@flux/core";
import { epicLine, openEpics } from "../render/epics.ts";
import { oneLine } from "../render/output.ts";
import { criteriaCount, joined } from "../render/tasks.ts";
import type { EpicWithActions } from "../replies.ts";
import type { SessionContext } from "./api.ts";
import type { Hook } from "./index.ts";

const MAX_EPICS = 9;
const MAX_CRITERIA = 4;
const MAX_TASKS = 5;

function limited(lines: string[], max: number, more: (rest: number) => string): string[] {
  return lines.length <= max ? lines : [...lines.slice(0, max), more(lines.length - max)];
}

function epicLines(epics: EpicWithActions[]): string[] {
  if (epics.length === 0) return ["Nenhum épico aberto."];
  return limited(epics.map(epicLine), MAX_EPICS, (rest) => `… e mais ${rest}: flux situacao`);
}

function taskLines({ key, title, criteria }: Task): string[] {
  const open = criteria.filter(({ checked }) => !checked);
  const lines = open.map(({ n, text }) => `- falta o critério #${n}: ${oneLine(text)}`);
  return [
    `Tarefa desta conversa, em andamento: ${joined(key, oneLine(title))}`,
    ...limited(lines, MAX_CRITERIA, (rest) => `- e mais ${rest}: flux tarefa ver ${key}`),
    "Rode flux proximo antes de continuar.",
  ];
}

function manyTaskLines(tasks: Task[]): string[] {
  const lines = tasks.map((task) =>
    joined(
      `- ${task.key}`,
      oneLine(task.title, 80),
      task.agent !== null && `agente ${task.agent}`,
      criteriaCount(task),
    ),
  );
  return [
    "Em andamento, desta conversa e dos agentes que ela lançou:",
    ...limited(lines, MAX_TASKS, (rest) => `- e mais ${rest}: flux situacao EP-n`),
    "Rode flux proximo antes de continuar.",
  ];
}

function workLines({ epic, tasks }: SessionContext): string[] {
  const [first, ...others] = tasks;
  if (first && others.length === 0 && first.agent === null) return taskLines(first);
  if (first) return manyTaskLines(tasks);
  if (!epic || epic.closedAt !== null) return [];
  return [`Esta conversa está em ${epic.key}. Rode flux proximo antes de continuar.`];
}

export function briefing(context: SessionContext, epics: readonly EpicWithActions[]): string {
  const { id, name } = context.company;
  return [
    `Empresa ${oneLine(name, 80)} (${id}). O trabalho daqui é controlado pelo comando flux. Épicos abertos:`,
    ...epicLines(openEpics(epics)),
    ...workLines(context),
    "Regras:",
    ...SESSION_RULES.map((rule) => `- ${rule}`),
  ].join("\n");
}

export const sessionStart: Hook = async ({ api, input, env }) => {
  const known = await api.context();
  const company = known?.company ?? (await api.companyOf(input.cwd));
  if (!company) return "";
  const { sessionId: id, cwd } = input;
  if (!(await api.post("/sessoes", { id, cwd, companyId: company.id }))) return "";
  if (env.CLAUDE_ENV_FILE) {
    const lines = `export FLUX_SESSION=${id}\nexport FLUX_EMPRESA=${company.id}\n`;
    appendFileSync(env.CLAUDE_ENV_FILE, lines);
  }
  const [context, epics] = await Promise.all([
    api.context(),
    api.get<EpicWithActions[]>(`/empresas/${company.id}/epicos`),
  ]);
  return context && epics ? briefing(context, epics) : "";
};
