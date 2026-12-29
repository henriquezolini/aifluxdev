import { useNavigate } from "react-router";
import { useCreateCompany } from "../api/queries.ts";
import { NewCompanyFields } from "../companies/CompanyFields.tsx";
import { EMPTY_DRAFT } from "../companies/draft.ts";
import { useCompanyForm } from "../companies/use-company-form.ts";
import { Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { showToast } from "../ui/toast-store.ts";

export function NewCompanyPage() {
  const navigate = useNavigate();
  const create = useCreateCompany();
  const { form, draft, errors, change, submit } = useCompanyForm(EMPTY_DRAFT, async (input) => {
    const { company } = await create.mutateAsync(input);
    showToast({ kind: "success", message: `Empresa ${company.name} cadastrada` });
    navigate(`/${company.id}`);
  });

  return (
    <Page title="Cadastrar empresa">
      <form ref={form} onSubmit={submit} noValidate>
        <NewCompanyFields draft={draft} errors={errors} onChange={change} />
        <div className="sticky bottom-0 -mx-1 mt-8 flex items-center justify-end gap-3 border-t border-border bg-surface px-1 py-4">
          <p className="grow text-text-muted">Só o nome e a pasta são obrigatórios.</p>
          <Button type="submit" variant="primary" loading={create.isPending}>
            Cadastrar empresa
          </Button>
        </div>
      </form>
    </Page>
  );
}
