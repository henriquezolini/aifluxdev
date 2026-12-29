import {
  BUG_CATEGORY_LABELS,
  type BugCard,
  type BugSort,
  isQueued,
  isUnproven,
  isWaiting,
} from "@flux/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ListTodo, ShieldAlert } from "lucide-react";
import { memo, type ReactNode, useRef } from "react";
import { useRecentlyChanged } from "../api/live.tsx";
import { cx } from "../lib/class-names.ts";
import { CARD } from "../shell/Page.tsx";
import { CriticalityBadge, SituationBadge } from "../ui/Badge.tsx";
import { CopyBranch } from "../ui/CopyBranch.tsx";
import { Key } from "../ui/Key.tsx";
import { MiddleText } from "../ui/MiddleText.tsx";
import type { BugParams } from "./filters.ts";
import { releasePath } from "./links.ts";
import { PullRequestNumbers } from "./PullRequestNumbers.tsx";

const ROW_HEIGHT = 72;
const COLUMNS: readonly { label: string; sort?: BugSort; width: string }[] = [
  { label: "Bug", sort: "chave", width: "w-21" },
  { label: "Título", sort: "titulo", width: "" },
  { label: "Criticidade", sort: "criticidade", width: "w-27" },
  { label: "Prioridade", sort: "prioridade", width: "w-24" },
  { label: "Situação", sort: "situacao", width: "w-48" },
  { label: "Repositório", sort: "repositorio", width: "w-32" },
  { label: "PR", width: "w-28" },
];

const CELL = "h-18 border-b border-border px-2 py-1.5 align-middle";
const SECOND = "mt-0.5 flex min-w-0 items-center gap-1 text-xs text-text-muted";

const Empty = ({ label }: { label: string }) => (
  <span className="relative text-text-muted">
    <span aria-hidden>–</span>
    <span className="sr-only">{label}</span>
  </span>
);

function Heading({
  label,
  sort,
  width,
  params: { order, change },
}: (typeof COLUMNS)[number] & { params: BugParams }) {
  const isUp = order === sort;
  const isDown = order === `-${sort}`;
  const Icon = isUp ? ArrowUp : ArrowDown;
  if (!sort) {
    return (
      <th
        scope="col"
        className={cx("border-b border-border px-2 py-1 text-left font-semibold", width)}
      >
        {label}
      </th>
    );
  }
  return (
    <th
      scope="col"
      aria-sort={isUp ? "ascending" : isDown ? "descending" : "none"}
      className={cx("border-b border-border py-1 text-left", width)}
    >
      <button
        type="button"
        onClick={() => change({ ordem: isUp ? `-${sort}` : isDown ? null : (sort ?? null) })}
        className="flex items-center gap-1 rounded px-2 py-1 font-semibold whitespace-nowrap hover:bg-surface-sunken"
      >
        {label}
        {(isUp || isDown) && <Icon aria-hidden className="size-3.5 text-accent" />}
      </button>
    </th>
  );
}

function Notes({ bug }: { bug: BugCard }) {
  const { waitingOn, foundInEpicKey, lacksGuide } = bug;
  const notes: ReactNode[] = [
    isWaiting(bug) && (
      <span key="espera" className="truncate text-warning">
        Espera: {waitingOn}
      </span>
    ),
    lacksGuide && (
      <span key="roteiro" className="shrink-0 text-warning">
        Falta o roteiro de deploy
      </span>
    ),
    <span key="prova" className="shrink-0">
      {isUnproven(bug) ? "Falha a confirmar" : "Reproduzido"}
    </span>,
    foundInEpicKey && (
      <span key="achado" className="shrink-0">
        Achado em {foundInEpicKey}
      </span>
    ),
  ];
  return <p className={cx(SECOND, "gap-3")}>{notes}</p>;
}

function Place({ bug: { targets, status, commits } }: { bug: BugCard }) {
  const [target, ...others] = targets;
  if (!target) return <Empty label="Sem repositório" />;
  const hasStarted = status !== "todo" || commits.length > 0;
  return (
    <>
      <p className="truncate" title={targets.map(({ repo }) => repo).join(", ")}>
        {target.repo}
        {others.length > 0 && <span className="text-text-muted"> +{others.length}</span>}
      </p>
      {hasStarted && (
        <div className={cx(SECOND, "h-4 font-mono")}>
          <MiddleText text={target.branch} />
          <CopyBranch branch={target.branch} className="size-5 [&_svg]:size-3.5" />
        </div>
      )}
    </>
  );
}

function PullRequestCell({
  bug: { pullRequests, release },
  companyId,
}: {
  bug: BugCard;
  companyId: string;
}) {
  return (
    <>
      {pullRequests.length === 0 ? (
        <Empty label="Sem PR" />
      ) : (
        <PullRequestNumbers pullRequests={pullRequests} />
      )}
      {release && release.status !== "encerrado" && (
        <p className={SECOND}>
          no lote <Key to={releasePath(companyId, release.key)}>{release.key}</Key>
        </p>
      )}
    </>
  );
}

const Row = memo(function Row({
  bug,
  index,
  companyId,
  isSelected,
  onSelect,
  onOpen,
}: {
  bug: BugCard;
  index: number;
  companyId: string;
  isSelected: boolean;
  onSelect: (key: string, isSelected: boolean) => void;
  onOpen: (key: string) => void;
}) {
  const {
    key,
    code,
    title,
    category,
    criticality,
    severityConfirmed,
    priority,
    status,
    situation,
  } = bug;
  const isChanged = useRecentlyChanged(key);
  return (
    <tr
      data-bug={key}
      data-status={status}
      data-changed={isChanged || undefined}
      aria-rowindex={index + 2}
      className={cx(
        isSelected ? "bg-accent-soft" : "hover:bg-surface",
        isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
      )}
    >
      <td className={cx(CELL, "pr-0 pl-3")}>
        <input
          type="checkbox"
          aria-label={`Selecionar ${key}`}
          checked={isSelected}
          onChange={({ target }) => onSelect(key, target.checked)}
          className="block size-4 accent-accent"
        />
      </td>
      <td className={CELL}>
        <p className="font-mono font-medium whitespace-nowrap">{key}</p>
        {code && (
          <p className={cx(SECOND, "font-mono")} title={code}>
            <span className="truncate">{code}</span>
          </p>
        )}
      </td>
      <td className={CELL}>
        <button
          type="button"
          title={title}
          onClick={() => onOpen(key)}
          className="flex w-full items-start gap-1.5 text-left font-medium hover:text-accent hover:underline"
        >
          {category === "seguranca" && (
            <ShieldAlert
              role="img"
              aria-label={BUG_CATEGORY_LABELS.seguranca}
              className="mt-0.5 size-4 shrink-0 text-danger"
            />
          )}
          <span className="line-clamp-2 min-w-0 leading-5 wrap-break-word">{title}</span>
        </button>
        <Notes bug={bug} />
      </td>
      <td className={CELL}>
        <CriticalityBadge criticality={criticality} />
        {!severityConfirmed && <p className={cx(SECOND, "pl-1")}>a confirmar</p>}
      </td>
      <td className={cx(CELL, "tabular-nums")}>{priority ?? <Empty label="Sem prioridade" />}</td>
      <td className={CELL}>
        <SituationBadge situation={situation} />
        {isQueued(bug) && (
          <p data-queued className={cx(SECOND, "pl-2")}>
            <ListTodo aria-hidden className="size-3.5 shrink-0" />
            Na fila
          </p>
        )}
      </td>
      <td className={CELL}>
        <Place bug={bug} />
      </td>
      <td className={CELL}>
        <PullRequestCell bug={bug} companyId={companyId} />
      </td>
    </tr>
  );
});

const Gap = ({ height }: { height: number }) =>
  height > 0 && (
    <tr aria-hidden>
      <td colSpan={COLUMNS.length + 1} style={{ height }} />
    </tr>
  );

export function BugTable({
  bugs,
  companyId,
  params,
  selected,
  onSelect,
  onSelectAll,
  onOpen,
}: {
  bugs: readonly BugCard[];
  companyId: string;
  params: BugParams;
  selected: ReadonlySet<string>;
  onSelect: (key: string, isSelected: boolean) => void;
  onSelectAll: (isSelected: boolean) => void;
  onOpen: (key: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: bugs.length,
    getScrollElement: () => scroller.current,
    getItemKey: (index) => bugs[index]?.key ?? index,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });
  const rows = virtual.getVirtualItems();
  const hasAll = bugs.length > 0 && selected.size === bugs.length;
  return (
    <div
      ref={scroller}
      data-scroller
      className={cx(CARD, "max-h-[max(24rem,calc(100dvh-14rem))] overflow-auto")}
    >
      <table
        aria-label="Bugs globais"
        aria-rowcount={bugs.length + 1}
        className="w-full min-w-5xl table-fixed border-separate border-spacing-0"
      >
        <thead className="sticky top-0 z-10 bg-surface">
          <tr aria-rowindex={1}>
            <th scope="col" className="w-10 border-b border-border px-3 text-left">
              <input
                type="checkbox"
                aria-label={`Selecionar os ${bugs.length} bugs`}
                checked={hasAll}
                ref={(box) => {
                  if (box) box.indeterminate = selected.size > 0 && !hasAll;
                }}
                onChange={() => onSelectAll(!hasAll)}
                className="block size-4 accent-accent"
              />
            </th>
            {COLUMNS.map((column) => (
              <Heading key={column.label} {...column} params={params} />
            ))}
          </tr>
        </thead>
        <tbody>
          <Gap height={rows[0]?.start ?? 0} />
          {rows.map(({ index, key }) => {
            const bug = bugs[index];
            return (
              bug && (
                <Row
                  key={key}
                  bug={bug}
                  index={index}
                  companyId={companyId}
                  isSelected={selected.has(bug.key)}
                  onSelect={onSelect}
                  onOpen={onOpen}
                />
              )
            );
          })}
          <Gap height={virtual.getTotalSize() - (rows.at(-1)?.end ?? 0)} />
        </tbody>
      </table>
    </div>
  );
}
