import {
  type EpicDetail,
  GLOBAL_EPIC_KEY,
  RELEASE_STATUS_LABELS,
  type ReleaseDetail,
} from "@flux/core";
import { useParams, useSearchParams } from "react-router";
import { useRelease, useReleaseRepositories } from "../api/bugs.ts";
import { useEpic } from "../api/epics.ts";
import { BugDrawer } from "../bugs/BugDrawer.tsx";
import { bugLink, bugsPath, publishPath } from "../bugs/links.ts";
import { useBugLinks } from "../bugs/use-bug-links.ts";
import { TextLinksProvider } from "../documents/FormattedText.tsx";
import { Block } from "../epic/Block.tsx";
import { PullRequests } from "../epic/PullRequests.tsx";
import { Repositories } from "../epic/Repositories.tsx";
import { ApprovalRequest } from "../release/ApprovalRequest.tsx";
import { DayScript } from "../release/DayScript.tsx";
import { ReleaseBugs } from "../release/ReleaseBugs.tsx";
import { ReleaseStrip } from "../release/ReleaseStrip.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Page } from "../shell/Page.tsx";
import { Badge } from "../ui/Badge.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { NotFoundPage } from "./NotFoundPage.tsx";

function Missing({ detail: { missing } }: { detail: ReleaseDetail }) {
  if (missing.length === 0) return null;
  return (
    <Block title="Falta para o Claude entregar" summary={missing.length} startsOpen={false}>
      <ul className="list-disc space-y-1 py-4 pr-4 pl-8">
        {missing.map(({ what }) => (
          <li key={what}>{what.charAt(0).toUpperCase() + what.slice(1)}</li>
        ))}
      </ul>
    </Block>
  );
}

function Release({ detail, epic }: { detail: ReleaseDetail; epic: EpicDetail | undefined }) {
  const { name } = useCurrentCompany();
  const { release, pullRequests, bugs, progress } = detail;
  const { companyId, key, status } = release;
  const [params, setParams] = useSearchParams();
  const repositories = useReleaseRepositories(companyId, key);
  const openKey = params.get("bug");
  const open = (taskKey: string | null) =>
    setParams(taskKey ? { bug: taskKey } : {}, { preventScrollReset: true });
  const isDeploying = status === "subindo";
  return (
    <Page
      title={release.title.startsWith(`Lote ${key}`) ? release.title : `${key} ${release.title}`}
      crumbs={[
        { label: name, to: `/${companyId}` },
        { label: "Bugs globais", to: bugsPath(companyId) },
        { label: "Publicar", to: publishPath(companyId) },
      ]}
      live
      details={
        <div className="flex items-center gap-3 text-text-muted">
          <Badge>{RELEASE_STATUS_LABELS[status]}</Badge>
          {release.window && <span>Janela: {release.window}</span>}
        </div>
      }
      below={
        <div className="pt-1">
          <ReleaseStrip detail={detail} />
        </div>
      }
    >
      <div className="space-y-6 pt-4">
        {isDeploying && <DayScript detail={detail} onOpen={open} />}
        <ReleaseBugs detail={detail} onOpen={open} />
        <Missing detail={detail} />
        <ApprovalRequest key={status} detail={detail} />
        {!isDeploying && <DayScript detail={detail} onOpen={open} />}
        <PullRequests
          companyId={companyId}
          epicKey={GLOBAL_EPIC_KEY}
          pullRequests={pullRequests}
          startsOpen={status !== "encerrado"}
        />
        <Repositories
          reading={repositories}
          tasks={bugs}
          linkOf={bugLink}
          startsOpen={status === "publicar"}
        />
      </div>
      {openKey && epic && (
        <BugDrawer
          detail={epic}
          cards={[]}
          bugKey={openKey}
          neighbors={progress.map((item) => item.key)}
          onOpen={open}
          onClose={() => open(null)}
        />
      )}
    </Page>
  );
}

export function ReleasePage() {
  const { id, name } = useCurrentCompany();
  const { releaseKey = "" } = useParams();
  const { data: detail, error } = useRelease(id, releaseKey);
  const { data: epic } = useEpic(id, GLOBAL_EPIC_KEY);
  const [kept] = useSearchParams();
  const links = useBugLinks(id, epic, { kept });
  if (detail) {
    return (
      <TextLinksProvider links={links}>
        <Release key={releaseKey} detail={detail} epic={epic} />
      </TextLinksProvider>
    );
  }
  if (error?.code === "nao_encontrado" || error?.code === "dados_invalidos") {
    return (
      <NotFoundPage title="Lote não encontrado">
        {name} não tem o lote {releaseKey}. Ele pode ter sido cancelado.
      </NotFoundPage>
    );
  }
  return (
    <Page title={releaseKey} crumbs={[{ label: name, to: `/${id}` }]}>
      {error ? (
        <EmptyState title={error.message}>
          <p>Próximo: {error.next}</p>
        </EmptyState>
      ) : (
        <Skeleton lines={8} />
      )}
    </Page>
  );
}
