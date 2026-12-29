import {
  type BoardColumn,
  type BoardItem,
  ENDED_SITUATIONS,
  type Epic,
  SITUATION_LABELS,
  type Situation,
  situationHint,
  type TaskCard,
} from "@flux/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronsLeft } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "../ui/Button.tsx";

const VIRTUAL_FROM = 60;
const GAP = 8;

const LIST = "max-h-[max(20rem,calc(100dvh-20rem))] min-h-0 overflow-y-auto px-2 pb-2";

type ListProps<Item> = {
  items: readonly Item[];
  estimate: number;
  children: (item: Item) => ReactNode;
};

function VirtualList<Item extends { card: { key: string } }>({
  items,
  estimate,
  children,
}: ListProps<Item>) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    getItemKey: (index) => items[index]?.card.key ?? index,
    estimateSize: () => estimate,
    gap: GAP,
    overscan: 6,
  });
  return (
    <div ref={scroller} className={LIST}>
      <ul className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map(({ index, key, start }) => {
          const item = items[index];
          return (
            item && (
              <li
                key={key}
                ref={virtual.measureElement}
                data-index={index}
                aria-setsize={items.length}
                aria-posinset={index + 1}
                className="absolute inset-x-0 top-0"
                style={{ transform: `translateY(${start}px)` }}
              >
                {children(item)}
              </li>
            )
          );
        })}
      </ul>
    </div>
  );
}

function CardList<Item extends { card: { key: string } }>(props: ListProps<Item>) {
  const { items, children } = props;
  if (items.length > VIRTUAL_FROM) return <VirtualList {...props} />;
  return (
    items.length > 0 && (
      <ul className={cx(LIST, "space-y-2")}>
        {items.map((item) => (
          <li key={item.card.key}>{children(item)}</li>
        ))}
      </ul>
    )
  );
}

function Strip({
  situation,
  hint,
  count,
  onExpand,
}: {
  situation: Situation;
  hint: string;
  count: number;
  onExpand: () => void;
}) {
  const label = SITUATION_LABELS[situation];
  const content = (
    <>
      <span data-count className="font-semibold tabular-nums">
        {count}
      </span>{" "}
      <span className="whitespace-nowrap [writing-mode:vertical-rl]">{label}</span>
    </>
  );
  const look = "flex w-9 flex-col items-center gap-2 py-3 text-xs";
  return (
    <section
      aria-label={label}
      data-column={situation}
      title={hint}
      className="shrink-0 rounded-lg bg-surface-sunken"
    >
      {count > 0 ? (
        <button
          type="button"
          aria-expanded={false}
          onClick={onExpand}
          className={cx(look, "rounded-lg font-medium text-text hover:bg-border")}
        >
          {content}
        </button>
      ) : (
        <div className={cx(look, "text-text-muted")}>{content}</div>
      )}
    </section>
  );
}

export function Columns<Card extends TaskCard>({
  epic,
  columns,
  estimate,
  expanded = [],
  action,
  children,
}: {
  epic: Epic;
  columns: readonly BoardColumn<Card>[];
  estimate: number;
  expanded?: readonly string[];
  action?: (column: BoardColumn<Card>) => ReactNode;
  children: (item: BoardItem<Card>) => ReactNode;
}) {
  const [opened, setOpened] = useState<readonly string[]>([]);
  return (
    <div className="-mx-1 flex items-stretch gap-2 overflow-x-auto px-1 pb-3">
      {columns.map((column) => {
        const { situation, items } = column;
        const label = SITUATION_LABELS[situation];
        const hint = situationHint(situation, epic);
        const isEnded = ENDED_SITUATIONS.includes(situation);
        const isOpen = !isEnded || opened.includes(situation) || expanded.includes(situation);
        if (items.length === 0 || !isOpen) {
          return (
            <Strip
              key={situation}
              situation={situation}
              hint={hint}
              count={items.length}
              onExpand={() => setOpened([...opened, situation])}
            />
          );
        }
        return (
          <section
            key={situation}
            aria-label={label}
            data-column={situation}
            className="flex min-w-60 flex-1 flex-col self-start rounded-lg bg-surface-sunken"
          >
            <header className="px-3 pt-2.5 pb-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="flex items-baseline gap-2 font-semibold whitespace-nowrap">
                  {label}
                  <span data-count className="font-normal text-text-muted tabular-nums">
                    {items.length}
                  </span>
                </h3>
                <div className="-mt-1.5 -mb-2 flex items-center gap-1">
                  {action?.(column)}
                  {opened.includes(situation) && (
                    <IconButton
                      icon={ChevronsLeft}
                      label={`Recolher ${label}`}
                      onClick={() => setOpened(opened.filter((name) => name !== situation))}
                    />
                  )}
                </div>
              </div>
              <p className="text-xs text-text-muted">{hint}</p>
            </header>
            <CardList items={items} estimate={estimate}>
              {children}
            </CardList>
          </section>
        );
      })}
    </div>
  );
}
