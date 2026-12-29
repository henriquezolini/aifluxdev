import type { Event } from "./model/event.ts";
import type { Session } from "./model/session.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import {
  type Action,
  isSessionActive,
  isWaitingForClaude,
  type NextActionSnapshot,
  nextAction,
} from "./next-action.ts";
import type { ActiveSession, HomeReport, IdleEpic, WaitingEpic } from "./replies.ts";
import { runningTasks } from "./task-machine.ts";
import { waitingSince } from "./waiting.ts";

export type EpicScene = { snapshot: NextActionSnapshot; newestFirst: readonly Event[] };

function stoppedTasks(
  { tasks }: NextActionSnapshot,
  sessions: readonly Session[],
  now: Timestamp,
): IdleEpic["stopped"] {
  const ownerOf = ({ ownerSessionId }: Task) => sessions.find(({ id }) => id === ownerSessionId);
  const stopped = tasks.filter((task) => {
    if (task.status !== "doing" || task.ownerSessionId === null) return false;
    const owner = ownerOf(task);
    return !owner || !isSessionActive(owner, now);
  });
  if (stopped.length === 0) return null;
  return {
    taskKeys: stopped.map(({ key }) => key),
    ended: stopped.every((task) => !ownerOf(task)),
  };
}

export function buildHome(
  scenes: readonly EpicScene[],
  openSessions: readonly Session[],
  now: Timestamp,
): HomeReport {
  const ordered = [...scenes].sort(
    (a, b) => Number(a.snapshot.epic.kind === "global") - Number(b.snapshot.epic.kind === "global"),
  );
  const views = ordered
    .filter(({ snapshot }) => snapshot.epic.closedAt === null)
    .map((scene) => ({ ...scene, actions: nextAction(scene.snapshot, now) }));
  const by = (actor: Action["actor"]): WaitingEpic[] =>
    views
      .map(({ snapshot, newestFirst, actions }) => ({
        epic: snapshot.epic,
        actions: actions
          .filter((action) => action.actor === actor)
          .map((action) => ({
            ...action,
            since: waitingSince(action, snapshot, newestFirst),
            pendency:
              snapshot.pendencies.find(
                ({ key }) => action.target?.kind === "pendencia" && action.target.ref === key,
              ) ?? null,
          })),
      }))
      .filter(({ actions }) => actions.length > 0);

  const allTasks: Task[] = scenes.flatMap(({ snapshot }) => snapshot.tasks);
  const working = new Set(
    views.flatMap(({ actions }) => actions.flatMap((action) => action.working?.sessionId ?? [])),
  );
  const describe = (session: Session): ActiveSession => {
    const tasks = runningTasks(session.id, allTasks);
    const epicKey = tasks[0]?.epicKey ?? session.epicKey;
    const epic = scenes.find(({ snapshot }) => snapshot.epic.key === epicKey)?.snapshot.epic;
    return {
      ...session,
      epicKey,
      epicTitle: epic?.title ?? null,
      tasks: tasks.map(({ key, title, epicKey: taskEpicKey, agent, criteria }) => ({
        key,
        title,
        epicKey: taskEpicKey,
        agent,
        checked: criteria.filter(({ checked }) => checked).length,
        criteria: criteria.length,
      })),
      isWorking: tasks.length > 0 || epicKey === null || working.has(session.id),
    };
  };

  return {
    yours: by("voce"),
    waitingOthers: by("terceiros"),
    idleEpics: views
      .filter(({ actions }) => isWaitingForClaude(actions))
      .map(({ snapshot, actions }) => ({
        epic: snapshot.epic,
        actions: actions.filter(({ actor }) => actor === "claude"),
        stopped: stoppedTasks(snapshot, openSessions, now),
      })),
    activeSessions: openSessions.filter((session) => isSessionActive(session, now)).map(describe),
  };
}
