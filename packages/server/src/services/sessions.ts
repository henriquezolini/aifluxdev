import {
  type Company,
  type Epic,
  endSession,
  type InputOf,
  linkSession,
  type Missing,
  missingToDeliver,
  ok,
  type Pendency,
  type Result,
  refuse,
  registerSession,
  runningTasks,
  type Session,
  type sessionInputSchema,
  type Task,
} from "@flux/core";
import { resolveCompany } from "./companies.ts";
import {
  type Context,
  findCompany,
  notFound,
  type Recorder,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { loadSnapshot } from "./snapshots.ts";

export type SessionReply = { changed: boolean; session: Session };
export type SessionContext = {
  session: Session;
  company: Company;
  epic: Epic | null;
  tasks: Task[];
  pendencies: Pendency[];
  missing: Missing[] | null;
};

function requireSelf({ actor }: WriteScope, id: string): Result<true> {
  if (actor.kind !== "sessao" || actor.sessionId === id) return ok(true);
  return refuse(
    "sessao_de_outro",
    `A sessão ${actor.sessionId} não responde pela sessão ${id}.`,
    "use a própria sessão. Ela é registrada sozinha ao abrir o Claude Code na pasta da empresa. Confira: flux situacao",
  );
}

export function openSession(
  ctx: Context,
  scope: WriteScope,
  input: InputOf<typeof sessionInputSchema>,
): Result<SessionReply> {
  const self = requireSelf(scope, input.id);
  if (!self.ok) return self;
  return write(ctx, (record) => {
    const { store } = ctx;
    const company =
      input.companyId === undefined
        ? resolveCompany(ctx, input.cwd)
        : findCompany(ctx, input.companyId);
    if (!company.ok) return company;
    const { id: companyId } = company.value;
    if (input.epicKey && !store.epics.find(companyId, input.epicKey)) {
      return notFound(input.epicKey, "confira a chave: flux situacao");
    }
    const { id, cwd, epicKey, role } = input;
    const change = registerSession(
      store.sessions.find(id),
      {
        id,
        cwd,
        companyId,
        ...(epicKey === undefined ? {} : { epicKey }),
        ...(role === undefined ? {} : { role }),
      },
      scope.actor,
      ctx.now(),
    );
    if (!change.ok) return change;
    const { session, events } = change.value;
    store.sessions.save(session);
    record(companyId, events);
    return ok({ changed: events.length > 0, session });
  });
}

export function viewSession(ctx: Context, id: string): Result<Session> {
  const session = ctx.store.sessions.find(id);
  return session
    ? ok(session)
    : notFound(`Sessão ${id}`, "abra o Claude Code na pasta da empresa e confira: flux situacao");
}

export function signalSession(ctx: Context, scope: WriteScope, id: string): Result<SessionReply> {
  const self = requireSelf(scope, id);
  if (!self.ok) return self;
  const session = viewSession(ctx, id);
  return session.ok ? ok({ changed: false, session: session.value }) : session;
}

export function closeSession(ctx: Context, scope: WriteScope, id: string): Result<SessionReply> {
  const self = requireSelf(scope, id);
  if (!self.ok) return self;
  return write(ctx, (record) => {
    const { store } = ctx;
    const found = viewSession(ctx, id);
    if (!found.ok) return found;
    const { companyId } = found.value;
    const change = endSession(
      found.value,
      store.tasks.ownedBy(companyId, id),
      scope.actor,
      ctx.now(),
    );
    if (!change.ok) return change;
    const { session, events } = change.value;
    if (events.length > 0) store.sessions.save(session);
    record(companyId, events);
    return ok({ changed: events.length > 0, session });
  });
}

export function linkActor(
  ctx: Context,
  record: Recorder,
  { actor }: Scope,
  epic: Epic,
  role?: Session["role"],
): Result<true> {
  const { store } = ctx;
  const session = actor?.kind === "sessao" ? store.sessions.find(actor.sessionId) : null;
  if (!actor || session?.companyId !== epic.companyId) return ok(true);
  const tasks = store.tasks.ownedBy(epic.companyId, session.id);
  const change = linkSession(session, tasks, { epic, role }, actor, ctx.now());
  if (!change.ok) return change;
  if (change.value.events.length > 0) store.sessions.save(change.value.session);
  record(epic.companyId, change.value.events);
  return ok(true);
}

export function contextOfSession(ctx: Context, id: string): Result<SessionContext> {
  const found = viewSession(ctx, id);
  if (!found.ok) return found;
  const session = found.value;
  const company = findCompany(ctx, session.companyId);
  if (!company.ok) return company;
  const { store } = ctx;
  const tasks = runningTasks(id, store.tasks.ownedBy(session.companyId, id));
  const epicKey = tasks[0]?.epicKey ?? session.epicKey;
  const epic = epicKey === null ? null : store.epics.find(session.companyId, epicKey);
  const snapshot = epic && loadSnapshot(ctx, epic);
  const others = new Set(tasks.map((task) => task.epicKey).filter((key) => key !== epicKey));
  return ok({
    session,
    company: company.value,
    epic,
    tasks,
    pendencies: [
      ...(snapshot?.pendencies ?? []),
      ...[...others].flatMap((key) => store.pendencies.ofEpic(session.companyId, key)),
    ],
    missing: snapshot && missingToDeliver(snapshot),
  });
}
