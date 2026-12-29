import {
  type Actor,
  type Company,
  type Epic,
  type Event,
  type NewEvent,
  ok,
  type Refusal,
  type Release,
  type Result,
  refuse,
  requireOwnCompany,
  type Timestamp,
} from "@flux/core";
import type { Bus } from "../bus.ts";
import type { Database } from "../db/database.ts";
import type { KeyedTable, Store } from "../db/store.ts";
import type { GitReader } from "../git/git.ts";
import type { OracleRunner } from "../oracle/runner.ts";

export interface Context {
  home: string;
  db: Database;
  store: Store;
  bus: Bus;
  git: GitReader;
  oracle: OracleRunner;
  syncTries: Map<string, Timestamp>;
  now: () => Timestamp;
}

export type Scope = { actor: Actor | null; companyId: string | undefined };
export type WriteScope = Scope & { actor: Actor };

export type Recorder = (companyId: string, events: NewEvent[]) => void;

export function write<T>(ctx: Context, work: (record: Recorder) => Result<T>): Result<T> {
  const recorded: Event[] = [];
  const result = ctx.db.transaction(() =>
    work((companyId, events) => {
      for (const event of events) recorded.push(ctx.store.events.insert(companyId, event));
    }),
  );
  if (result.ok) for (const event of recorded) ctx.bus.publish(event);
  return result;
}

export function notFound(what: string, next: string): Refusal {
  return refuse("nao_encontrado", `${what} não foi encontrado.`, next);
}

export function findCompany(ctx: Context, id: string): Result<Company> {
  const company = ctx.store.companies.find(id);
  return company
    ? ok(company)
    : notFound(`Empresa ${id}`, "veja as existentes: flux empresa listar");
}

export function requireOwnSession(ctx: Context, actor: Actor, companyId: string): Result<true> {
  if (actor.kind !== "sessao") return ok(true);
  const session = ctx.store.sessions.find(actor.sessionId);
  return session
    ? requireOwnCompany(session, companyId)
    : notFound(
        `Sessão ${actor.sessionId}`,
        "abra o Claude Code na pasta da empresa e confira: flux situacao",
      );
}

function companyIdOf(
  ctx: Context,
  scope: Scope,
  table: KeyedTable,
  key: string,
): Result<string | null> {
  if (scope.companyId !== undefined) return ok(scope.companyId);
  if (scope.actor?.kind === "sessao") {
    return ok(ctx.store.sessions.find(scope.actor.sessionId)?.companyId ?? null);
  }
  const [first = null, ...others] = ctx.store.companiesWith(table, key);
  if (others.length === 0) return ok(first);
  return refuse(
    "empresa_ambigua",
    `${key} existe em mais de uma empresa: ${[first, ...others].join(", ")}.`,
    "diga a empresa em ?empresa=, ou no comando: flux situacao --empresa nome",
  );
}

export type Located<T> = { company: Company; item: T };

export function locate<T>(
  ctx: Context,
  scope: Scope,
  table: KeyedTable,
  key: string,
  find: (companyId: string) => T | null,
): Result<Located<T>> {
  const companyId = companyIdOf(ctx, scope, table, key);
  if (!companyId.ok) return companyId;
  const company = companyId.value === null ? null : ctx.store.companies.find(companyId.value);
  const item = company && find(company.id);
  if (!company || !item) return notFound(key, "confira a chave: flux situacao");
  return ok({ company, item });
}

export function locateForWrite<T>(
  ctx: Context,
  scope: WriteScope,
  table: KeyedTable,
  key: string,
  find: (companyId: string) => T | null,
): Result<Located<T>> {
  const located = locate(ctx, scope, table, key, find);
  if (!located.ok) return located;
  const own = requireOwnSession(ctx, scope.actor, located.value.company.id);
  return own.ok ? located : own;
}

export const locateEpic = (ctx: Context, scope: Scope, key: string): Result<Located<Epic>> =>
  locate(ctx, scope, "epics", key, (id) => ctx.store.epics.find(id, key));

export const locateEpicForWrite = (
  ctx: Context,
  scope: WriteScope,
  key: string,
): Result<Located<Epic>> =>
  locateForWrite(ctx, scope, "epics", key, (id) => ctx.store.epics.find(id, key));

export const locateRelease = (ctx: Context, scope: Scope, key: string): Result<Located<Release>> =>
  locate(ctx, scope, "releases", key, (id) => ctx.store.releases.find(id, key));

export const locateReleaseForWrite = (
  ctx: Context,
  scope: WriteScope,
  key: string,
): Result<Located<Release>> =>
  locateForWrite(ctx, scope, "releases", key, (id) => ctx.store.releases.find(id, key));
