import type { Turn } from "@flux/core";
import type { ReactNode } from "react";
import { cx } from "../lib/class-names.ts";
import { ActorBadge } from "../ui/Badge.tsx";

export const BANDS: Record<Turn, string> = {
  voce: "bg-actor-you-soft",
  claude_trabalhando: "bg-actor-claude-working-soft",
  claude_parado: "bg-actor-claude-idle-soft",
  terceiros: "bg-actor-others-soft",
};

export function Band({
  turn,
  title,
  controls,
  children,
}: {
  turn: Turn | null;
  title: string;
  controls: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label="Próxima ação"
      data-turn={turn ?? "encerrado"}
      className={cx(
        "mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg px-4 py-3",
        turn ? BANDS[turn] : "bg-surface",
      )}
    >
      <div className="min-w-0 grow basis-80 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {turn && <ActorBadge turn={turn} />}
          <p className="text-base font-semibold">{title}</p>
        </div>
        {children}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">{controls}</div>
    </section>
  );
}
