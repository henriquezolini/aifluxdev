import {
  type Action,
  type Company,
  type DocType,
  type Epic,
  GLOBAL_EPIC_KEY,
  ok,
  parseInput,
  phaseSchema,
  type RepoUsage,
  type Result,
  requirePhase,
  takeRequest,
  type WorkOrderQuery,
} from "@flux/core";
import { epicExample, prStandardText } from "../orders/blocks.ts";
import { type BuiltOrder, buildOrder } from "../orders/build.ts";
import { lastDocument, type OrderRequest, type OrderScene } from "../orders/scene.ts";
import { documentPath, readDocument } from "../storage/document-files.ts";
import { type Context, findCompany, locateEpic, notFound, type Scope, write } from "./context.ts";
import { epicRepositories } from "./repositories.ts";
import { linkActor } from "./sessions.ts";
import { loadRelease, loadSnapshot } from "./snapshots.ts";

export type WorkOrder = { text: string; next: string; nextActions: Action[] };

const EVENTS_READ = 1000;

function loadScene(
  ctx: Context,
  scope: Scope,
  company: Company,
  epic: Epic,
  repositories: RepoUsage[],
): OrderScene {
  const { store, home } = ctx;
  const sessionId = scope.actor?.kind === "sessao" ? scope.actor.sessionId : null;
  const own = store.documents.ofCompany(company.id);
  const latest = (type: DocType) => {
    const document = lastDocument(own, type);
    return document && { document, version: document.versions.at(-1)?.n ?? 1 };
  };
  const textOf = (type: DocType) => {
    const found = latest(type);
    return found ? readDocument(home, found.document, found.version).toString("utf8") : "";
  };
  const guide = latest("guia-testes");
  return {
    company,
    overview: textOf("visao-geral"),
    rules: textOf("regras"),
    testGuidePath: guide ? documentPath(home, guide.document, guide.version) : null,
    snapshot: loadSnapshot(ctx, epic),
    decisions: store.decisions.ofEpic(company.id, epic.key),
    events: store.events.ofEpic(company.id, epic.key, { before: null, limit: EVENTS_READ }),
    repositories,
    openEpics: store.epics
      .list(company.id)
      .filter(({ kind, closedAt }) => kind === "normal" && closedAt === null),
    sessionId,
    sessionEpicKey: sessionId === null ? null : (store.sessions.find(sessionId)?.epicKey ?? null),
    now: ctx.now(),
    pathOf: (document) => documentPath(home, document, document.versions.at(-1)?.n ?? 1),
  };
}

function deliver(
  ctx: Context,
  scope: Scope,
  { company, epic }: { company: Company; epic: Epic },
  request: OrderRequest,
  repositories: RepoUsage[] = [],
): Result<WorkOrder> {
  return write(ctx, (record) => {
    if (request.request && scope.actor?.kind === "sessao") {
      ctx.store.requests.update(company.id, takeRequest(request.request, scope.actor.sessionId));
    }
    const order: BuiltOrder = buildOrder(
      loadScene(ctx, scope, company, epic, repositories),
      request,
    );
    if (order.links) {
      const linked = linkActor(ctx, record, scope, epic, order.role ?? undefined);
      if (!linked.ok) return linked;
    }
    if (scope.actor?.kind === "sessao") {
      for (const document of order.references) {
        if (document.deliveredToSessionAt !== null) continue;
        ctx.store.documents.save({ ...document, deliveredToSessionAt: ctx.now() });
      }
    }
    const { text, next, nextActions } = order;
    return ok({ text, next, nextActions });
  });
}

export async function epicOrder(
  ctx: Context,
  scope: Scope,
  key: string,
  wantedPhase: string | undefined,
): Promise<Result<WorkOrder>> {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const { company, item: epic } = located.value;
  if (wantedPhase !== undefined) {
    const phase = parseInput(phaseSchema, wantedPhase);
    if (!phase.ok) return phase;
    const placed = requirePhase(epic, phase.value);
    if (!placed.ok) return placed;
  }
  const repositories =
    epic.phase === "publicar"
      ? await epicRepositories(ctx, { ...scope, companyId: company.id }, key)
      : ok([]);
  if (!repositories.ok) return repositories;
  return deliver(ctx, scope, { company, epic }, {}, repositories.value);
}

export function namedOrder(
  ctx: Context,
  scope: Scope,
  companyId: string,
  { bugs, ...query }: WorkOrderQuery,
): Result<WorkOrder> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  const asked =
    query.pedido === undefined ? null : ctx.store.requests.find(companyId, query.pedido);
  if (query.pedido !== undefined && !asked) {
    return notFound(
      `Pedido ${query.pedido}`,
      "veja os pedidos: flux pedido listar EP-n (bugs globais: EP-0)",
    );
  }
  const epicKey = asked?.epicKey ?? query.epico ?? GLOBAL_EPIC_KEY;
  const epic = ctx.store.epics.find(companyId, epicKey);
  if (!epic) return notFound(epicKey, "confira a chave: flux situacao");
  const request: OrderRequest = {
    ...query,
    bugs: bugs?.split(",").filter(Boolean) ?? [],
    ...(asked ? { request: asked } : {}),
  };
  if (query.lote !== undefined) {
    const release = ctx.store.releases.find(companyId, query.lote);
    if (!release) return notFound(`Lote ${query.lote}`, "veja os lotes: flux lote listar");
    request.release = loadRelease(ctx, release);
  }
  return deliver(ctx, scope, { company: company.value, epic }, request);
}

export function prStandard(
  ctx: Context,
  companyId: string,
  epicKey: string | undefined,
): Result<{ text: string }> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  if (epicKey === undefined) return ok({ text: prStandardText(company.value) });
  const epic = ctx.store.epics.find(companyId, epicKey);
  if (!epic) return notFound(epicKey, "confira a chave: flux situacao");
  return ok({ text: prStandardText(company.value, epicExample(epic)) });
}
