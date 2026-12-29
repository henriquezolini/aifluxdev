import type { Epic } from "./model/epic.ts";
import type { Release } from "./model/release.ts";
import type { Task } from "./model/task.ts";
import type { Action, ActionCode } from "./next-action.ts";
import type { Missing } from "./result.ts";
import { sessionsThatWorked } from "./task-machine.ts";

export const START_SESSION_STEP =
  "abra o Claude Code na pasta da empresa; a sessão é registrada sozinha.";
export const OVERVIEW_STEP = "veja os épicos e de quem é a vez: flux situacao";

export type Viewer = { sessionId: string | null; justDelivered?: boolean };

const asFluxCommand = (shortcut: string): string =>
  shortcut
    .replace(/^\/flux:seguir/, "flux proximo")
    .replace(/^\/flux:bugs/, "flux proximo --ordem bugs");

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export function followOrder(ref: string): string {
  return ref.startsWith("L-") ? `flux lote ver ${ref}` : `flux proximo ${ref}`;
}

function waitingStep(actions: readonly Action[], ref: string): string {
  const yours = actions.filter((action) => action.actor === "voce");
  if (yours.length > 0) {
    const titles = yours.slice(0, 3).map((action) => lowerFirst(action.title));
    return `peça na tela, em ${ref}: ${titles.join("; ")}`;
  }
  const outside = actions.find((action) => action.actor === "terceiros");
  return outside ? `${lowerFirst(outside.title)}. Veja: flux situacao ${ref}` : OVERVIEW_STEP;
}

export function describeWait(actions: readonly Action[], ref: string): string | null {
  const titles = (actor: Action["actor"]) =>
    actions.filter((action) => action.actor === actor).map(({ title }) => lowerFirst(title));
  const yours = titles("voce");
  const outside = titles("terceiros");
  const also = outside.length > 0 ? `; de terceiros: ${outside.join("; ")}` : "";
  if (yours.length > 0) {
    return `a vez é minha, não do Claude; na tela, em ${ref}, falta: ${yours.join("; ")}${also}.`;
  }
  return outside.length > 0
    ? `a vez é de terceiros; falta: ${outside.join("; ")}, e eu registro a resposta na tela, em ${ref}.`
    : null;
}

export function nextStep(
  actions: readonly Action[],
  ref: string,
  { justDelivered = false }: Pick<Viewer, "justDelivered"> = {},
): string {
  const own = actions.find((action) => action.actor === "claude");
  if (!own) return waitingStep(actions, ref);
  if (own.command === undefined) return followOrder(ref);
  if (own.newConversation && justDelivered) {
    return `peça para abrir uma conversa nova e digitar ${own.command}`;
  }
  return asFluxCommand(own.command);
}

type StepOf = (ref: string, target: string) => string;

const deliver: StepOf = (ref) => `ao terminar, rode: flux fase entregar ${ref} "nota"`;
const seeTask: StepOf = (_ref, target) => `flux tarefa ver ${target}`;
const seeWaiting: StepOf = (ref) => `flux tarefa listar ${ref} --status review`;

const FIRST_COMMANDS: Partial<Record<ActionCode, StepOf>> = {
  planejar: deliver,
  revisar: deliver,
  executar: seeTask,
  destravar: seeTask,
  fechar_execucao: deliver,
  conferir: seeWaiting,
  publicar: (ref) => `flux repos ${ref}`,
  definir_passos: (ref) => `flux subida definir ${ref} --arquivo passos.json`,
  conferir_passo: (_ref, target) =>
    `flux subida conferir ${target.replace(" passo", "")} "evidência"`,
  corrigir_bugs: seeTask,
  conferir_bugs: seeWaiting,
};

export function firstStepOfOrder(actions: readonly Action[], ref: string): string {
  const own = actions.find((action) => action.actor === "claude");
  if (!own) return waitingStep(actions, ref);
  const step = FIRST_COMMANDS[own.code];
  if (step) return step(ref, own.target?.ref ?? "");
  return own.command && !ref.startsWith("L-") ? asFluxCommand(own.command) : followOrder(ref);
}

export function nextReleaseStep(
  release: Release,
  missing: readonly Missing[],
  actions: readonly Action[],
): string {
  if (missing[0]) return missing[0].next;
  return release.status === "publicar"
    ? `flux lote entregar ${release.key} "nota"`
    : firstStepOfOrder(actions, release.key);
}

export function nextTaskStep(task: Task, { sessionId }: Viewer): string {
  const { key, epicKey, status } = task;
  if (status === "todo") return `flux assumir ${key}`;
  if (status === "blocked") return `flux retomar ${key}`;
  if (status === "review" && !(sessionId && sessionsThatWorked(task).has(sessionId))) {
    return `flux conferir ${key} aprovar "evidência"`;
  }
  if (status !== "doing" || task.ownerSessionId !== sessionId) return followOrder(epicKey);
  const open = task.criteria.find((criterion) => !criterion.checked);
  if (open) {
    return `valide o critério #${open.n} e rode: flux criterio ${key} ${open.n} --evidencia "..."`;
  }
  const target = task.targets.find(({ repo }) => !task.commits.some((item) => item.repo === repo));
  if (target) {
    return `registre o commit: flux tarefa registrar ${key} --commit hash --repo ${target.repo}`;
  }
  return `flux entregar ${key} "nota"`;
}

export function resumeStep(epicKey: string | null): string {
  return epicKey === null || epicKey === "EP-0"
    ? "siga o que estava fazendo. Se perdeu o fio, rode: flux situacao"
    : `siga o que estava fazendo: flux proximo ${epicKey}`;
}

const ACTOR_NAMES = { voce: "você", claude: "Claude", terceiros: "terceiros" } as const;

export function describeTurn(actions: readonly Action[]): string {
  const firsts = (["voce", "claude", "terceiros"] as const).flatMap(
    (actor) => actions.find((action) => action.actor === actor) ?? [],
  );
  if (firsts.length === 0) return "ninguém";
  return firsts.map(({ actor, title }) => `${ACTOR_NAMES[actor]} (${title})`).join("; ");
}

export function nextStepOfEpics(epics: readonly (Epic & { nextActions: Action[] })[]): string {
  const open = epics.filter((epic) => epic.closedAt === null);
  const own = open.find(({ nextActions }) => nextActions.some(({ actor }) => actor === "claude"));
  if (own) return nextStep(own.nextActions, own.key);
  const waiting = open.find(({ nextActions }) => nextActions.length > 0);
  if (waiting) return nextStep(waiting.nextActions, waiting.key);
  return 'comece um épico: flux epico criar --titulo "título" --arquivo objetivo.md';
}
