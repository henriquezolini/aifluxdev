import { requireSession, requireYou } from "./actor-rules.ts";
import { holdsDelivery, isBlocking, isOpenEpicBug, isOpenTask } from "./bug-rules.ts";
import { DOC_TYPE_LABELS, PHASE_LABELS, VERDICT_LABELS } from "./labels.ts";
import type { Actor } from "./model/actor.ts";
import { DEPLOY_STEP_KINDS, type DeployStep } from "./model/deploy-step.ts";
import type { DocType, DocumentMeta } from "./model/document.ts";
import type { BranchHead, Epic, Verdict } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Pendency, PendencyScope } from "./model/pendency.ts";
import { type Phase, type PhaseState, phasesOf } from "./model/phase.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { openPendencies } from "./pendency-rules.ts";
import { reposWithoutPullRequest } from "./publication.ts";
import { type Missing, ok, type Result, refuse, refuseMissing } from "./result.ts";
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

export type EpicSnapshot = {
  epic: Epic;
  tasks: Task[];
  pendencies: Pendency[];
  documents: DocumentMeta[];
  pullRequests: PullRequest[];
  steps: DeployStep[];
  roundExecutionSessionIds: string[];
};

export type EpicChange = {
  epic: Epic;
  tasks: Task[];
  steps: DeployStep[];
  events: NewEvent[];
};

export type DeliverPhaseCommand = { note: string; branchHeads: BranchHead[] };
export type CommentCommand = { comment?: string };
export type EpicReasonCommand = { reason: string };
export type GiveVerdictCommand = { verdict: Verdict; reason: string; currentHeads: BranchHead[] };
export type ReopenEpicCommand = { phase: Phase; reason: string };
export type EpicStepInput = Pick<DeployStep, "kind" | "title">;
export type DefineEpicStepsCommand = { steps: EpicStepInput[] };
export type EmptyCommand = Record<string, never>;

type PhaseRule = {
  from: readonly Phase[];
  state: PhaseState | null;
  who: "voce" | "sessao" | "ambos";
  label: string;
  effect: string;
};

export const EPIC_TRANSITIONS = {
  deliverPhase: {
    from: ["planejar", "revisar", "executar", "publicar"],
    state: "trabalho",
    who: "sessao",
    label: "Entregar a fase",
    effect: "entregue; de `executar`, vai para `conferir` / trabalho",
  },
  requestReview: {
    from: ["planejar"],
    state: "entregue",
    who: "voce",
    label: "Pedir revisão",
    effect: "`revisar` / trabalho",
  },
  approvePlan: {
    from: ["revisar"],
    state: "entregue",
    who: "voce",
    label: "Aprovar o plano",
    effect: "`executar` / trabalho",
  },
  approvePlanWithoutReview: {
    from: ["planejar"],
    state: "entregue",
    who: "voce",
    label: "Aprovar sem revisão",
    effect: "`executar` / trabalho",
  },
  askPlanChanges: {
    from: ["revisar"],
    state: "entregue",
    who: "voce",
    label: "Pedir ajustes no plano",
    effect: "`revisar` / trabalho",
  },
  giveVerdict: {
    from: ["conferir"],
    state: "trabalho",
    who: "sessao",
    label: "Dar o veredito",
    effect: "entregue; com `nao-pode`, `executar` / trabalho na rodada seguinte",
  },
  approveVerification: {
    from: ["conferir"],
    state: "entregue",
    who: "voce",
    label: "Aprovar a conferência",
    effect: "`publicar` / trabalho; na trilha simples, `encerrado`",
  },
  rejectVerification: {
    from: ["conferir"],
    state: "entregue",
    who: "voce",
    label: "Devolver a conferência",
    effect: "`executar` / trabalho na rodada seguinte",
  },
  startDeploy: {
    from: ["publicar"],
    state: "entregue",
    who: "voce",
    label: "Iniciar a subida",
    effect: "`subir` / trabalho",
  },
  defineEpicSteps: {
    from: ["publicar", "subir"],
    state: null,
    who: "sessao",
    label: "Definir os passos da subida",
    effect: "passos gravados; os já feitos não mudam",
  },
  markPrepDone: {
    from: ["subir"],
    state: null,
    who: "voce",
    label: "Marcar item de preparo",
    effect: "item de preparo marcado",
  },
  markStepDone: {
    from: ["subir"],
    state: null,
    who: "voce",
    label: "Marcar passo como feito",
    effect: "passo feito",
  },
  checkStep: {
    from: ["subir"],
    state: null,
    who: "sessao",
    label: "Conferir passo",
    effect: "passo conferido",
  },
  returnToExecution: {
    from: ["conferir", "publicar", "subir"],
    state: null,
    who: "ambos",
    label: "Voltar para execução",
    effect:
      "`executar` / trabalho na rodada seguinte; sessão, só antes do primeiro passo da subida",
  },
  closeEpic: {
    from: ["subir"],
    state: null,
    who: "voce",
    label: "Encerrar o épico",
    effect: "`encerrado`",
  },
  reopenEpic: {
    from: ["encerrado"],
    state: null,
    who: "voce",
    label: "Reabrir o épico",
    effect: "fase informada / trabalho",
  },
} as const satisfies Record<string, PhaseRule>;

export type EpicCommandName = keyof typeof EPIC_TRANSITIONS;

function position(epic: Epic): string {
  if (epic.phase === "encerrado") return PHASE_LABELS.encerrado;
  return `${PHASE_LABELS[epic.phase]} (${epic.phaseState === "entregue" ? "entregue" : "em trabalho"})`;
}

function describeNext(epic: Epic): string {
  const rules: PhaseRule[] = Object.values(EPIC_TRANSITIONS);
  const buttons = rules
    .filter(
      (rule) =>
        rule.who !== "sessao" &&
        !(rule.who === "ambos" && epic.phase === "conferir") &&
        rule.from.includes(epic.phase) &&
        (rule.state === null || rule.state === epic.phaseState),
    )
    .map((rule) => rule.label);
  const follow = `veja o que falta agora: flux proximo ${epic.key}`;
  return buttons.length > 0 ? `${follow}. Na tela: ${buttons.join(", ")}.` : follow;
}

function enter(epic: Epic, name: EpicCommandName, actor: Actor): Result<string | null> {
  const rule: PhaseRule = EPIC_TRANSITIONS[name];
  let sessionId: string | null = null;
  if (rule.who === "voce") {
    const you = requireYou(actor, rule.label, epic.key);
    if (!you.ok) return you;
  } else if (rule.who === "sessao" || actor.kind !== "voce") {
    const session = requireSession(actor, rule.label, epic.key);
    if (!session.ok) return session;
    sessionId = session.value;
  }
  if (epic.kind === "global") {
    return refuse(
      "epico_global_sem_fase",
      `${epic.key} é o épico de bugs globais e não tem fases.`,
      "nele o fluxo é por bug: flux proximo --ordem bugs-globais",
    );
  }
  return ok(sessionId);
}

export function isPlacedFor(epic: Epic, name: EpicCommandName): boolean {
  const { from, state }: PhaseRule = EPIC_TRANSITIONS[name];
  if (epic.kind === "global" || !from.includes(epic.phase)) return false;
  return state === null || state === epic.phaseState;
}

function requirePosition(epic: Epic, name: EpicCommandName): Result<true> {
  const rule: PhaseRule = EPIC_TRANSITIONS[name];
  if (isPlacedFor(epic, name)) return ok(true);
  return refuse(
    "transicao_invalida",
    `${rule.label} não vale agora: ${epic.key} está em ${position(epic)}.`,
    describeNext(epic),
  );
}

function begin(epic: Epic, name: EpicCommandName, actor: Actor): Result<string | null> {
  const entered = enter(epic, name, actor);
  if (!entered.ok) return entered;
  const placed = requirePosition(epic, name);
  return placed.ok ? entered : placed;
}

function unchanged(epic: Epic): Result<EpicChange> {
  return ok({ epic, tasks: [], steps: [], events: [] });
}

function changeEpic(
  epic: Epic,
  patch: Partial<Epic>,
  event: { type: string; summary: string },
  actor: Actor,
  now: Timestamp,
): EpicChange {
  const current: Record<string, unknown> = epic;
  const before = Object.fromEntries(Object.keys(patch).map((field) => [field, current[field]]));
  return {
    epic: { ...epic, ...patch },
    tasks: [],
    steps: [],
    events: [{ at: now, actor, epicKey: epic.key, taskKey: null, ...event, before, after: patch }],
  };
}

function requireReason(reason: string, action: string, epicKey: string): Result<string> {
  const trimmed = reason.trim();
  if (trimmed) return ok(trimmed);
  return refuse(
    "motivo_obrigatorio",
    `${action} exige o motivo.`,
    `escreva o motivo na tela, em ${epicKey}.`,
  );
}

function hasDocument(snapshot: EpicSnapshot, type: DocType, round?: number): boolean {
  return snapshot.documents.some(
    (document) =>
      document.type === type &&
      document.epicKey === snapshot.epic.key &&
      document.versions.length > 0 &&
      (round === undefined || document.round === round),
  );
}

export function documentsAskedIn({ phase, track }: Pick<Epic, "phase" | "track">): DocType[] {
  switch (phase) {
    case "planejar":
      return ["plano", "plano-executivo"];
    case "executar":
      return track === "completa" ? ["relatorio", "roteiro-deploy"] : ["relatorio"];
    case "conferir":
      return ["conferencia"];
    case "publicar":
      return ["roteiro-deploy", "pedido-aprovacao"];
    default:
      return [];
  }
}

function missingDocuments(snapshot: EpicSnapshot): Missing[] {
  return documentsAskedIn(snapshot.epic)
    .filter((type) => !hasDocument(snapshot, type))
    .map((type) => ({
      what: `documento ${DOC_TYPE_LABELS[type]}`,
      next: `escreva o documento: flux doc editar ${snapshot.epic.key} ${type}`,
    }));
}

function missingAnswers(snapshot: EpicSnapshot, scope: PendencyScope): Missing[] {
  return openPendencies(snapshot.pendencies, scope).map((pendency) => ({
    what: `resposta de ${pendency.key} (${pendency.title})`,
    next: `peça a resposta de ${pendency.key} na tela`,
  }));
}

function activeTasks(snapshot: EpicSnapshot): Task[] {
  return snapshot.tasks.filter((task) => task.status !== "discarded");
}

function describeTask(task: Task): string {
  return `${task.key} em "${stateLabel(task)}"`;
}

function missingTasks(tasks: Task[], next: (task: Task) => string): Missing[] {
  return tasks.map((task) => ({ what: describeTask(task), next: next(task) }));
}

function missingForPlanning(snapshot: EpicSnapshot): Missing[] {
  const { key } = snapshot.epic;
  const tasks = activeTasks(snapshot);
  const create = `crie a tarefa: flux tarefa criar ${key} --arquivo tarefas.json`;
  return [
    ...missingDocuments(snapshot),
    ...(tasks.length === 0 ? [{ what: "ao menos uma tarefa", next: create }] : []),
    ...tasks
      .filter((task) => task.criteria.length === 0)
      .map((task) => ({
        what: `critério em ${task.key}`,
        next: `inclua o critério: flux tarefa editar ${task.key} --arquivo tarefa.json`,
      })),
    ...(tasks.some((task) => task.type === "etapa" && task.isFinalValidation)
      ? []
      : [{ what: "tarefa final de validação do conjunto", next: create }]),
  ];
}

function missingForExecution(snapshot: EpicSnapshot): Missing[] {
  const tasks = activeTasks(snapshot);
  const running = tasks.filter((task) => task.status === "doing" || task.status === "blocked");
  const waiting = tasks.filter(
    (task) => task.status === "todo" && (task.type === "etapa" || holdsDelivery(task)),
  );
  return [
    ...missingTasks(running, (task) =>
      task.status === "doing"
        ? `entregue: flux entregar ${task.key} "nota"`
        : `destrave: flux retomar ${task.key}`,
    ),
    ...missingTasks(waiting, (task) => `execute: flux assumir ${task.key}`),
    ...missingDocuments(snapshot),
  ];
}

function missingForPublishing(snapshot: EpicSnapshot): Missing[] {
  const { key } = snapshot.epic;
  return [
    ...reposWithoutPullRequest(snapshot.tasks, snapshot.pullRequests).map((repo) => ({
      what: `PR de ${repo}`,
      next: `registre o PR: flux pr registrar ${key} --repo ${repo} --url url --branch branch --titulo "título" --arquivo corpo.md`,
    })),
    ...missingDocuments(snapshot),
    ...missingAnswers(snapshot, "publicacao"),
  ];
}

function missingForDelivery(snapshot: EpicSnapshot): Missing[] {
  switch (snapshot.epic.phase) {
    case "planejar":
      return missingForPlanning(snapshot);
    case "revisar":
      return missingAnswers(snapshot, "inicio");
    case "executar":
      return missingForExecution(snapshot);
    default:
      return missingForPublishing(snapshot);
  }
}

export function missingToDeliver(snapshot: EpicSnapshot): Missing[] | null {
  const { kind, phase, phaseState } = snapshot.epic;
  const { from, state }: PhaseRule = EPIC_TRANSITIONS.deliverPhase;
  if (kind === "global" || phaseState !== state || !from.includes(phase)) return null;
  return missingForDelivery(snapshot);
}

export function deliverPhase(
  snapshot: EpicSnapshot,
  command: DeliverPhaseCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const entered = enter(epic, "deliverPhase", actor);
  if (!entered.ok) return entered;
  if (epic.phase === "conferir" && epic.phaseState === "trabalho") {
    return refuse(
      "conferencia_pede_veredito",
      `${epic.key} está em Conferir, que termina com um veredito.`,
      `rode: flux veredito ${epic.key} pode-subir|ressalvas|nao-pode "motivo"`,
    );
  }
  const deliverable: PhaseRule = EPIC_TRANSITIONS.deliverPhase;
  if (epic.phaseState === "entregue" && deliverable.from.includes(epic.phase)) {
    return unchanged(epic);
  }
  const placed = requirePosition(epic, "deliverPhase");
  if (!placed.ok) return placed;

  const missing = missingForDelivery(snapshot);
  if (missing.length > 0) {
    return refuseMissing(
      "fase_incompleta",
      `${epic.key} não pode entregar ${PHASE_LABELS[epic.phase]}.`,
      missing,
    );
  }
  const note = command.note.trim();
  const patch: Partial<Epic> =
    epic.phase === "executar"
      ? {
          phase: "conferir",
          phaseState: "trabalho",
          verdict: null,
          branchHeads: command.branchHeads,
        }
      : { phaseState: "entregue" };
  return ok(
    changeEpic(
      epic,
      patch,
      {
        type: "fase_entregue",
        summary: `${PHASE_LABELS[epic.phase]} entregue${note ? `: ${note}` : ""}`,
      },
      actor,
      now,
    ),
  );
}

export function requestReview(
  snapshot: EpicSnapshot,
  command: CommentCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "requestReview", actor);
  if (!started.ok) return started;
  const comment = command.comment?.trim();
  return ok(
    changeEpic(
      epic,
      { phase: "revisar", phaseState: "trabalho" },
      {
        type: "revisao_pedida",
        summary: `Revisão do plano pedida${comment ? `: ${comment}` : ""}`,
      },
      actor,
      now,
    ),
  );
}

function requireStartAnswers(snapshot: EpicSnapshot): Result<true> {
  const missing = missingAnswers(snapshot, "inicio");
  if (missing.length === 0) return ok(true);
  return refuseMissing(
    "pendencia_de_inicio",
    `O plano de ${snapshot.epic.key} não pode ser aprovado.`,
    missing,
  );
}

export function approvePlan(
  snapshot: EpicSnapshot,
  _command: EmptyCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "approvePlan", actor);
  if (!started.ok) return started;
  const answered = requireStartAnswers(snapshot);
  if (!answered.ok) return answered;
  return ok(
    changeEpic(
      epic,
      { phase: "executar", phaseState: "trabalho" },
      { type: "plano_aprovado", summary: "Plano aprovado" },
      actor,
      now,
    ),
  );
}

export function approvePlanWithoutReview(
  snapshot: EpicSnapshot,
  command: EpicReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "approvePlanWithoutReview", actor);
  if (!started.ok) return started;
  const reason = requireReason(command.reason, "Aprovar sem revisão", epic.key);
  if (!reason.ok) return reason;
  const answered = requireStartAnswers(snapshot);
  if (!answered.ok) return answered;
  return ok(
    changeEpic(
      epic,
      { phase: "executar", phaseState: "trabalho" },
      {
        type: "plano_aprovado_sem_revisao",
        summary: `Plano aprovado sem revisão: ${reason.value}`,
      },
      actor,
      now,
    ),
  );
}

export function askPlanChanges(
  snapshot: EpicSnapshot,
  command: { text: string },
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "askPlanChanges", actor);
  if (!started.ok) return started;
  const text = command.text.trim();
  if (!text) {
    return refuse(
      "texto_obrigatorio",
      "Pedir ajustes exige dizer o que mudar.",
      `escreva o que mudar na tela, em ${epic.key}.`,
    );
  }
  return ok(
    changeEpic(
      epic,
      { phaseState: "trabalho" },
      { type: "ajustes_pedidos", summary: `Ajustes pedidos no plano: ${text}` },
      actor,
      now,
    ),
  );
}

function holdsVerdict(task: Task): boolean {
  if (task.status === "todo") return task.type === "etapa" || holdsDelivery(task);
  return isOpenTask(task);
}

function missingForPositiveVerdict(snapshot: EpicSnapshot): Missing[] {
  const { key } = snapshot.epic;
  const pending = activeTasks(snapshot).filter(holdsVerdict);
  return pending.map((task) => ({
    what: isBlocking(task)
      ? `corrigir ${describeTask(task)}, bug de criticidade ${task.criticality}`
      : `resolver ${describeTask(task)}`,
    next:
      task.status === "review"
        ? `confira: flux conferir ${task.key} aprovar "evidência"`
        : `devolva para execução: flux veredito ${key} nao-pode "motivo"`,
  }));
}

function changedBranches(saved: BranchHead[], current: BranchHead[]): string[] {
  const name = (head: BranchHead) => `${head.repo}:${head.branch}`;
  const savedHashes = new Map(saved.map((head) => [name(head), head.hash]));
  const currentHashes = new Map(current.map((head) => [name(head), head.hash]));
  return [...new Set([...savedHashes.keys(), ...currentHashes.keys()])].filter(
    (branch) => (savedHashes.get(branch) ?? null) !== (currentHashes.get(branch) ?? null),
  );
}

function requirePositiveVerdict(snapshot: EpicSnapshot, command: GiveVerdictCommand): Result<true> {
  const { epic } = snapshot;
  const missing = missingForPositiveVerdict(snapshot);
  if (missing.length > 0) {
    return refuseMissing(
      "veredito_positivo_impedido",
      `${epic.key} não pode receber "${VERDICT_LABELS[command.verdict]}".`,
      missing,
    );
  }
  const openBugs = snapshot.tasks.filter(isOpenEpicBug);
  if (command.verdict === "pode-subir" && openBugs.length > 0) {
    return refuse(
      "bugs_abertos_pedem_ressalvas",
      `${epic.key} tem bug aberto: ${openBugs.map((bug) => bug.key).join(", ")}.`,
      `use o veredito com ressalvas: flux veredito ${epic.key} ressalvas "motivo"`,
    );
  }
  const changed = changedBranches(epic.branchHeads, command.currentHeads);
  if (changed.length > 0) {
    return refuse(
      "branch_mudou",
      `Branch alterada durante a conferência: ${changed.join(", ")}.`,
      `devolva para execução: flux veredito ${epic.key} nao-pode "branch alterada durante a conferência"`,
    );
  }
  return ok(true);
}

export function giveVerdict(
  snapshot: EpicSnapshot,
  command: GiveVerdictCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const entered = enter(epic, "giveVerdict", actor);
  if (!entered.ok) return entered;
  const sessionId = entered.value as string;
  if (
    epic.phase === "conferir" &&
    epic.phaseState === "entregue" &&
    epic.verdict === command.verdict
  ) {
    return unchanged(epic);
  }
  const placed = requirePosition(epic, "giveVerdict");
  if (!placed.ok) return placed;
  if (snapshot.roundExecutionSessionIds.includes(sessionId)) {
    return refuse(
      "conferente_executou",
      `Esta sessão trabalhou na execução da rodada ${epic.round} de ${epic.key}. Quem confere não pode ser quem executou.`,
      `peça para abrir uma conversa nova e digitar /flux:seguir ${epic.key}`,
    );
  }
  const reason = command.reason.trim();
  if (!reason) {
    return refuse(
      "motivo_obrigatorio",
      "O veredito exige o motivo.",
      `diga em uma frase: flux veredito ${epic.key} ${command.verdict} "motivo"`,
    );
  }
  if (!hasDocument(snapshot, "conferencia", epic.round)) {
    return refuse(
      "conferencia_sem_documento",
      `Falta o documento Conferência da rodada ${epic.round} de ${epic.key}.`,
      `escreva o documento: flux doc editar ${epic.key} conferencia`,
    );
  }
  if (command.verdict !== "nao-pode") {
    const allowed = requirePositiveVerdict(snapshot, command);
    if (!allowed.ok) return allowed;
  }
  const patch: Partial<Epic> =
    command.verdict === "nao-pode"
      ? {
          phase: "executar",
          phaseState: "trabalho",
          round: epic.round + 1,
          verdict: command.verdict,
        }
      : { phaseState: "entregue", verdict: command.verdict };
  return ok(
    changeEpic(
      epic,
      patch,
      {
        type: "veredito",
        summary: `Veredito da rodada ${epic.round}: ${VERDICT_LABELS[command.verdict]}. ${reason}`,
      },
      actor,
      now,
    ),
  );
}

function missingBugDecisions(snapshot: EpicSnapshot): Missing[] {
  return snapshot.tasks.filter(isOpenEpicBug).map((bug) => ({
    what: `decidir ${bug.key} (${bug.title})`,
    next: `transfira ou descarte ${bug.key} na tela`,
  }));
}

export function approveVerification(
  snapshot: EpicSnapshot,
  _command: EmptyCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "approveVerification", actor);
  if (!started.ok) return started;
  const closing = epic.track === "simples";
  const pending = activeTasks(snapshot)
    .filter(holdsVerdict)
    .filter((task) => !(closing && isOpenEpicBug(task)))
    .map((task) => ({
      what: `resolver ${describeTask(task)}`,
      next: `use "Devolver a conferência" na tela, em ${epic.key}`,
    }));
  const missing = [...pending, ...(closing ? missingBugDecisions(snapshot) : [])];
  if (missing.length > 0) {
    return refuseMissing(
      "conferencia_nao_aprovavel",
      `A conferência de ${epic.key} não pode ser aprovada.`,
      missing,
    );
  }

  const change = changeEpic(
    epic,
    closing
      ? { phase: "encerrado", phaseState: "entregue", closedAt: now }
      : { phase: "publicar", phaseState: "trabalho" },
    {
      type: "conferencia_aprovada",
      summary: closing ? "Conferência aprovada e épico encerrado" : "Conferência aprovada",
    },
    actor,
    now,
  );
  const verified = snapshot.tasks.filter((task) => task.status === "verified");
  return ok({
    ...change,
    tasks: verified.map((task) => ({ ...task, status: "done", version: task.version + 1 })),
    events: [
      ...change.events,
      ...verified.map(
        (task): NewEvent => ({
          at: now,
          actor,
          epicKey: epic.key,
          taskKey: task.key,
          type: "tarefa_aprovada",
          summary: `${task.key} aprovada com a conferência`,
          before: { status: "verified" },
          after: { status: "done" },
        }),
      ),
    ],
  });
}

export function rejectVerification(
  snapshot: EpicSnapshot,
  command: EpicReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "rejectVerification", actor);
  if (!started.ok) return started;
  const reason = requireReason(command.reason, "Devolver a conferência", epic.key);
  if (!reason.ok) return reason;
  return ok(
    changeEpic(
      epic,
      { phase: "executar", phaseState: "trabalho", round: epic.round + 1, verdict: null },
      { type: "conferencia_devolvida", summary: `Conferência devolvida: ${reason.value}` },
      actor,
      now,
    ),
  );
}

export function startDeploy(
  snapshot: EpicSnapshot,
  _command: EmptyCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "startDeploy", actor);
  if (!started.ok) return started;
  const missing = missingAnswers(snapshot, "subida");
  if (missing.length > 0) {
    return refuseMissing(
      "pendencia_de_subida",
      `A subida de ${epic.key} não pode começar.`,
      missing,
    );
  }
  return ok(
    changeEpic(
      epic,
      { phase: "subir", phaseState: "trabalho" },
      { type: "subida_iniciada", summary: "Subida iniciada" },
      actor,
      now,
    ),
  );
}

function scriptOf({ epic, steps }: EpicSnapshot): StepScript {
  return { ref: epic.key, epicKey: epic.key, steps };
}

function withStep(epic: Epic, change: Result<StepChange>): Result<EpicChange> {
  if (!change.ok) return change;
  const { step, events } = change.value;
  return ok({ epic, tasks: [], steps: events.length > 0 ? [step] : [], events });
}

const outline = (steps: DeployStep[]) => steps.map(({ kind, n, title }) => ({ kind, n, title }));

export function defineEpicSteps(
  snapshot: EpicSnapshot,
  command: DefineEpicStepsCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "defineEpicSteps", actor);
  if (!started.ok) return started;
  const retry = `corrija e repita: flux subida definir ${epic.key} --arquivo passos.json`;
  if (!command.steps.some((step) => step.kind === "passo")) {
    return refuse("sem_passos", `${epic.key} precisa de ao menos um passo.`, retry);
  }
  const untitled = command.steps.findIndex((step) => !step.title.trim());
  if (untitled >= 0) {
    return refuse("passo_sem_titulo", `O item ${untitled + 1} está sem título.`, retry);
  }
  const current = DEPLOY_STEP_KINDS.flatMap((kind) => stepsOfKind(snapshot.steps, kind));
  const steps = DEPLOY_STEP_KINDS.flatMap((kind) =>
    command.steps
      .filter((step) => step.kind === kind)
      .map((step, index): DeployStep => {
        const title = step.title.trim();
        const same = current.find(
          (item) => item.kind === kind && item.n === index + 1 && item.title === title,
        );
        return (
          same ?? {
            epicKey: epic.key,
            releaseKey: null,
            taskKey: null,
            kind,
            n: index + 1,
            title,
            doneAt: null,
            checkedAt: null,
            checkedBySessionId: null,
            evidence: null,
          }
        );
      }),
  );
  const lost = current.filter((step) => step.doneAt !== null && !steps.includes(step));
  if (lost.length > 0) {
    return refuse(
      "passo_ja_feito",
      `Passo já feito não muda: ${lost.map((step) => `${step.kind} ${step.n} (${step.title})`).join("; ")}.`,
      `mantenha esses itens no mesmo lugar e repita: flux subida definir ${epic.key} --arquivo passos.json`,
    );
  }
  if (JSON.stringify(outline(steps)) === JSON.stringify(outline(current))) return unchanged(epic);
  return ok({
    epic,
    tasks: [],
    steps,
    events: [
      {
        at: now,
        actor,
        epicKey: epic.key,
        taskKey: null,
        type: "passos_definidos",
        summary: `Passos da subida definidos: ${stepsOfKind(steps, "passo").length}`,
        before: { steps: outline(current) },
        after: { steps: outline(steps) },
      },
    ],
  });
}

export function requirePhase(epic: Epic, phase: Phase): Result<true> {
  if (epic.kind === "normal" && epic.phase === phase) return ok(true);
  return refuse(
    "fase_diferente",
    epic.kind === "global"
      ? `${epic.key} é o épico de bugs globais e não tem fases.`
      : `${epic.key} não está em ${PHASE_LABELS[phase]}: está em ${position(epic)}.`,
    `peça a ordem do ponto atual: flux proximo ${epic.key}`,
  );
}

export function markPrepDone(
  snapshot: EpicSnapshot,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const started = begin(snapshot.epic, "markPrepDone", actor);
  if (!started.ok) return started;
  return withStep(snapshot.epic, completePrep(scriptOf(snapshot), command, actor, now));
}

export function markStepDone(
  snapshot: EpicSnapshot,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const started = begin(snapshot.epic, "markStepDone", actor);
  if (!started.ok) return started;
  return withStep(snapshot.epic, completeStep(scriptOf(snapshot), command, actor, now));
}

export function checkStep(
  snapshot: EpicSnapshot,
  command: CheckStepCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const started = begin(snapshot.epic, "checkStep", actor);
  if (!started.ok) return started;
  const sessionId = started.value as string;
  return withStep(snapshot.epic, confirmStep(scriptOf(snapshot), command, sessionId, actor, now));
}

export function returnToExecution(
  snapshot: EpicSnapshot,
  command: EpicReasonCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "returnToExecution", actor);
  if (!started.ok) return started;
  const hasStarted = stepsOfKind(snapshot.steps, "passo").some(({ doneAt }) => doneAt !== null);
  if (actor.kind !== "voce" && hasStarted) {
    return refuse(
      "subida_em_andamento",
      `a subida de ${epic.key} já começou, e parte dela pode estar em produção.`,
      `conte o problema e a volta escrita no roteiro. Quem decide é quem usa o painel, em "Voltar para execução", na tela de ${epic.key}.`,
    );
  }
  const reason = requireReason(command.reason, "Voltar para execução", epic.key);
  if (!reason.ok) return reason;
  return ok(
    changeEpic(
      epic,
      { phase: "executar", phaseState: "trabalho", round: epic.round + 1, verdict: null },
      { type: "volta_para_execucao", summary: `De volta em Executar: ${reason.value}` },
      actor,
      now,
    ),
  );
}

export function closeEpic(
  snapshot: EpicSnapshot,
  _command: EmptyCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "closeEpic", actor);
  if (!started.ok) return started;
  const steps = stepsOfKind(snapshot.steps, "passo");
  const missing: Missing[] = [
    ...(steps.length === 0
      ? [
          {
            what: "os passos da subida",
            next: `registre os passos: flux subida definir ${epic.key} --arquivo passos.json`,
          },
        ]
      : []),
    ...uncheckedSteps(epic.key, steps),
    ...missingBugDecisions(snapshot),
  ];
  if (missing.length > 0) {
    return refuseMissing("encerramento_impedido", `${epic.key} não pode ser encerrado.`, missing);
  }
  return ok(
    changeEpic(
      epic,
      { phase: "encerrado", phaseState: "entregue", closedAt: now },
      { type: "epico_encerrado", summary: `${epic.key} encerrado` },
      actor,
      now,
    ),
  );
}

const ROUND_KEEPING_PHASES: readonly Phase[] = ["conferir", "publicar", "subir"];

export function reopenEpic(
  snapshot: EpicSnapshot,
  command: ReopenEpicCommand,
  actor: Actor,
  now: Timestamp,
): Result<EpicChange> {
  const { epic } = snapshot;
  const started = begin(epic, "reopenEpic", actor);
  if (!started.ok) return started;
  const reason = requireReason(command.reason, "Reabrir o épico", epic.key);
  if (!reason.ok) return reason;
  const phases = phasesOf(epic.track).filter((phase): boolean => phase !== "encerrado");
  if (!phases.includes(command.phase)) {
    return refuse(
      "fase_invalida",
      `${epic.key} não pode ser reaberto em ${PHASE_LABELS[command.phase]}.`,
      `escolha na tela uma destas fases: ${phases.map((phase) => PHASE_LABELS[phase]).join(", ")}.`,
    );
  }
  const keepsRound = ROUND_KEEPING_PHASES.includes(command.phase);
  return ok(
    changeEpic(
      epic,
      {
        phase: command.phase,
        phaseState: "trabalho",
        round: keepsRound ? epic.round : epic.round + 1,
        verdict: command.phase === "publicar" || command.phase === "subir" ? epic.verdict : null,
        closedAt: null,
      },
      {
        type: "epico_reaberto",
        summary: `${epic.key} reaberto em ${PHASE_LABELS[command.phase]}: ${reason.value}`,
      },
      actor,
      now,
    ),
  );
}
