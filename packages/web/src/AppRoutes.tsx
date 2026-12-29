import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { useCompanies } from "./api/queries.ts";
import { lastCompany } from "./lib/preferences.ts";
import { BugDocumentPage } from "./pages/BugDocumentPage.tsx";
import { BugsPage } from "./pages/BugsPage.tsx";
import { CompanyDocumentsPage } from "./pages/CompanyDocumentsPage.tsx";
import { DocumentRedirect } from "./pages/DocumentRedirect.tsx";
import { EpicPage } from "./pages/EpicPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { HowToPage } from "./pages/HowToPage.tsx";
import { NewCompanyPage } from "./pages/NewCompanyPage.tsx";
import { NewEpicPage } from "./pages/NewEpicPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { OracleConversationPage } from "./pages/OracleConversationPage.tsx";
import { OraclePage } from "./pages/OraclePage.tsx";
import { ReleasePage } from "./pages/ReleasePage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { WelcomePage } from "./pages/WelcomePage.tsx";
import { CompanyScope } from "./shell/CompanyScope.tsx";
import { Page } from "./shell/Page.tsx";
import { Shell } from "./shell/Shell.tsx";
import { Skeleton } from "./ui/Placeholder.tsx";

const Gallery = import.meta.env.DEV ? lazy(() => import("./pages/GalleryPage.tsx")) : null;

function Entry() {
  const { data, isPending } = useCompanies();
  if (isPending) {
    return (
      <Page title="aifluxdev">
        <Skeleton />
      </Page>
    );
  }
  const last = lastCompany.read();
  const target = data?.find(({ id }) => id === last) ?? data?.[0];
  return target ? <Navigate to={`/${target.id}`} replace /> : <WelcomePage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Entry />} />
        <Route path="empresas/nova" element={<NewCompanyPage />} />
        <Route path="como-usar" element={<HowToPage />} />
        {Gallery && (
          <Route
            path="_ui"
            element={
              <Suspense>
                <Gallery />
              </Suspense>
            }
          />
        )}
        <Route path=":companyId" element={<CompanyScope />}>
          <Route index element={<HomePage />} />
          <Route path="epicos/novo" element={<NewEpicPage />} />
          <Route path="epicos/:epicKey" element={<EpicPage />} />
          <Route path="bugs" element={<BugsPage />} />
          <Route path="bugs/lotes/:releaseKey" element={<ReleasePage />} />
          <Route path="bugs/documentos/:documentId" element={<BugDocumentPage />} />
          <Route path="oraculo" element={<OraclePage />} />
          <Route path="oraculo/:conversationId" element={<OracleConversationPage />} />
          <Route path="documentos" element={<CompanyDocumentsPage />} />
          <Route path="documentos/:documentId" element={<DocumentRedirect />} />
          <Route path="configuracao" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
