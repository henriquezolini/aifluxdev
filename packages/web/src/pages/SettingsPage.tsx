import type { Company, ToolsReport } from "@flux/core";
import { Archive } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useArchiveCompany, useEditCompany, useRepositories, useTools } from "../api/queries.ts";
import { SavedCompanyFields } from "../companies/CompanyFields.tsx";
import { changesOf, draftOf } from "../companies/draft.ts";
import { PluginStatus, StatusLine } from "../companies/ToolStatus.tsx";
import { useCompanyForm } from "../companies/use-company-form.ts";
import { formatDateTime, plural } from "../lib/format.ts";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { FormSection, Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { showToast } from "../ui/toast-store.ts";

const FORM = "configuracao";

function Repositories({ companyId }: { companyId: string }) {
  const { data, isPending } = useRepositories(companyId);
  if (isPending) return <Skeleton label="Lendo os repositórios" />;
  if (!data || data.length === 0) {
    return <p>Nenhum repositório até dois níveis abaixo da pasta da empresa.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="pb-3 text-left text-text-muted">
          {plural(data.length, "repositório encontrado", "repositórios encontrados")}
        </caption>
        <thead className="border-b border-border-strong">
          <tr>
            <th scope="col" className="py-2 pr-6 font-semibold">
              Repositório
            </th>
            <th scope="col" className="py-2 pr-6 font-semibold">
              Pasta
            </th>
            <th scope="col" className="py-2 font-semibold">
              Branch atual
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.map(({ name, path, currentBranch }) => (
            <tr key={path}>
              <th scope="row" className="py-3 pr-6 font-medium">
                {name}
              </th>
              <td className="py-3 pr-6 font-mono text-text-muted">{path}</td>
              <td className="py-3 font-mono text-text-muted">{currentBranch ?? "não lida"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const GITHUB: Record<ToolsReport["github"], { ok: boolean; text: string; command?: string }> = {
  pronto: { ok: true, text: "O estado dos PRs é lido do GitHub." },
  sem_login: {
    ok: false,
    text: "Atualização manual: o gh está instalado, mas sem login. Para ler o estado dos PRs, rode no terminal:",
    command: "gh auth login",
  },
  ausente: {
    ok: false,
    text: "Atualização manual: o gh não está instalado. Com ele, o estado dos PRs é lido do GitHub.",
  },
  sem_resposta: {
    ok: false,
    text: "O gh não respondeu a tempo. Recarregue a página para tentar de novo.",
  },
};

function Tools({ companyId }: { companyId: string }) {
  const { data, isPending } = useTools(companyId);
  if (isPending) return <Skeleton label="Conferindo o gh e o plugin" lines={2} />;
  if (!data) return <p>Não foi possível conferir. Recarregue a página.</p>;
  return (
    <div className="space-y-5">
      <StatusLine {...GITHUB[data.github]} />
      <PluginStatus tools={data} />
    </div>
  );
}

function ArchiveSheet({ company }: { company: Company }) {
  const [isAsking, setAsking] = useState(false);
  const archive = useArchiveCompany(company.id);
  const navigate = useNavigate();
  const address = `${window.location.origin}/${company.id}/configuracao`;

  const confirm = async () => {
    await archive.mutateAsync("arquivar").then(
      () => {
        setAsking(false);
        showToast({ kind: "success", message: `Empresa ${company.name} arquivada` });
        navigate("/");
      },
      () => {},
    );
  };

  return (
    <FormSection
      title="Arquivar empresa"
      intro="A empresa some das listas e o Claude deixa de reconhecer a pasta dela. Os dados ficam."
    >
      <Button variant="danger" icon={Archive} onClick={() => setAsking(true)}>
        Arquivar empresa
      </Button>
      {isAsking && (
        <Dialog
          title={`Arquivar ${company.name}?`}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button onClick={() => setAsking(false)}>Cancelar</Button>
              <Button variant="danger" loading={archive.isPending} onClick={confirm}>
                Arquivar empresa
              </Button>
            </>
          }
        >
          <p>Ela some das listas. Épicos, documentos e histórico continuam guardados.</p>
          <p className="mt-3">Para trazer de volta, guarde este endereço:</p>
          <p className="mt-1 font-mono wrap-break-word">{address}</p>
        </Dialog>
      )}
    </FormSection>
  );
}

function SettingsForm({ company }: { company: Company }) {
  const edit = useEditCompany(company.id);
  const restore = useArchiveCompany(company.id);
  const isArchived = company.archivedAt !== null;
  const { form, draft, errors, change, submit } = useCompanyForm(
    draftOf(company),
    async (current) => {
      await edit.mutateAsync(changesOf(company, current));
      showToast({ kind: "success", message: "Alterações salvas" });
    },
  );
  const isChanged = Object.keys(changesOf(company, draft)).length > 0;

  return (
    <Page
      title="Configuração"
      crumbs={[{ label: company.name, to: `/${company.id}` }]}
      live
      actions={
        isArchived ? (
          <Button
            variant="primary"
            loading={restore.isPending}
            onClick={() => restore.mutate("restaurar")}
          >
            Restaurar empresa
          </Button>
        ) : (
          <Button
            type="submit"
            form={FORM}
            variant="primary"
            disabled={!isChanged}
            loading={edit.isPending}
          >
            Salvar alterações
          </Button>
        )
      }
    >
      <p className="mb-8 max-w-prose text-text-muted">
        {company.archivedAt === null ? (
          <>
            A visão geral e as regras ficam em{" "}
            <Link
              to={`/${company.id}/documentos`}
              className="font-medium text-accent hover:underline"
            >
              Documentos da empresa
            </Link>
            .
          </>
        ) : (
          `Empresa arquivada em ${formatDateTime(company.archivedAt)}. Ela está fora das listas.`
        )}
      </p>
      <form id={FORM} ref={form} onSubmit={submit} noValidate>
        <SavedCompanyFields
          draft={draft}
          errors={errors}
          savedId={company.id}
          disabled={isArchived}
          onChange={change}
        />
      </form>
      <div className="mt-8 space-y-8 border-t border-border pt-8">
        <FormSection title="Repositórios" intro="O que foi achado na pasta. Só leitura.">
          <Repositories companyId={company.id} />
        </FormSection>
        <FormSection
          title="GitHub e plugin do Claude Code"
          intro="O que o painel usa nesta máquina."
        >
          <Tools companyId={company.id} />
        </FormSection>
        {!isArchived && <ArchiveSheet company={company} />}
      </div>
    </Page>
  );
}

export function SettingsPage() {
  return <SettingsForm company={useCurrentCompany()} />;
}
