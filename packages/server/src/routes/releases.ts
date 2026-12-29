import {
  documentInputSchema,
  draftInputSchema,
  followOrder,
  nextReleaseStep,
  parseInput,
  positiveIntSchema,
  pullRequestInputSchema,
  releaseInputSchema,
  releaseStepsSchema,
  stepCheckSchema,
  stepDoneSchema,
} from "@flux/core";
import { nextOfDraft, readStep } from "../http/next-step.ts";
import { type Route, route } from "../http/route.ts";
import {
  addReleaseDocument,
  listReleaseDocuments,
  startReleaseDraft,
} from "../services/documents.ts";
import { addReleasePullRequest, listReleasePullRequests } from "../services/pull-requests.ts";
import {
  addRelease,
  finishReleaseStep,
  listReleases,
  RELEASE_COMMANDS,
  type ReleaseCommandName,
  runReleaseCommand,
  setReleaseSteps,
  undoRelease,
  verifyReleaseStep,
  viewRelease,
} from "../services/releases.ts";
import { releaseRepositories } from "../services/repositories.ts";

const SUMMARIES: Record<ReleaseCommandName, string> = {
  incluir: "Inclui bugs, em `taskKeys`. Só você",
  retirar: "Retira bugs sem PR, em `taskKeys`. Só você",
  entregar: "Entrega o lote com PRs, passos e pedido de aprovação. Sessão",
  "iniciar-subida": "Inicia a subida do lote. Só você",
  encerrar: "Encerra o lote com todos os passos conferidos. Só você",
};

const commandRoutes: Route[] = (Object.keys(RELEASE_COMMANDS) as ReleaseCommandName[]).map((name) =>
  route.post(`/lotes/:l/${name}`, SUMMARIES[name], async ({ ctx, scope, param, json }) => {
    const body = await json();
    return body.ok ? runReleaseCommand(ctx, scope, param("l"), name, body.value) : body;
  }),
);

export const releaseRoutes: Route[] = [
  route.get(
    "/empresas/:c/lotes",
    "Lotes de publicação, com `nextActions`",
    ({ ctx, param }) => listReleases(ctx, param("c")),
    (releases) => {
      const current = releases.findLast(({ closedAt }) => closedAt === null) ?? releases.at(-1);
      return current ? `flux lote ver ${current.key}` : "o lote é montado na tela, em Bugs globais";
    },
  ),
  route.create(
    "/empresas/:c/lotes",
    "Monta um lote com os bugs globais de `taskKeys`. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(releaseInputSchema);
      return input.ok ? addRelease(ctx, scope, param("c"), input.value) : input;
    },
  ),
  route.get(
    "/lotes/:l",
    "O lote com os bugs, os PRs, os documentos, os passos, o que falta para entregar em `missing` e `nextActions`",
    ({ ctx, scope, param }) => viewRelease(ctx, scope, param("l")),
    ({ release, missing, nextActions }) => nextReleaseStep(release, missing, nextActions),
  ),
  ...commandRoutes,
  route.post(
    "/lotes/:l/cancelar",
    "Desfaz o lote sem PR e libera os bugs. Só você",
    ({ ctx, scope, param }) => undoRelease(ctx, scope, param("l")),
  ),
  route.get(
    "/lotes/:l/documentos",
    "Documentos do lote",
    ({ ctx, scope, param }) => listReleaseDocuments(ctx, scope, param("l")),
    ([first], { param }) => (first ? readStep(param("l"), first) : followOrder(param("l"))),
  ),
  route.create(
    "/lotes/:l/documentos",
    "Grava o `pedido-aprovacao` do lote, de `content` ou de `draft`; repetir cria versão nova",
    async ({ ctx, scope, param, body }) => {
      const input = await body(documentInputSchema);
      return input.ok ? addReleaseDocument(ctx, scope, param("l"), input.value) : input;
    },
  ),
  route.post(
    "/lotes/:l/documentos/rascunho",
    "Abre o rascunho do `pedido-aprovacao` e devolve o caminho. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(draftInputSchema);
      return input.ok ? startReleaseDraft(ctx, scope, param("l"), input.value) : input;
    },
    nextOfDraft,
  ),
  route.get("/lotes/:l/prs", "PRs do lote e os que já existiam para os bugs dele", (request) =>
    listReleasePullRequests(request.ctx, request.scope, request.param("l")),
  ),
  route.create(
    "/lotes/:l/prs",
    "Registra um PR do lote, com o bug dono em `taskKeys`; sem ele, valem os bugs da branch",
    async ({ ctx, scope, param, body }) => {
      const input = await body(pullRequestInputSchema);
      return input.ok ? addReleasePullRequest(ctx, scope, param("l"), input.value) : input;
    },
  ),
  route.get(
    "/lotes/:l/repositorios",
    "Repositórios mexidos pelos bugs do lote, com os fatos do git",
    ({ ctx, scope, param }) => releaseRepositories(ctx, scope, param("l")),
  ),
  route.put(
    "/lotes/:l/passos",
    "Define preparo e passos, cada um com o bug dono em `taskKey`. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(releaseStepsSchema);
      return input.ok ? setReleaseSteps(ctx, scope, param("l"), input.value) : input;
    },
  ),
  route.post(
    "/lotes/:l/passos/:n/feito",
    "Marca o passo, ou o item de preparo com `kind`, como feito. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(stepDoneSchema);
      if (!input.ok) return input;
      const n = parseInput(positiveIntSchema, Number(param("n")));
      return n.ok ? finishReleaseStep(ctx, scope, param("l"), { ...input.value, n: n.value }) : n;
    },
  ),
  route.post(
    "/lotes/:l/passos/:n/conferir",
    "Confere um passo; no último de um bug, os PRs dele ficam `em_producao`. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(stepCheckSchema);
      if (!input.ok) return input;
      const n = parseInput(positiveIntSchema, Number(param("n")));
      return n.ok ? verifyReleaseStep(ctx, scope, param("l"), { ...input.value, n: n.value }) : n;
    },
  ),
];
