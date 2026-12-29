import type { Actor } from "./model/actor.ts";
import { ok, type Result, refuse } from "./result.ts";

export function requireYou(actor: Actor, action: string, ref: string): Result<true> {
  if (actor.kind === "voce") return ok(true);
  return refuse(
    "so_voce",
    `${action} é decisão de quem usa o painel, não de uma sessão.`,
    `peça para fazer isso na tela, em ${ref}.`,
  );
}

export function requireSession(actor: Actor, action: string, epicKey: string): Result<string> {
  if (actor.kind === "sessao") return ok(actor.sessionId);
  return refuse(
    "so_sessao",
    `${action} é feito por uma sessão do Claude Code.`,
    `abra o Claude Code na pasta da empresa e digite /flux:seguir ${epicKey}`,
  );
}
