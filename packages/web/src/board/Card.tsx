import {
  type BoardItem,
  BUG_CATEGORY_LABELS,
  isBlocking,
  isInGlobalEpic,
  isSessionActive,
  type Session,
  type TaskCard,
  type TaskDecision,
} from "@flux/core";
import { Bug, Hourglass, type LucideIcon, ShieldAlert, TriangleAlert } from "lucide-react";
import { memo, type ReactNode } from "react";
import { useRecentlyChanged } from "../api/live.tsx";
import { cx } from "../lib/class-names.ts";
import { withoutMarks } from "../lib/format.ts";
import { CriticalityBadge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { MiddleText } from "../ui/MiddleText.tsx";
import { RelativeTime, useNow } from "../ui/RelativeTime.tsx";

export type CardActions = {
  onOpen: (taskKey: string) => void;
  onDecide: (card: TaskCard, choice: TaskDecision) => void;
};

type BodyProps = Omit<BoardItem, "waitsFor"> &
  CardActions & { waitsFor: string; owner: Session | undefined; isDeciding: boolean };

const CATEGORY_ICONS: Record<"bug" | "seguranca", LucideIcon> = {
  bug: Bug,
  seguranca: ShieldAlert,
};

export function OwnerSignal({
  owner,
  agent,
}: {
  owner: Session | undefined;
  agent: string | null;
}) {
  const now = useNow();
  const name = agent !== null && (
    <span className="min-w-0 basis-full font-medium wrap-break-word">Agente {agent}</span>
  );
  if (!owner || !isSessionActive(owner, new Date(now).toISOString())) {
    return (
      <span className="flex flex-wrap">
        {name}
        <span className="flex items-center gap-1 font-medium text-warning">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
          Sem conversa
        </span>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-x-1.5" title={owner.id}>
      {name}
      <span>
        {agent === null ? "Claude" : "lançado por Claude"}{" "}
        <span className="font-mono">{owner.id.slice(0, 8)}</span>
      </span>
      <span className="text-text-muted">
        sinal <RelativeTime at={owner.lastSeenAt} />
      </span>
    </span>
  );
}

const WAITS: Partial<Record<NonNullable<BoardItem["mover"]>, string>> = {
  voce: "espera você",
  terceiros: "espera terceiros",
};

export function Signals({
  card,
  isNext,
  waitsFor,
  pendency,
  mover,
  owner,
  children,
}: Pick<BodyProps, "card" | "isNext" | "waitsFor" | "pendency" | "mover" | "owner"> & {
  children?: ReactNode;
}) {
  const lines: ReactNode[] = [];
  if (isNext) {
    lines.push(
      <p key="next" className="font-semibold text-accent">
        Próxima do Claude
      </p>,
    );
  }
  if (waitsFor) lines.push(<p key="waits">Depois de {waitsFor}</p>);
  if (!isInGlobalEpic(card) && card.status === "todo" && !isNext && !waitsFor && !pendency) {
    lines.push(
      mover === "voce" ? (
        <p key="choice" className="font-medium text-actor-you">
          Espera a sua escolha
        </p>
      ) : (
        <p key="queue" className="text-text-muted">
          Na fila do Claude
        </p>
      ),
    );
  }
  if (card.status === "todo" && card.whyHere) {
    lines.push(
      <p key="why" className="line-clamp-2 text-warning" title={card.whyHere}>
        {card.whyHere}
      </p>,
    );
  }
  if (card.status === "doing")
    lines.push(<OwnerSignal key="owner" owner={owner} agent={card.agent} />);
  if (card.status === "blocked" && card.blockedReason) {
    lines.push(
      <p key="reason" className="truncate" title={card.blockedReason}>
        {card.blockedReason}
      </p>,
    );
  }
  if (pendency && mover) {
    lines.push(
      <p
        key="pendency"
        title={pendency.title}
        className={cx(
          "flex items-center gap-1 font-medium",
          mover === "voce" ? "text-actor-you" : "text-actor-others",
        )}
      >
        <Hourglass aria-hidden className="size-3.5 shrink-0" />
        <span>
          <span className="font-mono">{pendency.key}</span> {WAITS[mover]}
        </span>
      </p>,
    );
  } else if (card.status === "blocked") {
    lines.push(<p key="resume">Falta o Claude retomar</p>);
  }
  if (card.status === "review") {
    lines.push(
      card.deliveryNote && (
        <p key="note" className="truncate" title={withoutMarks(card.deliveryNote)}>
          {withoutMarks(card.deliveryNote)}
        </p>
      ),
      <p key="check">Falta outra conversa conferir</p>,
    );
  }
  return (
    <div className="mt-2 space-y-0.5 text-xs empty:hidden">
      {children}
      {lines}
    </div>
  );
}

function Criteria({ criteria }: Pick<TaskCard, "criteria">) {
  if (criteria.length === 0) return null;
  const checked = criteria.filter((criterion) => criterion.checked).length;
  return (
    <div className="mt-2 flex items-center gap-2 text-xs text-text-muted">
      <span aria-hidden className="h-1 grow overflow-hidden rounded-full bg-border">
        <span
          className="block h-full rounded-full bg-success"
          style={{ width: `${(checked / criteria.length) * 100}%` }}
        />
      </span>
      <span className="tabular-nums">
        {checked} de {criteria.length}
        <span className="sr-only"> critérios</span>
      </span>
    </div>
  );
}

const Body = memo(function Body({ onOpen, onDecide, isDeciding, ...item }: BodyProps) {
  const { card } = item;
  const [target, ...others] = card.targets;
  const CategoryIcon = card.type === "bug" ? CATEGORY_ICONS[card.category] : null;
  const isGrave = card.criticality === "critica" || card.criticality === "alta";
  return (
    <>
      <div className="flex min-h-5 items-center gap-2 text-xs text-text-muted">
        <span className="font-mono font-medium whitespace-nowrap">{card.key}</span>
        {CategoryIcon && card.type === "bug" && (
          <span className="flex items-center gap-1">
            <CategoryIcon aria-hidden className="size-3.5" />
            {BUG_CATEGORY_LABELS[card.category]}
          </span>
        )}
        {(card.type === "bug" || isGrave) && (
          <span className="ml-auto">
            <CriticalityBadge criticality={card.criticality} />
          </span>
        )}
      </div>
      <CardTitle card={card} onOpen={onOpen} />
      {isBlocking(card) && (
        <p className="mt-1 text-xs font-semibold text-danger">Impede a entrega</p>
      )}
      <Signals {...item} />
      {target && (
        <p className="mt-2 flex min-w-0 gap-1.5 font-mono text-xs text-text-muted">
          <span className="shrink-0 font-medium">{target.repo}</span>
          <MiddleText text={target.branch} />
          {others.length > 0 && (
            <span
              className="shrink-0"
              title={others.map(({ repo, branch }) => `${repo} ${branch}`).join("\n")}
            >
              +{others.length}
            </span>
          )}
        </p>
      )}
      <Criteria criteria={card.criteria} />
      <CardDecisions card={card} isDeciding={isDeciding} onDecide={onDecide} />
    </>
  );
});

export function CardFrame({
  card: { key, status },
  isDimmed,
  children,
}: {
  card: Pick<TaskCard, "key" | "status">;
  isDimmed: boolean;
  children: ReactNode;
}) {
  const isChanged = useRecentlyChanged(key);
  return (
    <article
      data-task={key}
      data-status={status}
      data-changed={isChanged || undefined}
      aria-label={key}
      className="relative rounded-md border border-border bg-surface-raised p-3 shadow-xs hover:border-border-strong"
    >
      {isChanged && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-md motion-safe:animate-changed motion-reduce:outline-2 motion-reduce:outline-accent"
        />
      )}
      <div className={cx("relative", isDimmed && "opacity-75")}>{children}</div>
    </article>
  );
}

export function CardTitle({
  card: { key, title },
  onOpen,
}: {
  card: Pick<TaskCard, "key" | "title">;
  onOpen: (taskKey: string) => void;
}) {
  return (
    <h4 className="mt-1 font-medium">
      <button
        type="button"
        onClick={() => onOpen(key)}
        title={title}
        className="line-clamp-2 w-full text-left wrap-break-word after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
      >
        {title}
      </button>
    </h4>
  );
}

export function CardDecisions({
  card,
  isDeciding,
  onDecide,
}: { card: TaskCard; isDeciding: boolean } & Pick<CardActions, "onDecide">) {
  if (card.status !== "verified" || card.choices.length === 0) return null;
  return (
    <div className="relative mt-3 flex gap-2">
      {card.choices.map((choice) => (
        <Button
          key={choice.name}
          size="sm"
          variant={choice.place === "principal" ? "secondary" : "quiet"}
          disabled={choice.blocked !== null}
          title={choice.blocked ?? undefined}
          loading={isDeciding && choice.place === "principal"}
          aria-label={`${choice.label} ${card.key}`}
          onClick={() => onDecide(card, choice)}
        >
          {choice.label}
        </Button>
      ))}
    </div>
  );
}

export function Card({
  item: { waitsFor, ...item },
  ...props
}: { item: BoardItem } & Omit<BodyProps, keyof BoardItem>) {
  return (
    <CardFrame card={item.card} isDimmed={waitsFor.length > 0}>
      <Body {...item} {...props} waitsFor={waitsFor.join(", ")} />
    </CardFrame>
  );
}
