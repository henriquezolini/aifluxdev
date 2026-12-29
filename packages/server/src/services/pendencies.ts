import {
  type Action,
  createPendency,
  type Decision,
  decisionOf,
  ok,
  type Pendency,
  type PendencyInput,
  type Result,
  recordDecision,
  resolvePendency,
} from "@flux/core";
import {
  type Context,
  locateEpic,
  locateEpicForWrite,
  locateForWrite,
  notFound,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { nextActionsOf } from "./snapshots.ts";

export type PendencyReply = {
  changed: boolean;
  pendency: Pendency;
  decision: Decision | null;
  nextActions: Action[];
};

export function listPendencies(ctx: Context, scope: Scope, epicKey: string): Result<Pendency[]> {
  const located = locateEpic(ctx, scope, epicKey);
  if (!located.ok) return located;
  return ok(ctx.store.pendencies.ofEpic(located.value.company.id, epicKey));
}

export function addPendency(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  input: PendencyInput,
): Result<PendencyReply> {
  return write(ctx, (record) => {
    const { store } = ctx;
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    const tasks = store.tasks.ofEpic(company.id, epicKey);
    const key = store.nextKey(company.id, "P");
    const created = createPendency({ epic, tasks, key }, input, scope.actor, ctx.now());
    if (!created.ok) return created;
    const { pendency, events } = created.value;
    store.pendencies.insert(company.id, pendency);
    record(company.id, events);
    return ok({ changed: true, pendency, decision: null, nextActions: nextActionsOf(ctx, epic) });
  });
}

export function answerPendency(
  ctx: Context,
  scope: WriteScope,
  key: string,
  command: { answer: string },
): Result<PendencyReply> {
  return write(ctx, (record) => {
    const { store } = ctx;
    const located = locateForWrite(ctx, scope, "pendencies", key, (id) =>
      store.pendencies.find(id, key),
    );
    if (!located.ok) return located;
    const { company, item } = located.value;
    const now = ctx.now();
    const resolved = resolvePendency(item, command, scope.actor, now);
    if (!resolved.ok) return resolved;
    const { pendency, events } = resolved.value;
    const epic = store.epics.find(company.id, pendency.epicKey);
    if (!epic) return notFound(pendency.epicKey, "confira a empresa: flux situacao");
    let decision: Decision | null = null;
    if (events.length > 0) {
      store.pendencies.update(company.id, pendency);
      const change = decisionOf(pendency, store.nextKey(company.id, "D"), scope.actor, now);
      decision = change.decision;
      store.decisions.insert(company.id, decision);
      record(company.id, [...events, ...change.events]);
    }
    return ok({
      changed: events.length > 0,
      pendency,
      decision,
      nextActions: nextActionsOf(ctx, epic),
    });
  });
}

export function listDecisions(ctx: Context, scope: Scope, epicKey: string): Result<Decision[]> {
  const located = locateEpic(ctx, scope, epicKey);
  if (!located.ok) return located;
  return ok(ctx.store.decisions.ofEpic(located.value.company.id, epicKey));
}

export function addDecision(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  command: { text: string },
): Result<{ decision: Decision; nextActions: Action[] }> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    const key = ctx.store.nextKey(company.id, "D");
    const change = recordDecision({ epicKey, key }, command, scope.actor, ctx.now());
    if (!change.ok) return change;
    ctx.store.decisions.insert(company.id, change.value.decision);
    record(company.id, change.value.events);
    return ok({ decision: change.value.decision, nextActions: nextActionsOf(ctx, epic) });
  });
}
