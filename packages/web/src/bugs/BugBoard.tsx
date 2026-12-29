import {
  type BoardItem,
  BUG_CATEGORY_LABELS,
  type BugCard,
  boardOf,
  type EpicDetail,
  isQueued,
  isWaiting,
  type Session,
} from "@flux/core";
import { ShieldAlert } from "lucide-react";
import { memo, useMemo } from "react";
import { type CardActions, CardDecisions, CardFrame, CardTitle, Signals } from "../board/Card.tsx";
import { Columns } from "../board/Columns.tsx";
import { useCardDecisions } from "../board/use-card-decisions.tsx";
import { useMoves } from "../board/use-moves.ts";
import { CriticalityBadge } from "../ui/Badge.tsx";
import { PullRequestNumbers } from "./PullRequestNumbers.tsx";

const CARD_HEIGHT = 120;

const BugBoardCard = memo(function BugBoardCard({
  item: { card, waitsFor, ...item },
  owner,
  isDeciding,
  onOpen,
  onDecide,
}: { item: BoardItem<BugCard>; owner: Session | undefined; isDeciding: boolean } & CardActions) {
  const { key, code, category, criticality, targets, pullRequests, release } = card;
  const repos = [...new Set(targets.map(({ repo }) => repo))];
  return (
    <CardFrame card={card} isDimmed={waitsFor.length > 0}>
      <div className="flex min-h-5 items-center gap-2 text-xs text-text-muted">
        <span className="font-mono font-medium whitespace-nowrap">{key}</span>
        {code && <span className="truncate font-mono">{code}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {category === "seguranca" && (
            <ShieldAlert
              role="img"
              aria-label={BUG_CATEGORY_LABELS.seguranca}
              className="size-4 text-danger"
            />
          )}
          <CriticalityBadge criticality={criticality} />
        </span>
      </div>
      <CardTitle card={card} onOpen={onOpen} />
      <Signals card={card} waitsFor={waitsFor.join(", ")} owner={owner} {...item}>
        {isQueued(card) && <p className="font-semibold text-accent">Na fila</p>}
        {isWaiting(card) && (
          <p className="truncate text-warning" title={card.waitingOn ?? undefined}>
            Espera: {card.waitingOn}
          </p>
        )}
        {card.lacksGuide && <p className="text-warning">Falta o roteiro de deploy</p>}
      </Signals>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="min-w-0 truncate text-text-muted" title={repos.join(", ")}>
          {repos.join(", ") || "Sem repositório"}
        </span>
        {pullRequests.length > 0 && <PullRequestNumbers pullRequests={pullRequests} />}
        {release && release.status !== "encerrado" && (
          <span className="text-text-muted">no lote {release.key}</span>
        )}
      </div>
      <CardDecisions card={card} isDeciding={isDeciding} onDecide={onDecide} />
    </CardFrame>
  );
});

export function BugBoard({
  detail: { epic, tasks, pendencies, sessions },
  bugs,
  expanded,
  onOpen,
}: {
  detail: EpicDetail;
  bugs: readonly BugCard[];
  expanded: readonly string[];
  onOpen: (key: string) => void;
}) {
  const columns = useMemo(
    () => boardOf(epic, bugs, pendencies, tasks),
    [epic, bugs, pendencies, tasks],
  );
  const announcement = useMoves(bugs);
  const { deciding, decideOnCard, dialog } = useCardDecisions(epic.companyId, epic.key);
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <Columns epic={epic} columns={columns} estimate={CARD_HEIGHT} expanded={expanded}>
        {(item) => (
          <BugBoardCard
            item={item}
            owner={sessions.find(({ id }) => id === item.card.ownerSessionId)}
            isDeciding={deciding === item.card.key}
            onOpen={onOpen}
            onDecide={decideOnCard}
          />
        )}
      </Columns>
      {dialog}
    </>
  );
}
