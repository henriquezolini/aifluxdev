import {
  nextStep,
  nextTaskStep,
  noteInputSchema,
  resumeStep,
  taskEditSchema,
  versionedSchema,
} from "@flux/core";
import { sessionOf } from "../http/next-step.ts";
import { type ApiRequest, type Route, route } from "../http/route.ts";
import { addTaskNote, taskHistory } from "../services/history.ts";
import {
  changeTaskFields,
  moveToGlobal,
  runTaskCommand,
  TASK_COMMANDS,
  type TaskCommandName,
  type TaskReply,
  viewTask,
} from "../services/tasks.ts";

const SUMMARIES: Record<TaskCommandName, string> = {
  assumir:
    "Assume a tarefa; `agent` assume em nome de um agente; `forceReason` toma de outra sessão. Sessão",
  criterio: "Marca o critério `n` com evidência, ou desmarca com `uncheck`. Sessão dona",
  commit: "Registra `repo` e `branch`, um commit em `hash`, ou os dois. Sessão dona",
  entregar: "Entrega para conferência. Sessão dona",
  bloquear: "Bloqueia, com motivo. Sessão dona",
  retomar: "Retoma a tarefa bloqueada. Sessão",
  soltar: "Devolve para a fazer, com motivo. Sessão dona",
  conferir: "Aprova com evidência ou reprova com motivo. Sessão que não trabalhou nela",
  aprovar: "Conclui a tarefa. Só você",
  devolver: "Devolve para a fazer, com motivo. Só você",
  descartar: "Descarta, com motivo. Só você",
  restaurar: "Restaura a tarefa descartada. Só você",
  fila: 'Marca ou desmarca "corrigir agora" em `queued`. Só você',
};

const STARTS = new Set<TaskCommandName>(["assumir", "retomar"]);
const KEEPS_WORKING = new Set<TaskCommandName>(["criterio", "commit"]);

function nextOfCommand(name: TaskCommandName, { task, nextActions }: TaskReply, api: ApiRequest) {
  if (STARTS.has(name)) return `flux tarefa ver ${task.key}`;
  if (KEEPS_WORKING.has(name)) return nextTaskStep(task, sessionOf(api));
  return nextStep(nextActions, task.epicKey, { justDelivered: name === "entregar" });
}

const commandRoutes: Route[] = (Object.keys(TASK_COMMANDS) as TaskCommandName[]).map((name) =>
  route.post(
    `/tarefas/:t/${name}`,
    SUMMARIES[name],
    async ({ ctx, scope, param, json }) => {
      const body = await json();
      return body.ok ? runTaskCommand(ctx, scope, param("t"), name, body.value) : body;
    },
    (reply, request) => nextOfCommand(name, reply, request),
  ),
);

export const taskRoutes: Route[] = [
  route.get(
    "/tarefas/:t",
    "Uma tarefa ou bug inteiro, com as decisões possíveis em `choices`, a entrega e a conferência",
    ({ ctx, scope, param }) => viewTask(ctx, scope, param("t")),
    (task, request) => nextTaskStep(task, sessionOf(request)),
  ),
  route.patch(
    "/tarefas/:t",
    "Edita campos livres; critérios e branches só em `todo`",
    async ({ ctx, scope, param, body }) => {
      const edit = await body(taskEditSchema);
      return edit.ok ? changeTaskFields(ctx, scope, param("t"), edit.value) : edit;
    },
    ({ task }) => `flux tarefa ver ${task.key}`,
  ),
  ...commandRoutes,
  route.post(
    "/tarefas/:t/transferir-para-global",
    "Leva o bug aberto do épico para o EP-0. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(versionedSchema);
      return input.ok ? moveToGlobal(ctx, scope, param("t"), input.value.version) : input;
    },
  ),
  route.create(
    "/tarefas/:t/notas",
    "Acrescenta uma nota ao histórico da tarefa, sem mudar a tarefa",
    async ({ ctx, scope, param, body }) => {
      const input = await body(noteInputSchema);
      return input.ok ? addTaskNote(ctx, scope, param("t"), input.value.text) : input;
    },
    ({ epicKey }) => resumeStep(epicKey),
  ),
  route.get(
    "/tarefas/:t/eventos",
    "Histórico da tarefa, com `antes` e `limite`",
    ({ ctx, scope, param, query }) =>
      taskHistory(ctx, scope, param("t"), { before: query("antes"), limit: query("limite") }),
    (_history, { param }) => `flux tarefa ver ${param("t")}`,
  ),
];
