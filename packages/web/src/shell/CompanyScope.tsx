import type { Company } from "@flux/core";
import { useEffect } from "react";
import { Outlet, useOutletContext, useParams } from "react-router";
import { ApiError } from "../api/client.ts";
import { useCompany } from "../api/queries.ts";
import { lastCompany } from "../lib/preferences.ts";
import { NotFoundPage } from "../pages/NotFoundPage.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { Page } from "./Page.tsx";

export const useCurrentCompany = (): Company => useOutletContext<Company>();

export function CompanyScope() {
  const { companyId = "" } = useParams();
  const { data: company, error } = useCompany(companyId);
  const listedId = company?.archivedAt === null ? company.id : null;

  useEffect(() => {
    if (listedId) lastCompany.write(listedId);
  }, [listedId]);

  if (company) return <Outlet context={company} key={company.id} />;
  if (error instanceof ApiError && error.code === "nao_encontrado") {
    return (
      <NotFoundPage title="Empresa não encontrada">
        Não há empresa com o identificador {companyId}.
      </NotFoundPage>
    );
  }
  return (
    <Page title={companyId}>
      {error ? (
        <EmptyState
          title={error.message}
          action={
            <ButtonLink to="." reloadDocument>
              Recarregar
            </ButtonLink>
          }
        >
          {error instanceof ApiError && <p>Próximo: {error.next}</p>}
        </EmptyState>
      ) : (
        <Skeleton />
      )}
    </Page>
  );
}
