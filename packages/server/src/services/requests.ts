import {
  type Action,
  answerRequest,
  concludeRequest,
  createRequest,
  decisionOf,
  type Epic,
  type EpicRequest,
  ok,
  type RequestAnswer,
  type RequestChange,
  type RequestConclusion,
  type Result,
  withdrawRequest,
} from "@flux/core";
import {
  type Context,
  type Located,
  locate,
  locateEpic,
  locateEpicForWrite,
  locateForWrite,
  notFound,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { nextActionsOf } from "./snapshots.ts";

export type RequestReply = { changed: boolean; request: EpicRequest; nextActions: Action[] };

export function listRequests(ctx: Context, scope: Scope, epicKey: string): Result<EpicRequest[]> {
  const located = locateEpic(ctx, scope, epicKey);
  if (!located.ok) return located;
  return ok(ctx.store.requests.ofEpic(located.value.company.id, epicKey));
}

export function viewRequest(ctx: Context, scope: Scope, key: string): Result<EpicRequest> {
  const located = locate(ctx, scope, "requests", key, (id) => ctx.store.requests.find(id, key));
  return located.ok ? ok(located.value.item) : located;
}

export function addRequest(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  command: { text: string },
): Result<RequestReply> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    const key = ctx.store.nextKey(company.id, "S");
    const created = createRequest({ epic, key }, command, scope.actor, ctx.now());
    if (!created.ok) return created;
    const { request, events } = created.value;
    ctx.store.requests.insert(company.id, request);
    record(company.id, events);
    return ok({ changed: true, request, nextActions: nextActionsOf(ctx, epic) });
  });
}

function changeRequest(
  ctx: Context,
  scope: WriteScope,
  key: string,
  change: (located: Located<EpicRequest>) => Result<RequestChange>,
): Result<RequestReply> {
  return write(ctx, (record) => {
    const { store } = ctx;
    const located = locateForWrite(ctx, scope, "requests", key, (id) =>
      store.requests.find(id, key),
    );
    if (!located.ok) return located;
    const { company, item } = located.value;
    const epic: Epic | null = store.epics.find(company.id, item.epicKey);
    if (!epic) return notFound(item.epicKey, "confira a empresa: flux situacao");
    const changed = change(located.value);
    if (!changed.ok) return changed;
    const { request, events } = changed.value;
    if (events.length > 0) {
      store.requests.update(company.id, request);
      record(company.id, events);
    }
    return ok({ changed: events.length > 0, request, nextActions: nextActionsOf(ctx, epic) });
  });
}

export function giveAnswer(
  ctx: Context,
  scope: WriteScope,
  key: string,
  command: RequestAnswer,
): Result<RequestReply> {
  return changeRequest(ctx, scope, key, ({ company, item: request }) => {
    const pendencies = ctx.store.pendencies.ofEpic(company.id, request.epicKey);
    const tasks = ctx.store.tasks.ofEpic(company.id, request.epicKey);
    return answerRequest({ request, pendencies, tasks }, command, scope.actor, ctx.now());
  });
}

export function finishRequest(
  ctx: Context,
  scope: WriteScope,
  key: string,
  command: RequestConclusion,
): Result<RequestReply> {
  return changeRequest(ctx, scope, key, ({ company, item: request }) => {
    const { store } = ctx;
    const now = ctx.now();
    const pendencies = store.pendencies.ofEpic(company.id, request.epicKey);
    const tasks = store.tasks.ofEpic(company.id, request.epicKey);
    const concluded = concludeRequest({ request, pendencies, tasks }, command, scope.actor, now);
    if (!concluded.ok) return concluded;
    const { value } = concluded;
    for (const pendency of value.pendencies) store.pendencies.update(company.id, pendency);
    for (const task of value.tasks) store.tasks.update(company.id, task);
    const decided = value.answered.flatMap((pendency) => {
      const change = decisionOf(pendency, store.nextKey(company.id, "D"), scope.actor, now);
      store.decisions.insert(company.id, change.decision);
      return change.events;
    });
    return ok({ request: value.request, events: [...value.events, ...decided] });
  });
}

export const dropRequest = (ctx: Context, scope: WriteScope, key: string): Result<RequestReply> =>
  changeRequest(ctx, scope, key, ({ item }) => withdrawRequest(item, scope.actor, ctx.now()));
