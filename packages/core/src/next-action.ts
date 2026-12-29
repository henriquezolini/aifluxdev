import { awaitsChoice, isBlocking, isOpenEpicBug, isQueued, isWaiting } from "./bug-rules.ts";
import type { EpicSnapshot } from "./epic-machine.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import type { Epic } from "./model/epic.ts";
import type { EpicRequest } from "./model/epic-request.ts";
import type { Pendency, PendencyScope } from "./model/pendency.ts";
import {
  PHASES_COMPLETA,
  type Phase,
  type PhaseState,
  phasesOf,
  type Track,
} from "./model/phase.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import type { Session } from "./model/session.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Bug, Task, TaskSummary } from "./model/task.ts";
import { holdsTask, openPendencies } from "./pendency-rules.ts";
import {
  commentsToAnalyze,
  commentsToReview,
  type FoundComment,
  hasCommentWork,
} from "./pr-comments.ts";
import { isInProduction, publicationOrder } from "./publication.ts";
import type { ReleaseSnapshot } from "./release-machine.ts";
import { approvalEffect } from "./situation.ts";
import { stepsOfKind } from "./step-rules.ts";
import { areDependenciesReady, runningTasks, sessionsThatWorked } from "./task-machine.ts";

export const ACTIVE_SESSION_MINUTES = 15;
export const SILENT_SESSION_MINUTES = 5;
export const BUGS_PER_VERIFICATION = 10;

export type ActionTarget = {
  kind: "pendencia" | "documento" | "tarefa" | "passo" | "pedido";
  ref: string;
};
export type Working = { sessionId: string; taskKeys: string[]; lastSeenAt: Timestamp };

export type Action = {
  actor: "voce" | "claude" | "terceiros";
  code: ActionCode;
  title: string;
  detail: string;
  command?: string;
  newConversation?: boolean;
  target?: ActionTarget;
  working?: Working;
  releaseKey?: string;
};

export type NextActionSnapshot = EpicSnapshot & {
  sessions: Session[];
  releases: ReleaseSnapshot[];
  requests: EpicRequest[];
};

type EpicView = { snapshot: NextActionSnapshot };
type ReleaseView = { release: ReleaseSnapshot };

type Draft = Pick<Action, "title" | "detail" | "target">;

type YourAction<View> = {
  actor: "voce" | "terceiros";
  build: (view: View) => Draft[];
};
type ClaudeAction<View> = {
  actor: "claude";
  role: Session["role"];
  newConversation?: true;
  command: (ref: string) => string;
  excludes?: (view: View) => Set<string>;
  build: (view: View) => Draft[];
};
type ActionSpec<View> = YourAction<View> | ClaudeAction<View>;

const follow = (ref: string) => `/flux:seguir ${ref}`;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

type Ordered = Pick<TaskSummary, "key" | "order">;
type Board = { tasks: readonly TaskSummary[]; pendencies: readonly Pendency[] };

export const byOrder = (a: Ordered, b: Ordered) =>
  a.order - b.order || a.key.localeCompare(b.key, "en", { numeric: true });

function isHeld({ key }: Pick<Task, "key">, pendencies: readonly Pendency[]): boolean {
  return pendencies.some((pendency) => holdsTask(pendency, key));
}

const isExtraBug = (task: TaskSummary) => task.type === "bug" && !isBlocking(task);

function byUrgency<T extends TaskSummary>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => Number(isExtraBug(a)) - Number(isExtraBug(b)) || byOrder(a, b));
}

function canStart(task: TaskSummary, { tasks, pendencies }: Board): boolean {
  return task.status === "todo" && areDependenciesReady(task, tasks) && !isHeld(task, pendencies);
}

function withStatus({ tasks }: EpicSnapshot, ...statuses: Task["status"][]): Task[] {
  return tasks.filter((task) => statuses.includes(task.status)).sort(byOrder);
}

function startable(snapshot: EpicSnapshot): Task[] {
  return byUrgency(
    snapshot.tasks.filter((task) => canStart(task, snapshot) && !awaitsChoice(snapshot.epic, task)),
  );
}

export function nextToStart(epic: Epic, board: Board): string | null {
  if (epic.kind === "global" || epic.phase !== "executar" || epic.phaseState !== "trabalho")
    return null;
  const ready = board.tasks.filter((task) => canStart(task, board) && !awaitsChoice(epic, task));
  return byUrgency(ready)[0]?.key ?? null;
}

export function inPublicationOrder(bugs: Task[]): Task[] {
  const ordered = publicationOrder(bugs);
  return ordered.ok ? ordered.value : bugs;
}

function globalBugs(snapshot: EpicSnapshot, status: Task["status"]): Bug[] {
  return inPublicationOrder(
    snapshot.tasks.filter((task) => task.type === "bug" && task.status === status),
  ) as Bug[];
}

function queuedBugs(snapshot: EpicSnapshot): Bug[] {
  return globalBugs(snapshot, "todo").filter(
    (bug) => isQueued(bug) && !isWaiting(bug) && canStart(bug, snapshot),
  );
}

export function bugsToRelease({ tasks, pullRequests, releases }: NextActionSnapshot): Task[] {
  const taken = new Set(
    releases
      .filter(({ release }) => release.status !== "encerrado")
      .flatMap(({ release }) => release.taskKeys),
  );
  return tasks.filter(
    (task) =>
      task.type === "bug" &&
      task.status === "done" &&
      !taken.has(task.key) &&
      !isInProduction(task, tasks, pullRequests),
  );
}

const SCOPES_BY_PHASE: Record<Phase, readonly PendencyScope[]> = {
  planejar: ["inicio"],
  revisar: ["inicio"],
  executar: ["tarefa"],
  conferir: ["publicacao"],
  publicar: ["publicacao", "subida"],
  subir: ["subida"],
  encerrado: [],
};

function holdingScopes({ epic }: EpicSnapshot): readonly PendencyScope[] {
  if (epic.kind === "global") return ["inicio", "tarefa", "publicacao", "subida"];
  return SCOPES_BY_PHASE[epic.phase].filter(
    (scope) => scope !== "publicacao" || phasesOf(epic.track).includes("publicar"),
  );
}

function pendenciesForYou(snapshot: EpicSnapshot): Pendency[] {
  return holdingScopes(snapshot)
    .flatMap((scope) => openPendencies(snapshot.pendencies, scope))
    .filter((pendency) => pendency.kind !== "dependencia");
}

function externalPendencies({ pendencies }: EpicSnapshot): Pendency[] {
  return pendencies.filter(
    (pendency) => pendency.status === "aberta" && pendency.kind === "dependencia",
  );
}

const answeredRequests = ({ requests }: NextActionSnapshot): EpicRequest[] =>
  requests.filter(({ status }) => status === "respondido");

function problemsOf(pr: PullRequest): string[] {
  if (pr.state !== "aberto") return [];
  return [
    ...(pr.reviewState === "mudancas_pedidas" && !hasCommentWork(pr) ? ["mudanças pedidas"] : []),
    ...(pr.checks === "falhando" ? ["verificação falhando"] : []),
    ...(pr.hasConflict ? ["conflito com a principal"] : []),
  ];
}

export function troubledPullRequests(
  pullRequests: readonly PullRequest[],
): { pr: PullRequest; problems: string[] }[] {
  return pullRequests
    .map((pr) => ({ pr, problems: problemsOf(pr) }))
    .filter(({ problems }) => problems.length > 0);
}

export function returnReason(pullRequests: readonly PullRequest[]): string {
  return troubledPullRequests(pullRequests)
    .map(
      ({ pr, problems }) =>
        `PR ${pr.number === null ? `de ${pr.repo}` : `#${pr.number}`}: ${problems.join(", ")}`,
    )
    .join("; ");
}

type StepPosition = "sem_passos" | "preparo" | "fazer" | "conferir" | "concluido";

function stepPosition(steps: EpicSnapshot["steps"]): StepPosition {
  const script = stepsOfKind(steps, "passo");
  if (script.length === 0) return "sem_passos";
  if (stepsOfKind(steps, "preparo").some((step) => step.doneAt === null)) return "preparo";
  const current = script.find((step) => step.checkedAt === null);
  if (!current) return "concluido";
  return current.doneAt === null ? "fazer" : "conferir";
}

function currentStep(steps: EpicSnapshot["steps"], ref: string, label: string): Draft[] {
  const step = stepsOfKind(steps, "passo").find((item) => item.checkedAt === null);
  if (!step) return [];
  return [
    {
      title: `${label} o passo ${step.n}`,
      detail: step.title,
      target: { kind: "passo", ref: `${ref} passo ${step.n}` },
    },
  ];
}

function prepDraft(steps: EpicSnapshot["steps"], ref: string): Draft[] {
  const open = stepsOfKind(steps, "preparo").filter((step) => step.doneAt === null);
  const first = open[0];
  if (!first) return [];
  return [
    {
      title: "Fazer o preparo da subida",
      detail: `${plural(open.length, "item", "itens")} antes do passo 1. Próximo: ${first.title}`,
      target: { kind: "passo", ref: `${ref} preparo ${first.n}` },
    },
  ];
}

function documentTarget(ref: string, type: string): ActionTarget {
  return { kind: "documento", ref: `${ref}/${type}` };
}

function openBugs(snapshot: EpicSnapshot): Bug[] {
  return snapshot.tasks.filter(isOpenEpicBug);
}

const authorsOf = (found: readonly FoundComment[]): string =>
  [...new Set(found.map(({ comment }) => comment.author))].join(", ");

function bugsToChoose({ epic, tasks, pullRequests }: EpicSnapshot): Task[] {
  const inComments = new Set(
    commentsToReview(pullRequests).map(({ comment }) => comment.analysis?.bugKey),
  );
  return tasks
    .filter((task) => awaitsChoice(epic, task) && !inComments.has(task.key))
    .sort(byOrder);
}

const withoutChoices = (snapshot: EpicSnapshot, ...statuses: Task["status"][]): Task[] =>
  withStatus(snapshot, ...statuses).filter((task) => !awaitsChoice(snapshot.epic, task));

function keys(tasks: Task[], limit = 5): string {
  const names = tasks.slice(0, limit).map((task) => task.key);
  const rest = tasks.length - names.length;
  return names.join(", ") + (rest > 0 ? ` e mais ${rest}` : "");
}

const one =
  <View>(title: string, detail: string | ((view: View) => string)) =>
  (view: View): Draft[] => [{ title, detail: typeof detail === "string" ? detail : detail(view) }];

const EPIC_ACTIONS = {
  responder_pendencia: {
    actor: "voce",
    build: ({ snapshot }) =>
      pendenciesForYou(snapshot).map((pendency) => ({
        title: `Responder ${pendency.key}: ${pendency.title}`,
        detail: pendency.recommendation
          ? `Recomendação: ${pendency.recommendation}`
          : pendency.detail || "O trabalho depende desta resposta.",
        target: { kind: "pendencia", ref: pendency.key },
      })),
  },
  ler_pedido: {
    actor: "voce",
    build: ({ snapshot }) =>
      answeredRequests(snapshot).map(({ key, text }) => ({
        title: `Ler a resposta de ${key}`,
        detail: text,
        target: { kind: "pedido", ref: key },
      })),
  },
  aguardar_terceiros: {
    actor: "terceiros",
    build: ({ snapshot }) =>
      externalPendencies(snapshot).map((pendency) => ({
        title: `Aguardar ${pendency.key}: ${pendency.title}`,
        detail: pendency.whoDecides
          ? `Depende de ${pendency.whoDecides}.`
          : pendency.detail || "Depende de alguém de fora.",
        target: { kind: "pendencia", ref: pendency.key },
      })),
  },
  planejar: {
    actor: "claude",
    role: "planejar",
    command: follow,
    build: one("Planejar o épico", "Escrever o plano, o plano executivo e as tarefas."),
  },
  ler_plano: {
    actor: "voce",
    build: ({ snapshot }) => [
      {
        title: "Ler o plano",
        detail: "Comece pelo plano executivo.",
        target: documentTarget(snapshot.epic.key, "plano-executivo"),
      },
    ],
  },
  analisar_comentarios: {
    actor: "claude",
    role: "publicar",
    command: follow,
    build: ({ snapshot }) => {
      const found = commentsToAnalyze(snapshot.pullRequests);
      return [
        {
          title: `Analisar ${plural(found.length, "comentário do PR", "comentários do PR")}`,
          detail: `De ${authorsOf(found)}. O Claude confere cada um no código, registra bug do que procede e escreve a resposta, que só é publicada com a sua aprovação.`,
        },
      ];
    },
  },
  revisar_comentarios: {
    actor: "voce",
    build: ({ snapshot }) => {
      const found = commentsToReview(snapshot.pullRequests);
      return [
        {
          title: `Revisar ${plural(found.length, "comentário do PR", "comentários do PR")}`,
          detail: `De ${authorsOf(found)}. O Claude já analisou. Escolha o que corrigir e aprove as respostas.`,
        },
      ];
    },
  },
  pedir_revisao: {
    actor: "voce",
    build: one("Pedir a revisão do plano", "Uma conversa nova revisa o plano com você."),
  },
  aprovar_sem_revisao: {
    actor: "voce",
    build: one("Aprovar sem revisão", "Vai direto para a execução. Exige o motivo."),
  },
  revisar: {
    actor: "claude",
    role: "planejar",
    newConversation: true,
    command: follow,
    build: one("Revisar o plano", "Conferir o plano com o código e fechar as perguntas de início."),
  },
  aprovar_plano: {
    actor: "voce",
    build: ({ snapshot }) => [
      {
        title: "Aprovar o plano",
        detail: "O plano foi revisado e não há pendência de início. Aprove ou peça ajustes.",
        target: documentTarget(snapshot.epic.key, "plano-executivo"),
      },
    ],
  },
  escolher_bugs: {
    actor: "voce",
    build: ({ snapshot }) => {
      const bugs = bugsToChoose(snapshot);
      const holding = snapshot.tasks.filter(isBlocking);
      const already =
        holding.length === 0
          ? "Nenhum bug impede a entrega."
          : `${keys(holding)} ${holding.length === 1 ? "impede a entrega e fica" : "impedem a entrega e ficam"} com o Claude.`;
      return [
        {
          title: `Escolher o que corrigir agora: ${plural(bugs.length, "bug opcional", "bugs opcionais")}`,
          detail: `${already} ${bugs.length === 1 ? "Este pode" : "Estes podem"} ficar para depois: ${keys(bugs)}.`,
          target: { kind: "tarefa", ref: bugs[0]?.key ?? "" },
        },
      ];
    },
  },
  executar: {
    actor: "claude",
    role: "executar",
    command: follow,
    build: ({ snapshot }) => {
      const running = withStatus(snapshot, "doing");
      const task = running[0] ?? startable(snapshot)[0];
      if (!task) return [];
      return [
        {
          title: running.length > 0 ? `Continuar ${keys(running)}` : `Executar ${task.key}`,
          detail: running.length > 1 ? `${running.length} tarefas em andamento.` : task.title,
          target: { kind: "tarefa", ref: task.key },
        },
      ];
    },
  },
  destravar: {
    actor: "claude",
    role: "executar",
    command: follow,
    build: ({ snapshot }) => {
      const stuck = withoutChoices(snapshot, "blocked", "todo");
      const first = stuck[0];
      if (!first) return [];
      return [
        {
          title: "Destravar as tarefas",
          detail: `Nenhuma tarefa pode andar: ${keys(stuck)}.`,
          target: { kind: "tarefa", ref: first.key },
        },
      ];
    },
  },
  fechar_execucao: {
    actor: "claude",
    role: "executar",
    command: follow,
    build: one<EpicView>("Fechar a execução", ({ snapshot }) =>
      snapshot.epic.track === "completa"
        ? "Escrever o relatório e o roteiro de deploy e entregar a fase."
        : "Escrever o relatório e entregar a fase.",
    ),
  },
  conferir: {
    actor: "claude",
    role: "conferir",
    newConversation: true,
    command: follow,
    excludes: ({ snapshot }) => new Set(snapshot.roundExecutionSessionIds),
    build: one<EpicView>(
      "Conferir a execução",
      ({ snapshot }) =>
        `Rodada ${snapshot.epic.round}. Quem confere não pode ser a conversa que executou.`,
    ),
  },
  ler_conferencia: {
    actor: "voce",
    build: ({ snapshot }) => [
      {
        title: "Ler a conferência",
        detail: `Resultado da rodada ${snapshot.epic.round}.`,
        target: documentTarget(snapshot.epic.key, "conferencia"),
      },
    ],
  },
  aprovar_conferencia: {
    actor: "voce",
    build: one<EpicView>("Aprovar a conferência", ({ snapshot }) => approvalEffect(snapshot)),
  },
  publicar: {
    actor: "claude",
    role: "publicar",
    command: follow,
    build: one("Publicar", "Abrir os PRs e escrever o pedido de aprovação."),
  },
  voltar_para_execucao: {
    actor: "voce",
    build: one<EpicView>("Voltar para execução", ({ snapshot }) =>
      returnReason(snapshot.pullRequests),
    ),
  },
  enviar_pedido: {
    actor: "voce",
    build: ({ snapshot }) => [
      {
        title: "Enviar o pedido de aprovação",
        detail: "Copie o texto e envie ao grupo de tecnologia.",
        target: documentTarget(snapshot.epic.key, "pedido-aprovacao"),
      },
    ],
  },
  iniciar_subida: {
    actor: "voce",
    build: one("Iniciar a subida", "Quando os PRs estiverem aprovados."),
  },
  definir_passos: {
    actor: "claude",
    role: "subir",
    command: follow,
    build: one("Definir os passos da subida", "O roteiro ainda não tem passos registrados."),
  },
  fazer_preparo: {
    actor: "voce",
    build: ({ snapshot }) => prepDraft(snapshot.steps, snapshot.epic.key),
  },
  fazer_passo: {
    actor: "voce",
    build: ({ snapshot }) => currentStep(snapshot.steps, snapshot.epic.key, "Fazer"),
  },
  conferir_passo: {
    actor: "claude",
    role: "subir",
    command: follow,
    build: ({ snapshot }) => currentStep(snapshot.steps, snapshot.epic.key, "Conferir"),
  },
  decidir_bugs_abertos: {
    actor: "voce",
    build: ({ snapshot }) => {
      const bugs = openBugs(snapshot);
      return [
        {
          title: `Decidir ${plural(bugs.length, "bug aberto", "bugs abertos")}`,
          detail: `Transfira para Bugs globais ou descarte: ${keys(bugs)}.`,
          target: { kind: "tarefa", ref: bugs[0]?.key ?? "" },
        },
      ];
    },
  },
  encerrar: {
    actor: "voce",
    build: one("Encerrar o épico", "Todos os passos foram conferidos."),
  },
  corrigir_bugs: {
    actor: "claude",
    role: "executar",
    command: () => "/flux:bugs",
    build: ({ snapshot }) => {
      const running = withStatus(snapshot, "doing");
      const queue = queuedBugs(snapshot);
      const next = running[0] ?? queue[0];
      if (!next) return [];
      return [
        {
          title: running.length > 0 ? `Continuar ${keys(running)}` : "Corrigir os bugs da fila",
          detail: `${plural(queue.length, "bug", "bugs")} na fila. ${
            running.length > 1
              ? `${running.length} em andamento.`
              : `${running.length > 0 ? "Em andamento" : "Próximo"}: ${next.key}, ${next.title}`
          }`,
          target: { kind: "tarefa", ref: next.key },
        },
      ];
    },
  },
  conferir_bugs: {
    actor: "claude",
    role: "conferir",
    newConversation: true,
    command: () => "/flux:bugs conferir",
    excludes: ({ snapshot }) => {
      const waiting = globalBugs(snapshot, "review").slice(0, BUGS_PER_VERIFICATION);
      const [first, ...others] = waiting.map(sessionsThatWorked);
      return new Set(
        [...(first ?? [])].filter((id) => others.every((sessions) => sessions.has(id))),
      );
    },
    build: ({ snapshot }) => {
      const waiting = globalBugs(snapshot, "review");
      return [
        {
          title: `Conferir ${plural(waiting.length, "bug", "bugs")}`,
          detail: `Até ${BUGS_PER_VERIFICATION} por conversa. Agora: ${keys(waiting, BUGS_PER_VERIFICATION)}.`,
        },
      ];
    },
  },
  aprovar_bugs: {
    actor: "voce",
    build: ({ snapshot }) => {
      const verified = globalBugs(snapshot, "verified");
      return [
        {
          title: `Aprovar ${plural(verified.length, "bug conferido", "bugs conferidos")}`,
          detail: `${keys(verified)}.`,
        },
      ];
    },
  },
  montar_lote: {
    actor: "voce",
    build: ({ snapshot }) => {
      const bugs = inPublicationOrder(bugsToRelease(snapshot));
      return [
        {
          title: "Montar lote de publicação",
          detail: `${plural(bugs.length, "bug aprovado", "bugs aprovados")} e sem lote: ${keys(bugs)}.`,
        },
      ];
    },
  },
} satisfies Record<string, ActionSpec<EpicView>>;

const RELEASE_ACTIONS = {
  publicar_lote: {
    actor: "claude",
    role: "publicar",
    command: (ref) => `/flux:bugs publicar ${ref}`,
    build: one<ReleaseView>(
      "Publicar o lote",
      ({ release }) => `Abrir os PRs e escrever o pedido de aprovação de ${release.release.key}.`,
    ),
  },
  enviar_pedido: {
    actor: "voce",
    build: ({ release }) => [
      {
        title: `Enviar o pedido de aprovação de ${release.release.key}`,
        detail: "Copie o texto e envie ao grupo de tecnologia.",
        target: documentTarget(release.release.key, "pedido-aprovacao"),
      },
    ],
  },
  iniciar_subida: {
    actor: "voce",
    build: one<ReleaseView>(
      "Iniciar a subida do lote",
      ({ release }) => `${release.release.key}, quando os PRs estiverem aprovados.`,
    ),
  },
  fazer_preparo: {
    actor: "voce",
    build: ({ release }) => prepDraft(release.steps, release.release.key),
  },
  fazer_passo: {
    actor: "voce",
    build: ({ release }) => currentStep(release.steps, release.release.key, "Fazer"),
  },
  conferir_passo: {
    actor: "claude",
    role: "subir",
    command: (ref) => `/flux:bugs subir ${ref}`,
    build: ({ release }) => currentStep(release.steps, release.release.key, "Conferir"),
  },
  encerrar_lote: {
    actor: "voce",
    build: one<ReleaseView>(
      "Encerrar lote",
      ({ release }) => `Todos os passos de ${release.release.key} foram conferidos.`,
    ),
  },
} satisfies Record<string, ActionSpec<ReleaseView>>;

type EpicActionCode = keyof typeof EPIC_ACTIONS;
type ReleaseActionCode = keyof typeof RELEASE_ACTIONS;
export type ActionCode = EpicActionCode | ReleaseActionCode;

export type NextActionRule<Code extends ActionCode, Input> = {
  place: string;
  condition: string;
  codes: readonly Code[];
  applies: (input: Input) => boolean;
};

function at(
  phase: Phase,
  state: PhaseState | null,
  extra: (snapshot: NextActionSnapshot) => boolean = () => true,
) {
  return ({ snapshot }: EpicView): boolean =>
    snapshot.epic.kind === "normal" &&
    snapshot.epic.phase === phase &&
    (state === null || snapshot.epic.phaseState === state) &&
    extra(snapshot);
}

function onGlobal(extra: (snapshot: NextActionSnapshot) => boolean) {
  return ({ snapshot }: EpicView): boolean => snapshot.epic.kind === "global" && extra(snapshot);
}

const inStep =
  (position: StepPosition, extra: (snapshot: NextActionSnapshot) => boolean = () => true) =>
  (snapshot: NextActionSnapshot): boolean =>
    stepPosition(snapshot.steps) === position && extra(snapshot);

const isFree =
  (scope: PendencyScope) =>
  ({ pendencies }: NextActionSnapshot): boolean =>
    openPendencies(pendencies, scope).length === 0;

const hasOpenBugs = (snapshot: NextActionSnapshot) => openBugs(snapshot).length > 0;
const needsReturn = ({ pullRequests }: NextActionSnapshot) => returnReason(pullRequests) !== "";
const hasNewComments = ({ pullRequests }: NextActionSnapshot) =>
  commentsToAnalyze(pullRequests).length > 0;
const hasNoComments = (snapshot: NextActionSnapshot) =>
  !hasNewComments(snapshot) && commentsToReview(snapshot.pullRequests).length === 0;
const canExecute = (snapshot: NextActionSnapshot) =>
  withStatus(snapshot, "doing").length > 0 || startable(snapshot).length > 0;

function isStuckWithoutAnswer(snapshot: NextActionSnapshot): boolean {
  const stuck = withoutChoices(snapshot, "blocked", "todo");
  if (canExecute(snapshot) || stuck.length === 0) return false;
  return !stuck.some((task) => isHeld(task, snapshot.pendencies));
}

export const NEXT_ACTION_RULES: readonly NextActionRule<EpicActionCode, EpicView>[] = [
  {
    place: "qualquer",
    condition: "Pendência aberta de decisão ou pergunta que segura a fase atual ou a seguinte",
    codes: ["responder_pendencia"],
    applies: ({ snapshot }) => pendenciesForYou(snapshot).length > 0,
  },
  {
    place: "qualquer",
    condition: "Pendência aberta de dependência externa",
    codes: ["aguardar_terceiros"],
    applies: ({ snapshot }) => externalPendencies(snapshot).length > 0,
  },
  {
    place: "qualquer, menos `conferir`",
    condition: "Comentário de PR já analisado, à espera da sua decisão",
    codes: ["revisar_comentarios"],
    applies: ({ snapshot: { epic, pullRequests } }) =>
      epic.kind === "normal" &&
      epic.closedAt === null &&
      epic.phase !== "conferir" &&
      commentsToReview(pullRequests).length > 0,
  },
  {
    place: "planejar / trabalho",
    condition: "—",
    codes: ["planejar"],
    applies: at("planejar", "trabalho"),
  },
  {
    place: "planejar / entregue",
    condition: "—",
    codes: ["ler_plano", "pedir_revisao"],
    applies: at("planejar", "entregue"),
  },
  {
    place: "planejar / entregue",
    condition: "Sem pendência de início",
    codes: ["aprovar_sem_revisao"],
    applies: at("planejar", "entregue", isFree("inicio")),
  },
  {
    place: "revisar / trabalho",
    condition: "—",
    codes: ["revisar"],
    applies: at("revisar", "trabalho"),
  },
  {
    place: "revisar / entregue",
    condition: "Sem pendência de início",
    codes: ["aprovar_plano"],
    applies: at("revisar", "entregue", isFree("inicio")),
  },
  {
    place: "executar / trabalho",
    condition:
      "Da segunda rodada em diante, há bug a fazer que não impede a entrega e que você ainda não escolheu",
    codes: ["escolher_bugs"],
    applies: at("executar", null, (snapshot) => bugsToChoose(snapshot).length > 0),
  },
  {
    place: "executar / trabalho",
    condition: "PR aberto com comentário sem resposta e nenhuma tarefa em andamento",
    codes: ["analisar_comentarios"],
    applies: at(
      "executar",
      null,
      (snapshot) => hasNewComments(snapshot) && withStatus(snapshot, "doing").length === 0,
    ),
  },
  {
    place: "executar / trabalho",
    condition: "Há tarefa em andamento ou que pode ser assumida",
    codes: ["executar"],
    applies: at("executar", null, canExecute),
  },
  {
    place: "executar / trabalho",
    condition: "Nenhuma tarefa pode andar e nenhuma pendência as segura",
    codes: ["destravar"],
    applies: at("executar", null, isStuckWithoutAnswer),
  },
  {
    place: "executar / trabalho",
    condition: "Nada a fazer, em andamento ou bloqueado",
    codes: ["fechar_execucao"],
    applies: at(
      "executar",
      null,
      (snapshot) => withStatus(snapshot, "todo", "doing", "blocked").length === 0,
    ),
  },
  {
    place: "conferir / trabalho",
    condition: "—",
    codes: ["conferir"],
    applies: at("conferir", "trabalho"),
  },
  {
    place: "conferir / entregue",
    condition: "—",
    codes: ["ler_conferencia"],
    applies: at("conferir", "entregue"),
  },
  {
    place: "conferir / entregue, trilha simples",
    condition: "Bug do épico aberto",
    codes: ["decidir_bugs_abertos"],
    applies: at(
      "conferir",
      "entregue",
      (snapshot) => snapshot.epic.track === "simples" && hasOpenBugs(snapshot),
    ),
  },
  {
    place: "conferir / entregue",
    condition: "—",
    codes: ["aprovar_conferencia"],
    applies: at("conferir", "entregue"),
  },
  {
    place: "publicar / trabalho",
    condition: "—",
    codes: ["publicar"],
    applies: at("publicar", "trabalho"),
  },
  {
    place: "publicar / entregue",
    condition: "PR aberto com mudança pedida, verificação falhando ou conflito",
    codes: ["voltar_para_execucao"],
    applies: at("publicar", "entregue", needsReturn),
  },
  {
    place: "subir",
    condition: "PR aberto com mudança pedida, verificação falhando ou conflito",
    codes: ["voltar_para_execucao"],
    applies: at("subir", null, needsReturn),
  },
  {
    place: "publicar / entregue",
    condition: "PR aberto com comentário sem resposta",
    codes: ["analisar_comentarios"],
    applies: at("publicar", "entregue", hasNewComments),
  },
  {
    place: "publicar / entregue",
    condition: "Sem comentário de PR a analisar ou a revisar",
    codes: ["enviar_pedido"],
    applies: at("publicar", "entregue", hasNoComments),
  },
  {
    place: "publicar / entregue",
    condition: "Sem pendência de subida nem comentário de PR a analisar ou a revisar",
    codes: ["iniciar_subida"],
    applies: at(
      "publicar",
      "entregue",
      (snapshot) => hasNoComments(snapshot) && isFree("subida")(snapshot),
    ),
  },
  {
    place: "subir",
    condition: "Roteiro sem passos registrados",
    codes: ["definir_passos"],
    applies: at("subir", null, inStep("sem_passos")),
  },
  {
    place: "subir",
    condition: "Há item de preparo não marcado",
    codes: ["fazer_preparo"],
    applies: at("subir", null, inStep("preparo")),
  },
  {
    place: "subir",
    condition: "Próximo passo não feito",
    codes: ["fazer_passo"],
    applies: at("subir", null, inStep("fazer")),
  },
  {
    place: "subir",
    condition: "Passo feito e não conferido",
    codes: ["conferir_passo"],
    applies: at("subir", null, inStep("conferir")),
  },
  {
    place: "subir",
    condition: "PR aberto com comentário sem resposta",
    codes: ["analisar_comentarios"],
    applies: at("subir", null, hasNewComments),
  },
  {
    place: "subir",
    condition: "Todos conferidos, com bug do épico aberto",
    codes: ["decidir_bugs_abertos"],
    applies: at("subir", null, inStep("concluido", hasOpenBugs)),
  },
  {
    place: "subir",
    condition: "Todos conferidos, sem bug aberto",
    codes: ["encerrar"],
    applies: at(
      "subir",
      null,
      inStep("concluido", (snapshot) => !hasOpenBugs(snapshot)),
    ),
  },
  {
    place: "global",
    condition: "Bug em andamento, ou na fila e podendo ser assumido",
    codes: ["corrigir_bugs"],
    applies: onGlobal(
      (snapshot) => withStatus(snapshot, "doing").length > 0 || queuedBugs(snapshot).length > 0,
    ),
  },
  {
    place: "global",
    condition: "Bugs aguardando conferência",
    codes: ["conferir_bugs"],
    applies: onGlobal((snapshot) => globalBugs(snapshot, "review").length > 0),
  },
  {
    place: "global",
    condition: "Bugs conferidos",
    codes: ["aprovar_bugs"],
    applies: onGlobal((snapshot) => globalBugs(snapshot, "verified").length > 0),
  },
  {
    place: "global",
    condition: "Bugs aprovados, sem lote e fora de produção",
    codes: ["montar_lote"],
    applies: onGlobal((snapshot) => bugsToRelease(snapshot).length > 0),
  },
  {
    place: "qualquer",
    condition: "Pedido respondido que você ainda não concluiu, com o épico aberto",
    codes: ["ler_pedido"],
    applies: ({ snapshot }) =>
      snapshot.epic.closedAt === null && answeredRequests(snapshot).length > 0,
  },
];

const inRelease =
  (status: Release["status"], position?: StepPosition) =>
  ({ release }: ReleaseView): boolean =>
    release.release.status === status &&
    (position === undefined || stepPosition(release.steps) === position);

export const RELEASE_ACTION_RULES: readonly NextActionRule<ReleaseActionCode, ReleaseView>[] = [
  {
    place: "lote `publicar`",
    condition: "—",
    codes: ["publicar_lote"],
    applies: inRelease("publicar"),
  },
  {
    place: "lote `publicado`",
    condition: "—",
    codes: ["enviar_pedido", "iniciar_subida"],
    applies: inRelease("publicado"),
  },
  {
    place: "lote `subindo`",
    condition: "Há item de preparo não marcado",
    codes: ["fazer_preparo"],
    applies: inRelease("subindo", "preparo"),
  },
  {
    place: "lote `subindo`",
    condition: "Próximo passo não feito",
    codes: ["fazer_passo"],
    applies: inRelease("subindo", "fazer"),
  },
  {
    place: "lote `subindo`",
    condition: "Passo feito e não conferido",
    codes: ["conferir_passo"],
    applies: inRelease("subindo", "conferir"),
  },
  {
    place: "lote `subindo`",
    condition: "Todos conferidos",
    codes: ["encerrar_lote"],
    applies: inRelease("subindo", "concluido"),
  },
];

export function isSessionActive(session: Session, now: Timestamp): boolean {
  const silence = Date.parse(now) - Date.parse(session.lastSeenAt);
  return session.endedAt === null && silence < ACTIVE_SESSION_MINUTES * 60_000;
}

export function silentMinutes(lastSeenAt: Timestamp, now: number): number | null {
  const minutes = Math.floor((now - Date.parse(lastSeenAt)) / 60_000);
  return minutes >= SILENT_SESSION_MINUTES ? minutes : null;
}

type Scene = { ref: string; epicKey: string; sessions: Session[]; tasks: Task[]; now: Timestamp };

function findWorking(
  scene: Scene,
  role: Session["role"],
  excluded: Set<string>,
): Working | undefined {
  const session = scene.sessions
    .filter(
      (item) =>
        item.epicKey === scene.epicKey &&
        item.role === role &&
        !excluded.has(item.id) &&
        isSessionActive(item, scene.now),
    )
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))[0];
  if (!session) return undefined;
  return {
    sessionId: session.id,
    taskKeys: runningTasks(session.id, scene.tasks).map(({ key }) => key),
    lastSeenAt: session.lastSeenAt,
  };
}

function toActions<View>(
  code: ActionCode,
  spec: ActionSpec<View>,
  view: View,
  scene: Scene,
): Action[] {
  const drafts = spec.build(view);
  if (spec.actor !== "claude") {
    return drafts.map((draft) => ({ actor: spec.actor, code, ...draft }));
  }
  const working = findWorking(scene, spec.role, spec.excludes?.(view) ?? new Set());
  return drafts.map((draft) => ({
    actor: "claude",
    code,
    ...draft,
    ...(working
      ? { working }
      : {
          command: spec.command(scene.ref),
          ...(spec.newConversation ? { newConversation: true } : {}),
        }),
  }));
}

const ACTOR_ORDER: readonly Action["actor"][] = ["voce", "claude", "terceiros"];

function yoursFirst(actions: Action[]): Action[] {
  return ACTOR_ORDER.flatMap((actor) => actions.filter((action) => action.actor === actor));
}

export function nextReleaseAction(
  release: ReleaseSnapshot,
  sessions: Session[],
  now: Timestamp,
): Action[] {
  const { tasks } = release;
  const view: ReleaseView = { release };
  const scene = { ref: release.release.key, epicKey: GLOBAL_EPIC_KEY, sessions, tasks, now };
  const specs: Record<ReleaseActionCode, ActionSpec<ReleaseView>> = RELEASE_ACTIONS;
  return yoursFirst(
    RELEASE_ACTION_RULES.filter((rule) => rule.applies(view)).flatMap((rule) =>
      rule.codes.flatMap((code) => toActions(code, specs[code], view, scene)),
    ),
  ).map((action) => ({ ...action, releaseKey: release.release.key }));
}

export function nextAction(snapshot: NextActionSnapshot, now: Timestamp): Action[] {
  const { epic, sessions, tasks, releases } = snapshot;
  const view: EpicView = { snapshot };
  const scene = { ref: epic.key, epicKey: epic.key, sessions, tasks, now };
  const specs: Record<EpicActionCode, ActionSpec<EpicView>> = EPIC_ACTIONS;
  return yoursFirst([
    ...NEXT_ACTION_RULES.filter((rule) => rule.applies(view)).flatMap((rule) =>
      rule.codes.flatMap((code) => toActions(code, specs[code], view, scene)),
    ),
    ...(epic.kind === "global"
      ? releases.flatMap((release) => nextReleaseAction(release, sessions, now))
      : []),
  ]);
}

export function isWaitingForClaude(actions: readonly Action[]): boolean {
  const own = actions.filter((action) => action.actor === "claude");
  return own.length > 0 && own.every((action) => action.working === undefined);
}

export type Turn = "voce" | "claude_trabalhando" | "claude_parado" | "terceiros";

export function turnOf(actions: readonly Action[]): Turn | null {
  if (actions.some((action) => action.actor === "voce")) return "voce";
  const own = actions.filter((action) => action.actor === "claude");
  if (own.length > 0) return isWaitingForClaude(own) ? "claude_parado" : "claude_trabalhando";
  return actions.length > 0 ? "terceiros" : null;
}

export type ActionReference = {
  code: ActionCode;
  actor: Action["actor"];
  command: string | null;
  newConversation: boolean;
};

function describeAction<View>(
  code: ActionCode,
  spec: ActionSpec<View>,
  ref: string,
): ActionReference {
  const isClaude = spec.actor === "claude";
  return {
    code,
    actor: spec.actor,
    command: isClaude ? spec.command(ref) : null,
    newConversation: isClaude && spec.newConversation === true,
  };
}

export type NextActionReference = {
  scope: "epico" | "global" | "lote";
  phase: Phase | null;
  track: Track | null;
  place: string;
  condition: string;
  actions: ActionReference[];
};

function readPlace(place: string): Pick<NextActionReference, "scope" | "phase" | "track"> {
  const phase = PHASES_COMPLETA.find((name) => place.split(" / ")[0] === name) ?? null;
  return {
    scope: place === "global" ? "global" : "epico",
    phase,
    track: place.endsWith("trilha simples") ? "simples" : null,
  };
}

export function nextActionReference(): NextActionReference[] {
  const epicSpecs: Record<EpicActionCode, ActionSpec<EpicView>> = EPIC_ACTIONS;
  const releaseSpecs: Record<ReleaseActionCode, ActionSpec<ReleaseView>> = RELEASE_ACTIONS;
  return [
    ...NEXT_ACTION_RULES.map(({ place, condition, codes }) => ({
      ...readPlace(place),
      place,
      condition,
      actions: codes.map((code) => describeAction(code, epicSpecs[code], "EP-n")),
    })),
    ...RELEASE_ACTION_RULES.map(({ place, condition, codes }) => ({
      scope: "lote" as const,
      phase: null,
      track: null,
      place,
      condition,
      actions: codes.map((code) => describeAction(code, releaseSpecs[code], "L-n")),
    })),
  ];
}
