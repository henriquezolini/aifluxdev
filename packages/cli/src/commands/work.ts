import {
  requireNewBug,
  type SimilarBug,
  type Task,
  TRACKS,
  VERDICT_LABELS,
  VERDICTS,
  type Verdict,
} from "@flux/core";
import {
  AGENT,
  type Command,
  EPIC,
  flag,
  type Input,
  keyOption,
  matching,
  NUMBER,
  oneOf,
  PENDENCY,
  REQUEST,
  required,
  TASK,
  TEXT,
  text,
} from "../args.ts";
import type { Flux } from "../flux.ts";
import { fileHelp } from "../render/help.ts";
import { type Answer, oneLine } from "../render/output.ts";
import {
  criteriaCount,
  pendencyLine,
  plural,
  requestLine,
  taskLine,
  taskState,
} from "../render/tasks.ts";
import type {
  BugReply,
  DecisionReply,
  EpicReply,
  PendencyReply,
  RequestReply,
  TaskReply,
  TasksReply,
} from "../replies.ts";
import { accept, misuse } from "../stop.ts";
import { phaseReply } from "./phase.ts";
import { placePath } from "./places.ts";

async function moveTask(
  flux: Flux,
  input: Input,
  action: string,
  body: Record<string, unknown>,
  describe: (task: Task) => string = (task) => `${task.key} ${taskState(task)}.`,
): Promise<Answer> {
  const path = `/tarefas/${input.get("tarefa")}`;
  flux.api.requireSession();
  const { version } = (await flux.api.read<Task>(path)).data;
  const { data, next } = await flux.api.write<TaskReply>(`${path}/${action}`, { ...body, version });
  const { changed, task, summaries } = data;
  const lines = changed
    ? [describe(task), ...(action === "commit" ? summaries.map((line) => oneLine(line)) : [])]
    : [`${task.key} já estava assim: ${taskState(task)}. ${criteriaCount(task)}.`];
  return { data, next, lines };
}

function agentOf(input: Input): { agent?: string } {
  const agent = input.find("agente");
  return agent === undefined ? {} : { agent };
}

const withCriteria = (task: Task): string =>
  `${task.key} ${taskState(task)}. ${criteriaCount(task)}.`;

function verification(flux: Flux, input: Input): Record<string, unknown> {
  const said = flux.text(input);
  const bugKey = input.find("bug");
  const criteria = input.find("criterio");
  const isHarmless = input.has("sem-defeito");
  if (input.get("resultado") === "aprovar") {
    if (bugKey || criteria || isHarmless) {
      throw misuse("--bug, --criterio e --sem-defeito só valem ao reprovar.", "conferir");
    }
    return { result: "aprovar", evidence: said };
  }
  if (bugKey && isHarmless) throw misuse("--bug e --sem-defeito não andam juntos.", "conferir");
  return {
    result: "reprovar",
    reason: said,
    ...(bugKey ? { hasDefect: true, bugKey } : {}),
    ...(isHarmless ? { hasDefect: false } : {}),
    ...(criteria ? { criteria: criteria.split(",").map(Number) } : {}),
  };
}

async function createBug(flux: Flux, input: Input): Promise<Answer> {
  const bug = flux.inputFile("bug", input);
  flux.api.requireSession();
  if (!input.has("novo")) {
    const path = `/empresas/${await flux.api.companyId()}/bugs/buscar`;
    const { data } = await flux.api.get<SimilarBug[]>(path, { q: bug.title });
    accept(requireNewBug(bug.title, data));
  }
  const epic = input.find("epico") ?? (await flux.api.session())?.epicKey ?? "EP-0";
  const { data, next } = await flux.api.write<BugReply>(`/epicos/${epic}/bugs`, bug);
  return { data, next, lines: [`Bug registrado em ${data.bug.epicKey}:`, taskLine(data.bug)] };
}

export const workCommands: readonly Command[] = [
  {
    name: "epico criar",
    options: { titulo: required, codigo: text, trilha: oneOf(TRACKS), arquivo: required },
    run: async (flux, input) => {
      const path = `/empresas/${await flux.api.companyId()}/epicos`;
      const { data, next } = await flux.api.write<EpicReply>(path, {
        title: input.get("titulo"),
        objective: flux.readText(input.get("arquivo")),
        ...(input.find("codigo") ? { code: input.get("codigo") } : {}),
        ...(input.find("trilha") ? { track: input.get("trilha") } : {}),
      });
      const { key, title, track } = data.epic;
      return {
        data,
        next,
        lines: [`${key} criado em Planejar, trilha ${track}: ${oneLine(title)}`],
      };
    },
  },
  {
    name: "tarefa criar",
    args: [EPIC],
    options: { arquivo: required },
    run: async (flux, input) => {
      const epic = input.get("epico");
      const { data, next } = await flux.api.write<TasksReply>(
        `/epicos/${epic}/tarefas`,
        flux.inputFile("tarefas", input),
      );
      const { tasks } = data;
      const count = plural(tasks.length, "tarefa criada", "tarefas criadas");
      return { data, next, lines: [`${count} em ${epic}:`, ...tasks.map(taskLine)] };
    },
  },
  {
    name: "tarefa esquema",
    run: () => ({
      data: fileHelp("tarefas"),
      lines: fileHelp("tarefas"),
      next: "flux tarefa criar EP-n --arquivo tarefas.json",
    }),
  },
  {
    name: "tarefa editar",
    args: [TASK],
    options: { arquivo: required },
    run: async (flux, input) => {
      const path = `/tarefas/${input.get("tarefa")}`;
      const edit = flux.inputFile("tarefa", input);
      flux.api.requireSession();
      const { version } = (await flux.api.read<Task>(path)).data;
      const body = { ...edit, version };
      const { data, next } = await flux.api.write<TaskReply>(path, body, "PATCH");
      const { key } = data.task;
      const head = data.changed ? `${key} editada:` : `${key} já estava assim:`;
      return { data, next, lines: [head, taskLine(data.task)] };
    },
  },
  {
    name: "pendencia criar",
    args: [EPIC],
    options: { arquivo: required },
    run: async (flux, input) => {
      const { data, next } = await flux.api.write<PendencyReply>(
        `/epicos/${input.get("epico")}/pendencias`,
        flux.inputFile("pendencia", input),
      );
      return { data, next, lines: ["Pendência registrada:", pendencyLine(data.pendency)] };
    },
  },
  {
    name: "pedido criar",
    args: [EPIC, TEXT],
    run: async (flux, input) => {
      const { data, next } = await flux.api.write<RequestReply>(
        `/epicos/${input.get("epico")}/pedidos`,
        { text: flux.text(input) },
      );
      return { data, next, lines: ["Pedido registrado:", requestLine(data.request)] };
    },
  },
  {
    name: "pedido responder",
    args: [REQUEST, TEXT],
    options: { propostas: text, descartes: text },
    run: async (flux, input) => {
      const batch = input.find("propostas") && flux.inputFile("propostas", input, "propostas");
      const discards = input.find("descartes") && flux.inputFile("descartes", input, "descartes");
      const { data, next } = await flux.api.write<RequestReply>(
        `/pedidos/${input.get("pedido")}/responder`,
        { answer: flux.text(input), ...(batch || {}), ...(discards || {}) },
      );
      const { key, proposals, discards: proposed } = data.request;
      const count = plural(proposals.length, "proposta", "propostas");
      const bugs = plural(proposed.length, "descarte proposto", "descartes propostos");
      const extra = proposed.length > 0 ? ` e ${bugs}` : "";
      return { data, next, lines: [`${key} respondido, com ${count} para as pendências${extra}.`] };
    },
  },
  {
    name: "decisao registrar",
    args: [EPIC, TEXT],
    run: async (flux, input) => {
      const { data, next } = await flux.api.write<DecisionReply>(
        `/epicos/${input.get("epico")}/decisoes`,
        { text: flux.text(input) },
      );
      const { key, text: decided } = data.decision;
      return { data, next, lines: [`${key} registrada: ${oneLine(decided)}`] };
    },
  },
  {
    name: "fase entregar",
    args: [EPIC, TEXT],
    run: (flux, input) =>
      phaseReply(flux, input.get("epico"), "entregar", { note: flux.text(input) }),
  },
  {
    name: "fase voltar",
    args: [EPIC, TEXT],
    run: (flux, input) =>
      phaseReply(flux, input.get("epico"), "voltar-para-execucao", { reason: flux.text(input) }),
  },
  {
    name: "veredito",
    args: [
      EPIC,
      {
        name: "veredito",
        label: "o veredito (pode-subir, ressalvas ou nao-pode)",
        values: VERDICTS,
      },
      TEXT,
    ],
    run: (flux, input) => {
      const verdict = input.get("veredito") as Verdict;
      const body = { verdict, reason: flux.text(input) };
      const said = `Veredito: ${VERDICT_LABELS[verdict].toLowerCase()}. `;
      return phaseReply(flux, input.get("epico"), "veredito", body, said);
    },
  },
  {
    name: "assumir",
    args: [TASK],
    options: { agente: AGENT, forcar: text },
    run: (flux, input) => {
      const forceReason = input.find("forcar");
      const body = { ...agentOf(input), ...(forceReason === undefined ? {} : { forceReason }) };
      return moveTask(flux, input, "assumir", body, withCriteria);
    },
  },
  {
    name: "tarefa registrar",
    args: [TASK],
    options: { repo: text, branch: text, commit: text, mensagem: text },
    run: (flux, input) => {
      const [repo, branch, hash, message] = ["repo", "branch", "commit", "mensagem"].map((name) =>
        input.find(name),
      );
      if (!branch && !hash) throw misuse("Falta --branch ou --commit.", "tarefa registrar");
      return moveTask(flux, input, "commit", {
        ...(repo ? { repo } : {}),
        ...(branch ? { branch } : {}),
        ...(hash ? { hash } : {}),
        ...(message ? { message } : {}),
      });
    },
  },
  {
    name: "criterio",
    args: [TASK, NUMBER],
    options: { evidencia: text, arquivo: text, desmarcar: flag },
    run: (flux, input) => {
      const uncheck = input.has("desmarcar");
      const isSaid = input.find("evidencia") !== undefined || input.find("arquivo") !== undefined;
      if (uncheck === isSaid) {
        throw misuse(
          uncheck
            ? "--desmarcar não leva evidência."
            : 'Falta --evidencia "o que foi executado e o resultado".',
          "criterio",
        );
      }
      const n = Number(input.get("n"));
      const body = uncheck ? { n, uncheck } : { n, evidence: flux.text(input, "evidencia") };
      const done = uncheck ? "desmarcado" : "marcado";
      return moveTask(
        flux,
        input,
        "criterio",
        body,
        (task) => `${task.key}: critério #${n} ${done}. ${criteriaCount(task)}.`,
      );
    },
  },
  {
    name: "entregar",
    args: [TASK, TEXT],
    options: { "sem-commit": text },
    run: (flux, input) => {
      const noCommitReason = input.find("sem-commit");
      return moveTask(flux, input, "entregar", {
        note: flux.text(input),
        ...(noCommitReason === undefined ? {} : { noCommitReason }),
      });
    },
  },
  {
    name: "bloquear",
    args: [TASK, TEXT],
    options: { pendencia: keyOption(PENDENCY) },
    run: (flux, input) => {
      const pendencyKey = input.find("pendencia");
      return moveTask(flux, input, "bloquear", {
        reason: flux.text(input),
        ...(pendencyKey === undefined ? {} : { pendencyKey }),
      });
    },
  },
  {
    name: "retomar",
    args: [TASK],
    options: { agente: AGENT },
    run: (flux, input) => moveTask(flux, input, "retomar", agentOf(input), withCriteria),
  },
  {
    name: "soltar",
    args: [TASK, TEXT],
    run: (flux, input) => moveTask(flux, input, "soltar", { reason: flux.text(input) }),
  },
  {
    name: "conferir",
    args: [
      TASK,
      { name: "resultado", label: "aprovar ou reprovar", values: ["aprovar", "reprovar"] },
      TEXT,
    ],
    options: {
      bug: keyOption(TASK),
      criterio: matching(/^[1-9]\d*(,[1-9]\d*)*$/, "o número do critério"),
      "sem-defeito": flag,
    },
    run: (flux, input) => moveTask(flux, input, "conferir", verification(flux, input)),
  },
  {
    name: "bug criar",
    args: [{ ...EPIC, optional: true }],
    options: { arquivo: required, novo: flag },
    run: createBug,
  },
  {
    name: "nota",
    args: [{ name: "chave", label: "a chave (EP-n, T-n ou B-n)", pattern: /^(EP|T|B)-\d+$/ }, TEXT],
    run: async (flux, input) => {
      const key = input.get("chave");
      const body = { text: flux.text(input) };
      const { data, next } = await flux.api.write(`${placePath(key)}/notas`, body);
      return { data, next, lines: [`Nota guardada no histórico de ${key}.`] };
    },
  },
];
