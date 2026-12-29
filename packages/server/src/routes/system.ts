import { ok, refuse, sessionInputSchema, VERSION } from "@flux/core";
import { type Route, route } from "../http/route.ts";
import { findCompany } from "../services/context.ts";
import {
  closeSession,
  contextOfSession,
  openSession,
  signalSession,
  viewSession,
} from "../services/sessions.ts";
import { eventStream } from "../sse.ts";

export const PANEL_ID = "aifluxdev-v2";

export const systemRoutes: Route[] = [
  route.get("/saude", "Versão e caminho dos dados", ({ ctx }) =>
    ok({ ok: true, painel: PANEL_ID, versao: VERSION, dados: ctx.home }),
  ),
  route.post(
    "/sessoes",
    "Registra a conversa, ou atualiza pasta, épico e papel. A própria sessão",
    async ({ ctx, scope, body }) => {
      const input = await body(sessionInputSchema);
      return input.ok ? openSession(ctx, scope, input.value) : input;
    },
  ),
  route.get("/sessoes/:s", "Uma sessão", ({ ctx, param }) => viewSession(ctx, param("s"))),
  route.get(
    "/sessoes/:s/contexto",
    "O que os hooks consultam: empresa, épico, tarefa em andamento, pendências e o que falta para entregar a fase",
    ({ ctx, param }) => contextOfSession(ctx, param("s")),
  ),
  route.post("/sessoes/:s/sinal", "Batimento. A própria sessão", ({ ctx, scope, param }) =>
    signalSession(ctx, scope, param("s")),
  ),
  route.post("/sessoes/:s/fim", "Encerra a conversa. A própria sessão", ({ ctx, scope, param }) =>
    closeSession(ctx, scope, param("s")),
  ),
  route.get(
    "/eventos/stream",
    "SSE com `{ id, type, epicKey, taskKey }` de cada evento da `empresa`",
    ({ ctx, query, signal }) => {
      const id = query("empresa");
      if (!id) {
        return refuse(
          "dados_invalidos",
          "Falta a empresa em ?empresa=.",
          "abra a empresa na tela. A lista está em: flux empresa listar",
        );
      }
      const company = findCompany(ctx, id);
      return company.ok ? eventStream(ctx.bus, id, signal) : company;
    },
  ),
];
