import {
  type Action,
  type Actor,
  addToRelease,
  type CheckStepCommand,
  cancelRelease,
  checkReleaseStep,
  closeRelease,
  createRelease,
  type DefineReleaseStepsCommand,
  type DeployStep,
  defineReleaseSteps,
  deliverPhaseSchema,
  deliverRelease,
  emptySchema,
  GLOBAL_EPIC_KEY,
  type InputOf,
  type InputSchema,
  markReleasePrepDone,
  markReleaseStepDone,
  missingForRelease,
  ok,
  parseInput,
  pullRequestsInRelease,
  type Release,
  type ReleaseChange,
  type ReleaseDetail,
  type ReleaseSnapshot,
  type ReleaseSummary,
  type Result,
  type releaseInputSchema,
  releaseTasksSchema,
  releaseView,
  removeFromRelease,
  startReleaseDeploy,
  type Task,
  type Timestamp,
} from "@flux/core";
import {
  type Context,
  findCompany,
  locateRelease,
  locateReleaseForWrite,
  notFound,
  type Recorder,
  requireOwnSession,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import {
  loadRelease,
  loadReleaseContext,
  nextActionsOf,
  nextReleaseActionsOf,
} from "./snapshots.ts";

export type ReleaseReply = {
  changed: boolean;
  release: Release;
  steps: DeployStep[];
  nextActions: Action[];
};
export type CancelReply = {
  changed: true;
  cancelledKey: string;
  freedTaskKeys: string[];
  nextActions: Action[];
};

export function listReleases(ctx: Context, companyId: string): Result<ReleaseSummary[]> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  return ok(
    ctx.store.releases.list(companyId).map((release) => ({
      ...release,
      nextActions: nextReleaseActionsOf(ctx, loadRelease(ctx, release)),
    })),
  );
}

export function viewRelease(ctx: Context, scope: Scope, key: string): Result<ReleaseDetail> {
  const located = locateRelease(ctx, scope, key);
  if (!located.ok) return located;
  const snapshot = loadRelease(ctx, located.value.item);
  const { release, tasks, documents, steps } = snapshot;
  const guides = ctx.store.documents.ofEpic(release.companyId, GLOBAL_EPIC_KEY);
  return ok({
    release,
    bugs: release.taskKeys.flatMap((taskKey) => tasks.find((task) => task.key === taskKey) ?? []),
    pullRequests: pullRequestsInRelease(snapshot),
    documents,
    steps,
    ...releaseView(snapshot, guides, ctx.now()),
    missing: missingForRelease(snapshot),
    nextActions: nextReleaseActionsOf(ctx, snapshot),
  });
}

function save(ctx: Context, record: Recorder, change: ReleaseChange): ReleaseReply {
  const { store } = ctx;
  const { release, steps, changedPullRequests, events } = change;
  const { companyId, key } = release;
  if (events.length > 0) {
    store.releases.save(release);
    store.steps.replaceAll({ companyId, column: "release_key", key }, steps);
    for (const pullRequest of changedPullRequests) store.pullRequests.save(companyId, pullRequest);
    record(companyId, events);
  }
  return {
    changed: events.length > 0,
    release,
    steps,
    nextActions: nextReleaseActionsOf(ctx, loadRelease(ctx, release)),
  };
}

export function addRelease(
  ctx: Context,
  { actor }: WriteScope,
  companyId: string,
  { taskKeys, title, window }: InputOf<typeof releaseInputSchema>,
): Result<ReleaseReply> {
  return write(ctx, (record) => {
    const company = findCompany(ctx, companyId);
    if (!company.ok) return company;
    const own = requireOwnSession(ctx, actor, companyId);
    if (!own.ok) return own;
    const context = withNamedTasks(ctx, companyId, loadReleaseContext(ctx, companyId), taskKeys);
    const key = ctx.store.nextKey(companyId, "L");
    const change = createRelease(
      { ...context, key, companyId },
      {
        taskKeys,
        ...(title === undefined ? {} : { title }),
        ...(window === undefined ? {} : { window }),
      },
      actor,
      ctx.now(),
    );
    return change.ok ? ok(save(ctx, record, change.value)) : change;
  });
}

function withNamedTasks<T extends { tasks: Task[] }>(
  { store }: Context,
  companyId: string,
  context: T,
  keys: string[],
): T {
  const others = keys
    .filter((key) => !context.tasks.some((task) => task.key === key))
    .flatMap((key) => store.tasks.find(companyId, key) ?? []);
  return { ...context, tasks: [...context.tasks, ...others] };
}

type Run = (snapshot: ReleaseSnapshot, actor: Actor, now: Timestamp) => Result<ReleaseChange>;

function runOnRelease(
  ctx: Context,
  scope: WriteScope,
  key: string,
  run: Run,
  named: string[] = [],
): Result<ReleaseReply> {
  return write(ctx, (record) => {
    const located = locateReleaseForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { company, item } = located.value;
    const snapshot = withNamedTasks(ctx, company.id, loadRelease(ctx, item), named);
    const change = run(snapshot, scope.actor, ctx.now());
    return change.ok ? ok(save(ctx, record, change.value)) : change;
  });
}

type ReleaseCommand = (body: unknown) => Result<{ run: Run; named: string[] }>;

const command =
  <Schema extends InputSchema>(
    schema: Schema,
    run: (
      snapshot: ReleaseSnapshot,
      input: InputOf<Schema>,
      actor: Actor,
      now: Timestamp,
    ) => Result<ReleaseChange>,
  ): ReleaseCommand =>
  (body) => {
    const input = parseInput(schema, body);
    if (!input.ok) return input;
    const { taskKeys = [] } = input.value as { taskKeys?: string[] };
    return ok({
      run: (snapshot, actor, now) => run(snapshot, input.value, actor, now),
      named: taskKeys,
    });
  };

export const RELEASE_COMMANDS = {
  incluir: command(releaseTasksSchema, addToRelease),
  retirar: command(releaseTasksSchema, removeFromRelease),
  entregar: command(deliverPhaseSchema, deliverRelease),
  "iniciar-subida": command(emptySchema, startReleaseDeploy),
  encerrar: command(emptySchema, closeRelease),
} satisfies Record<string, ReleaseCommand>;

export type ReleaseCommandName = keyof typeof RELEASE_COMMANDS;

export function runReleaseCommand(
  ctx: Context,
  scope: WriteScope,
  key: string,
  name: ReleaseCommandName,
  body: unknown,
): Result<ReleaseReply> {
  const prepared = RELEASE_COMMANDS[name](body);
  if (!prepared.ok) return prepared;
  return runOnRelease(ctx, scope, key, prepared.value.run, prepared.value.named);
}

export function undoRelease(ctx: Context, scope: WriteScope, key: string): Result<CancelReply> {
  return write(ctx, (record) => {
    const { store } = ctx;
    const located = locateReleaseForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { company, item } = located.value;
    const cancelled = cancelRelease(loadRelease(ctx, item), {}, scope.actor, ctx.now());
    if (!cancelled.ok) return cancelled;
    const { cancelledKey, freedTaskKeys, events } = cancelled.value;
    store.releases.remove(company.id, cancelledKey);
    record(company.id, events);
    const epic = store.epics.find(company.id, GLOBAL_EPIC_KEY);
    if (!epic) return notFound(GLOBAL_EPIC_KEY, "confira a empresa: flux situacao");
    const nextActions = nextActionsOf(ctx, epic);
    return ok({ changed: true, cancelledKey, freedTaskKeys, nextActions });
  });
}

export function setReleaseSteps(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: DefineReleaseStepsCommand,
): Result<ReleaseReply> {
  return runOnRelease(ctx, scope, key, (snapshot, actor, now) =>
    defineReleaseSteps(snapshot, input, actor, now),
  );
}

export function finishReleaseStep(
  ctx: Context,
  scope: WriteScope,
  key: string,
  { kind, n }: Pick<DeployStep, "kind" | "n">,
): Result<ReleaseReply> {
  const finish = kind === "preparo" ? markReleasePrepDone : markReleaseStepDone;
  return runOnRelease(ctx, scope, key, (snapshot, actor, now) =>
    finish(snapshot, { n }, actor, now),
  );
}

export function verifyReleaseStep(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: CheckStepCommand,
): Result<ReleaseReply> {
  return runOnRelease(ctx, scope, key, (snapshot, actor, now) =>
    checkReleaseStep(snapshot, input, actor, now),
  );
}
