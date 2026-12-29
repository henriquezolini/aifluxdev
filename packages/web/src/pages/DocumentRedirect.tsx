import { GLOBAL_EPIC_KEY } from "@flux/core";
import { Navigate, useLocation, useParams } from "react-router";
import { useDocument } from "../api/queries.ts";
import { bugDocumentLink } from "../bugs/links.ts";
import { inDocuments } from "../documents/links.ts";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Page } from "../shell/Page.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { NotFoundPage } from "./NotFoundPage.tsx";

export function DocumentRedirect() {
  const { id, name } = useCurrentCompany();
  const { documentId = "" } = useParams();
  const { hash } = useLocation();
  const { data: document, error } = useDocument(id, documentId);
  if (error) {
    return (
      <NotFoundPage title="Documento não encontrado">
        {name} não tem este documento, ou ele foi removido.
      </NotFoundPage>
    );
  }
  if (!document) {
    return (
      <Page title="Documento">
        <Skeleton />
      </Page>
    );
  }
  const isOfBugs = document.releaseKey !== null || document.epicKey === GLOBAL_EPIC_KEY;
  const place = isOfBugs
    ? bugDocumentLink(id, documentId)
    : document.epicKey === null
      ? `/${id}/documentos?documento=${document.type}`
      : `/${id}/epicos/${document.epicKey}${inDocuments(documentId)}`;
  return <Navigate to={`${place}${hash}`} replace />;
}
