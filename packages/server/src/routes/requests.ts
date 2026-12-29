import {
  concludeRequestSchema,
  followOrder,
  requestAnswerSchema,
  requestInputSchema,
  requestPlace,
} from "@flux/core";
import { type Route, route } from "../http/route.ts";
import {
  addRequest,
  dropRequest,
  finishRequest,
  giveAnswer,
  listRequests,
  viewRequest,
} from "../services/requests.ts";

export const requestRoutes: readonly Route[] = [
  route.get(
    "/epicos/:e/pedidos",
    "Pedidos feitos sobre o épico",
    ({ ctx, scope, param }) => listRequests(ctx, scope, param("e")),
    (requests, { param }) => {
      const open = requests.find(({ status }) => status === "aberto");
      return open ? `flux proximo --ordem pedir ${open.key}` : followOrder(param("e"));
    },
  ),
  route.create(
    "/epicos/:e/pedidos",
    "Registra um pedido livre sobre o épico",
    async ({ ctx, scope, param, body }) => {
      const input = await body(requestInputSchema);
      return input.ok ? addRequest(ctx, scope, param("e"), input.value) : input;
    },
    ({ request }) => `flux proximo --ordem pedir ${request.key}`,
  ),
  route.get(
    "/pedidos/:s",
    "Um pedido, com a resposta e as propostas",
    ({ ctx, scope, param }) => viewRequest(ctx, scope, param("s")),
    ({ key, epicKey, status }) =>
      status === "aberto" ? `flux proximo --ordem pedir ${key}` : `flux situacao ${epicKey}`,
  ),
  route.post(
    "/pedidos/:s/responder",
    "Grava a resposta, com `proposals` para as pendências e `discards` para os bugs globais; nenhuma é aplicada. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(requestAnswerSchema);
      return input.ok ? giveAnswer(ctx, scope, param("s"), input.value) : input;
    },
    ({ request }) =>
      `resuma a resposta nesta conversa e diga que ela está na tela, em ${requestPlace(request.epicKey)}. O pedido termina aqui.`,
  ),
  route.post(
    "/pedidos/:s/concluir",
    "Aplica as propostas em `accepted`, recusa as outras e conclui o pedido. `answeredAt` é o da resposta lida. Só você",
    async ({ ctx, scope, param, body }) => {
      const input = await body(concludeRequestSchema);
      return input.ok ? finishRequest(ctx, scope, param("s"), input.value) : input;
    },
  ),
  route.post(
    "/pedidos/:s/retirar",
    "Retira um pedido sem resposta. Só você",
    ({ ctx, scope, param }) => dropRequest(ctx, scope, param("s")),
  ),
];
