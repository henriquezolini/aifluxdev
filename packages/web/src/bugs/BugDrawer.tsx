import {
  type BugCard,
  bugPublication,
  canQueue,
  type EpicDetail,
  guideOf,
  holdsTask,
  isWaiting,
} from "@flux/core";
import { ArrowDown, ArrowUp, ShieldAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useReleases } from "../api/bugs.ts";
import { useTask } from "../api/tasks.ts";
import { TaskHistory } from "../board/TaskContent.tsx";
import { Decisions, neighborsOf, usePanelDecisions } from "../board/task-panel.tsx";
import { cx } from "../lib/class-names.ts";
import { Badge, CriticalityBadge, SituationBadge } from "../ui/Badge.tsx";
import { IconButton } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Drawer } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { BugDocuments } from "./BugDocuments.tsx";
import { BugFacts } from "./BugFacts.tsx";
import { BugOverview } from "./BugOverview.tsx";
import { type BugPlace, bugPlaceLink } from "./links.ts";
import { QueueButton } from "./QueueButton.tsx";

const TABS = ["resumo", "documentos", "historico"] as const;

const Notice = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-warning wrap-break-word">
    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
    <span className="min-w-0">{children}</span>
  </p>
);

export function BugDrawer({
  detail,
  cards,
  bugKey,
  neighbors,
  onOpen,
  onClose,
}: {
  detail: EpicDetail;
  cards: readonly BugCard[];
  bugKey: string;
  neighbors: readonly string[];
  onOpen: (key: string) => void;
  onClose: () => void;
}) {
  const { epic, tasks, documents, pendencies } = detail;
  const { companyId } = epic;
  const [params, setParams] = useSearchParams();
  const { data, error } = useTask(companyId, bugKey);
  const { data: releases = [] } = useReleases(companyId);
  const bug = data?.type === "bug" && data.epicKey === epic.key ? data : undefined;
  const head = bug ?? cards.find(({ key }) => key === bugKey);
  const panel = usePanelDecisions(epic, bugKey, head);
  const { previous, next } = neighborsOf(neighbors, bugKey);

  const place = head && bugPublication(head, { ...detail, releases });
  const guide = bug ? guideOf(bug, tasks, documents) : null;
  const own = documents.filter(({ taskKey }) => taskKey === bugKey);
  const listed = guide ? [guide, ...own.filter(({ id }) => id !== guide.id)] : own;
  const tab = TABS.find((name) => name === params.get("aba")) ?? "resumo";
  const linkTo = (target: Omit<BugPlace, "bug">) =>
    bugPlaceLink({ bug: bugKey, ...target }, params);
  const go = (target: Omit<BugPlace, "bug">) =>
    setParams(new URLSearchParams(linkTo(target)), { replace: true, preventScrollReset: true });
  const refusal = bug?.refused?.criteria.length === 0 ? bug.refused.text : null;
  const isDiscarded = head?.status === "discarded";

  return (
    <>
      <Drawer
        side="wide"
        title={head?.title ?? bugKey}
        contentKey={bugKey}
        onClose={onClose}
        onStep={(step) => {
          const target = step === 1 ? next : previous;
          if (target) onOpen(target);
        }}
        meta={
          head &&
          place && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{head.key}</span>
              {head.code && <span className="font-mono text-text-muted">{head.code}</span>}
              <SituationBadge situation={place.situation} />
              <CriticalityBadge criticality={head.criticality} />
              {!head.severityConfirmed && (
                <span className="text-xs text-text-muted">a confirmar</span>
              )}
              {head.category === "seguranca" && <Badge icon={ShieldAlert}>Segurança</Badge>}
            </div>
          )
        }
        tools={
          neighbors.length > 1 && (
            <>
              <IconButton
                icon={ArrowUp}
                label="Bug anterior"
                aria-disabled={!previous}
                onClick={() => previous && onOpen(previous)}
              />
              <IconButton
                icon={ArrowDown}
                label="Próximo bug"
                aria-disabled={!next}
                onClick={() => next && onOpen(next)}
              />
            </>
          )
        }
        actions={
          head && (
            <Decisions
              choices={head.choices}
              isPending={panel.isPending}
              onDecide={(choice) => panel.decide(choice)}
            >
              <QueueButton bug={head} companyId={companyId} />
            </Decisions>
          )
        }
        footer={
          head &&
          canQueue(head) && (
            <div className="flex grow flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-text-muted">Para o Claude corrigir só este bug:</p>
              <CommandLine command={`/flux:bugs ${head.key}`} />
            </div>
          )
        }
      >
        {panel.notice}
        {bug && place ? (
          <div className="space-y-4">
            {isDiscarded && bug.whyHere && <Notice>{bug.whyHere}</Notice>}
            {refusal && <Notice>{refusal}</Notice>}
            {isWaiting(bug) && <Notice>Espera: {bug.waitingOn}</Notice>}
            {place.lacksGuide && (
              <Notice>Falta o roteiro de deploy. Sem ele, a entrega é recusada.</Notice>
            )}
            <div className={cx(tab === "documentos" && "print:hidden")}>
              <BugFacts
                bug={bug}
                detail={detail}
                place={place}
                guide={guide}
                onGuide={() => guide && go({ aba: "documentos", documento: guide.id })}
                onOpen={onOpen}
              />
            </div>
            <Tabs
              label="Partes do bug"
              current={tab}
              onChange={(name) => go({ aba: name as (typeof TABS)[number] })}
              tabs={[
                {
                  id: "resumo",
                  label: "Resumo",
                  content: (
                    <div className="pt-5">
                      <BugOverview
                        bug={bug}
                        detail={detail}
                        held={pendencies.filter((pendency) => holdsTask(pendency, bugKey))}
                        onOpen={onOpen}
                        onAnswer={panel.answer}
                        onDuplicate={(key) => {
                          const discard = bug.choices.find(({ name }) => name === "descartar");
                          if (discard) panel.decide(discard, `Duplicata de ${key}`);
                        }}
                      />
                    </div>
                  ),
                },
                {
                  id: "documentos",
                  label: `Documentos (${listed.length})`,
                  content: (
                    <div className="pt-5">
                      <BugDocuments
                        taskKey={bugKey}
                        documents={listed}
                        openId={params.get("documento")}
                        linkOf={(id) => linkTo({ aba: "documentos", documento: id })}
                      />
                    </div>
                  ),
                },
                {
                  id: "historico",
                  label: "Histórico",
                  content: (
                    <div className="max-w-prose pt-5">
                      <TaskHistory companyId={companyId} taskKey={bugKey} />
                    </div>
                  ),
                },
              ]}
            />
          </div>
        ) : error || data ? (
          <EmptyState title={error?.message ?? `${bugKey} não está em Bugs globais`}>
            {error ? <p>Próximo: {error.next}</p> : <p>Está em {data?.epicKey}.</p>}
          </EmptyState>
        ) : (
          <Skeleton label="Carregando o bug" lines={8} />
        )}
      </Drawer>
      {panel.dialogs}
    </>
  );
}
