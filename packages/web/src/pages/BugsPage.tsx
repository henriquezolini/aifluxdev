import {
  type BugCard,
  type BugQuery,
  type EpicDetail,
  GLOBAL_EPIC_KEY,
  isEndedBug,
  SITUATIONS,
} from "@flux/core";
import { MessageSquareText } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useBugSummary, useBugs, useReleases } from "../api/bugs.ts";
import { useEpic } from "../api/epics.ts";
import { BugBoard } from "../bugs/BugBoard.tsx";
import { BugDrawer } from "../bugs/BugDrawer.tsx";
import { BugFilters } from "../bugs/BugFilters.tsx";
import { BugsStrip } from "../bugs/BugsStrip.tsx";
import { BugTable } from "../bugs/BugTable.tsx";
import { BulkBar } from "../bugs/BulkBar.tsx";
import { type BugParams, type BugView, rememberView, useBugParams } from "../bugs/filters.ts";
import { bugPlaceLink } from "../bugs/links.ts";
import { Overview } from "../bugs/Overview.tsx";
import { PublishView } from "../bugs/PublishView.tsx";
import { useBugLinks } from "../bugs/use-bug-links.ts";
import { TextLinksProvider } from "../documents/FormattedText.tsx";
import { RequestDialog } from "../epic/RequestDialog.tsx";
import { RequestReview } from "../epic/RequestReview.tsx";
import { Requests } from "../epic/Requests.tsx";
import { cx } from "../lib/class-names.ts";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { CARD, Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { PRINTS_PANEL_ONLY } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";

const VIEW_NAMES: Record<BugView, string> = {
  quadro: "Quadro",
  lista: "Lista",
  publicar: "Publicar",
};
const NO_BUGS: BugCard[] = [];
const EVERY_SITUATION = SITUATIONS.join(",");

function ViewSwitch({ params: { view, viewLink } }: { params: BugParams }) {
  return (
    <nav
      aria-label="Visões"
      className="flex rounded-md border border-border-strong bg-surface-raised p-0.5 shadow-xs"
    >
      {Object.entries(VIEW_NAMES).map(([name, label]) => (
        <Link
          key={name}
          to={viewLink(name as BugView)}
          onClick={() => rememberView(name as BugView)}
          aria-current={name === view ? "page" : undefined}
          className={cx(
            "rounded px-3 py-1 font-medium",
            name === view
              ? "bg-accent-soft text-accent"
              : "text-text-muted hover:bg-surface hover:text-text",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function useSelection(bugs: readonly BugCard[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const selected = useMemo(() => bugs.filter(({ key }) => chosen.has(key)), [bugs, chosen]);
  const keys = useMemo(() => new Set(selected.map(({ key }) => key)), [selected]);
  const select = useCallback(
    (key: string, isSelected: boolean) =>
      setChosen((current) => {
        const next = new Set(current);
        if (isSelected) next.add(key);
        else next.delete(key);
        return next;
      }),
    [],
  );
  const selectAll = (isSelected: boolean) =>
    setChosen(new Set(isSelected ? bugs.map(({ key }) => key) : []));
  return { selected, keys, select, selectAll };
}

function BugRequests({ detail }: { detail: EpicDetail }) {
  const { epic, requests, pendencies, tasks } = detail;
  const [params, setParams] = useSearchParams();
  const read = (key: string | null) =>
    setParams(
      (current) => {
        if (key) current.set("pedido", key);
        else current.delete("pedido");
        return current;
      },
      { replace: true, preventScrollReset: true },
    );
  const request = requests.find(
    ({ key, answer }) => key === params.get("pedido") && answer !== null,
  );
  return (
    <>
      <Requests detail={detail} onOpen={(panel) => panel.kind === "pedido" && read(panel.key)} />
      {request && (
        <RequestReview
          key={`${request.key} ${request.answeredAt}`}
          companyId={epic.companyId}
          request={request}
          pendencies={pendencies}
          tasks={tasks}
          onClose={() => read(null)}
        />
      )}
    </>
  );
}

function Bugs({ detail, params }: { detail: EpicDetail; params: BugParams }) {
  const { companyId } = detail.epic;
  const { view, query, openKey, isFiltering, clear, filter } = params;
  const [, setParams] = useSearchParams();
  const isPublishing = view === "publicar";
  const isBoard = view === "quadro";
  const asked = useMemo<BugQuery>(
    () => (isBoard ? { situacao: EVERY_SITUATION, ...query } : query),
    [isBoard, query],
  );
  const { data: summary } = useBugSummary(companyId);
  const { data: releases = [] } = useReleases(companyId);
  const { data, error, isPlaceholderData } = useBugs(companyId, asked, !isPublishing);
  const bugs = data?.bugs ?? NO_BUGS;
  const { selected, keys, select, selectAll } = useSelection(bugs);
  const root = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<string | null>(null);

  const open = useCallback(
    (key: string | null) =>
      setParams(
        (current) => {
          const tab = current.get("aba");
          const next = new URLSearchParams(bugPlaceLink({ bug: key ?? "" }, current));
          if (key === null) next.delete("bug");
          else if (tab) next.set("aba", tab);
          return next;
        },
        { preventScrollReset: true },
      ),
    [setParams],
  );
  useEffect(() => {
    if (openKey === null && lastOpen.current !== null) {
      root.current
        ?.querySelector<HTMLElement>(
          `:is([data-bug="${lastOpen.current}"], [data-task="${lastOpen.current}"]) button`,
        )
        ?.focus();
    }
    lastOpen.current = openKey;
  }, [openKey]);

  const current = bugs.filter((bug) => !isEndedBug(bug));
  const openSituation = bugs.find(({ key }) => key === openKey)?.situation;
  const neighbors = isBoard ? bugs.filter(({ situation }) => situation === openSituation) : bugs;

  const list = () => {
    if (error) {
      return (
        <EmptyState title={error.message} action={<Button onClick={clear}>Limpar filtros</Button>}>
          <p>Próximo: {error.next}</p>
        </EmptyState>
      );
    }
    if (!data) return <Skeleton label="Carregando os bugs" lines={8} />;
    if (bugs.length === 0 && isFiltering) {
      return (
        <EmptyState
          title="Nenhum bug com esses filtros"
          action={<Button onClick={clear}>Limpar filtros</Button>}
        />
      );
    }
    if (bugs.length === 0) {
      return (
        <EmptyState title="Nenhum bug global aberto">
          <p>
            Aqui ficam os defeitos que já existem na branch principal, fora de qualquer épico. O
            Claude registra o que encontrar durante o trabalho.
          </p>
        </EmptyState>
      );
    }
    if (isBoard) {
      return (
        <BugBoard
          detail={detail}
          bugs={bugs}
          expanded={filter.situacao?.split(",") ?? []}
          onOpen={open}
        />
      );
    }
    return (
      <>
        <BugTable
          bugs={bugs}
          companyId={companyId}
          params={params}
          selected={keys}
          onSelect={select}
          onSelectAll={selectAll}
          onOpen={open}
        />
        {selected.length > 0 && (
          <BulkBar bugs={selected} companyId={companyId} onClear={() => selectAll(false)} />
        )}
      </>
    );
  };

  return (
    <div ref={root} className={cx("space-y-4", PRINTS_PANEL_ONLY)}>
      <div className={cx(CARD, "divide-y divide-border overflow-hidden")}>
        {summary && <Overview summary={summary} params={params} />}
        <BugsStrip detail={detail} releases={releases} hasPrimary={!isPublishing} />
      </div>
      <BugRequests detail={detail} />
      {isPublishing ? (
        <PublishView detail={detail} releases={releases} onOpen={open} />
      ) : (
        <>
          <BugFilters
            params={params}
            repositories={summary?.repositories ?? []}
            situations={summary?.situation}
            total={
              error || !data ? undefined : isBoard && !filter.situacao ? current.length : data.total
            }
          />
          <div aria-busy={isPlaceholderData}>{list()}</div>
        </>
      )}
      {openKey && (
        <BugDrawer
          detail={detail}
          cards={bugs}
          bugKey={openKey}
          neighbors={neighbors.map(({ key }) => key)}
          onOpen={open}
          onClose={() => open(null)}
        />
      )}
    </div>
  );
}

export function BugsPage() {
  const { id, name } = useCurrentCompany();
  const { data: detail, error } = useEpic(id, GLOBAL_EPIC_KEY);
  const params = useBugParams();
  const [kept] = useSearchParams();
  const [isAsking, setAsking] = useState(false);
  const links = useBugLinks(id, detail, { kept });
  return (
    <Page
      title="Bugs globais"
      crumbs={[{ label: name, to: `/${id}` }]}
      live
      actions={
        <>
          <ViewSwitch params={params} />
          {detail && (
            <Button icon={MessageSquareText} onClick={() => setAsking(true)}>
              Pedir ao Claude
            </Button>
          )}
        </>
      }
    >
      {detail ? (
        <TextLinksProvider links={links}>
          <Bugs detail={detail} params={params} />
          {isAsking && <RequestDialog epic={detail.epic} onClose={() => setAsking(false)} />}
        </TextLinksProvider>
      ) : error ? (
        <EmptyState title={error.message}>
          <p>Próximo: {error.next}</p>
        </EmptyState>
      ) : (
        <Skeleton lines={8} />
      )}
    </Page>
  );
}
