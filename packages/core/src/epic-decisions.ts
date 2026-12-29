import {
  approvePlan,
  approvePlanWithoutReview,
  approveVerification,
  askPlanChanges,
  closeEpic,
  EPIC_TRANSITIONS,
  type EpicChange,
  type EpicCommandName,
  type EpicSnapshot,
  isPlacedFor,
  markStepDone,
  rejectVerification,
  reopenEpic,
  requestReview,
  returnToExecution,
  startDeploy,
} from "./epic-machine.ts";
import { actionLabel } from "./how-to.ts";
import type { Actor } from "./model/actor.ts";
import type { Timestamp } from "./model/shared.ts";
import {
  type Action,
  type ActionCode,
  type NextActionSnapshot,
  nextAction,
  returnReason,
} from "./next-action.ts";
import { commentsToAnalyze, commentsToReview } from "./pr-comments.ts";
import type { Result } from "./result.ts";
import { firstUndone, type MarkableSteps } from "./step-rules.ts";

const YOU: Actor = { kind: "voce" };
const ANY_REASON = { reason: "motivo" };

export type DecisionPlace = "principal" | "secundaria" | "menu";

type DecisionSpec = {
  transition: EpicCommandName;
  code: ActionCode | null;
  place: DecisionPlace;
  label?: string;
  attempt: (snapshot: EpicSnapshot, now: Timestamp) => Result<EpicChange>;
};

const PHASE_DECISIONS = {
  "pedir-revisao": {
    transition: "requestReview",
    code: "pedir_revisao",
    place: "principal",
    attempt: (snapshot, now) => requestReview(snapshot, {}, YOU, now),
  },
  "aprovar-sem-revisao": {
    transition: "approvePlanWithoutReview",
    code: "aprovar_sem_revisao",
    place: "menu",
    attempt: (snapshot, now) => approvePlanWithoutReview(snapshot, ANY_REASON, YOU, now),
  },
  "aprovar-plano": {
    transition: "approvePlan",
    code: "aprovar_plano",
    place: "principal",
    attempt: (snapshot, now) => approvePlan(snapshot, {}, YOU, now),
  },
  "pedir-ajustes": {
    transition: "askPlanChanges",
    code: null,
    place: "secundaria",
    label: "Pedir ajustes",
    attempt: (snapshot, now) => askPlanChanges(snapshot, { text: ANY_REASON.reason }, YOU, now),
  },
  "aprovar-conferencia": {
    transition: "approveVerification",
    code: "aprovar_conferencia",
    place: "principal",
    attempt: (snapshot, now) => approveVerification(snapshot, {}, YOU, now),
  },
  "devolver-conferencia": {
    transition: "rejectVerification",
    code: null,
    place: "secundaria",
    label: "Devolver para execução",
    attempt: (snapshot, now) => rejectVerification(snapshot, ANY_REASON, YOU, now),
  },
  "iniciar-subida": {
    transition: "startDeploy",
    code: "iniciar_subida",
    place: "principal",
    attempt: (snapshot, now) => startDeploy(snapshot, {}, YOU, now),
  },
  encerrar: {
    transition: "closeEpic",
    code: "encerrar",
    place: "principal",
    attempt: (snapshot, now) => closeEpic(snapshot, {}, YOU, now),
  },
  "voltar-para-execucao": {
    transition: "returnToExecution",
    code: "voltar_para_execucao",
    place: "secundaria",
    attempt: (snapshot, now) => returnToExecution(snapshot, ANY_REASON, YOU, now),
  },
  reabrir: {
    transition: "reopenEpic",
    code: null,
    place: "menu",
    label: "Reabrir",
    attempt: (snapshot, now) =>
      reopenEpic(snapshot, { phase: "executar", ...ANY_REASON }, YOU, now),
  },
} satisfies Record<string, DecisionSpec>;

export type PhaseDecisionName = keyof typeof PHASE_DECISIONS;
export type DecisionName = PhaseDecisionName | "foco-da-conferencia";
export type EpicDecision = {
  name: DecisionName;
  label: string;
  place: DecisionPlace;
  code: ActionCode | null;
};
export type BlockedActions = Partial<Record<PhaseDecisionName | "marcar-passo", string>>;
export type EpicDecisions = {
  available: EpicDecision[];
  blockedActions: BlockedActions;
  markable: MarkableSteps;
};

const ENTRIES = Object.entries(PHASE_DECISIONS) as [PhaseDecisionName, DecisionSpec][];

const FOCUS: EpicDecision = {
  name: "foco-da-conferencia",
  label: "Orientar a conferência",
  place: "secundaria",
  code: null,
};

function acceptsFocus({ epic }: EpicSnapshot, actions: readonly Action[]): boolean {
  if (epic.kind === "global" || epic.phaseState !== "trabalho") return false;
  if (epic.phase === "executar") return true;
  return actions.some(({ code, working }) => code === "conferir" && working === undefined);
}

function markableSteps({ epic, steps }: EpicSnapshot): MarkableSteps {
  if (!isPlacedFor(epic, "markStepDone")) return { preparo: null, passo: null };
  return firstUndone(steps);
}

export function epicDecisions(snapshot: NextActionSnapshot, now: Timestamp): EpicDecisions {
  const { epic, pullRequests } = snapshot;
  const placed = ENTRIES.filter(
    ([name, spec]) =>
      isPlacedFor(epic, spec.transition) &&
      !(name === "voltar-para-execucao" && epic.phase === "conferir"),
  );
  const hasReview = epic.phase !== "conferir" && commentsToReview(pullRequests).length > 0;
  const isAnalyzing = epic.phase === "publicar" && commentsToAnalyze(pullRequests).length > 0;
  const mustReturn = returnReason(pullRequests) !== "";
  const blockedActions: BlockedActions = {};
  for (const [name, spec] of placed) {
    const tried = spec.attempt(snapshot, now);
    if (!tried.ok) blockedActions[name] = tried.message;
  }
  const markable = markableSteps(snapshot);
  if (markable.passo !== null) {
    const tried = markStepDone(snapshot, { n: markable.passo }, YOU, now);
    if (!tried.ok) blockedActions["marcar-passo"] = tried.message;
  }
  const placeOf = (name: PhaseDecisionName, { place }: DecisionSpec): DecisionPlace => {
    const demoted = place === "principal" ? "secundaria" : place;
    if (hasReview) return demoted;
    if (!mustReturn) return isAnalyzing ? demoted : place;
    if (name === "voltar-para-execucao") return "principal";
    return demoted;
  };
  const available = placed
    .filter(([name]) => name !== "encerrar" || blockedActions.encerrar === undefined)
    .map(
      ([name, spec]): EpicDecision => ({
        name,
        label:
          spec.code === null
            ? (spec.label ?? EPIC_TRANSITIONS[spec.transition].label)
            : actionLabel(spec.code, epic.track),
        place: placeOf(name, spec),
        code: spec.code,
      }),
    );
  if (acceptsFocus(snapshot, nextAction(snapshot, now))) available.push(FOCUS);
  return { available, blockedActions, markable };
}
