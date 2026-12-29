import {
  type Action,
  type Actor,
  approvePlan,
  approvePlanWithoutReview,
  approveVerification,
  askPlanChanges,
  type BranchHead,
  type CheckStepCommand,
  checkStep,
  closeEpic,
  commentSchema,
  countOpenBugs,
  createEpic,
  type DefineEpicStepsCommand,
  type DeployStep,
  type DocumentMeta,
  defineEpicSteps,
  deliverPhase,
  deliverPhaseSchema,
  type Epic,
  type EpicChange,
  type EpicDetail,
  type EpicEdit,
  type EpicInput,
  type EpicSnapshot,
  type EpicSummary,
  editEpic,
  emptySchema,
  epicDecisions,
  giveVerdict,
  type InputOf,
  type InputSchema,
  markPrepDone,
  markStepDone,
  nextAction,
  ok,
  parseInput,
  phaseTrail,
  planChangesSchema,
  type Result,
  reasonSchema,
  refuse,
  registerSession,
  rejectVerification,
  reopenEpic,
  reopenSchema,
  requestReview,
  returnToExecution,
  startDeploy,
  type Timestamp,
  verdictCommandSchema,
} from "@flux/core";
import { targetsOf } from "../git/git.ts";
import { CommandUnfinished } from "../git/run.ts";
import {
  type Context,
  findCompany,
  locateEpic,
  locateEpicForWrite,
  type Recorder,
  requireOwnSession,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { addReferences, type ReferenceFile } from "./documents.ts";
import { loadSnapshot } from "./snapshots.ts";

export type EpicReply = {
  changed: boolean;
  epic: Epic;
  steps: DeployStep[];
  nextActions: Action[];
};

export function listEpics(ctx: Context, companyId: string): Result<EpicSummary[]> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  return ok(
    ctx.store.epics.list(companyId).map((epic) => {
      const snapshot = loadSnapshot(ctx, epic);
      return {
        ...epic,
        nextActions: nextAction(snapshot, ctx.now()),
        openBugs: countOpenBugs(snapshot.tasks, snapshot.pullRequests),
      };
    }),
  );
}

export function viewEpic(ctx: Context, scope: Scope, key: string): Result<EpicDetail> {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const { item: epic } = located.value;
  const snapshot = loadSnapshot(ctx, epic);
  const { releases: _, ...detail } = snapshot;
  const now = ctx.now();
  const { available: choices, blockedActions, markable } = epicDecisions(snapshot, now);
  return ok({
    ...detail,
    decisions: ctx.store.decisions.ofEpic(epic.companyId, key),
    nextActions: nextAction(snapshot, now),
    choices,
    blockedActions,
    markable,
    trail: phaseTrail(epic, ctx.store.events.phaseChanges(epic.companyId, key)),
  });
}

function reply(ctx: Context, epic: Epic, changed: boolean): EpicReply {
  const snapshot = loadSnapshot(ctx, epic);
  return { changed, epic, steps: snapshot.steps, nextActions: nextAction(snapshot, ctx.now()) };
}

function insertEpic(
  ctx: Context,
  record: Recorder,
  { actor }: WriteScope,
  companyId: string,
  input: EpicInput,
): Result<Epic> {
  const { store } = ctx;
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  const own = requireOwnSession(ctx, actor, companyId);
  if (!own.ok) return own;
  const key = store.nextKey(companyId, "EP");
  const created = createEpic({ company: company.value, key }, input, actor, ctx.now());
  if (!created.ok) return created;
  const { epic, events } = created.value;
  store.epics.insert(epic);
  record(companyId, events);
  const session = actor.kind === "sessao" ? store.sessions.find(actor.sessionId) : null;
  if (session) {
    const planning = { ...session, epicKey: epic.key, role: "planejar" as const };
    const linked = registerSession(session, planning, actor, ctx.now());
    if (!linked.ok) return linked;
    store.sessions.save(linked.value.session);
    record(companyId, linked.value.events);
  }
  return ok(epic);
}

export function addEpic(
  ctx: Context,
  scope: WriteScope,
  companyId: string,
  input: EpicInput,
): Result<EpicReply> {
  return write(ctx, (record) => {
    const epic = insertEpic(ctx, record, scope, companyId, input);
    return epic.ok ? ok(reply(ctx, epic.value, true)) : epic;
  });
}

export function addEpicWithReferences(
  ctx: Context,
  scope: WriteScope,
  companyId: string,
  input: EpicInput,
  files: readonly ReferenceFile[],
): Result<EpicReply & { documents: DocumentMeta[] }> {
  return write(ctx, (record) => {
    const epic = insertEpic(ctx, record, scope, companyId, input);
    if (!epic.ok) return epic;
    const documents = addReferences(ctx, record, scope, epic.value, files);
    if (!documents.ok) return documents;
    return ok({ ...reply(ctx, epic.value, true), documents: documents.value });
  });
}

export function changeEpicFields(
  ctx: Context,
  scope: WriteScope,
  key: string,
  edit: EpicEdit,
): Result<EpicReply> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const change = editEpic(located.value.item, edit, scope.actor, ctx.now());
    if (!change.ok) return change;
    const { epic, events } = change.value;
    if (events.length > 0) ctx.store.epics.update(epic);
    record(epic.companyId, events);
    return ok(reply(ctx, epic, events.length > 0));
  });
}

type Run = (snapshot: EpicSnapshot, actor: Actor, now: Timestamp) => Result<EpicChange>;
type StepSaving = "merge" | "replace";

function saveSteps(
  ctx: Context,
  { epic, steps: current }: EpicSnapshot,
  steps: DeployStep[],
  saving: StepSaving,
): void {
  if (steps.length === 0) return;
  const same = (a: DeployStep, b: DeployStep) => a.kind === b.kind && a.n === b.n;
  const wanted =
    saving === "replace"
      ? steps
      : current.map((step) => steps.find((changed) => same(changed, step)) ?? step);
  ctx.store.steps.replaceAll(
    { companyId: epic.companyId, column: "epic_key", key: epic.key },
    wanted,
  );
}

function runOnEpic(
  ctx: Context,
  scope: WriteScope,
  key: string,
  run: Run,
  saving: StepSaving = "merge",
): Result<EpicReply> {
  return write(ctx, (record) => {
    const { store } = ctx;
    const located = locateEpicForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { item: before } = located.value;
    const snapshot = loadSnapshot(ctx, before);
    const change = run(snapshot, scope.actor, ctx.now());
    if (!change.ok) return change;
    const { epic, tasks, steps, events } = change.value;
    if (events.length > 0) {
      store.epics.update(epic);
      for (const task of tasks) store.tasks.update(epic.companyId, task);
      saveSteps(ctx, snapshot, steps, saving);
      record(epic.companyId, events);
    }
    return ok(reply(ctx, epic, events.length > 0));
  });
}

type PhaseCommand = {
  readsGit: boolean;
  prepare: (body: unknown, heads: BranchHead[]) => Result<Run>;
};

function command<Schema extends InputSchema>(
  schema: Schema,
  run: (
    snapshot: EpicSnapshot,
    input: InputOf<Schema>,
    actor: Actor,
    now: Timestamp,
    heads: BranchHead[],
  ) => Result<EpicChange>,
  readsGit = false,
): PhaseCommand {
  return {
    readsGit,
    prepare: (body, heads) => {
      const input = parseInput(schema, body);
      if (!input.ok) return input;
      return ok((snapshot, actor, now) => run(snapshot, input.value, actor, now, heads));
    },
  };
}

export const PHASE_COMMANDS = {
  entregar: command(
    deliverPhaseSchema,
    (snapshot, input, actor, now, branchHeads) =>
      deliverPhase(snapshot, { ...input, branchHeads }, actor, now),
    true,
  ),
  "pedir-revisao": command(commentSchema, (snapshot, { comment }, actor, now) =>
    requestReview(snapshot, comment === undefined ? {} : { comment }, actor, now),
  ),
  "aprovar-plano": command(emptySchema, approvePlan),
  "aprovar-sem-revisao": command(reasonSchema, approvePlanWithoutReview),
  "pedir-ajustes": command(planChangesSchema, askPlanChanges),
  veredito: command(
    verdictCommandSchema,
    (snapshot, input, actor, now, currentHeads) =>
      giveVerdict(snapshot, { ...input, currentHeads }, actor, now),
    true,
  ),
  "aprovar-conferencia": command(emptySchema, approveVerification),
  "devolver-conferencia": command(reasonSchema, rejectVerification),
  "voltar-para-execucao": command(reasonSchema, returnToExecution),
  "iniciar-subida": command(emptySchema, startDeploy),
  encerrar: command(emptySchema, closeEpic),
  reabrir: command(reopenSchema, reopenEpic),
} satisfies Record<string, PhaseCommand>;

export type PhaseCommandName = keyof typeof PHASE_COMMANDS;

async function readHeads(ctx: Context, scope: Scope, key: string): Promise<Result<BranchHead[]>> {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const { company } = located.value;
  const targets = targetsOf(ctx.store.tasks.ofEpic(company.id, key));
  try {
    return ok(await ctx.git.readHeads(company, targets));
  } catch (error) {
    if (!(error instanceof CommandUnfinished)) throw error;
    return refuse(
      "git_nao_lido",
      `O git não respondeu a tempo sobre as branches de ${key}.`,
      `repita o comando. Se continuar, veja os repositórios: flux repos ${key}`,
    );
  }
}

export async function runPhaseCommand(
  ctx: Context,
  scope: WriteScope,
  key: string,
  name: PhaseCommandName,
  body: unknown,
): Promise<Result<EpicReply>> {
  const { readsGit, prepare }: PhaseCommand = PHASE_COMMANDS[name];
  const heads = readsGit ? await readHeads(ctx, scope, key) : ok([]);
  if (!heads.ok) return heads;
  const run = prepare(body, heads.value);
  if (!run.ok) return run;
  return runOnEpic(ctx, scope, key, (snapshot, actor, now) => {
    const change = run.value(snapshot, actor, now);
    const leftExecution =
      name === "entregar" && change.ok && change.value.epic.phase !== snapshot.epic.phase;
    if (leftExecution && actor.kind === "sessao") {
      ctx.store.epics.addExecutionSession(snapshot.epic, actor.sessionId);
    }
    return change;
  });
}

export function setSteps(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: DefineEpicStepsCommand,
): Result<EpicReply> {
  return runOnEpic(
    ctx,
    scope,
    key,
    (snapshot, actor, now) => defineEpicSteps(snapshot, input, actor, now),
    "replace",
  );
}

export function finishStep(
  ctx: Context,
  scope: WriteScope,
  key: string,
  { kind, n }: Pick<DeployStep, "kind" | "n">,
): Result<EpicReply> {
  const finish = kind === "preparo" ? markPrepDone : markStepDone;
  return runOnEpic(ctx, scope, key, (snapshot, actor, now) => finish(snapshot, { n }, actor, now));
}

export function verifyStep(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: CheckStepCommand,
): Result<EpicReply> {
  return runOnEpic(ctx, scope, key, (snapshot, actor, now) =>
    checkStep(snapshot, input, actor, now),
  );
}
