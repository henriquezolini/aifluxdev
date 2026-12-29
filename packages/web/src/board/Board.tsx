import {
  boardOf,
  ENDED_SITUATIONS,
  type EpicDetail,
  matchesFilter,
  situationIn,
  type TaskCard,
} from "@flux/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useTasks } from "../api/tasks.ts";
import { plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { ApproveAll } from "./ApproveAll.tsx";
import { Card } from "./Card.tsx";
import { Columns } from "./Columns.tsx";
import { Filters } from "./Filters.tsx";
import { useBoardFilter } from "./filters.ts";
import { TaskDrawer } from "./TaskDrawer.tsx";
import { useCardDecisions } from "./use-card-decisions.tsx";
import { useMoves } from "./use-moves.ts";

function DiscardedDialog({
  cards,
  onOpen,
  onClose,
}: {
  cards: readonly TaskCard[];
  onOpen: (taskKey: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Descartadas" onClose={onClose}>
      <ul className="divide-y divide-border">
        {cards.map(({ key, title, whyHere }) => (
          <li key={key} className="py-3 first:pt-0 last:pb-0">
            <p>
              <Key onClick={() => onOpen(key)}>{key}</Key> {title}
            </p>
            {whyHere && <p className="text-text-muted">{whyHere}</p>}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

const NO_CARDS: TaskCard[] = [];
const CARD_HEIGHT = 150;

function useSituatedCards({ epic, pullRequests }: EpicDetail, cards: TaskCard[]): TaskCard[] {
  return useMemo(() => {
    const place = situationIn({ epic, tasks: cards, pullRequests });
    return cards.map((card) => {
      const situation = place(card);
      return card.situation === situation ? card : { ...card, situation };
    });
  }, [epic, cards, pullRequests]);
}

function Cards({ detail, cards: loaded }: { detail: EpicDetail; cards: TaskCard[] }) {
  const { epic, pendencies, sessions } = detail;
  const cards = useSituatedCards(detail, loaded);
  const { companyId, key: epicKey } = epic;
  const [params, setParams] = useSearchParams();
  const openKey = params.get("tarefa");
  const controls = useBoardFilter();
  const { filter, isFiltering } = controls;
  const [panel, setPanel] = useState<"descartadas" | "aprovar" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<string | null>(null);
  const announcement = useMoves(cards);
  const { deciding, decideOnCard, dialog } = useCardDecisions(companyId, epicKey);

  const board = useMemo(() => boardOf(epic, cards, pendencies), [epic, cards, pendencies]);
  const columns = board.map(({ situation, items }) => ({
    situation,
    items: items.filter((item) => matchesFilter(item, filter)),
  }));
  const total = board.reduce((sum, { items }) => sum + items.length, 0);
  const shown = columns.reduce((sum, { items }) => sum + items.length, 0);
  const isOnlyEnded = columns.every(
    ({ situation, items }) => items.length === 0 || ENDED_SITUATIONS.includes(situation),
  );
  const repos = [
    ...new Set(cards.flatMap(({ targets }) => targets.map(({ repo }) => repo))),
  ].toSorted();
  const discarded = cards.filter(({ status }) => status === "discarded");
  const verified = columns.find(({ situation }) => situation === "conferido")?.items ?? [];
  const neighbors =
    columns
      .find(({ items }) => items.some(({ card }) => card.key === openKey))
      ?.items.map(({ card }) => card.key) ?? [];

  const open = useCallback(
    (taskKey: string | null) => {
      setPanel(null);
      setParams((current) => {
        if (taskKey) current.set("tarefa", taskKey);
        else current.delete("tarefa");
        return current;
      });
    },
    [setParams],
  );
  useEffect(() => {
    if (openKey === null && lastOpen.current !== null) {
      root.current
        ?.querySelector<HTMLElement>(`[data-task="${CSS.escape(lastOpen.current)}"] button`)
        ?.focus();
    }
    lastOpen.current = openKey;
  }, [openKey]);

  return (
    <div ref={root} className="space-y-4">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {total === 0 ? (
        <EmptyState title="Ainda não há tarefas">
          <p>O Claude cria as tarefas ao escrever o plano.</p>
        </EmptyState>
      ) : (
        <Filters controls={controls} repos={repos} shown={shown} total={total}>
          {discarded.length > 0 && (
            <Button variant="quiet" onClick={() => setPanel("descartadas")}>
              {plural(discarded.length, "descartada", "descartadas")}
            </Button>
          )}
        </Filters>
      )}
      {total > 0 && isFiltering && shown === 0 && (
        <p className="text-text-muted">Nenhum cartão com esses filtros.</p>
      )}
      {total > 0 && (
        <Columns
          epic={epic}
          columns={columns}
          estimate={CARD_HEIGHT}
          expanded={isOnlyEnded ? ENDED_SITUATIONS : []}
          action={({ situation, items }) =>
            situation === "conferido" &&
            items.length > 1 && (
              <Button size="sm" onClick={() => setPanel("aprovar")}>
                Aprovar as {items.length}
              </Button>
            )
          }
        >
          {(item) => (
            <Card
              item={item}
              owner={sessions.find(({ id }) => id === item.card.ownerSessionId)}
              isDeciding={deciding === item.card.key}
              onOpen={open}
              onDecide={decideOnCard}
            />
          )}
        </Columns>
      )}
      {total === 0 && discarded.length > 0 && (
        <Button variant="quiet" onClick={() => setPanel("descartadas")}>
          {plural(discarded.length, "descartada", "descartadas")}
        </Button>
      )}
      {panel === "descartadas" && (
        <DiscardedDialog cards={discarded} onOpen={open} onClose={() => setPanel(null)} />
      )}
      {panel === "aprovar" && (
        <ApproveAll
          cards={verified.map(({ card }) => card)}
          detail={detail}
          onClose={() => setPanel(null)}
        />
      )}
      {dialog}
      {openKey && (
        <TaskDrawer
          detail={detail}
          cards={cards}
          taskKey={openKey}
          neighbors={neighbors}
          onOpen={open}
          onClose={() => open(null)}
        />
      )}
    </div>
  );
}

export function Board({ detail }: { detail: EpicDetail }) {
  const { companyId, key } = detail.epic;
  const { data, error } = useTasks(companyId, key);
  if (data) return <Cards detail={detail} cards={data.length > 0 ? data : NO_CARDS} />;
  if (!error) return <Skeleton label="Carregando o quadro" lines={6} />;
  return (
    <EmptyState title={error.message}>
      <p>Próximo: {error.next}</p>
    </EmptyState>
  );
}
