import type { z } from "zod";
import { requireYou } from "./actor-rules.ts";
import { newEvent } from "./changes.ts";
import type { pendencyInputSchema } from "./commands.ts";
import type { Actor } from "./model/actor.ts";
import type { Decision } from "./model/decision.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Pendency, PendencyScope } from "./model/pendency.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";

export function openPendencies(pendencies: Pendency[], scope: PendencyScope): Pendency[] {
  return pendencies.filter((p) => p.status === "aberta" && p.blocks.scope === scope);
}

export function holdsTask({ status, blocks }: Pendency, taskKey: string): boolean {
  return status === "aberta" && blocks.scope === "tarefa" && blocks.ref === taskKey;
}

export function resolvePendency(
  pendency: Pendency,
  command: { answer: string },
  actor: Actor,
  now: Timestamp,
): Result<{ pendency: Pendency; events: NewEvent[] }> {
  const you = requireYou(actor, "Resolver pendência", pendency.key);
  if (!you.ok) return you;
  if (pendency.status === "resolvida") return ok({ pendency, events: [] });
  const answer = command.answer.trim();
  if (!answer) {
    return refuse(
      "resposta_obrigatoria",
      `${pendency.key} precisa de uma resposta para ser resolvida.`,
      `escreva a resposta na tela, em ${pendency.key}.`,
    );
  }
  return ok({
    pendency: { ...pendency, status: "resolvida", answer, resolvedAt: now },
    events: [
      {
        at: now,
        actor,
        epicKey: pendency.epicKey,
        taskKey: null,
        type: "pendencia_resolvida",
        summary: `${pendency.key} resolvida: ${answer}`,
        before: { status: "aberta" },
        after: { status: "resolvida", answer },
      },
    ],
  });
}

export type PendencyInput = z.infer<typeof pendencyInputSchema>;

export function createPendency(
  state: { epic: Epic; tasks: Task[]; key: string },
  input: PendencyInput,
  actor: Actor,
  now: Timestamp,
): Result<{ pendency: Pendency; events: NewEvent[] }> {
  const { epic, tasks, key } = state;
  const allowed = requireOperator("createPendency", actor, epic.key);
  if (!allowed.ok) return allowed;
  const { scope, ref } = input.blocks;
  if (scope === "tarefa" && !tasks.some((task) => task.key === ref)) {
    return refuse(
      "pendencia_sem_tarefa",
      ref
        ? `${ref} não é uma tarefa de ${epic.key}.`
        : "Falta dizer qual tarefa a pendência segura.",
      `informe a tarefa em bloqueia.ref e repita: flux pendencia criar ${epic.key} --arquivo pendencia.json`,
    );
  }
  const pendency: Pendency = {
    ...input,
    key,
    epicKey: epic.key,
    status: "aberta",
    answer: null,
    resolvedAt: null,
  };
  return ok({
    pendency,
    events: [
      newEvent(
        {
          type: "pendencia_criada",
          summary: `${key} criada: ${pendency.title}`,
          epicKey: epic.key,
          taskKey: scope === "tarefa" ? (ref ?? null) : null,
          after: pendency,
        },
        actor,
        now,
      ),
    ],
  });
}

export type DecisionChange = { decision: Decision; events: NewEvent[] };

function decide(decision: Decision, actor: Actor, now: Timestamp): DecisionChange {
  return {
    decision,
    events: [
      newEvent(
        {
          type: "decisao_registrada",
          summary: `${decision.key}: ${decision.text}`,
          epicKey: decision.epicKey,
          after: decision,
        },
        actor,
        now,
      ),
    ],
  };
}

export function recordDecision(
  state: { epicKey: string; key: string },
  command: { text: string },
  actor: Actor,
  now: Timestamp,
): Result<DecisionChange> {
  const { epicKey, key } = state;
  const allowed = requireOperator("recordDecision", actor, epicKey);
  if (!allowed.ok) return allowed;
  const text = command.text.trim();
  if (!text) {
    return refuse(
      "texto_obrigatorio",
      "A decisão precisa de um texto.",
      `diga o que foi decidido: flux decisao registrar ${epicKey} "texto"`,
    );
  }
  const source = actor.kind === "voce" ? "voce" : "sessao";
  return ok(decide({ key, epicKey, text, decidedAt: now, source, pendencyKey: null }, actor, now));
}

export function decisionOf(
  pendency: Pendency,
  key: string,
  actor: Actor,
  now: Timestamp,
): DecisionChange {
  return decide(
    {
      key,
      epicKey: pendency.epicKey,
      text: `${pendency.title}${pendency.title.endsWith("?") ? "" : ":"} ${pendency.answer ?? ""}`,
      decidedAt: now,
      source: "pendencia",
      pendencyKey: pendency.key,
    },
    actor,
    now,
  );
}
