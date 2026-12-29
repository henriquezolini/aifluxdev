import { requireSession, requireYou } from "./actor-rules.ts";
import { canClaimGlobalBug, isOpenEpicBug } from "./bug-rules.ts";
import { isMeaningfulEvidence, requireEvidence } from "./evidence.ts";
import { checkGitFacts, checkTaskBranch, type GitFacts } from "./git-rules.ts";
import { PHASE_LABELS } from "./labels.ts";
import type { Actor } from "./model/actor.ts";
import type { BugFields } from "./model/bug.ts";
import type { Company } from "./model/company.ts";
import type { Criterion, CriterionInput } from "./model/criterion.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Pendency } from "./model/pendency.ts";
import { commitHashSchema, type Timestamp } from "./model/shared.ts";
import type { Task, TaskFields, TaskInput, TaskStatus, TaskTarget } from "./model/task.ts";
import { holdsTask } from "./pendency-rules.ts";
import { hasDeployGuide } from "./publication.ts";
import { ok, type Refusal, type Result, refuse } from "./result.ts";
import { stateLabel } from "./situation.ts";

export type TaskState = {
  task: Task;
  epic: Epic;
  company: Company;
  dependencies: Task[];
  sessionTasks: Task[];
  pendencies: Pendency[];
  documents: DocumentMeta[];
  groupTasks: Task[];
  gitFacts: GitFacts[];
};

export type NewTaskState = { epic: Epic; key: string; order: number };
export type TaskChange = { task: Task; events: NewEvent[] };

export type ClaimCommand = { forceReason?: string; agent?: string };
export type ResumeCommand = { agent?: string };
export type CheckCriterionCommand = { n: number; evidence: string };
export type UncheckCriterionCommand = { n: number };
export type RecordTargetCommand = TaskTarget;
export type RecordCommitCommand = { repo?: string; hash: string; message: string };
export type DeliverCommand = { note: string; noCommitReason?: string };
export type BlockCommand = { reason: string; dependsOnYou?: boolean; pendencyKey?: string };
export type ReasonCommand = { reason: string };
export type VerifyCommand =
  | { result: "aprovar"; evidence: string }
  | {
      result: "reprovar";
      reason: string;
      hasDefect?: boolean;
      bugKey?: string;
      criteria?: number[];
    };
export type ApproveCommand = { reason?: string };

type TransitionRule = {
  from: readonly TaskStatus[];
  to: TaskStatus | null;
  who: "voce" | "sessao" | "dona" | "conferente";
  how: string;
};

export const TASK_TRANSITIONS = {
  claim: { from: ["todo"], to: "doing", who: "sessao", how: "flux assumir T" },
  checkCriterion: {
    from: ["doing"],
    to: null,
    who: "dona",
    how: 'flux criterio T n --evidencia "..."',
  },
  uncheckCriterion: {
    from: ["doing"],
    to: null,
    who: "dona",
    how: "flux criterio T n --desmarcar",
  },
  recordTarget: {
    from: ["doing"],
    to: null,
    who: "dona",
    how: "flux tarefa registrar T --repo repositorio --branch branch",
  },
  recordCommit: {
    from: ["doing"],
    to: null,
    who: "dona",
    how: "flux tarefa registrar T --commit hash",
  },
  deliver: { from: ["doing"], to: "review", who: "dona", how: 'flux entregar T "nota"' },
  block: { from: ["doing"], to: "blocked", who: "dona", how: 'flux bloquear T "motivo"' },
  resume: { from: ["blocked"], to: "doing", who: "sessao", how: "flux retomar T" },
  release: {
    from: ["doing", "blocked"],
    to: "todo",
    who: "dona",
    how: 'flux soltar T "motivo"',
  },
  verifyApprove: {
    from: ["review"],
    to: "verified",
    who: "conferente",
    how: 'flux conferir T aprovar "evidência"',
  },
  verifyReject: {
    from: ["review"],
    to: "todo",
    who: "conferente",
    how: 'flux conferir T reprovar "motivo" --bug B-n',
  },
  approve: { from: ["review", "verified"], to: "done", who: "voce", how: "Aprovar" },
  sendBack: { from: ["review", "verified", "done"], to: "todo", who: "voce", how: "Devolver" },
  discard: {
    from: ["todo", "doing", "blocked", "review", "verified"],
    to: "discarded",
    who: "voce",
    how: "Descartar",
  },
  restore: { from: ["discarded"], to: "todo", who: "voce", how: "Restaurar" },
} as const satisfies Record<string, TransitionRule>;

export type TaskCommandName = keyof typeof TASK_TRANSITIONS;

const ACTION_LABELS: Record<TaskCommandName, string> = {
  claim: "Assumir tarefa",
  checkCriterion: "Marcar critério",
  uncheckCriterion: "Desmarcar critério",
  recordTarget: "Registrar branch",
  recordCommit: "Registrar commit",
  deliver: "Entregar tarefa",
  block: "Bloquear tarefa",
  resume: "Retomar tarefa",
  release: "Soltar tarefa",
  verifyApprove: "Conferir tarefa",
  verifyReject: "Conferir tarefa",
  approve: "Aprovar tarefa",
  sendBack: "Devolver tarefa",
  discard: "Descartar tarefa",
  restore: "Restaurar tarefa",
};

function describeTransitions(task: Task): string {
  const rules: TransitionRule[] = Object.values(TASK_TRANSITIONS);
  const available = rules.filter((rule) => rule.from.includes(task.status));
  const commands = available
    .filter((rule) => rule.who !== "voce")
    .map((rule) => rule.how.replace(" T", ` ${task.key}`));
  const buttons = available.filter((rule) => rule.who === "voce").map((rule) => rule.how);
  const parts = [
    ...(commands.length > 0 ? [`pelo comando: ${commands.join("; ")}`] : []),
    `na tela: ${buttons.join(", ")}`,
  ];
  return `de "${stateLabel(task)}", as opções são ${parts.join(". Ou ")}.`;
}

export function sessionsThatWorked(task: Task): Set<string> {
  const checkers = task.criteria.map((criterion) => criterion.checkedBySessionId);
  return new Set(
    [...task.workedSessionIds, task.ownerSessionId, task.deliveredBySessionId, ...checkers].filter(
      (id) => id !== null,
    ),
  );
}

export function notOwner(task: Task): Refusal {
  if (task.status === "blocked") {
    return refuse(
      "tarefa_de_outra_sessao",
      `${task.key} foi bloqueada por outra sessão.`,
      `para continuar nela, rode: flux retomar ${task.key}`,
    );
  }
  if (task.status === "review") {
    return refuse(
      "tarefa_de_outra_sessao",
      `${task.key} já foi entregue por outra sessão.`,
      `para conferir, rode: flux conferir ${task.key} aprovar "evidência"`,
    );
  }
  return refuse(
    "tarefa_de_outra_sessao",
    `${task.key} está em andamento em outra sessão.`,
    `se a outra conversa parou, rode: flux assumir ${task.key} --forcar "motivo"`,
  );
}

type Running = Pick<Task, "status" | "ownerSessionId" | "agent">;

export function runningTasks<T extends Running>(
  sessionId: string | null,
  tasks: readonly T[],
): T[] {
  if (sessionId === null) return [];
  return tasks
    .filter((task) => task.status === "doing" && task.ownerSessionId === sessionId)
    .sort((a, b) => Number(a.agent !== null) - Number(b.agent !== null));
}

export const withAgent = ({ agent }: Pick<Task, "agent">): string =>
  agent === null ? "" : ` com o agente ${agent}`;

export function keysWithAgents(tasks: readonly Pick<Task, "key" | "agent">[]): string {
  return inWords(
    tasks.map(({ key, agent }) => (agent === null ? key : `${key} (agente ${agent})`)),
  );
}

export type OnlyTask = Pick<TaskState, "task">;
type Gate = { sessionId: string | null; repeated: boolean };

function enter(state: OnlyTask, name: TaskCommandName, actor: Actor): Result<Gate> {
  const { task } = state;
  const rule: TransitionRule = TASK_TRANSITIONS[name];
  let sessionId: string | null = null;
  if (rule.who === "voce") {
    const you = requireYou(actor, ACTION_LABELS[name], task.key);
    if (!you.ok) return you;
  } else {
    const session = requireSession(actor, ACTION_LABELS[name], task.epicKey);
    if (!session.ok) return session;
    sessionId = session.value;
  }

  const repeated = task.status === rule.to;
  if (!repeated && !rule.from.includes(task.status)) {
    return refuse(
      "transicao_invalida",
      `${ACTION_LABELS[name]} não vale para ${task.key}, que está em "${stateLabel(task)}".`,
      describeTransitions(task),
    );
  }

  if (rule.who === "dona" && task.status !== "todo") {
    const owner = task.status === "review" ? task.deliveredBySessionId : task.ownerSessionId;
    if (owner !== sessionId) return notOwner(task);
  }
  if (rule.who === "conferente" && sessionId !== null && sessionsThatWorked(task).has(sessionId)) {
    return refuse(
      "conferente_trabalhou",
      `esta sessão trabalhou na ${task.key}. Quem confere não pode ser quem implementou.`,
      `peça para abrir uma conversa nova e digitar /flux:seguir ${task.epicKey}`,
    );
  }
  return ok({ sessionId, repeated });
}

function unchanged(task: Task): Result<TaskChange> {
  return ok({ task, events: [] });
}

export function changeTask(
  task: Task,
  patch: Partial<TaskFields> & Partial<BugFields>,
  event: { type: string; summary: string },
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const current: Record<string, unknown> = task;
  const before = Object.fromEntries(Object.keys(patch).map((field) => [field, current[field]]));
  return ok({
    task: { ...task, ...patch, version: task.version + 1 } as Task,
    events: [
      { at: now, actor, epicKey: task.epicKey, taskKey: task.key, ...event, before, after: patch },
    ],
  });
}

function reasonRequired(message: string, next: string): Refusal {
  return refuse("motivo_obrigatorio", message, next);
}

function withWorker(task: Task, sessionId: string): string[] {
  return task.workedSessionIds.includes(sessionId)
    ? task.workedSessionIds
    : [...task.workedSessionIds, sessionId];
}

function inWords(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

const numbered = (items: readonly number[]): string => inWords(items.map((n) => `#${n}`));

export function prepareCriteria(
  title: string,
  criteria: CriterionInput[],
  actor: Actor,
): Result<Criterion[]> {
  if (actor.kind === "sessao" && criteria.length === 0) {
    return refuse(
      "criterio_obrigatorio",
      `"${title}" precisa de ao menos um critério.`,
      "inclua o critério no arquivo e repita. O formato está em: flux tarefa esquema",
    );
  }
  const items = criteria.map(({ text, howToVerify = "" }) => ({
    text: text.trim(),
    howToVerify: howToVerify.trim(),
  }));
  const incomplete = items.flatMap(({ text, howToVerify }, index) =>
    text && howToVerify ? [] : [index + 1],
  );
  if (incomplete.length > 0) {
    return refuse(
      "criterio_sem_verificacao",
      `Em "${title}", falta o texto ou como verificar nos critérios: ${numbered(incomplete)}.`,
      "preencha texto e comoVerificar no arquivo e repita. O formato está em: flux tarefa esquema",
    );
  }
  return ok(
    items.map((item, index) => ({
      ...item,
      n: index + 1,
      checked: false,
      evidence: null,
      checkedBySessionId: null,
      checkedAt: null,
    })),
  );
}

export function createTask(
  state: NewTaskState,
  input: TaskInput,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const { epic, key, order } = state;
  if (actor.kind === "sistema") {
    return refuse(
      "autor_nao_permitido",
      "Tarefa é criada por uma sessão ou por quem usa o painel.",
      `abra o Claude Code na pasta da empresa e digite /flux:seguir ${epic.key}`,
    );
  }
  if (epic.kind === "global" && input.type !== "bug") {
    return refuse(
      "epico_global_so_bug",
      `${epic.key} só recebe bugs.`,
      `registre como bug: flux bug criar ${epic.key} --arquivo bug.json`,
    );
  }
  if (epic.phase === "encerrado") {
    return refuse(
      "epico_encerrado",
      `${epic.key} está encerrado e não recebe trabalho novo.`,
      `peça para reabrir o ${epic.key} na tela, ou registre um bug global: flux bug criar --arquivo bug.json`,
    );
  }
  if (input.type === "etapa" && epic.phase === "conferir") {
    return refuse(
      "fase_sem_trabalho_novo",
      `${epic.key} está em ${PHASE_LABELS[epic.phase]} e não recebe etapa nova.`,
      `registre como bug: flux bug criar ${epic.key} --arquivo bug.json. Ou como pendência: flux pendencia criar ${epic.key} --arquivo pendencia.json`,
    );
  }
  if (input.type === "etapa" && (epic.phase === "publicar" || epic.phase === "subir")) {
    return refuse(
      "fase_sem_trabalho_novo",
      `${epic.key} está em ${PHASE_LABELS[epic.phase]} e não recebe etapa nova.`,
      `volte o épico: flux fase voltar ${epic.key} "motivo". Se a subida já começou, "Voltar para execução" é na tela.`,
    );
  }
  const prepared = prepareCriteria(input.title, input.criteria, actor);
  if (!prepared.ok) return prepared;

  const { criteria: _, ...fields } = input;
  const base = {
    key,
    epicKey: epic.key,
    status: "todo" as const,
    order,
    criteria: prepared.value,
    commits: [],
    blockedReason: null,
    ownerSessionId: null,
    agent: null,
    workedSessionIds: [],
    deliveredBySessionId: null,
    deliveryNote: null,
    version: 1,
  };
  const task: Task =
    fields.type === "bug"
      ? {
          ...fields,
          ...base,
          isFinalValidation: false,
          origin: epic.kind === "global" ? "global" : "epico",
          queued: false,
        }
      : { ...fields, ...base };
  return ok({
    task,
    events: [
      {
        at: now,
        actor,
        epicKey: epic.key,
        taskKey: key,
        type: "tarefa_criada",
        summary: `${key} criada: ${task.title}`,
        before: null,
        after: { ...task },
      },
    ],
  });
}

function requireExecution(epic: Epic): Result<true> {
  if (epic.kind === "global" || epic.phase === "executar") return ok(true);
  const code = "fase_nao_executa";
  const message = `${epic.key} está em ${PHASE_LABELS[epic.phase]}, e tarefa só anda em Executar.`;
  if (epic.phase === "publicar" || epic.phase === "subir") {
    return refuse(
      code,
      message,
      `volte o épico: flux fase voltar ${epic.key} "motivo". Se a subida já começou, "Voltar para execução" é na tela.`,
    );
  }
  if (epic.phase === "encerrado") {
    return refuse(code, message, `peça para reabrir o ${epic.key} na tela.`);
  }
  return refuse(code, message, `siga a fase atual: flux proximo ${epic.key}`);
}

function requireFree(state: TaskState, sessionId: string, agent: string | null): Result<true> {
  const { key } = state.task;
  const current = runningTasks(sessionId, state.sessionTasks).find(
    (task) => task.agent === agent && task.key !== key,
  );
  if (!current) return ok(true);
  if (agent !== null) {
    return refuse(
      "agente_ocupado",
      `O agente ${agent} já tem ${current.key} em andamento.`,
      `cada agente tem uma tarefa por vez. Termine a dele (flux entregar ${current.key} "nota") ou lance outro agente, com outro nome: flux assumir ${key} --agente nome`,
    );
  }
  return refuse(
    "sessao_ocupada",
    `Esta sessão já tem ${current.key} em andamento.`,
    `termine ou solte antes: flux entregar ${current.key} "nota" ou flux soltar ${current.key} "motivo". Se ${key} é de um agente que você lançou, rode: flux assumir ${key} --agente nome`,
  );
}

function handOver(
  state: TaskState,
  sessionId: string,
  agent: string | null,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const { task } = state;
  if (agent === null || agent === task.agent) return unchanged(task);
  const free = requireFree(state, sessionId, agent);
  if (!free.ok) return free;
  return changeTask(
    task,
    { agent },
    { type: "tarefa_passada_a_agente", summary: `${task.key} agora${withAgent({ agent })}` },
    actor,
    now,
  );
}

const DEPENDENCY_READY: readonly TaskStatus[] = ["review", "verified", "done"];

type Ranked = Pick<Task, "key" | "status">;

export function unreadyDependencies(
  { dependsOn }: Pick<Task, "dependsOn">,
  tasks: readonly Ranked[],
): string[] {
  return dependsOn.filter((key) => {
    const dependency = tasks.find((other) => other.key === key);
    return dependency === undefined || !DEPENDENCY_READY.includes(dependency.status);
  });
}

export const areDependenciesReady = (
  task: Pick<Task, "dependsOn">,
  tasks: readonly Ranked[],
): boolean => unreadyDependencies(task, tasks).length === 0;

function requireDependencies(state: TaskState): Result<true> {
  const pending = state.task.dependsOn.flatMap((key) => {
    const dependency = state.dependencies.find((task) => task.key === key);
    if (!dependency) return [{ key, label: "não encontrada" }];
    if (DEPENDENCY_READY.includes(dependency.status)) return [];
    return [{ key, label: stateLabel(dependency) }];
  });
  const first = pending[0];
  if (!first) return ok(true);
  const list = pending.map(({ key, label }) => `${key} (${label})`).join(", ");
  return refuse(
    "dependencias_pendentes",
    `${state.task.key} depende de tarefa ainda não entregue: ${list}.`,
    `veja a dependência: flux tarefa ver ${first.key}. Outras tarefas: flux tarefa listar ${state.task.epicKey} --status todo`,
  );
}

export function claim(
  state: TaskState,
  command: ClaimCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "claim", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const sessionId = gate.value.sessionId as string;
  const forceReason = command.forceReason?.trim();
  const agent = command.agent ?? null;
  if (gate.value.repeated) {
    if (task.ownerSessionId === sessionId) return handOver(state, sessionId, agent, actor, now);
    if (!forceReason) return notOwner(task);
  }
  const free = requireFree(state, sessionId, agent);
  if (!free.ok) return free;
  const execution = requireExecution(state.epic);
  if (!execution.ok) return execution;
  if (task.type === "bug" && task.origin === "global") {
    const claimable = canClaimGlobalBug(task, state.company);
    if (!claimable.ok) return claimable;
  }
  const dependencies = requireDependencies(state);
  if (!dependencies.ok) return dependencies;

  return changeTask(
    task,
    {
      status: "doing",
      ownerSessionId: sessionId,
      agent,
      workedSessionIds: withWorker(task, sessionId),
    },
    gate.value.repeated
      ? {
          type: "tarefa_assumida_a_forca",
          summary: `${task.key} assumida de outra sessão${withAgent({ agent })}: ${forceReason}`,
        }
      : { type: "tarefa_assumida", summary: `${task.key} em andamento${withAgent({ agent })}` },
    actor,
    now,
  );
}

function findCriterion(task: Task, n: number): Result<Criterion> {
  const criterion = task.criteria.find((item) => item.n === n);
  if (criterion) return ok(criterion);
  return refuse(
    "criterio_inexistente",
    `${task.key} não tem o critério #${n}.`,
    `veja os critérios: flux tarefa ver ${task.key}`,
  );
}

function clearCriteria(task: Task, numbers: number[]): Criterion[] {
  return task.criteria.map((criterion) =>
    numbers.includes(criterion.n)
      ? { ...criterion, checked: false, evidence: null, checkedBySessionId: null, checkedAt: null }
      : criterion,
  );
}

export function checkCriterion(
  state: TaskState,
  command: CheckCriterionCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "checkCriterion", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const found = findCriterion(task, command.n);
  if (!found.ok) return found;
  const evidence = requireEvidence(
    command.evidence,
    `flux criterio ${task.key} ${command.n} --evidencia`,
  );
  if (!evidence.ok) return evidence;
  if (found.value.checked && found.value.evidence === evidence.value) return unchanged(task);
  return changeTask(
    task,
    {
      criteria: task.criteria.map((criterion) =>
        criterion.n === command.n
          ? {
              ...criterion,
              checked: true,
              evidence: evidence.value,
              checkedBySessionId: gate.value.sessionId,
              checkedAt: now,
            }
          : criterion,
      ),
    },
    { type: "criterio_marcado", summary: `${task.key} #${command.n} marcado` },
    actor,
    now,
  );
}

export function uncheckCriterion(
  state: TaskState,
  command: UncheckCriterionCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "uncheckCriterion", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const found = findCriterion(task, command.n);
  if (!found.ok) return found;
  if (!found.value.checked) return unchanged(task);
  return changeTask(
    task,
    { criteria: clearCriteria(task, [command.n]) },
    { type: "criterio_desmarcado", summary: `${task.key} #${command.n} desmarcado` },
    actor,
    now,
  );
}

const NOT_IN_GIT = " (não conferido no git)";

export function recordTarget(
  state: TaskState,
  command: RecordTargetCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "recordTarget", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const target = { repo: command.repo.trim(), branch: command.branch.trim() };
  if (!target.repo || !target.branch) {
    return refuse(
      "repositorio_e_branch_obrigatorios",
      `Registrar em ${task.key} exige o repositório e a branch.`,
      `informe os dois: flux tarefa registrar ${task.key} --repo repositorio --branch branch`,
    );
  }
  if (task.targets.some((item) => item.repo === target.repo && item.branch === target.branch)) {
    return unchanged(task);
  }
  const named = checkTaskBranch(target.branch, task, state.epic, state.company);
  if (!named.ok) return named;
  const git = checkGitFacts({ key: task.key, targets: [target], commits: [] }, state.gitFacts);
  if (!git.ok) return git;
  return changeTask(
    task,
    { targets: [...task.targets, target] },
    {
      type: "branch_registrada",
      summary: `${task.key}: branch ${target.branch} em ${target.repo}${git.value.verifiedInGit ? "" : NOT_IN_GIT}`,
    },
    actor,
    now,
  );
}

export function recordCommit(
  state: TaskState,
  command: RecordCommitCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "recordCommit", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const repos = [...new Set(task.targets.map((target) => target.repo))];
  if (repos.length === 0) {
    return refuse(
      "sem_repositorio",
      `${task.key} ainda não tem repositório e branch registrados.`,
      `registre antes: flux tarefa registrar ${task.key} --repo repositorio --branch branch`,
    );
  }
  const repo = command.repo ?? (repos.length === 1 ? repos[0] : undefined);
  if (repo === undefined || !repos.includes(repo)) {
    return refuse(
      "repositorio_invalido",
      repo === undefined
        ? `${task.key} tem mais de um repositório: ${repos.join(", ")}.`
        : `${repo} não está entre os repositórios de ${task.key}: ${repos.join(", ")}.`,
      `informe um deles: flux tarefa registrar ${task.key} --commit ${command.hash} --repo ${repos[0]}`,
    );
  }
  if (!commitHashSchema.safeParse(command.hash).success) {
    return refuse(
      "commit_invalido",
      `"${command.hash}" não é um hash de commit.`,
      `use o hash mostrado por git log: flux tarefa registrar ${task.key} --commit hash --repo ${repo}`,
    );
  }
  if (task.commits.some((commit) => commit.repo === repo && commit.hash === command.hash)) {
    return unchanged(task);
  }
  const commit = { repo, hash: command.hash, message: command.message };
  const git = checkGitFacts({ key: task.key, targets: [], commits: [commit] }, state.gitFacts);
  if (!git.ok) return git;
  return changeTask(
    task,
    { commits: [...task.commits, commit] },
    {
      type: "commit_registrado",
      summary: `${task.key}: commit ${command.hash.slice(0, 7)} em ${repo}${git.value.verifiedInGit ? "" : NOT_IN_GIT}`,
    },
    actor,
    now,
  );
}

function requireDeployGuide(state: TaskState): Result<true> {
  const { task } = state;
  if (task.type !== "bug" || task.origin !== "global") return ok(true);
  if (hasDeployGuide(task, state.groupTasks, state.documents)) return ok(true);
  return refuse(
    "roteiro_obrigatorio",
    `${task.key} é um bug global e ainda não tem roteiro de deploy${task.group ? `, nem outro bug do grupo ${task.group}` : ""}.`,
    `escreva o roteiro: flux doc editar ${task.epicKey} roteiro-deploy --tarefa ${task.key}`,
  );
}

function requireGit(state: TaskState): Result<{ verifiedInGit: boolean }> {
  for (const { branch } of state.task.targets) {
    const named = checkTaskBranch(branch, state.task, state.epic, state.company);
    if (!named.ok) return named;
  }
  return checkGitFacts(state.task, state.gitFacts);
}

export function deliver(
  state: TaskState,
  command: DeliverCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "deliver", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);

  const pending = task.criteria
    .filter((criterion) => !criterion.checked || !isMeaningfulEvidence(criterion.evidence ?? ""))
    .map((criterion) => criterion.n);
  if (pending.length > 0) {
    const noun = pending.length === 1 ? "critério" : "critérios";
    return refuse(
      "criterios_pendentes",
      `${task.key} tem ${pending.length} ${noun} sem marcar: ${numbered(pending)}.`,
      `valide cada um e rode: flux criterio ${task.key} ${pending[0]} --evidencia "..."`,
    );
  }
  const note = command.note.trim();
  if (!note) {
    return refuse(
      "nota_obrigatoria",
      `A entrega de ${task.key} precisa de uma nota.`,
      `diga o que ficou pronto: flux entregar ${task.key} "nota"`,
    );
  }
  const noCommitReason = command.noCommitReason?.trim();
  const missingRepos = [...new Set(task.targets.map((target) => target.repo))].filter(
    (repo) => !task.commits.some((commit) => commit.repo === repo),
  );
  if (missingRepos.length > 0 && !noCommitReason) {
    return refuse(
      "commit_pendente",
      `${task.key} não tem commit registrado em: ${missingRepos.join(", ")}.`,
      `registre: flux tarefa registrar ${task.key} --commit hash --repo ${missingRepos[0]}. Sem commit: flux entregar ${task.key} "nota" --sem-commit "motivo"`,
    );
  }
  const git = requireGit(state);
  if (!git.ok) return git;
  const guide = requireDeployGuide(state);
  if (!guide.ok) return guide;
  const separator = /\p{Sentence_Terminal}["')\]]*$/u.test(note) ? " " : ". ";
  const withoutCommit = missingRepos.length > 0 ? `${separator}Sem commit: ${noCommitReason}` : "";
  return changeTask(
    task,
    {
      status: "review",
      ownerSessionId: null,
      deliveredBySessionId: gate.value.sessionId,
      deliveryNote: `${note}${withoutCommit}`,
    },
    {
      type: "tarefa_entregue",
      summary: `${task.key} entregue: ${note}${withoutCommit}${git.value.verifiedInGit ? "" : NOT_IN_GIT}`,
    },
    actor,
    now,
  );
}

export function block(
  state: TaskState,
  command: BlockCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "block", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const reason = command.reason.trim();
  if (!reason) {
    return reasonRequired(
      `Bloquear ${task.key} exige o motivo.`,
      `diga o que impede: flux bloquear ${task.key} "motivo"`,
    );
  }
  const linked = state.pendencies.filter((pendency) => holdsTask(pendency, task.key));
  const isLinked = command.pendencyKey
    ? linked.some((pendency) => pendency.key === command.pendencyKey)
    : linked.length > 0;
  if ((command.dependsOnYou || command.pendencyKey) && !isLinked) {
    return refuse(
      "pendencia_obrigatoria",
      command.pendencyKey
        ? `${command.pendencyKey} não é uma pendência aberta que segura ${task.key}.`
        : `O bloqueio de ${task.key} depende de uma resposta, e não há pendência ligada a ela.`,
      `crie com escopo "tarefa" e ref ${task.key}: flux pendencia criar ${task.epicKey} --arquivo pendencia.json. Depois: flux bloquear ${task.key} "motivo" --pendencia P-n`,
    );
  }
  const suffix = command.pendencyKey ? ` (${command.pendencyKey})` : "";
  return changeTask(
    task,
    { status: "blocked", blockedReason: reason },
    { type: "tarefa_bloqueada", summary: `${task.key} bloqueada: ${reason}${suffix}` },
    actor,
    now,
  );
}

export function resume(
  state: TaskState,
  command: ResumeCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "resume", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  const sessionId = gate.value.sessionId as string;
  const isOwn = task.ownerSessionId === sessionId;
  if (gate.value.repeated) {
    return isOwn ? handOver(state, sessionId, command.agent ?? null, actor, now) : notOwner(task);
  }
  const agent = command.agent ?? (isOwn ? task.agent : null);
  const free = requireFree(state, sessionId, agent);
  if (!free.ok) return free;
  const execution = requireExecution(state.epic);
  if (!execution.ok) return execution;
  return changeTask(
    task,
    {
      status: "doing",
      blockedReason: null,
      ownerSessionId: sessionId,
      agent,
      workedSessionIds: withWorker(task, sessionId),
    },
    { type: "tarefa_retomada", summary: `${task.key} retomada${withAgent({ agent })}` },
    actor,
    now,
  );
}

export function release(
  state: TaskState,
  command: ReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "release", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const reason = command.reason.trim();
  if (!reason) {
    return reasonRequired(
      `Soltar ${task.key} exige o motivo.`,
      `diga por que parou: flux soltar ${task.key} "motivo"`,
    );
  }
  return changeTask(
    task,
    { status: "todo", ownerSessionId: null, agent: null, blockedReason: null },
    { type: "tarefa_solta", summary: `${task.key} solta: ${reason}` },
    actor,
    now,
  );
}

export function verify(
  state: TaskState,
  command: VerifyCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const approving = command.result === "aprovar";
  const { task, epic } = state;
  const isAlreadyFixed =
    approving && task.status === "todo" && isOpenEpicBug(task) && epic.phase === "conferir";
  const gate = enter(
    isAlreadyFixed ? { task: { ...task, status: "review" } } : state,
    approving ? "verifyApprove" : "verifyReject",
    actor,
  );
  if (!gate.ok) return gate;
  if (gate.value.repeated) return unchanged(task);

  if (command.result === "aprovar") {
    const evidence = requireEvidence(command.evidence, `flux conferir ${task.key} aprovar`);
    if (!evidence.ok) return evidence;
    if (isAlreadyFixed) {
      return changeTask(
        task,
        {
          status: "verified",
          criteria: task.criteria.map((criterion) => ({
            ...criterion,
            checked: true,
            evidence: evidence.value,
            checkedBySessionId: gate.value.sessionId,
            checkedAt: now,
          })),
        },
        {
          type: "tarefa_conferida",
          summary: `${task.key} conferida, já corrigida na branch: ${evidence.value}`,
        },
        actor,
        now,
      );
    }
    return changeTask(
      task,
      { status: "verified" },
      { type: "tarefa_conferida", summary: `${task.key} conferida: ${evidence.value}` },
      actor,
      now,
    );
  }

  const reason = command.reason.trim();
  if (!reason) {
    return reasonRequired(
      `Reprovar ${task.key} exige o motivo.`,
      `diga o que falhou: flux conferir ${task.key} reprovar "motivo"`,
    );
  }
  if (command.hasDefect === undefined && !command.bugKey?.trim()) {
    return refuse(
      "defeito_nao_dito",
      `Falta dizer se ${task.key} tem defeito.`,
      `se tem, registre: flux bug criar ${task.epicKey} --arquivo bug.json, e repita com --bug B-n. Se não tem, rode: flux conferir ${task.key} reprovar "motivo" --sem-defeito`,
    );
  }
  if (command.hasDefect && !command.bugKey?.trim()) {
    return refuse(
      "bug_obrigatorio",
      `${task.key} foi reprovada por defeito, e o bug não foi informado.`,
      `registre: flux bug criar ${task.epicKey} --arquivo bug.json. Depois: flux conferir ${task.key} reprovar "motivo" --bug B-n`,
    );
  }
  const cited = command.criteria ?? [];
  for (const n of cited) {
    const found = findCriterion(task, n);
    if (!found.ok) return found;
  }
  const suffix = ` (${command.bugKey ? command.bugKey : "sem defeito"})`;
  return changeTask(
    task,
    { status: "todo", agent: null, criteria: clearCriteria(task, cited) },
    { type: "tarefa_reprovada", summary: `${task.key} reprovada: ${reason}${suffix}` },
    actor,
    now,
  );
}

export function approve(
  state: OnlyTask,
  command: ApproveCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "approve", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const reason = command.reason?.trim();
  if (task.status === "review" && !reason) {
    return reasonRequired(
      `${task.key} ainda não foi conferida. Aprovar sem conferência exige o motivo.`,
      `escreva o motivo na tela, em ${task.key}, ou espere a conferência.`,
    );
  }
  return changeTask(
    task,
    { status: "done" },
    task.status === "review"
      ? {
          type: "tarefa_aprovada_sem_conferencia",
          summary: `${task.key} aprovada sem conferência: ${reason}`,
        }
      : { type: "tarefa_aprovada", summary: `${task.key} aprovada` },
    actor,
    now,
  );
}

function requireReturnPlace(task: Task, epic: Epic): Result<true> {
  if (epic.kind === "global") return ok(true);
  const isClosed = epic.phase === "encerrado";
  if (!isClosed && epic.phase !== "publicar" && epic.phase !== "subir") return ok(true);
  return refuse(
    "fase_nao_executa",
    `${epic.key} está em ${PHASE_LABELS[epic.phase]}, e ninguém poderia assumir ${task.key} de volta.`,
    isClosed
      ? `antes, use "Reabrir" na tela, em ${epic.key}.`
      : `antes, use "Voltar para execução" na tela, em ${epic.key}.`,
  );
}

export function sendBack(
  state: Pick<TaskState, "task" | "epic">,
  command: ReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "sendBack", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const place = requireReturnPlace(task, state.epic);
  if (!place.ok) return place;
  const reason = command.reason.trim();
  if (!reason) {
    return reasonRequired(
      `Devolver ${task.key} exige o motivo.`,
      `escreva o motivo na tela, em ${task.key}.`,
    );
  }
  return changeTask(
    task,
    { status: "todo", agent: null },
    { type: "tarefa_devolvida", summary: `${task.key} devolvida: ${reason}` },
    actor,
    now,
  );
}

export function discard(
  state: OnlyTask,
  command: ReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "discard", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const reason = command.reason.trim();
  if (!reason) {
    return reasonRequired(
      `Descartar ${task.key} exige o motivo.`,
      `escreva o motivo na tela, em ${task.key}.`,
    );
  }
  return changeTask(
    task,
    { status: "discarded", ownerSessionId: null, agent: null, blockedReason: null },
    { type: "tarefa_descartada", summary: `${task.key} descartada: ${reason}` },
    actor,
    now,
  );
}

export function restore(
  state: Pick<TaskState, "task" | "epic">,
  _command: Record<string, never>,
  actor: Actor,
  now: Timestamp,
): Result<TaskChange> {
  const gate = enter(state, "restore", actor);
  if (!gate.ok) return gate;
  const { task } = state;
  if (gate.value.repeated) return unchanged(task);
  const place = requireReturnPlace(task, state.epic);
  if (!place.ok) return place;
  return changeTask(
    task,
    { status: "todo" },
    { type: "tarefa_restaurada", summary: `${task.key} restaurada` },
    actor,
    now,
  );
}
