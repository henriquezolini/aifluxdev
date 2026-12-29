import { documentTitle, GLOBAL_EPIC_KEY } from "@flux/core";
import { ArrowLeft } from "lucide-react";
import { useCallback, useMemo } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { useEpic } from "../api/epics.ts";
import { useDocument } from "../api/queries.ts";
import { bugPlaceLink, bugsPath, releasePath } from "../bugs/links.ts";
import { useBugLinks } from "../bugs/use-bug-links.ts";
import { Reader, type ReaderLinks } from "../documents/Reader.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Page } from "../shell/Page.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { NotFoundPage } from "./NotFoundPage.tsx";

export function BugDocumentPage() {
  const { id, name } = useCurrentCompany();
  const { documentId = "" } = useParams();
  const { hash } = useLocation();
  const { data: document, error } = useDocument(id, documentId);
  const { data: detail } = useEpic(id, GLOBAL_EPIC_KEY);
  const textLinks = useBugLinks(id, detail, { epicKey: document?.epicKey ?? null });
  const links = useMemo<ReaderLinks>(
    () => ({ ...textLinks, sectionNote: () => null }),
    [textLinks],
  );
  const sectionLink = useCallback((anchor: string) => `#${anchor}`, []);
  const crumbs = [
    { label: name, to: `/${id}` },
    { label: "Bugs globais", to: bugsPath(id) },
  ];
  if (error) {
    return (
      <NotFoundPage title="Documento não encontrado">
        {name} não tem este documento, ou ele foi removido.
      </NotFoundPage>
    );
  }
  if (!document) {
    return (
      <Page title="Documento" crumbs={crumbs}>
        <Skeleton lines={8} />
      </Page>
    );
  }
  const { taskKey, releaseKey } = document;
  if (taskKey && document.epicKey === GLOBAL_EPIC_KEY) {
    const place = bugPlaceLink({ bug: taskKey, aba: "documentos", documento: document.id });
    return <Navigate to={`${bugsPath(id)}${place}${hash}`} replace />;
  }
  const back = releaseKey
    ? { to: releasePath(id, releaseKey), label: `Voltar para o lote ${releaseKey}` }
    : { to: bugsPath(id), label: "Voltar para Bugs globais" };
  return (
    <Page title={documentTitle(document)} crumbs={crumbs} live pinned={false}>
      <Reader
        key={document.id}
        document={document}
        links={links}
        sectionLink={sectionLink}
        back={
          <Link
            to={back.to}
            className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline print:hidden"
          >
            <ArrowLeft aria-hidden className="size-4" />
            {back.label}
          </Link>
        }
      />
    </Page>
  );
}
