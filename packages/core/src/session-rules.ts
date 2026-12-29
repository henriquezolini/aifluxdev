import { newEvent } from "./changes.ts";
import type { Actor } from "./model/actor.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Phase } from "./model/phase.ts";
import type { Session } from "./model/session.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";
import { keysWithAgents, runningTasks } from "./task-machine.ts";

export type SessionInput = Pick<Session, "id" | "companyId" | "cwd"> &
  Partial<Pick<Session, "epicKey" | "role">>;
export type SessionChange = { session: Session; events: NewEvent[] };

export function requireOwnCompany(session: Session, companyId: string): Result<true> {
  if (session.companyId === companyId) return ok(true);
  return refuse(
    "sessao_de_outra_empresa",
    `Esta sessão é da empresa ${session.companyId}, e o pedido é da empresa ${companyId}.`,
    "abra o Claude Code na pasta da outra empresa e digite /flux:situacao",
  );
}

export function registerSession(
  existing: Session | null,
  input: SessionInput,
  actor: Actor,
  now: Timestamp,
): Result<SessionChange> {
  const allowed = requireOperator("registerSession", actor, input.epicKey ?? "");
  if (!allowed.ok) return allowed;
  const link = { epicKey: input.epicKey ?? null, role: input.role ?? "livre" };
  const build = (type: string, summary: string, session: Session): Result<SessionChange> =>
    ok({
      session,
      events: [
        newEvent({ type, summary, epicKey: session.epicKey, after: { ...session } }, actor, now),
      ],
    });
  if (!existing) {
    return build("sessao_iniciada", "Conversa iniciada", {
      id: input.id,
      companyId: input.companyId,
      cwd: input.cwd,
      ...link,
      startedAt: now,
      lastSeenAt: now,
      endedAt: null,
    });
  }
  const own = requireOwnCompany(existing, input.companyId);
  if (!own.ok) return own;
  const session: Session = {
    ...existing,
    cwd: input.cwd,
    epicKey: input.epicKey === undefined ? existing.epicKey : input.epicKey,
    role: input.role ?? existing.role,
    lastSeenAt: now,
    endedAt: null,
  };
  if (existing.endedAt !== null) return build("sessao_retomada", "Conversa retomada", session);
  if (session.epicKey !== existing.epicKey || session.role !== existing.role) {
    return build("sessao_ligada", "Conversa mudou de épico ou de papel", session);
  }
  return ok({ session, events: [] });
}

const PHASE_ROLES: Record<Phase, Session["role"]> = {
  planejar: "planejar",
  revisar: "planejar",
  executar: "executar",
  conferir: "conferir",
  publicar: "publicar",
  subir: "subir",
  encerrado: "livre",
};

export function linkSession(
  session: Session,
  sessionTasks: readonly Task[],
  { epic, role }: { epic: Epic; role?: Session["role"] | undefined },
  actor: Actor,
  now: Timestamp,
): Result<SessionChange> {
  const running = runningTasks(session.id, sessionTasks);
  const isElsewhere = running.length > 0 && !running.some(({ epicKey }) => epicKey === epic.key);
  if (isElsewhere) return ok({ session, events: [] });
  const usual = epic.kind === "global" ? "executar" : PHASE_ROLES[epic.phase];
  const link = { ...session, epicKey: epic.key, role: role ?? usual };
  return registerSession(session, link, actor, now);
}

export function endSession(
  session: Session,
  sessionTasks: Task[],
  actor: Actor,
  now: Timestamp,
): Result<SessionChange> {
  const allowed = requireOperator("endSession", actor, session.epicKey ?? "");
  if (!allowed.ok) return allowed;
  if (session.endedAt !== null) return ok({ session, events: [] });
  const running = runningTasks(session.id, sessionTasks);
  const [first, ...others] = running;
  return ok({
    session: { ...session, lastSeenAt: now, endedAt: now },
    events: [
      newEvent(
        {
          type: "sessao_encerrada",
          summary: first
            ? `Sessão encerrada com ${keysWithAgents(running)} em andamento`
            : "Sessão encerrada",
          epicKey: first?.epicKey ?? session.epicKey,
          taskKey: first && others.length === 0 ? first.key : null,
          before: { endedAt: null },
          after: { endedAt: now },
        },
        actor,
        now,
      ),
    ],
  });
}
