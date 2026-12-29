import { requireSession, requireYou } from "./actor-rules.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import { RELEASE_STATUS_LABELS } from "./labels.ts";
import type { Actor } from "./model/actor.ts";
import { DEPLOY_STEP_KINDS, type DeployStep } from "./model/deploy-step.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { NewEvent } from "./model/event.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import {
  isInProduction,
  publicationOrder,
  pullRequestsOf,
  releaseStepOrder,
  sameGroup,
} from "./publication.ts";
import { type Missing, ok, type Refusal, type Result, refuse, refuseMissing } from "./result.ts";
import { stateLabel } from "./situation.ts";
import {
  type CheckStepCommand,
  completePrep,
  completeStep,
  confirmStep,
  type StepChange,
  type StepCommand,
  type StepScript,
  stepsOfKind,
  uncheckedSteps,
} from "./step-rules.ts";

export type ReleaseContext = {
  tasks: Task[];
  pullRequests: PullRequest[];
  otherReleases: Release[];
};

export type NewReleaseState = ReleaseContext & { key: string; companyId: string };

export type ReleaseSnapshot = ReleaseContext & {
  release: Release;
  documents: DocumentMeta[];
  steps: DeployStep[];
};

export type ReleaseChange = {
  release: Release;
  steps: DeployStep[];
  changedPullRequests: PullRequest[];
  events: NewEvent[];
};

export type ReleaseCancellation = {
  cancelledKey: string;
  freedTaskKeys: string[];
  events: NewEvent[];
};

export type CreateReleaseCommand = { taskKeys: string[]; title?: string; window?: string };
export type ReleaseTasksCommand = { taskKeys: string[] };
export type ReleaseStepInput = Pick<DeployStep, "kind" | "title"> & { taskKey: string };
export type DefineReleaseStepsCommand = { steps: ReleaseStepInput[] };

type ReleaseRule = {
  from: Release["status"] | null;
  to: Release["status"] | null;
  who: "voce" | "sessao";
  label: string;
};

export const RELEASE_TRANSITIONS = {
  createRelease: { from: null, to: "publicar", who: "voce", label: "Montar lote" },
  addToRelease: { from: "publicar", to: "publicar", who: "voce", label: "Incluir no lote" },
  removeFromRelease: { from: "publicar", to: "publicar", who: "voce", label: "Retirar do lote" },
  defineReleaseSteps: {
    from: "publicar",
    to: "publicar",
    who: "sessao",
    label: "Definir os passos do lote",
  },
  deliverRelease: { from: "publicar", to: "publicado", who: "sessao", label: "Entregar o lote" },
  cancelRelease: { from: "publicar", to: null, who: "voce", label: "Cancelar lote" },
  startReleaseDeploy: {
    from: "publicado",
    to: "subindo",
    who: "voce",
    label: "Iniciar a subida do lote",
  },
  markReleasePrepDone: {
    from: "subindo",
    to: "subindo",
    who: "voce",
    label: "Marcar item de preparo",
  },
  markReleaseStepDone: {
    from: "subindo",
    to: "subindo",
    who: "voce",
    label: "Marcar passo como feito",
  },
  checkReleaseStep: { from: "subindo", to: "subindo", who: "sessao", label: "Conferir passo" },
  closeRelease: { from: "subindo", to: "encerrado", who: "voce", label: "Encerrar lote" },
} as const satisfies Record<string, ReleaseRule>;

export type ReleaseCommandName = keyof typeof RELEASE_TRANSITIONS;

type Entry = { sessionId: string | null; repeated: boolean };

function describeOptions(release: Release): string {
  const rules: ReleaseRule[] = Object.values(RELEASE_TRANSITIONS);
  const buttons = rules
    .filter((rule) => rule.who === "voce" && rule.from === release.status)
    .map((rule) => rule.label);
  const follow = `veja o que falta: flux lote ver ${release.key}`;
  return buttons.length > 0 ? `${follow}. Na tela: ${buttons.join(", ")}.` : follow;
}

function enter(release: Release, name: ReleaseCommandName, actor: Actor): Result<Entry> {
  const rule: ReleaseRule = RELEASE_TRANSITIONS[name];
  let sessionId: string | null = null;
  if (rule.who === "voce") {
    const you = requireYou(actor, rule.label, release.key);
    if (!you.ok) return you;
  } else {
    const session = requireSession(actor, rule.label, GLOBAL_EPIC_KEY);
    if (!session.ok) return session;
    sessionId = session.value;
  }
  if (rule.from === release.status) return ok({ sessionId, repeated: false });
  if (rule.to !== null && rule.to !== rule.from && rule.to === release.status) {
    return ok({ sessionId, repeated: true });
  }
  return refuse(
    "transicao_invalida",
    `${rule.label} não vale agora: ${release.key} está em "${RELEASE_STATUS_LABELS[release.status]}".`,
    describeOptions(release),
  );
}

function unchanged(state: ReleaseSnapshot): Result<ReleaseChange> {
  return ok({ release: state.release, steps: state.steps, changedPullRequests: [], events: [] });
}

function eventOf(
  key: string,
  type: string,
  summary: string,
  before: NewEvent["before"],
  after: NewEvent["after"],
  actor: Actor,
  now: Timestamp,
): NewEvent {
  return {
    at: now,
    actor,
    epicKey: GLOBAL_EPIC_KEY,
    taskKey: null,
    type,
    summary: `${key}: ${summary}`,
    before: before && { releaseKey: key, ...before },
    after: after && { releaseKey: key, ...after },
  };
}

function changeRelease(
  state: ReleaseSnapshot,
  patch: Partial<Release>,
  event: { type: string; summary: string },
  actor: Actor,
  now: Timestamp,
  steps: DeployStep[] = state.steps,
): Result<ReleaseChange> {
  const { release } = state;
  const current: Record<string, unknown> = release;
  const before = Object.fromEntries(Object.keys(patch).map((field) => [field, current[field]]));
  return ok({
    release: { ...release, ...patch },
    steps,
    changedPullRequests: [],
    events: [eventOf(release.key, event.type, event.summary, before, patch, actor, now)],
  });
}

function findTasks(tasks: Task[], keys: string[]): Task[] {
  return keys.flatMap((key) => tasks.find((task) => task.key === key) ?? []);
}

function requireFreeBugs(context: ReleaseContext, keys: string[]): Result<true> {
  const problems = keys.flatMap((key) => {
    const bug = context.tasks.find((task) => task.key === key);
    if (!bug) return [`${key} não foi encontrado`];
    if (bug.type !== "bug" || bug.origin !== "global") return [`${key} não é bug global`];
    if (bug.status !== "done") return [`${key} está em "${stateLabel(bug)}"`];
    const other = context.otherReleases.find(
      (release) => release.status !== "encerrado" && release.taskKeys.includes(key),
    );
    return other ? [`${key} já está no lote ${other.key}`] : [];
  });
  if (problems.length === 0) return ok(true);
  return refuse(
    "bug_fora_do_lote",
    `Só entra em lote bug global aprovado e livre: ${problems.join("; ")}.`,
    "escolha na tela, em Bugs globais, só bugs aprovados que não estejam em outro lote.",
  );
}

export type MissingDependency = { bug: string; key: string };

export function missingDependencies(
  { tasks, pullRequests }: Pick<ReleaseContext, "tasks" | "pullRequests">,
  keys: readonly string[],
): MissingDependency[] {
  const missing: MissingDependency[] = [];
  const reached = [...keys];
  for (const bug of reached) {
    for (const key of tasks.find((task) => task.key === bug)?.dependsOn ?? []) {
      const dependency = tasks.find((task) => task.key === key);
      if (keys.includes(key)) continue;
      if (dependency && isInProduction(dependency, tasks, pullRequests)) continue;
      missing.push({ bug, key });
      if (!reached.includes(key)) reached.push(key);
    }
  }
  return missing;
}

function requireDependencies(context: ReleaseContext, keys: string[]): Result<true> {
  const problems = missingDependencies(context, keys);
  if (problems.length > 0) {
    const missing = [...new Set(problems.map(({ key }) => key))];
    return refuse(
      "dependencia_fora_do_lote",
      `O lote depende de bug que não está em produção nem no lote: ${problems.map(({ bug, key }) => `${bug} depende de ${key}`).join("; ")}.`,
      `inclua também na tela, em Bugs globais: ${missing.join(", ")}.`,
    );
  }
  const ordered = publicationOrder(findTasks(context.tasks, keys));
  return ordered.ok ? ok(true) : ordered;
}

function noBugs(ref: string): Refusal {
  return refuse(
    "lote_sem_bug",
    "O lote precisa de ao menos um bug.",
    `escolha os bugs na tela, em ${ref}.`,
  );
}

export function pullRequestsInRelease({
  release,
  pullRequests,
}: Pick<ReleaseSnapshot, "release" | "pullRequests">): PullRequest[] {
  return pullRequests.filter(
    (pr) =>
      pr.releaseKey === release.key ||
      (pr.releaseKey === null && pr.taskKeys.some((key) => release.taskKeys.includes(key))),
  );
}

export function createRelease(
  state: NewReleaseState,
  command: CreateReleaseCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const you = requireYou(actor, RELEASE_TRANSITIONS.createRelease.label, "Bugs globais");
  if (!you.ok) return you;
  const taskKeys = [...new Set(command.taskKeys)];
  if (taskKeys.length === 0) return noBugs("Bugs globais");
  const free = requireFreeBugs(state, taskKeys);
  if (!free.ok) return free;
  const complete = requireDependencies(state, taskKeys);
  if (!complete.ok) return complete;
  const release: Release = {
    key: state.key,
    companyId: state.companyId,
    title: command.title?.trim() || `Lote ${state.key}`,
    taskKeys,
    status: "publicar",
    window: command.window?.trim() || null,
    createdAt: now,
    closedAt: null,
  };
  return ok({
    release,
    steps: [],
    changedPullRequests: [],
    events: [
      eventOf(
        release.key,
        "lote_criado",
        `lote criado com ${taskKeys.join(", ")}`,
        null,
        { ...release },
        actor,
        now,
      ),
    ],
  });
}

export function addToRelease(
  state: ReleaseSnapshot,
  command: ReleaseTasksCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const { release } = state;
  const entered = enter(release, "addToRelease", actor);
  if (!entered.ok) return entered;
  const added = [...new Set(command.taskKeys)].filter((key) => !release.taskKeys.includes(key));
  if (added.length === 0) return unchanged(state);
  const free = requireFreeBugs(state, added);
  if (!free.ok) return free;
  const taskKeys = [...release.taskKeys, ...added];
  const complete = requireDependencies(state, taskKeys);
  if (!complete.ok) return complete;
  return changeRelease(
    state,
    { taskKeys },
    { type: "lote_bug_incluido", summary: `incluído ${added.join(", ")}` },
    actor,
    now,
  );
}

function releasePullRequests(state: ReleaseSnapshot): PullRequest[] {
  return state.pullRequests.filter((pr) => pr.releaseKey === state.release.key);
}

function availablePullRequests(state: ReleaseSnapshot): PullRequest[] {
  return state.pullRequests.filter(
    (pr) => pr.releaseKey === state.release.key || pr.releaseKey === null,
  );
}

function renumbered(steps: DeployStep[]): DeployStep[] {
  return DEPLOY_STEP_KINDS.flatMap((kind) =>
    stepsOfKind(steps, kind).map((step, index) => ({ ...step, n: index + 1 })),
  );
}

export function removeFromRelease(
  state: ReleaseSnapshot,
  command: ReleaseTasksCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const { release } = state;
  const entered = enter(release, "removeFromRelease", actor);
  if (!entered.ok) return entered;
  const removed = release.taskKeys.filter((key) => command.taskKeys.includes(key));
  if (removed.length === 0) return unchanged(state);
  const withPr = removed.filter((key) =>
    releasePullRequests(state).some((pr) => pr.taskKeys.includes(key)),
  );
  if (withPr.length > 0) {
    return refuse(
      "bug_com_pr",
      `Já há PR registrado neste lote para: ${withPr.join(", ")}.`,
      `publique o lote com ele. Veja na tela, em ${release.key}.`,
    );
  }
  const taskKeys = release.taskKeys.filter((key) => !removed.includes(key));
  if (taskKeys.length === 0) {
    return refuse(
      "lote_sem_bug",
      `${release.key} ficaria sem nenhum bug.`,
      `para desfazer o lote, use "Cancelar lote" na tela, em ${release.key}.`,
    );
  }
  const complete = requireDependencies(state, taskKeys);
  if (!complete.ok) return complete;
  return changeRelease(
    state,
    { taskKeys },
    { type: "lote_bug_retirado", summary: `retirado ${removed.join(", ")}` },
    actor,
    now,
    renumbered(state.steps.filter((step) => !removed.includes(step.taskKey ?? ""))),
  );
}

export function defineReleaseSteps(
  state: ReleaseSnapshot,
  command: DefineReleaseStepsCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const { release } = state;
  const entered = enter(release, "defineReleaseSteps", actor);
  if (!entered.ok) return entered;
  const retry = `corrija e repita: flux subida definir ${release.key} --arquivo passos.json`;
  if (!command.steps.some((step) => step.kind === "passo")) {
    return refuse("sem_passos", `${release.key} precisa de ao menos um passo.`, retry);
  }
  const wrong = command.steps.flatMap((step, index) => {
    if (!step.title.trim()) return [`o item ${index + 1} está sem título`];
    if (release.taskKeys.includes(step.taskKey)) return [];
    return [`"${step.title}" é de ${step.taskKey || "nenhum bug"}, que não está no lote`];
  });
  if (wrong.length > 0) {
    return refuse(
      "passo_sem_dono",
      `Cada passo precisa de título e de um bug do lote: ${wrong.join("; ")}.`,
      retry,
    );
  }

  const byBug: Record<string, ReleaseStepInput[]> = {};
  for (const step of command.steps) {
    byBug[step.taskKey] = [...(byBug[step.taskKey] ?? []), step];
  }
  const ordered = releaseStepOrder(findTasks(state.tasks, release.taskKeys), byBug);
  if (!ordered.ok) return ordered;
  const steps = DEPLOY_STEP_KINDS.flatMap((kind) =>
    ordered.value
      .filter((step) => step.kind === kind)
      .map(
        (step, index): DeployStep => ({
          epicKey: null,
          releaseKey: release.key,
          taskKey: step.taskKey,
          kind,
          n: index + 1,
          title: step.title.trim(),
          doneAt: null,
          checkedAt: null,
          checkedBySessionId: null,
          evidence: null,
        }),
      ),
  );
  const outline = (items: DeployStep[]) =>
    items.map(({ kind, n, title, taskKey }) => ({ kind, n, title, taskKey }));
  if (JSON.stringify(outline(steps)) === JSON.stringify(outline(state.steps))) {
    return unchanged(state);
  }
  return ok({
    release,
    steps,
    changedPullRequests: [],
    events: [
      eventOf(
        release.key,
        "lote_passos_definidos",
        `${stepsOfKind(steps, "passo").length} passos definidos`,
        { steps: outline(state.steps) },
        { steps: outline(steps) },
        actor,
        now,
      ),
    ],
  });
}

function missingApproval({ release, tasks }: ReleaseSnapshot): Missing[] {
  return findTasks(tasks, release.taskKeys)
    .filter((bug) => bug.status !== "done")
    .map((bug) => ({
      what: `aprovar ${bug.key}, que está em "${stateLabel(bug)}"`,
      next: `veja o que falta nele: flux tarefa ver ${bug.key}`,
    }));
}

export function missingForRelease(state: ReleaseSnapshot): Missing[] {
  const { release } = state;
  if (release.status !== "publicar") return [];
  const bugs = findTasks(state.tasks, release.taskKeys);
  const available = availablePullRequests(state);
  const withoutPr = bugs.flatMap((bug): Missing[] => {
    const own = pullRequestsOf(bug, bugs, available);
    const register = (repo: string) =>
      `registre o PR: flux pr registrar ${release.key} --tarefa ${bug.key} --repo ${repo} --url url --branch branch --titulo "título" --arquivo corpo.md`;
    const repos = [...new Set(bug.commits.map((commit) => commit.repo))];
    if (repos.length === 0 && own.length === 0) {
      return [{ what: `PR de ${bug.key}`, next: register("repositorio") }];
    }
    return repos
      .filter((repo) => !own.some((pr) => pr.repo === repo))
      .map((repo) => ({ what: `PR de ${bug.key} em ${repo}`, next: register(repo) }));
  });
  const withoutSteps = bugs.filter(
    (bug) =>
      !bugs.some(
        (other) =>
          sameGroup(bug, other) &&
          state.steps.some((step) => step.kind === "passo" && step.taskKey === other.key),
      ),
  );
  const hasRequest = state.documents.some(
    (document) =>
      document.type === "pedido-aprovacao" &&
      document.releaseKey === release.key &&
      document.versions.length > 0,
  );
  return [
    ...missingApproval(state),
    ...withoutPr,
    ...(hasRequest
      ? []
      : [
          {
            what: "documento Pedido de aprovação do lote",
            next: `escreva o documento: flux doc editar ${release.key} pedido-aprovacao`,
          },
        ]),
    ...withoutSteps.map((bug) => ({
      what: `passos de ${bug.key}`,
      next: `defina os passos: flux subida definir ${release.key} --arquivo passos.json`,
    })),
  ];
}

export function deliverRelease(
  state: ReleaseSnapshot,
  command: { note: string },
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const { release } = state;
  const entered = enter(release, "deliverRelease", actor);
  if (!entered.ok) return entered;
  if (entered.value.repeated) return unchanged(state);
  const missing = missingForRelease(state);
  if (missing.length > 0) {
    return refuseMissing("lote_incompleto", `${release.key} não pode ser entregue.`, missing);
  }
  const note = command.note.trim();
  return changeRelease(
    state,
    { status: "publicado" },
    { type: "lote_entregue", summary: `lote entregue${note ? `: ${note}` : ""}` },
    actor,
    now,
  );
}

export function startReleaseDeploy(
  state: ReleaseSnapshot,
  _command: Record<string, never>,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const entered = enter(state.release, "startReleaseDeploy", actor);
  if (!entered.ok) return entered;
  if (entered.value.repeated) return unchanged(state);
  const missing = missingApproval(state);
  if (missing.length > 0) {
    return refuseMissing(
      "lote_com_bug_devolvido",
      `A subida de ${state.release.key} não pode começar.`,
      missing,
    );
  }
  return changeRelease(
    state,
    { status: "subindo" },
    { type: "lote_subida_iniciada", summary: "subida iniciada" },
    actor,
    now,
  );
}

function scriptOf({ release, steps }: ReleaseSnapshot): StepScript {
  return { ref: release.key, epicKey: GLOBAL_EPIC_KEY, steps };
}

function withStep(state: ReleaseSnapshot, change: Result<StepChange>): Result<ReleaseChange> {
  if (!change.ok) return change;
  const { step, events } = change.value;
  const steps = state.steps.map((item) =>
    item.kind === step.kind && item.n === step.n ? step : item,
  );
  return ok({ release: state.release, steps, changedPullRequests: [], events });
}

export function markReleasePrepDone(
  state: ReleaseSnapshot,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const entered = enter(state.release, "markReleasePrepDone", actor);
  if (!entered.ok) return entered;
  return withStep(state, completePrep(scriptOf(state), command, actor, now));
}

export function markReleaseStepDone(
  state: ReleaseSnapshot,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const entered = enter(state.release, "markReleaseStepDone", actor);
  if (!entered.ok) return entered;
  return withStep(state, completeStep(scriptOf(state), command, actor, now));
}

export function releaseStepsOf(
  bug: Task,
  bugs: readonly Task[],
  steps: DeployStep[],
): DeployStep[] {
  const all = stepsOfKind(steps, "passo");
  const own = all.filter((step) => step.taskKey === bug.key);
  if (own.length > 0) return own;
  return all.filter((step) =>
    bugs.some((other) => other.key === step.taskKey && sameGroup(bug, other)),
  );
}

function isBugDeployed(bug: Task, bugs: Task[], steps: DeployStep[]): boolean {
  const relevant = releaseStepsOf(bug, bugs, steps);
  return relevant.length > 0 && relevant.every((step) => step.checkedAt !== null);
}

function newlyDeployed(state: ReleaseSnapshot, steps: DeployStep[], n: number): PullRequest[] {
  const bugs = findTasks(state.tasks, state.release.taskKeys);
  const checked = stepsOfKind(steps, "passo").find((step) => step.n === n);
  const owner = bugs.find((bug) => bug.key === checked?.taskKey);
  if (!owner) return [];
  return availablePullRequests(state)
    .filter((pr) => pr.state !== "fechado" && pr.state !== "em_producao")
    .filter((pr) => {
      const covered = bugs.filter((bug) => pr.taskKeys.includes(bug.key));
      return (
        covered.some((bug) => sameGroup(bug, owner)) &&
        covered.every((bug) => isBugDeployed(bug, bugs, steps))
      );
    });
}

export function checkReleaseStep(
  state: ReleaseSnapshot,
  command: CheckStepCommand,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const entered = enter(state.release, "checkReleaseStep", actor);
  if (!entered.ok) return entered;
  const sessionId = entered.value.sessionId as string;
  const change = withStep(state, confirmStep(scriptOf(state), command, sessionId, actor, now));
  if (!change.ok || change.value.events.length === 0) return change;
  const deployed = newlyDeployed(state, change.value.steps, command.n);
  return ok({
    ...change.value,
    changedPullRequests: deployed.map((pr) => ({ ...pr, state: "em_producao" })),
    events: [
      ...change.value.events,
      ...deployed.map((pr) =>
        eventOf(
          state.release.key,
          "pr_em_producao",
          `PR ${pr.number ? `#${pr.number}` : pr.title} de ${pr.repo} em produção`,
          { pullRequestId: pr.id, state: pr.state },
          { pullRequestId: pr.id, state: "em_producao" },
          actor,
          now,
        ),
      ),
    ],
  });
}

export function closeRelease(
  state: ReleaseSnapshot,
  _command: Record<string, never>,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseChange> {
  const { release } = state;
  const entered = enter(release, "closeRelease", actor);
  if (!entered.ok) return entered;
  if (entered.value.repeated) return unchanged(state);
  const missing = uncheckedSteps(release.key, state.steps);
  if (missing.length > 0) {
    return refuseMissing("lote_nao_encerravel", `${release.key} não pode ser encerrado.`, missing);
  }
  return changeRelease(
    state,
    { status: "encerrado", closedAt: now },
    { type: "lote_encerrado", summary: "lote encerrado" },
    actor,
    now,
  );
}

export function cancelRelease(
  state: ReleaseSnapshot,
  _command: Record<string, never>,
  actor: Actor,
  now: Timestamp,
): Result<ReleaseCancellation> {
  const { release } = state;
  const entered = enter(release, "cancelRelease", actor);
  if (!entered.ok) return entered;
  const registered = releasePullRequests(state);
  if (registered.length > 0) {
    return refuse(
      "lote_com_pr",
      `${release.key} já tem PR registrado: ${registered.map((pr) => pr.url).join(", ")}.`,
      `siga a publicação do lote na tela, em ${release.key}, ou rode: flux lote ver ${release.key}`,
    );
  }
  return ok({
    cancelledKey: release.key,
    freedTaskKeys: release.taskKeys,
    events: [
      eventOf(
        release.key,
        "lote_cancelado",
        `lote cancelado; livres: ${release.taskKeys.join(", ")}`,
        { ...release },
        null,
        actor,
        now,
      ),
    ],
  });
}
