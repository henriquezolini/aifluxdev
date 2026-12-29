import type { Epic } from "./model/epic.ts";
import type { Event } from "./model/event.ts";
import { type Phase, phasesOf } from "./model/phase.ts";
import type { Timestamp } from "./model/shared.ts";

export type PhaseMark = {
  phase: Phase;
  state: "concluida" | "pulada" | "atual" | "futura";
  completedAt: Timestamp | null;
};
export type PhaseReturn = { from: Phase; to: Phase };
export type PhaseTrail = { phases: PhaseMark[]; returned: PhaseReturn | null };

type PhaseEvent = Pick<Event, "at" | "before" | "after">;
type Move = { at: Timestamp; from: Phase; to: Phase; isNewRound: boolean };

function moveOf({ at, before, after }: PhaseEvent): Move[] {
  const [from, to] = [before?.phase as Phase | undefined, after?.phase as Phase | undefined];
  if (!from || !to || from === to) return [];
  return [{ at, from, to, isNewRound: Number(after?.round ?? 0) > Number(before?.round ?? 0) }];
}

export function phaseTrail(epic: Epic, newestFirst: readonly PhaseEvent[]): PhaseTrail {
  const phases = phasesOf(epic.track);
  const moves = newestFirst.flatMap(moveOf);
  const position = phases.indexOf(epic.phase);
  const marks = phases.map((phase, index): PhaseMark => {
    if (index > position) return { phase, state: "futura", completedAt: null };
    if (index === position) {
      if (epic.closedAt === null) return { phase, state: "atual", completedAt: null };
      return { phase, state: "concluida", completedAt: epic.closedAt };
    }
    const left = moves.find(({ from, to }) => from === phase && phases.indexOf(to) > index);
    const jumped = moves.find(
      ({ from, to }) => phases.indexOf(from) < index && phases.indexOf(to) > index,
    );
    if (jumped && (!left || Date.parse(left.at) < Date.parse(jumped.at))) {
      return { phase, state: "pulada", completedAt: null };
    }
    return { phase, state: "concluida", completedAt: left?.at ?? null };
  });
  const back = epic.round > 1 ? moves.find(({ isNewRound }) => isNewRound) : undefined;
  return { phases: marks, returned: back ? { from: back.from, to: back.to } : null };
}
