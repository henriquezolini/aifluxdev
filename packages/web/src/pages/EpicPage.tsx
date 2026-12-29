import { type EpicDetail, hasCommentWork, type Phase, TRACK_LABELS, turnOf } from "@flux/core";
import { MessageSquareText } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useEpic, useEpicRepositories } from "../api/epics.ts";
import { Board } from "../board/Board.tsx";
import { Documents } from "../documents/Documents.tsx";
import { TextLinksProvider } from "../documents/FormattedText.tsx";
import { inDocuments } from "../documents/links.ts";
import { Decisions, EpicBugs, MainDocuments, Objective } from "../epic/Aside.tsx";
import { BugsDialog } from "../epic/BugsDialog.tsx";
import { CommentsReview } from "../epic/CommentsReview.tsx";
import { DecisionDialog } from "../epic/DecisionDialog.tsx";
import { Deploy } from "../epic/Deploy.tsx";
import { latestOfType } from "../epic/documents.ts";
import { History } from "../epic/History.tsx";
import { NextStrip } from "../epic/NextStrip.tsx";
import { Pendencies } from "../epic/Pendencies.tsx";
import { PendencyDialog } from "../epic/PendencyDialog.tsx";
import { PhaseRail } from "../epic/PhaseRail.tsx";
import { Progress, taskLink } from "../epic/Progress.tsx";
import { PullRequests } from "../epic/PullRequests.tsx";
import { type Panel, panelFor } from "../epic/panel.ts";
import { Repositories } from "../epic/Repositories.tsx";
import { RequestDialog } from "../epic/RequestDialog.tsx";
import { RequestReview } from "../epic/RequestReview.tsx";
import { Requests } from "../epic/Requests.tsx";
import { useEpicLinks } from "../epic/use-epic-links.ts";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { NotFoundPage } from "./NotFoundPage.tsx";

const OPEN_DURING = {
  progress: ["planejar", "revisar", "executar", "conferir"],
  repositories: ["executar", "conferir"],
  pullRequests: ["publicar", "subir"],
  deploy: ["subir"],
} as const satisfies Record<string, readonly Phase[]>;

const matters = (block: keyof typeof OPEN_DURING, phase: Phase): boolean =>
  (OPEN_DURING[block] as readonly Phase[]).includes(phase);

function Overview({ detail, onOpen }: { detail: EpicDetail; onOpen: (panel: Panel) => void }) {
  const { epic, pendencies, decisions } = detail;
  const repositories = useEpicRepositories(epic.companyId, epic.key);
  const isOpen = (block: keyof typeof OPEN_DURING) => matters(block, epic.phase);
  return (
    <div
      key={epic.phase}
      className="grid items-start gap-6 pt-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <div className="min-w-0 space-y-6">
        <Deploy detail={detail} startsOpen={isOpen("deploy")} onOpen={onOpen} />
        <Requests detail={detail} onOpen={onOpen} />
        <Pendencies pendencies={pendencies} onOpen={onOpen} />
        <PullRequests
          companyId={epic.companyId}
          epicKey={epic.key}
          pullRequests={detail.pullRequests}
          startsOpen={isOpen("pullRequests") || detail.pullRequests.some(hasCommentWork)}
          onReview={() => onOpen({ kind: "comentarios" })}
        />
        <Progress detail={detail} startsOpen={isOpen("progress")} />
        <Repositories
          reading={repositories}
          tasks={detail.tasks}
          linkOf={taskLink}
          startsOpen={isOpen("repositories")}
        />
      </div>
      <div className="min-w-0 space-y-6">
        <Objective text={epic.objective} />
        <EpicBugs detail={detail} />
        <MainDocuments detail={detail} onOpen={onOpen} />
        <Decisions decisions={decisions} />
      </div>
    </div>
  );
}

function OpenPanel({
  detail,
  panel,
  onClose,
}: {
  detail: EpicDetail;
  panel: Panel;
  onClose: () => void;
}) {
  const { epic, pendencies, tasks, requests, choices, nextActions } = detail;
  if (panel.kind === "bugs") return <BugsDialog detail={detail} onClose={onClose} />;
  if (panel.kind === "comentarios") return <CommentsReview detail={detail} onClose={onClose} />;
  if (panel.kind === "pendencia") {
    const pendency = pendencies.find(({ key }) => key === panel.key);
    return (
      pendency && (
        <PendencyDialog companyId={epic.companyId} pendency={pendency} onClose={onClose} />
      )
    );
  }
  if (panel.kind === "pedir") return <RequestDialog epic={epic} onClose={onClose} />;
  if (panel.kind === "pedido") {
    const request = requests.find(({ key }) => key === panel.key);
    return (
      request && (
        <RequestReview
          key={request.answeredAt}
          companyId={epic.companyId}
          request={request}
          pendencies={pendencies}
          tasks={tasks}
          onClose={onClose}
        />
      )
    );
  }
  if (panel.kind === "documento") return null;
  const choice = choices.find(({ name }) => name === panel.name);
  if (!choice) return null;
  const cause = nextActions.find(({ code }) => code === "voltar_para_execucao")?.detail;
  return (
    <DecisionDialog
      detail={detail}
      name={choice.name}
      label={choice.label}
      suggestion={choice.name === "voltar-para-execucao" ? (cause ?? "") : ""}
      onClose={onClose}
    />
  );
}

const TABS = ["visao-geral", "quadro", "documentos", "historico"] as const;

function EpicContent({ detail }: { detail: EpicDetail }) {
  const { name, id } = useCurrentCompany();
  const { epic, nextActions, trail } = detail;
  const [params, setParams] = useSearchParams();
  const [panel, setPanel] = useState<Panel | null>(null);
  const requested = params.get("acao");
  const reference = params.get("ref");
  const tab = TABS.find((item) => item === params.get("aba")) ?? "visao-geral";

  const navigate = useNavigate();
  const open = (wanted: Panel) => {
    if (wanted.kind !== "documento") return setPanel(wanted);
    const found = latestOfType(detail.documents, wanted.type);
    if (found) navigate(`${inDocuments(found.id)}${wanted.anchor ? `#${wanted.anchor}` : ""}`);
  };

  const links = useEpicLinks(detail, open);

  useEffect(() => {
    if (requested === null) return;
    const wanted = panelFor(requested, reference, detail);
    if (wanted?.kind === "documento") {
      const found = latestOfType(detail.documents, wanted.type);
      setParams(found ? { aba: "documentos", documento: found.id } : {}, { replace: true });
      return;
    }
    setPanel(wanted);
    setParams(
      (current) => {
        current.delete("acao");
        current.delete("ref");
        return current;
      },
      { replace: true },
    );
  }, [requested, reference, detail, setParams]);

  return (
    <TextLinksProvider links={links}>
      <Page
        title={`${epic.key} ${epic.title}`}
        crumbs={[{ label: name, to: `/${id}` }]}
        live
        actions={
          epic.closedAt === null && (
            <Button icon={MessageSquareText} onClick={() => open({ kind: "pedir" })}>
              Pedir ao Claude
            </Button>
          )
        }
        pinned={tab !== "documentos"}
        details={
          <p className="flex flex-wrap gap-x-4 text-text-muted">
            {epic.code && <span className="font-mono">{epic.code}</span>}
            <span>Trilha {TRACK_LABELS[epic.track].toLowerCase()}</span>
            {epic.window && <span>Janela: {epic.window}</span>}
          </p>
        }
        below={
          <>
            <PhaseRail epic={epic} trail={trail} turn={turnOf(nextActions)} />
            <NextStrip detail={detail} onOpen={open} />
          </>
        }
      >
        <Tabs
          label="Partes do épico"
          current={tab}
          onChange={(aba) => setParams(aba === "visao-geral" ? {} : { aba }, { replace: true })}
          tabs={[
            {
              id: "visao-geral",
              label: "Visão geral",
              content: <Overview detail={detail} onOpen={open} />,
            },
            {
              id: "quadro",
              label: "Quadro",
              content: (
                <div className="pt-4">
                  <Board detail={detail} />
                </div>
              ),
            },
            {
              id: "documentos",
              label: "Documentos",
              content: <Documents detail={detail} onOpen={open} />,
            },
            { id: "historico", label: "Histórico", content: <History epic={epic} /> },
          ]}
        />
        {panel && <OpenPanel detail={detail} panel={panel} onClose={() => setPanel(null)} />}
      </Page>
    </TextLinksProvider>
  );
}

export function EpicPage() {
  const { id, name } = useCurrentCompany();
  const { epicKey = "" } = useParams();
  const { data: detail, error } = useEpic(id, epicKey);
  if (detail?.epic.kind === "normal") return <EpicContent key={epicKey} detail={detail} />;
  if (detail || error?.code === "nao_encontrado" || error?.code === "dados_invalidos") {
    return (
      <NotFoundPage title="Épico não encontrado">
        {name} não tem o épico {epicKey}.
      </NotFoundPage>
    );
  }
  return (
    <Page title={epicKey} crumbs={[{ label: name, to: `/${id}` }]}>
      {error ? (
        <EmptyState title={error.message}>
          <p>Próximo: {error.next}</p>
        </EmptyState>
      ) : (
        <Skeleton />
      )}
    </Page>
  );
}
