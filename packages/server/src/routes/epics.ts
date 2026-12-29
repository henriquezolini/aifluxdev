import {
  answerSchema,
  bugInputSchema,
  decisionInputSchema,
  documentInputSchema,
  draftInputSchema,
  epicEditSchema,
  epicStepsSchema,
  followOrder,
  nextStep,
  noteInputSchema,
  parseInput,
  pendencyInputSchema,
  positiveIntSchema,
  resumeStep,
  stepCheckSchema,
  stepDoneSchema,
  taskBatchSchema,
} from "@flux/core";
import { decodeHeader } from "../http/headers.ts";
import { nextOfDraft, readStep } from "../http/next-step.ts";
import { type Route, route } from "../http/route.ts";
import { registerBug } from "../services/bugs.ts";
import {
  addDocument,
  listDocuments,
  startEpicDraft,
  uploadReference,
} from "../services/documents.ts";
import {
  changeEpicFields,
  finishStep,
  PHASE_COMMANDS,
  type PhaseCommandName,
  runPhaseCommand,
  setSteps,
  verifyStep,
  viewEpic,
} from "../services/epics.ts";
import { addEpicNote, epicHistory } from "../services/history.ts";
import {
  addDecision,
  addPendency,
  answerPendency,
  listDecisions,
  listPendencies,
} from "../services/pendencies.ts";
import { addTasks, listTasks } from "../services/tasks.ts";
import { epicOrder } from "../services/work-order.ts";

const PHASE_SUMMARIES: Record<PhaseCommandName, string> = {
  entregar: "Entrega a fase atual. Sessão",
  "pedir-revisao": "Pede a revisão do plano. Só você",
  "aprovar-plano": "Aprova o plano revisado. Só você",
  "aprovar-sem-revisao": "Aprova o plano sem revisão, com motivo. Só você",
  "pedir-ajustes": "Devolve o plano para ajustes, com o texto. Só você",
  veredito: "Dá o veredito da conferência. Sessão que não executou a rodada",
  "aprovar-conferencia": "Aprova a conferência. Só você",
  "devolver-conferencia": "Devolve a conferência, com motivo. Só você",
  "voltar-para-execucao":
    "Volta de `publicar` ou `subir` para `executar`, com motivo. Você, ou uma sessão antes do primeiro passo da subida",
  "iniciar-subida": "Inicia a subida. Só você",
  encerrar: "Encerra o épico. Só você",
  reabrir: "Reabre o épico na fase dita, com motivo. Só você",
};

const phaseRoutes: Route[] = (Object.keys(PHASE_COMMANDS) as PhaseCommandName[]).map((name) =>
  route.post(
    `/epicos/:e/fase/${name}`,
    PHASE_SUMMARIES[name],
    async ({ ctx, scope, param, json }) => {
      const body = await json();
      return body.ok ? runPhaseCommand(ctx, scope, param("e"), name, body.value) : body;
    },
    ({ epic, nextActions }) =>
      nextStep(nextActions, epic.key, { justDelivered: name === "entregar" }),
  ),
);

const FLAGS: Record<string, boolean> = { "1": true, true: true, "0": false, false: false };

export const epicRoutes: Route[] = [
  route.get(
    "/epicos/:e",
    "O épico inteiro, com `nextActions`, as decisões possíveis em `choices` e o motivo das impedidas em `blockedActions`",
    ({ ctx, scope, param }) => viewEpic(ctx, scope, param("e")),
  ),
  route.patch(
    "/epicos/:e",
    "Edita título, código, objetivo e janela; trilha e foco da conferência, só você",
    async ({ ctx, scope, param, body }) => {
      const edit = await body(epicEditSchema);
      return edit.ok ? changeEpicFields(ctx, scope, param("e"), edit.value) : edit;
    },
  ),
  ...phaseRoutes,
  route.get(
    "/epicos/:e/tarefas",
    "Tarefas sem a descrição, com as decisões possíveis em `choices`; filtros `chave`, `status`, `tipo`, `repo` e `fila`",
    ({ ctx, scope, param, query }) =>
      listTasks(ctx, scope, param("e"), {
        key: query("chave"),
        status: query("status"),
        type: query("tipo"),
        repo: query("repo"),
        queued: FLAGS[query("fila") ?? ""],
      }),
    ([first], { param }) => (first ? `flux tarefa ver ${first.key}` : followOrder(param("e"))),
  ),
  route.create(
    "/epicos/:e/tarefas",
    "Cria uma ou mais etapas em `tasks`. Em `dependsOn`, `#n` é a n-ésima do mesmo pedido",
    async ({ ctx, scope, param, body }) => {
      const input = await body(taskBatchSchema);
      return input.ok ? addTasks(ctx, scope, param("e"), input.value.tasks) : input;
    },
  ),
  route.create(
    "/epicos/:e/bugs",
    "Registra um bug. O que acontece na principal vai para o EP-0",
    async ({ ctx, scope, param, body }) => {
      const input = await body(bugInputSchema);
      return input.ok ? registerBug(ctx, scope, param("e"), input.value) : input;
    },
    (_reply, { param }) => resumeStep(param("e")),
  ),
  route.get("/epicos/:e/pendencias", "Pendências do épico", ({ ctx, scope, param }) =>
    listPendencies(ctx, scope, param("e")),
  ),
  route.create(
    "/epicos/:e/pendencias",
    "Cria uma pendência",
    async ({ ctx, scope, param, body }) => {
      const input = await body(pendencyInputSchema);
      return input.ok ? addPendency(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.post(
    "/pendencias/:p/resolver",
    "Responde a pendência e registra a decisão. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(answerSchema);
      return input.ok ? answerPendency(ctx, scope, param("p"), input.value) : input;
    },
  ),
  route.get("/epicos/:e/decisoes", "Decisões do épico", ({ ctx, scope, param }) =>
    listDecisions(ctx, scope, param("e")),
  ),
  route.create(
    "/epicos/:e/decisoes",
    "Registra uma decisão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(decisionInputSchema);
      return input.ok ? addDecision(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.get(
    "/epicos/:e/documentos",
    "Documentos do épico",
    ({ ctx, scope, param }) => listDocuments(ctx, scope, param("e")),
    ([first], { param }) => (first ? readStep(param("e"), first) : followOrder(param("e"))),
  ),
  route.create(
    "/epicos/:e/documentos",
    "Grava documento de `content`, de `draft` ou, em anexo e referência, de `contentBase64` com `fileName`; repetir cria versão nova",
    async ({ ctx, scope, param, body }) => {
      const input = await body(documentInputSchema);
      return input.ok ? addDocument(ctx, scope, param("e"), input.value) : input;
    },
    ({ document, nextActions }, { param }) =>
      document.type === "conferencia"
        ? `flux veredito ${param("e")} pode-subir|ressalvas|nao-pode "motivo em uma frase"`
        : nextStep(nextActions, param("e")),
  ),
  route.post(
    "/epicos/:e/documentos/rascunho",
    "Abre o rascunho, da última versão ou do modelo, e devolve o caminho. Rascunho não gravado é mantido. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(draftInputSchema);
      return input.ok ? startEpicDraft(ctx, scope, param("e"), input.value) : input;
    },
    nextOfDraft,
  ),
  route.upload(
    "/epicos/:e/referencias",
    "Envia um arquivo como referência: corpo binário, `X-Flux-Filename` e `X-Flux-Descricao`",
    async ({ ctx, scope, param, header, file }) => {
      const name = decodeHeader("X-Flux-Filename", header("x-flux-filename"));
      if (!name.ok) return name;
      const description = decodeHeader("X-Flux-Descricao", header("x-flux-descricao"));
      if (!description.ok) return description;
      const data = await file();
      if (!data.ok) return data;
      const reference = { name: name.value, description: description.value, data: data.value };
      return uploadReference(ctx, scope, param("e"), reference);
    },
  ),
  route.put(
    "/epicos/:e/passos",
    "Define os itens de preparo e os passos da subida. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(epicStepsSchema);
      return input.ok ? setSteps(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.post(
    "/epicos/:e/passos/:n/feito",
    "Marca o passo, ou o item de preparo com `kind`, como feito. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(stepDoneSchema);
      if (!input.ok) return input;
      const n = parseInput(positiveIntSchema, Number(param("n")));
      return n.ok ? finishStep(ctx, scope, param("e"), { ...input.value, n: n.value }) : n;
    },
  ),
  route.post(
    "/epicos/:e/passos/:n/conferir",
    "Confere um passo feito, com evidência. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(stepCheckSchema);
      if (!input.ok) return input;
      const n = parseInput(positiveIntSchema, Number(param("n")));
      return n.ok ? verifyStep(ctx, scope, param("e"), { ...input.value, n: n.value }) : n;
    },
  ),
  route.create(
    "/epicos/:e/notas",
    "Acrescenta uma nota ao histórico do épico",
    async ({ ctx, scope, param, body }) => {
      const input = await body(noteInputSchema);
      return input.ok ? addEpicNote(ctx, scope, param("e"), input.value.text) : input;
    },
    ({ epicKey }) => resumeStep(epicKey),
  ),
  route.get(
    "/epicos/:e/eventos",
    "Histórico, do mais novo ao mais antigo, com `antes`, `limite`, `autor` (`voce` ou `claude`) e `tipo`",
    ({ ctx, scope, param, query }) =>
      epicHistory(ctx, scope, param("e"), {
        before: query("antes"),
        limit: query("limite"),
        author: query("autor"),
        group: query("tipo"),
      }),
  ),
  route.get(
    "/epicos/:e/ordem",
    "Ordem de trabalho do épico; recusa se `fase` não é a atual. Liga a sessão ao épico e registra o papel dela",
    ({ ctx, scope, param, query }) => epicOrder(ctx, scope, param("e"), query("fase")),
    ({ next }) => next,
  ),
];
