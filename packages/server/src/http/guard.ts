import { timingSafeEqual } from "node:crypto";
import { type Actor, type Refusal, START_SESSION_STEP } from "@flux/core";
import type { MiddlewareHandler } from "hono";
import type { Context } from "../services/context.ts";
import type { Env } from "./env.ts";

export type Access = { token: string };
export type AcceptsBinary = (method: string, path: string) => boolean;

type Denial = Omit<Refusal, "ok"> & { status: 400 | 403 | 415 };

const deny = (status: Denial["status"], code: string, message: string, next: string): Response =>
  Response.json({ code, message, next }, { status });

export const localOnly: MiddlewareHandler<Env> = async (c, next) => {
  const port = c.env.incoming.socket.localPort;
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const origin = c.req.header("origin");
  const allowed =
    hosts.includes(c.req.header("host") ?? "") &&
    (origin === undefined || hosts.some((host) => origin === `http://${host}`));
  if (allowed) return next();
  return deny(
    403,
    "origem_recusada",
    "O painel só responde a esta máquina, no próprio endereço.",
    `abra http://127.0.0.1:${port} na tela.`,
  );
};

function sameToken(sent: string | undefined, token: string): boolean {
  const [a, b] = [Buffer.from(sent ?? ""), Buffer.from(token)];
  return a.length === b.length && timingSafeEqual(a, b);
}

const WITHOUT_SESSION = new Set(["/api/sessoes", "/api/empresas"]);

const isRead = (method: string) => method === "GET" || method === "HEAD";

export function identify(
  { store, now }: Context,
  { token }: Access,
  acceptsBinary: AcceptsBinary,
): MiddlewareHandler<Env> {
  const parse = (header: string, sent: string | undefined, registering: boolean) => {
    const [, kind, value = ""] = /^(voce|sessao)(?::(.+))?$/.exec(header) ?? [];
    if (kind === undefined || (kind === "voce") !== (value === "")) {
      return deny(
        400,
        "autor_invalido",
        `O autor "${header}" não é reconhecido.`,
        "use o comando flux dentro do Claude Code, ou a tela.",
      );
    }
    if (kind !== "sessao" && !sameToken(sent, token)) {
      return deny(
        403,
        "token_invalido",
        "A requisição não veio da tela aberta agora.",
        "recarregue a página e repita na tela.",
      );
    }
    if (kind === "voce") return { kind } satisfies Actor;
    if (registering || store.sessions.find(value)) {
      return { kind: "sessao", sessionId: value } satisfies Actor;
    }
    return deny(
      403,
      "sessao_nao_registrada",
      `A sessão ${value} não está registrada.`,
      `${START_SESSION_STEP} Confira: flux situacao`,
    );
  };

  return async (c, next) => {
    const { method, path } = c.req;
    c.set("actor", null);
    if (!isRead(method) && !acceptsBinary(method, path)) {
      const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
      if (type !== "application/json") {
        return deny(
          415,
          "tipo_de_conteudo",
          "Escrita exige Content-Type: application/json.",
          "use o comando flux ou a tela.",
        );
      }
    }
    const header = c.req.header("x-flux-actor");
    if (header === undefined) {
      if (isRead(method)) return next();
      return deny(
        400,
        "autor_ausente",
        "Falta dizer quem está fazendo a mudança.",
        "use o comando flux dentro do Claude Code, ou a tela.",
      );
    }
    const actor = parse(
      header,
      c.req.header("x-flux-token"),
      method === "POST" && WITHOUT_SESSION.has(path),
    );
    if (actor instanceof Response) return actor;
    c.set("actor", actor);
    if (actor.kind === "sessao") store.sessions.touch(actor.sessionId, now());
    return next();
  };
}
