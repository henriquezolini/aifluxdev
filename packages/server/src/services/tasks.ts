import {
  type Action,
  type Actor,
  approve,
  type BugCard,
  type BugScene,
  block,
  blockSchema,
  bugCard,
  type Company,
  checkCriterion,
  checkVersion,
  claim,
  claimSchema,
  createTasks,
  criterionCommandSchema,
  deliver,
  deliverSchema,
  discard,
  type Epic,
  editTask,
  GLOBAL_EPIC_KEY,
  type InputOf,
  type InputSchema,
  inPublicationOrder,
  isQueued,
  isWaiting,
  ok,
  parseInput,
  type queueBatchSchema,
  queueBug,
  queueSchema,
  type Result,
  recordCommit,
  recordSchema,
  recordTarget,
  release,
  requireOperator,
  restore,
  resume,
  resumeSchema,
  type Session,
  type SituationScene,
  sendBack,
  situationIn,
  type Task,
  type TaskBatchItem,
  type TaskCard,
  type TaskChange,
  type TaskDetail,
  type TaskEdit,
  type TaskInput,
  type TaskState,
  type Timestamp,
  taskCard,
  taskDetail,
  taskSituation,
  transferBug,
  uncheckCriterion,
  verify,
  verifySchema,
  versionedReasonSchema,
  versionedSchema,
} from "@flux/core";
import { type GitExtra, queriesOf } from "../git/git.ts";
import {
  type Context,
  findCompany,
  type Located,
  locate,
  locateEpic,
  locateEpicForWrite,
  locateForWrite,
  notFound,
  type Recorder,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { linkActor } from "./sessions.ts";
import { nextActionsOf, pullRequestsOfEpic } from "./snapshots.ts";

export type TaskReply = {
  changed: boolean;
  task: Task;
  summaries: string[];
  nextActions: Action[];
};
export type TasksReply = { tasks: Task[]; nextActions: Action[] };
export type TaskFilters = {
  key?: string | undefined;
  status?: string | undefined;
  type?: string | undefined;
  repo?: string | undefined;
  queued?: boolean | undefined;
};

const findTask = (ctx: Context, scope: Scope, key: string): Result<Located<Task>> =>
  locate(ctx, scope, "tasks", key, (id) => ctx.store.tasks.find(id, key));

const findTaskForWrite = (ctx: Context, scope: WriteScope, key: string): Result<Located<Task>> =>
  locateForWrite(ctx, scope, "tasks", key, (id) => ctx.store.tasks.find(id, key));

export function listTasks(
  ctx: Context,
  scope: Scope,
  epicKey: string,
  filters: TaskFilters,
): Result<TaskCard[]> {
  const located = locateEpic(ctx, scope, epicKey);
  if (!located.ok) return located;
  const { key, status, type, repo, queued } = filters;
  const { company, item: epic } = located.value;
  const { id } = company;
  const all = ctx.store.tasks.ofEpic(id, epicKey);
  const found = all.filter(
    (task) =>
      (key === undefined || task.key === key) &&
      (status === undefined || task.status === status) &&
      (type === undefined || task.type === type) &&
      (repo === undefined || task.targets.some((target) => target.repo === repo)) &&
      (queued === undefined || (isQueued(task) && !isWaiting(task)) === queued),
  );
  const listed = queued === true ? inPublicationOrder(found) : found;
  return ok(cardsOf(ctx, epic, all, listed));
}

function cardsOf(
  ctx: Context,
  epic: Epic,
  epicTasks: readonly Task[],
  listed: readonly Task[] = epicTasks,
): TaskCard[] {
  const changes = ctx.store.events.lastStatusChanges(
    epic.companyId,
    listed.map((task) => task.key),
  );
  const lastChange = new Map(changes.map((event) => [event.taskKey, event]));
  const now = ctx.now();
  const place = situationIn(sceneOf(ctx, epic, epicTasks));
  const cards = listed.map((task) =>
    taskCard(task, epic, epicTasks, lastChange.get(task.key), now, place(task)),
  );
  if (epic.kind !== "global") return cards;
  const scene = bugSceneOf(ctx, epic.companyId, epicTasks);
  return cards.map((card) => (card.type === "bug" ? bugCard(card, scene) : card));
}

const sceneOf = (ctx: Context, epic: Epic, tasks: readonly Task[]): SituationScene => ({
  epic,
  tasks,
  pullRequests: pullRequestsOfEpic(ctx, epic),
});

const bugSceneOf = ({ store }: Context, companyId: string, tasks: readonly Task[]): BugScene => ({
  tasks,
  pullRequests: store.pullRequests.ofGlobalBugs(companyId),
  documents: store.documents.ofEpic(companyId, GLOBAL_EPIC_KEY),
  releases: store.releases.list(companyId),
});

export function globalBugs(ctx: Context, companyId: string): Result<BugCard[]> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  const epic = ctx.store.epics.find(companyId, GLOBAL_EPIC_KEY);
  if (!epic) return notFound(GLOBAL_EPIC_KEY, "confira a empresa: flux situacao");
  const cards = cardsOf(ctx, epic, ctx.store.tasks.ofEpic(companyId, GLOBAL_EPIC_KEY));
  return ok(cards.filter((card): card is BugCard => card.type === "bug"));
}

export function viewTask(ctx: Context, scope: Scope, key: string): Result<TaskDetail> {
  const located = findTask(ctx, scope, key);
  if (!located.ok) return located;
  const { item: task, company } = located.value;
  const { epics, tasks, events } = ctx.store;
  const epic = epics.find(company.id, task.epicKey);
  if (!epic) return notFound(task.epicKey, "confira a empresa: flux situacao");
  const all = tasks.ofEpic(company.id, task.epicKey);
  return ok(
    taskDetail(
      task,
      epic,
      all,
      events.ofTask(company.id, key),
      events.phaseChanges(company.id, task.epicKey),
      ctx.now(),
      taskSituation(task, sceneOf(ctx, epic, all)),
    ),
  );
}

function insertTasks(
  ctx: Context,
  record: Recorder,
  epic: Epic,
  inputs: (TaskInput | TaskBatchItem)[],
  actor: Actor,
): Result<TasksReply> {
  const { store } = ctx;
  const { companyId } = epic;
  const created = createTasks(
    {
      epic,
      tasks: store.tasks.ofEpic(companyId, epic.key),
      keys: inputs.map(({ type }) => store.nextKey(companyId, type === "bug" ? "B" : "T")),
      firstOrder: store.tasks.lastOrder(companyId, epic.key) + 1,
    },
    inputs,
    actor,
    ctx.now(),
  );
  if (!created.ok) return created;
  const { tasks, events } = created.value;
  for (const task of tasks) store.tasks.insert(companyId, task);
  record(companyId, events);
  return ok({ tasks, nextActions: nextActionsOf(ctx, epic) });
}

export function addTasks(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  inputs: TaskBatchItem[],
): Result<TasksReply> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    return insertTasks(ctx, record, located.value.item, inputs, scope.actor);
  });
}

export function addBug(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  build: (epic: Epic) => { input: TaskInput; global: boolean },
): Result<{ bug: Task; nextActions: Action[] }> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    const { item: foundIn, company } = located.value;
    const { input, global } = build(foundIn);
    if (input.type === "bug" && input.foundInTaskKey !== null) {
      const found = ctx.store.tasks.find(company.id, input.foundInTaskKey);
      if (!found) return notFound(input.foundInTaskKey, `veja: flux tarefa listar ${epicKey}`);
    }
    const epic = global ? ctx.store.epics.find(company.id, GLOBAL_EPIC_KEY) : foundIn;
    if (!epic) return notFound(GLOBAL_EPIC_KEY, "confira a empresa: flux situacao");
    const created = insertTasks(ctx, record, epic, [input], scope.actor);
    if (!created.ok) return created;
    const { tasks, nextActions } = created.value;
    return ok({ bug: tasks[0] as Task, nextActions });
  });
}

function saveChange(
  ctx: Context,
  record: Recorder,
  company: Company,
  change: TaskChange,
): Result<TaskReply> {
  const { store } = ctx;
  const { task, events } = change;
  if (events.length > 0) store.tasks.update(company.id, task);
  record(company.id, events);
  const epic = store.epics.find(company.id, task.epicKey);
  if (!epic) return notFound(task.epicKey, "confira a empresa: flux situacao");
  if (task.ownerSessionId !== null) store.epics.addExecutionSession(epic, task.ownerSessionId);
  return ok({
    changed: events.length > 0,
    task,
    summaries: events.map(({ summary }) => summary),
    nextActions: nextActionsOf(ctx, epic),
  });
}

function changeTaskWith(
  ctx: Context,
  scope: WriteScope,
  key: string,
  version: number | undefined,
  run: (located: Located<Task>, epic: Epic) => Result<TaskChange>,
  role?: Session["role"],
): Result<TaskReply> {
  return write(ctx, (record) => {
    const located = findTaskForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { company, item: task } = located.value;
    const current = checkVersion(task, version);
    if (!current.ok) return current;
    const epic = ctx.store.epics.find(company.id, task.epicKey);
    if (!epic) return notFound(task.epicKey, "confira a empresa: flux situacao");
    const change = run(located.value, epic);
    if (!change.ok) return change;
    const saved = saveChange(ctx, record, company, change.value);
    if (!saved.ok || role === undefined) return saved;
    const linked = linkActor(ctx, record, scope, epic, role);
    return linked.ok ? ok({ ...saved.value, nextActions: nextActionsOf(ctx, epic) }) : linked;
  });
}

type Run = (state: TaskState, actor: Actor, now: Timestamp) => Result<TaskChange>;
type Prepared = { version: number | undefined; git?: GitExtra; bugKey?: string; run: Run };
type TaskCommand = (body: unknown) => Result<Prepared>;

function command<Schema extends InputSchema>(
  schema: Schema,
  run: (
    state: TaskState,
    input: InputOf<Schema>,
    actor: Actor,
    now: Timestamp,
  ) => Result<TaskChange>,
  extra: (input: InputOf<Schema>) => Pick<Prepared, "git" | "bugKey"> = () => ({}),
): TaskCommand {
  return (body) => {
    const input = parseInput(schema, body);
    if (!input.ok) return input;
    const { version } = input.value as { version?: number };
    return ok({
      version,
      ...extra(input.value),
      run: (state, actor, now) => run(state, input.value, actor, now),
    });
  };
}

function recordWork(
  state: TaskState,
  { repo, branch, hash, message }: InputOf<typeof recordSchema>,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  let { task } = state;
  const events: TaskChange["events"] = [];
  if (branch !== undefined) {
    const target = recordTarget(state, { repo: repo ?? "", branch }, actor, now);
    if (!target.ok) return target;
    task = target.value.task;
    events.push(...target.value.events);
  }
  if (hash !== undefined) {
    const commit = recordCommit(
      { ...state, task },
      { ...(repo === undefined ? {} : { repo }), hash, message },
      actor,
      now,
    );
    if (!commit.ok) return commit;
    task = commit.value.task;
    events.push(...commit.value.events);
  }
  return ok({ task, events });
}

function gitOf({ repo, branch, hash }: InputOf<typeof recordSchema>): GitExtra {
  return {
    ...(repo !== undefined && branch !== undefined ? { target: { repo, branch } } : {}),
    ...(hash === undefined ? {} : { hash }),
    ...(repo === undefined ? {} : { repo }),
  };
}

const defined = <T extends object>(fields: T): { [K in keyof T]: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };

export const TASK_COMMANDS = {
  assumir: command(claimSchema, (state, input, actor, now) =>
    claim(state, defined(input), actor, now),
  ),
  criterio: command(criterionCommandSchema, (state, { n, evidence, uncheck }, actor, now) =>
    uncheck
      ? uncheckCriterion(state, { n }, actor, now)
      : checkCriterion(state, { n, evidence }, actor, now),
  ),
  commit: command(recordSchema, recordWork, (input) => ({ git: gitOf(input) })),
  entregar: command(
    deliverSchema,
    (state, input, actor, now) => deliver(state, defined(input), actor, now),
    () => ({ git: {} }),
  ),
  bloquear: command(blockSchema, (state, input, actor, now) =>
    block(state, defined(input), actor, now),
  ),
  retomar: command(resumeSchema, (state, input, actor, now) =>
    resume(state, defined(input), actor, now),
  ),
  soltar: command(versionedReasonSchema, release),
  conferir: command(
    verifySchema,
    (state, input, actor, now) => verify(state, defined(input), actor, now),
    (input) =>
      input.result === "reprovar" && input.bugKey !== undefined ? { bugKey: input.bugKey } : {},
  ),
  aprovar: command(versionedReasonSchema, approve),
  devolver: command(versionedReasonSchema, sendBack),
  descartar: command(versionedReasonSchema, discard),
  restaurar: command(versionedSchema, (state, _input, actor, now) =>
    restore(state, {}, actor, now),
  ),
  fila: command(queueSchema, ({ task }, { queued }, actor, now) =>
    queueBug(task, { queued }, actor, now),
  ),
} satisfies Record<string, TaskCommand>;

export type TaskCommandName = keyof typeof TASK_COMMANDS;

const LINKING_ROLES: Partial<Record<TaskCommandName, Session["role"]>> = {
  assumir: "executar",
  retomar: "executar",
  conferir: "conferir",
};

function loadState(
  { store }: Context,
  { company, item: task }: Located<Task>,
  epic: Epic,
  actor: Actor,
): Omit<TaskState, "gitFacts"> {
  return {
    task,
    epic,
    company,
    dependencies: store.tasks.dependenciesOf(company.id, task.key),
    sessionTasks: actor.kind === "sessao" ? store.tasks.ownedBy(company.id, actor.sessionId) : [],
    pendencies: store.pendencies.ofEpic(company.id, epic.key),
    documents: store.documents.ofEpic(company.id, epic.key),
    groupTasks:
      task.type === "bug" && task.group !== null
        ? store.tasks
            .ofEpic(company.id, epic.key)
            .filter((other) => other.type === "bug" && other.group === task.group)
        : [],
  };
}

export type QueueResult = { key: string } & (
  | { ok: true; changed: boolean }
  | { ok: false; message: string; next: string }
);
export type QueueReply = { results: QueueResult[]; nextActions: Action[] };

export function queueBugs(
  ctx: Context,
  scope: WriteScope,
  companyId: string,
  { taskKeys, queued }: InputOf<typeof queueBatchSchema>,
): Result<QueueReply> {
  const allowed = requireOperator("queueBug", scope.actor, "Bugs globais");
  if (!allowed.ok) return allowed;
  return write(ctx, (record) => {
    const { store } = ctx;
    const company = findCompany(ctx, companyId);
    if (!company.ok) return company;
    const epic = store.epics.find(companyId, GLOBAL_EPIC_KEY);
    if (!epic) return notFound(GLOBAL_EPIC_KEY, "confira a empresa: flux situacao");
    const results = [...new Set(taskKeys)].map((key): QueueResult => {
      const task = store.tasks.find(companyId, key);
      const change = task
        ? queueBug(task, { queued }, scope.actor, ctx.now())
        : notFound(key, "confira a chave: flux bug listar");
      if (!change.ok) return { key, ok: false, message: change.message, next: change.next };
      const changed = change.value.events.length > 0;
      if (changed) store.tasks.update(companyId, change.value.task);
      record(companyId, change.value.events);
      return { key, ok: true, changed };
    });
    return ok({ results, nextActions: nextActionsOf(ctx, epic) });
  });
}

export async function runTaskCommand(
  ctx: Context,
  scope: WriteScope,
  key: string,
  name: TaskCommandName,
  body: unknown,
): Promise<Result<TaskReply>> {
  const prepared = TASK_COMMANDS[name](body);
  if (!prepared.ok) return prepared;
  const { version, git, bugKey, run } = prepared.value;
  const before = findTask(ctx, scope, key);
  if (!before.ok) return before;
  const { company, item } = before.value;
  if (bugKey !== undefined && ctx.store.tasks.find(company.id, bugKey)?.type !== "bug") {
    return notFound(`Bug ${bugKey}`, `registre: flux bug criar ${item.epicKey} --arquivo bug.json`);
  }
  const gitFacts = git ? await ctx.git.readFacts(company, queriesOf(item, git)) : [];
  return changeTaskWith(
    ctx,
    scope,
    key,
    version,
    (located, epic) =>
      run({ ...loadState(ctx, located, epic, scope.actor), gitFacts }, scope.actor, ctx.now()),
    LINKING_ROLES[name],
  );
}

export function changeTaskFields(
  ctx: Context,
  scope: WriteScope,
  key: string,
  { version, ...edit }: TaskEdit & { version?: number | undefined },
): Result<TaskReply> {
  return changeTaskWith(ctx, scope, key, version, ({ company, item: task }, epic) =>
    editTask(
      { task, tasks: ctx.store.tasks.ofEpic(company.id, epic.key) },
      edit,
      scope.actor,
      ctx.now(),
    ),
  );
}

export function moveToGlobal(
  ctx: Context,
  scope: WriteScope,
  key: string,
  version: number | undefined,
): Result<TaskReply> {
  return changeTaskWith(ctx, scope, key, version, ({ company, item: task }, epic) =>
    transferBug(
      {
        task,
        epicTasks: ctx.store.tasks.ofEpic(company.id, epic.key),
        order: ctx.store.tasks.lastOrder(company.id, GLOBAL_EPIC_KEY) + 1,
      },
      scope.actor,
      ctx.now(),
    ),
  );
}
