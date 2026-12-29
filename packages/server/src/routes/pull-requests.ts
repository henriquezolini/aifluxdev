import {
  commentAnalysisBatchSchema,
  concludeCommentsSchema,
  nextStep,
  pullRequestEditSchema,
  pullRequestInputSchema,
  pullRequestSyncSchema,
} from "@flux/core";
import { type Route, route } from "../http/route.ts";
import { concludeEpicComments, saveCommentAnalysis } from "../services/pr-comments.ts";
import {
  addEpicPullRequest,
  changePullRequest,
  listEpicPullRequests,
  syncPullRequest,
} from "../services/pull-requests.ts";
import { epicRepositories, listRepositories } from "../services/repositories.ts";

export const pullRequestRoutes: Route[] = [
  route.get(
    "/empresas/:c/repositorios",
    "Pastas com `.git` até 2 níveis abaixo da pasta da empresa, com a branch atual",
    ({ ctx, param }) => listRepositories(ctx, param("c")),
  ),
  route.get(
    "/epicos/:e/repositorios",
    "Repositórios mexidos: branches, commits, distância da principal, último `fetch`, tarefas e PR",
    ({ ctx, scope, param }) => epicRepositories(ctx, scope, param("e")),
  ),
  route.get("/epicos/:e/prs", "PRs do épico, na ordem", ({ ctx, scope, param }) =>
    listEpicPullRequests(ctx, scope, param("e")),
  ),
  route.create(
    "/epicos/:e/prs",
    "Registra um PR com a descrição; repetir o link atualiza. No EP-0, só com `existing`",
    async ({ ctx, scope, param, body }) => {
      const input = await body(pullRequestInputSchema);
      return input.ok ? addEpicPullRequest(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.post(
    "/epicos/:e/comentarios/analise",
    "Grava a análise dos comentários de PR e a resposta proposta. Só uma sessão; nada é publicado",
    async ({ ctx, scope, param, body }) => {
      const input = await body(commentAnalysisBatchSchema);
      return input.ok ? saveCommentAnalysis(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.post(
    "/epicos/:e/comentarios/concluir",
    "Aplica as suas decisões sobre os comentários, publica no GitHub as respostas aprovadas e, com bug para agora, volta o épico para Executar. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(concludeCommentsSchema);
      return input.ok ? concludeEpicComments(ctx, scope, param("e"), input.value) : input;
    },
  ),
  route.patch(
    "/prs/:id",
    "Edita à mão estado, verificações, revisão, conflito, título, descrição, ordem e exigência",
    async ({ ctx, scope, param, body }) => {
      const edit = await body(pullRequestEditSchema);
      return edit.ok ? changePullRequest(ctx, scope, param("id"), edit.value) : edit;
    },
  ),
  route.post(
    "/prs/:id/sincronizar",
    "Lê o PR pelo `gh`; `read` diz se leu e `onGitHub` traz a descrição de lá quando é diferente. Com `onlyIfStale`, no máximo uma vez a cada 2 minutos",
    async ({ ctx, scope, param, body }) => {
      const input = await body(pullRequestSyncSchema);
      return input.ok ? syncPullRequest(ctx, scope, param("id"), input.value) : input;
    },
    ({ read, pullRequest, nextActions }) =>
      read
        ? nextStep(nextActions, pullRequest.releaseKey ?? pullRequest.epicKey ?? "EP-0")
        : `se você sabe o estado, informe: flux pr atualizar ${pullRequest.id} --estado aberto|mergeado|fechado`,
  ),
];
