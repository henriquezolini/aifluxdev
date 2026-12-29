import {
  type Epic,
  type EpicDetail,
  PHASE_LABELS,
  PHASE_STATE_LABELS,
  type Turn,
} from "@flux/core";
import { Check, ChevronUp, Minus } from "lucide-react";
import { cx } from "../lib/class-names.ts";
import { formatDay } from "../lib/format.ts";

const COLUMNS: Record<number, string> = {
  5: "grid-cols-[repeat(4,minmax(0,1fr))_auto]",
  7: "grid-cols-[repeat(6,minmax(0,1fr))_auto]",
};
const FROM = [
  "col-start-1",
  "col-start-2",
  "col-start-3",
  "col-start-4",
  "col-start-5",
  "col-start-6",
  "col-start-7",
];
const UNTIL = [
  "col-end-1",
  "col-end-2",
  "col-end-3",
  "col-end-4",
  "col-end-5",
  "col-end-6",
  "col-end-7",
];
const CURRENT: Record<Turn, string> = {
  voce: "bg-actor-you",
  claude_trabalhando: "bg-actor-claude-working",
  claude_parado: "bg-actor-claude-idle",
  terceiros: "bg-actor-others",
};
const CURRENT_TEXT: Record<Turn, string> = {
  voce: "text-actor-you",
  claude_trabalhando: "text-actor-claude-working",
  claude_parado: "text-actor-claude-idle",
  terceiros: "text-actor-others",
};

export function PhaseRail({
  epic,
  trail: { phases, returned },
  turn,
}: Pick<EpicDetail, "trail"> & { epic: Epic; turn: Turn | null }) {
  const at = (phase: string) => phases.findIndex((mark) => mark.phase === phase);
  const columns = COLUMNS[phases.length] ?? COLUMNS[7];
  const last = phases.length - 1;
  return (
    <div className="overflow-x-auto pb-3">
      <div className={cx("grid min-w-2xl", columns)}>
        <ol aria-label="Fases" className="col-span-full grid grid-cols-subgrid">
          {phases.map(({ phase, state, completedAt }, index) => {
            const isCurrent = state === "atual";
            const isPast = state === "concluida" || state === "pulada";
            return (
              <li
                key={phase}
                data-phase={phase}
                data-state={state}
                aria-current={isCurrent ? "step" : undefined}
                className="relative flex gap-2"
              >
                {index < last && (
                  <span
                    aria-hidden
                    className={cx(
                      "absolute top-3 right-0 left-6 h-0.5",
                      isPast ? "bg-success" : "bg-border",
                    )}
                  />
                )}
                <span
                  aria-hidden
                  className={cx(
                    "relative flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    state === "concluida" && "bg-success text-text-inverse",
                    state === "pulada" && "bg-surface-sunken text-text-muted",
                    isCurrent && cx("text-text-inverse", turn ? CURRENT[turn] : "bg-text"),
                    state === "futura" &&
                      "border border-border-strong bg-surface-raised text-text-muted",
                  )}
                >
                  {state === "concluida" ? (
                    <Check className="size-4" />
                  ) : state === "pulada" ? (
                    <Minus className="size-4" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={cx(
                    "relative -ml-2 self-start bg-surface-raised px-2 leading-5",
                    index === last && "pr-0 whitespace-nowrap",
                  )}
                >
                  <span
                    className={cx(
                      "block font-semibold",
                      isCurrent && turn ? CURRENT_TEXT[turn] : !isPast && "text-text-muted",
                    )}
                  >
                    {PHASE_LABELS[phase]}
                  </span>
                  <span className="block text-xs text-text-muted">
                    {isCurrent && PHASE_STATE_LABELS[epic.phaseState]}
                    {isCurrent && epic.round > 1 && `, rodada ${epic.round}`}
                    {state === "pulada" && "Dispensada"}
                    {completedAt && formatDay(completedAt)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        {returned && (
          <div className="col-span-full mt-1 grid min-h-4 grid-cols-subgrid">
            <span
              aria-hidden
              className={cx(
                "relative row-start-1 -mr-3 ml-3 h-3 rounded-b-md border-x-2 border-b-2 border-border-strong",
                FROM[at(returned.to)],
                UNTIL[at(returned.from)],
              )}
            >
              <ChevronUp
                strokeWidth={3}
                className="absolute -top-1.5 -left-2.25 size-4 text-text-muted"
              />
            </span>
            <p
              className={cx(
                "text-xs font-medium whitespace-nowrap text-text-muted",
                at(returned.from) === last
                  ? "col-span-full row-start-2 justify-self-end"
                  : cx("row-start-1 ml-6", FROM[at(returned.from)]),
              )}
            >
              Voltou para {PHASE_LABELS[returned.to]}, rodada {epic.round}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
