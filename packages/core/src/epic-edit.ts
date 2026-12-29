import type { z } from "zod";
import { changedFields, newEvent, previousFields } from "./changes.ts";
import type { epicEditSchema, epicInputSchema } from "./commands.ts";
import { PHASE_LABELS, TRACK_LABELS } from "./labels.ts";
import type { Actor } from "./model/actor.ts";
import type { Company } from "./model/company.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import { phasesOf } from "./model/phase.ts";
import type { Timestamp } from "./model/shared.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";

export type EpicInput = z.infer<typeof epicInputSchema>;
export type EpicEdit = z.infer<typeof epicEditSchema>;
export type EpicEditChange = { epic: Epic; events: NewEvent[] };

const blankEpic = {
  phaseState: "trabalho",
  round: 1,
  verdict: null,
  branchHeads: [],
  closedAt: null,
} as const satisfies Partial<Epic>;

export function globalEpicOf(company: Company, now: Timestamp): Epic {
  return {
    ...blankEpic,
    branchHeads: [],
    key: "EP-0",
    companyId: company.id,
    kind: "global",
    title: "Bugs globais",
    code: null,
    objective: "",
    track: company.track,
    phase: "executar",
    verificationFocus: null,
    window: null,
    createdAt: now,
  };
}

export function createEpic(
  state: { company: Company; key: string },
  input: EpicInput,
  actor: Actor,
  now: Timestamp,
): Result<EpicEditChange> {
  const allowed = requireOperator("createEpic", actor, state.company.name);
  if (!allowed.ok) return allowed;
  const epic: Epic = {
    ...blankEpic,
    branchHeads: [],
    key: state.key,
    companyId: state.company.id,
    kind: "normal",
    phase: "planejar",
    createdAt: now,
    ...input,
    track: input.track ?? state.company.track,
  };
  return ok({
    epic,
    events: [
      newEvent(
        {
          type: "epico_criado",
          summary: `${epic.key} criado: ${epic.title}`,
          epicKey: epic.key,
          after: epic,
        },
        actor,
        now,
      ),
    ],
  });
}

export function editEpic(
  epic: Epic,
  edit: EpicEdit,
  actor: Actor,
  now: Timestamp,
): Result<EpicEditChange> {
  const allowed = requireOperator("editEpic", actor, epic.key);
  if (!allowed.ok) return allowed;
  if (epic.kind === "global") {
    return refuse(
      "epico_global_fixo",
      `${epic.key} é o épico de bugs globais e não é editado.`,
      "para um trabalho com fases, crie um épico na tela.",
    );
  }
  const patch = changedFields(epic, edit as Partial<Epic>);
  if (Object.keys(patch).length === 0) return ok({ epic, events: [] });
  if (actor.kind !== "voce" && ("track" in patch || "verificationFocus" in patch)) {
    return refuse(
      "so_voce",
      "Trocar a trilha e o foco da conferência é decisão de quem usa o painel, não de uma sessão.",
      `peça para fazer isso na tela, em ${epic.key}.`,
    );
  }
  if (patch.track !== undefined && !phasesOf(patch.track).includes(epic.phase)) {
    return refuse(
      "trilha_sem_a_fase",
      `${epic.key} está em ${PHASE_LABELS[epic.phase]}, que não existe na trilha ${TRACK_LABELS[patch.track]}.`,
      `antes, use "Voltar para execução" na tela, em ${epic.key}.`,
    );
  }
  return ok({
    epic: { ...epic, ...patch },
    events: [
      newEvent(
        {
          type: "epico_editado",
          summary: `${epic.key} editado`,
          epicKey: epic.key,
          before: previousFields(epic, patch),
          after: patch,
        },
        actor,
        now,
      ),
    ],
  });
}
