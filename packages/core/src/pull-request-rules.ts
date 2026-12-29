import { z } from "zod";
import { changedFields, newEvent, previousFields } from "./changes.ts";
import type {
  InputOf,
  pullRequestEditSchema,
  pullRequestInputSchema,
  pullRequestSyncSchema,
} from "./commands.ts";
import { validatePullRequest } from "./git-rules.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import type { Actor } from "./model/actor.ts";
import type { Company } from "./model/company.ts";
import type { DeployStep } from "./model/deploy-step.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { PrComment } from "./model/pr-comment.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { type OperationName, requireOperator } from "./operations.ts";
import { commentsToAnalyze, keepAnalyses } from "./pr-comments.ts";
import { ok, type Result, refuse } from "./result.ts";
import { stateLabel } from "./situation.ts";
import { stepsOfKind } from "./step-rules.ts";

export const SYNC_INTERVAL_MINUTES = 2;

export type PullRequestInput = InputOf<typeof pullRequestInputSchema>;
export type PullRequestEdit = InputOf<typeof pullRequestEditSchema>;
export type PullRequestSync = InputOf<typeof pullRequestSyncSchema>;
export type PullRequestOwner = { company: Company; tasks: Task[]; steps: DeployStep[] } & (
  | { kind: "epico"; epic: Epic }
  | { kind: "lote"; release: Release }
);
export type PullRequestChange = { pullRequest: PullRequest; events: NewEvent[] };

const refOf = (owner: PullRequestOwner): string =>
  owner.kind === "lote" ? owner.release.key : owner.epic.key;

const labelOf = ({ number, title, repo }: PullRequest): string =>
  `PR ${number === null ? title : `#${number}`} de ${repo}`;

function change(
  current: PullRequest | null,
  next: PullRequest,
  patch: Partial<PullRequest>,
  { type, verb }: { type: string; verb: string },
  actor: Actor,
  now: Timestamp,
): Result<PullRequestChange> {
  const { id, epicKey, releaseKey } = next;
  const place = { pullRequestId: id, ...(releaseKey === null ? {} : { releaseKey }) };
  return ok({
    pullRequest: next,
    events: [
      newEvent(
        {
          type,
          summary: `${releaseKey === null ? "" : `${releaseKey}: `}${labelOf(next)} ${verb}`,
          epicKey: releaseKey === null ? epicKey : GLOBAL_EPIC_KEY,
          before: current && { ...place, ...previousFields(current, patch) },
          after: { ...place, ...patch },
        },
        actor,
        now,
      ),
    ],
  });
}

function requireOpenOwner(owner: PullRequestOwner, existing: boolean): Result<true> {
  if (owner.kind === "lote") {
    const { key, status } = owner.release;
    if (status !== "encerrado") return ok(true);
    return refuse(
      "lote_encerrado",
      `${key} está encerrado e não recebe PR.`,
      `veja o lote: flux lote ver ${key}`,
    );
  }
  const { key, kind, phase } = owner.epic;
  if (kind === "global" && !existing) {
    return refuse(
      "pr_so_em_lote",
      "PR de bug global é registrado no lote de publicação.",
      'registre no lote: flux pr registrar L-n --tarefa B-n. PR que já existia: flux pr registrar EP-0 --tarefa B-n --existente. O lote é montado na tela, em "Bugs globais".',
    );
  }
  if (phase !== "encerrado") return ok(true);
  return refuse(
    "epico_encerrado",
    `${key} está encerrado e não recebe PR.`,
    `peça para reabrir o ${key} na tela.`,
  );
}

function ownersOf(
  owner: PullRequestOwner,
  { repo, branch, taskKeys }: PullRequestInput,
): Result<string[]> {
  const tasks = ownTasks(owner);
  if (taskKeys === undefined) {
    return ok(
      tasks
        .filter(({ targets }) =>
          targets.some((target) => target.repo === repo && target.branch === branch),
        )
        .map(({ key }) => key),
    );
  }
  const strange = taskKeys.filter((key) => !tasks.some((task) => task.key === key));
  if (strange.length === 0) return ok([...new Set(taskKeys)]);
  const ref = refOf(owner);
  return refuse(
    "tarefa_de_outro_lugar",
    `Não é de ${ref}: ${strange.join(", ")}.`,
    owner.kind === "lote"
      ? `veja os bugs do lote: flux lote ver ${ref}`
      : `veja as tarefas: flux tarefa listar ${ref}`,
  );
}

function requireApprovedBugs(owner: PullRequestOwner, taskKeys: string[]): Result<true> {
  if (owner.kind !== "lote") return ok(true);
  const pending = ownTasks(owner).filter(
    ({ key, status }) => taskKeys.includes(key) && status !== "done",
  );
  const [first] = pending;
  if (!first) return ok(true);
  const list = pending.map((bug) => `${bug.key} está em "${stateLabel(bug)}"`);
  return refuse(
    "bug_nao_aprovado",
    `PR de bug global só é registrado depois de você aprovar a correção: ${list.join("; ")}.`,
    `veja o que falta nele: flux tarefa ver ${first.key}`,
  );
}

function ownTasks(owner: PullRequestOwner): Task[] {
  const active = owner.tasks.filter((task) => task.status !== "discarded");
  if (owner.kind === "epico") return active;
  return active.filter((task) => owner.release.taskKeys.includes(task.key));
}

export function registerPullRequest(
  state: { id: string; owner: PullRequestOwner; registered: PullRequest | null },
  input: PullRequestInput,
  actor: Actor,
  now: Timestamp,
): Result<PullRequestChange> {
  const { id, owner, registered } = state;
  const ref = refOf(owner);
  const allowed = requireOperator("registerPullRequest", actor, ref);
  if (!allowed.ok) return allowed;
  const open = requireOpenOwner(owner, input.existing);
  if (!open.ok) return open;
  const taskKeys = ownersOf(owner, input);
  if (!taskKeys.ok) return taskKeys;
  const approved = requireApprovedBugs(owner, taskKeys.value);
  if (!approved.ok) return approved;
  const branches = ownTasks(owner).flatMap((task) => task.targets);
  const valid = validatePullRequest(input, owner.company, branches);
  if (!valid.ok) return valid;

  const place =
    owner.kind === "lote"
      ? { epicKey: null, releaseKey: owner.release.key }
      : { epicKey: owner.epic.key, releaseKey: null };
  const { title, repo, branch, description, baseBranch, order, requires } = input;
  const fields = { title: title.trim(), repo, branch, description, taskKeys: taskKeys.value };
  if (!registered) {
    const pullRequest: PullRequest = {
      id,
      ...place,
      ...fields,
      baseBranch: baseBranch ?? owner.company.mainBranch,
      url: input.url,
      number:
        Number(/\/(?:pull|merge_requests)\/([1-9]\d{0,14})(?=$|[/?#])/.exec(input.url)?.[1]) ||
        null,
      state: "aberto",
      checks: "desconhecido",
      reviewState: "desconhecido",
      hasConflict: false,
      syncedAt: null,
      comments: [],
      order: order ?? null,
      requires: requires ?? null,
    };
    const text = { type: "pr_registrado", verb: `registrado: ${pullRequest.title}` };
    return change(null, pullRequest, pullRequest, text, actor, now);
  }

  if (registered.epicKey !== place.epicKey || registered.releaseKey !== place.releaseKey) {
    const other = registered.releaseKey ?? registered.epicKey;
    return refuse(
      "pr_ja_registrado",
      `Este PR já está registrado em ${other}.`,
      registered.releaseKey === null
        ? `veja os PRs: flux repos ${other}`
        : `veja o lote: flux lote ver ${other}`,
    );
  }
  const kept = input.taskKeys === undefined ? registered.taskKeys : [];
  const patch = changedFields<PullRequest>(registered, {
    ...fields,
    taskKeys: [...new Set([...kept, ...fields.taskKeys])],
    ...(baseBranch === undefined ? {} : { baseBranch }),
    ...(order === undefined ? {} : { order }),
    ...(requires === undefined ? {} : { requires }),
  });
  if (Object.keys(patch).length === 0) return ok({ pullRequest: registered, events: [] });
  const text = { type: "pr_editado", verb: "registrado de novo" };
  return change(registered, { ...registered, ...patch }, patch, text, actor, now);
}

function requireProduction(owner: PullRequestOwner): Result<true> {
  if (owner.kind === "epico" && owner.epic.kind === "global") return ok(true);
  const steps = stepsOfKind(owner.steps, "passo");
  const isDone = steps.length > 0 && steps.every((step) => step.checkedAt !== null);
  if (owner.kind === "epico" && isDone) return ok(true);
  const ref = refOf(owner);
  return refuse(
    "producao_pelos_passos",
    `"Em produção" vem da conferência dos passos da subida de ${ref}.`,
    `confira os passos: flux subida conferir ${ref} n "evidência"`,
  );
}

const READ_FROM_GITHUB = ["state", "checks", "reviewState", "hasConflict"] as const;

function begin(name: OperationName, pullRequest: PullRequest, actor: Actor): Result<true> {
  return requireOperator(name, actor, pullRequest.releaseKey ?? pullRequest.epicKey ?? "");
}

export function editPullRequest(
  { pullRequest, owner }: { pullRequest: PullRequest; owner: PullRequestOwner },
  edit: PullRequestEdit,
  actor: Actor,
  now: Timestamp,
): Result<PullRequestChange> {
  const allowed = begin("editPullRequest", pullRequest, actor);
  if (!allowed.ok) return allowed;
  const patch = changedFields(pullRequest, edit as Partial<PullRequest>);
  if (Object.keys(patch).length === 0) return ok({ pullRequest, events: [] });
  if (patch.title !== undefined || patch.description !== undefined) {
    const valid = validatePullRequest({ ...pullRequest, ...patch }, owner.company, [pullRequest]);
    if (!valid.ok) return valid;
  }
  const leavesProduction = pullRequest.state === "em_producao" && owner.kind === "lote";
  if (patch.state === "em_producao" || (patch.state !== undefined && leavesProduction)) {
    const checked = requireProduction(owner);
    if (!checked.ok) return checked;
  }
  const isManual = READ_FROM_GITHUB.some((field) => patch[field] !== undefined);
  const next = { ...pullRequest, ...patch, ...(isManual ? { syncedAt: null } : {}) };
  const text = { type: "pr_editado", verb: "atualizado à mão" };
  return change(pullRequest, next, patch, text, actor, now);
}

export function requireGitHubLink(url: string, id: string): Result<string> {
  const isPullRequest =
    /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}\/)[A-Za-z0-9._-]+\/pull\/[1-9]\d*$/;
  if (isPullRequest.test(url)) return ok(url);
  return refuse(
    "pr_fora_do_github",
    `O link ${url} não é de um PR do GitHub, e só esses são lidos.`,
    `informe o estado à mão: flux pr atualizar ${id} --estado aberto|mergeado|em_producao|fechado`,
  );
}

export function isSyncDue(lastTryAt: Timestamp | null, now: Timestamp): boolean {
  if (lastTryAt === null) return true;
  return Date.parse(now) - Date.parse(lastTryAt) >= SYNC_INTERVAL_MINUTES * 60_000;
}

const word = z.string().nullish();
export const gitHubReadingSchema = z.object({
  state: z.enum(["OPEN", "MERGED", "CLOSED"]),
  statusCheckRollup: z
    .array(z.object({ status: word, conclusion: word, state: word }))
    .nullish()
    .transform((checks) => checks ?? []),
  reviewDecision: word,
  mergeable: word,
  baseRefName: z.string().min(1),
  body: word,
});
export type GitHubReading = z.infer<typeof gitHubReadingSchema>;

const comparable = (text: string) => text.replace(/\r\n?/g, "\n").trim();

export function descriptionOnGitHub(
  { description }: PullRequest,
  { body }: GitHubReading,
): string | null {
  if (body === null || body === undefined) return null;
  return comparable(body) === comparable(description) ? null : body;
}

const STATES = { OPEN: "aberto", MERGED: "mergeado", CLOSED: "fechado" } as const;
const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const WAITING = new Set(["", "PENDING", "EXPECTED", "STALE"]);

function checksOf({ statusCheckRollup }: GitHubReading): PullRequest["checks"] {
  const results = statusCheckRollup.map(({ status, conclusion, state }) => {
    if (state) return state;
    return status === "COMPLETED" ? (conclusion ?? "") : "";
  });
  if (results.length === 0) return "desconhecido";
  if (results.some((result) => !PASSED.has(result) && !WAITING.has(result))) return "falhando";
  return results.some((result) => WAITING.has(result)) ? "pendente" : "passando";
}

function reviewOf({ reviewDecision }: GitHubReading): PullRequest["reviewState"] {
  if (reviewDecision === "APPROVED") return "aprovado";
  return reviewDecision === "CHANGES_REQUESTED" ? "mudancas_pedidas" : "sem_revisao";
}

export function applyGitHubReading(
  pullRequest: PullRequest,
  reading: GitHubReading,
  found: PrComment[] | null,
  actor: Actor,
  now: Timestamp,
): Result<PullRequestChange> {
  const allowed = begin("syncPullRequest", pullRequest, actor);
  if (!allowed.ok) return allowed;
  const isDeployed = pullRequest.state === "em_producao";
  const patch = changedFields(pullRequest, {
    state: isDeployed ? pullRequest.state : STATES[reading.state],
    checks: checksOf(reading),
    reviewState: reviewOf(reading),
    hasConflict:
      reading.mergeable === "UNKNOWN"
        ? pullRequest.hasConflict
        : reading.mergeable === "CONFLICTING",
    baseBranch: reading.baseRefName,
  });
  const comments =
    found === null ? pullRequest.comments : keepAnalyses(pullRequest.comments, found);
  const next = { ...pullRequest, ...patch, comments, syncedAt: now };
  const known = new Set(pullRequest.comments.map(({ id }) => id));
  const news = commentsToAnalyze([next]).filter(({ comment }) => !known.has(comment.id)).length;
  const isSame = comments.length === known.size && comments.every(({ id }) => known.has(id));
  if (Object.keys(patch).length === 0 && isSame) return ok({ pullRequest: next, events: [] });
  const text = {
    type: "pr_lido_do_github",
    verb: `atualizado pelo GitHub${news === 0 ? "" : news === 1 ? ", com 1 comentário novo" : `, com ${news} comentários novos`}`,
  };
  return change(pullRequest, next, patch, text, actor, now);
}
