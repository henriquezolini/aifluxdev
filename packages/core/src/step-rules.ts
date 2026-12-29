import { requireEvidence } from "./evidence.ts";
import type { Actor } from "./model/actor.ts";
import type { DeployStep } from "./model/deploy-step.ts";
import type { NewEvent } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";
import { type Missing, ok, type Result, refuse } from "./result.ts";

export type StepCommand = { n: number };
export type CheckStepCommand = { n: number; evidence: string };
export type StepScript = { ref: string; epicKey: string; steps: DeployStep[] };
export type StepChange = { step: DeployStep; events: NewEvent[] };

export function stepsOfKind(steps: DeployStep[], kind: DeployStep["kind"]): DeployStep[] {
  return steps.filter((step) => step.kind === kind).sort((a, b) => a.n - b.n);
}

function findStep(script: StepScript, kind: DeployStep["kind"], n: number): Result<DeployStep> {
  const step = stepsOfKind(script.steps, kind).find((item) => item.n === n);
  if (step) return ok(step);
  return refuse(
    "passo_inexistente",
    `${script.ref} não tem ${kind === "preparo" ? "item de preparo" : "passo"} ${n}.`,
    `veja o roteiro na tela, em ${script.ref}.`,
  );
}

function changeStep(
  script: StepScript,
  step: DeployStep,
  patch: Partial<DeployStep>,
  event: { type: string; summary: string },
  actor: Actor,
  now: Timestamp,
): Result<StepChange> {
  const current: Record<string, unknown> = step;
  const before = Object.fromEntries(Object.keys(patch).map((field) => [field, current[field]]));
  const place = {
    ...(step.releaseKey ? { releaseKey: step.releaseKey } : {}),
    kind: step.kind,
    n: step.n,
  };
  return ok({
    step: { ...step, ...patch },
    events: [
      {
        at: now,
        actor,
        epicKey: script.epicKey,
        taskKey: step.taskKey,
        type: event.type,
        summary: step.releaseKey ? `${step.releaseKey}: ${event.summary}` : event.summary,
        before: { ...place, ...before },
        after: { ...place, ...patch },
      },
    ],
  });
}

export function completePrep(
  script: StepScript,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<StepChange> {
  const found = findStep(script, "preparo", command.n);
  if (!found.ok) return found;
  if (found.value.doneAt !== null) return ok({ step: found.value, events: [] });
  return changeStep(
    script,
    found.value,
    { doneAt: now },
    { type: "preparo_feito", summary: `Preparo ${command.n} feito: ${found.value.title}` },
    actor,
    now,
  );
}

export function completeStep(
  script: StepScript,
  command: StepCommand,
  actor: Actor,
  now: Timestamp,
): Result<StepChange> {
  const found = findStep(script, "passo", command.n);
  if (!found.ok) return found;
  if (found.value.doneAt !== null) return ok({ step: found.value, events: [] });
  const openPrep = stepsOfKind(script.steps, "preparo").filter((step) => step.doneAt === null);
  if (openPrep.length > 0) {
    return refuse(
      "preparo_pendente",
      `Há item de preparo sem marcar: ${openPrep.map((step) => step.title).join("; ")}.`,
      `marque os itens de preparo na tela, em ${script.ref}.`,
    );
  }
  const previous = stepsOfKind(script.steps, "passo").find(
    (step) => step.n < command.n && step.doneAt === null,
  );
  if (previous) {
    return refuse(
      "passo_fora_de_ordem",
      `O passo ${previous.n} vem antes do passo ${command.n} e ainda não foi feito.`,
      `marque antes o passo ${previous.n} na tela, em ${script.ref}.`,
    );
  }
  return changeStep(
    script,
    found.value,
    { doneAt: now },
    { type: "passo_feito", summary: `Passo ${command.n} feito: ${found.value.title}` },
    actor,
    now,
  );
}

export function confirmStep(
  script: StepScript,
  command: CheckStepCommand,
  sessionId: string,
  actor: Actor,
  now: Timestamp,
): Result<StepChange> {
  const found = findStep(script, "passo", command.n);
  if (!found.ok) return found;
  if (found.value.checkedAt !== null) return ok({ step: found.value, events: [] });
  if (found.value.doneAt === null) {
    return refuse(
      "passo_nao_feito",
      `O passo ${command.n} de ${script.ref} ainda não foi marcado como feito.`,
      `peça para marcar o passo ${command.n} na tela, em ${script.ref}.`,
    );
  }
  const evidence = requireEvidence(
    command.evidence,
    `flux subida conferir ${script.ref} ${command.n}`,
  );
  if (!evidence.ok) return evidence;
  return changeStep(
    script,
    found.value,
    { checkedAt: now, checkedBySessionId: sessionId, evidence: evidence.value },
    { type: "passo_conferido", summary: `Passo ${command.n} conferido: ${evidence.value}` },
    actor,
    now,
  );
}

export function uncheckedSteps(ref: string, steps: DeployStep[]): Missing[] {
  return stepsOfKind(steps, "passo")
    .filter((step) => step.checkedAt === null)
    .map((step) => ({
      what: `conferir o passo ${step.n}`,
      next:
        step.doneAt === null
          ? `marque o passo ${step.n} como feito na tela`
          : `confira: flux subida conferir ${ref} ${step.n} "evidência"`,
    }));
}

export type MarkableSteps = { preparo: number | null; passo: number | null };

export function firstUndone(steps: DeployStep[]): MarkableSteps {
  const first = (kind: DeployStep["kind"]) =>
    stepsOfKind(steps, kind).find((step) => step.doneAt === null)?.n ?? null;
  return { preparo: first("preparo"), passo: first("passo") };
}
