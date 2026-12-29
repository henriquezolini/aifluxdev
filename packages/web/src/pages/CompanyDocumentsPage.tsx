import { DOC_TYPE_LABELS, type DocumentMeta } from "@flux/core";
import { PenLine } from "lucide-react";
import { useCallback, useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useCompanyDocuments, useDocumentContent, useSaveCompanyDocument } from "../api/queries.ts";
import { Preview } from "../documents/Preview.tsx";
import { Reader, type ReaderLinks } from "../documents/Reader.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { CARD, Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { Textarea } from "../ui/Field.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { showToast } from "../ui/toast-store.ts";

const TYPES = ["visao-geral", "regras", "guia-testes"] as const;
type CompanyDocType = (typeof TYPES)[number];

const PURPOSES: Record<CompanyDocType, string> = {
  "visao-geral": "Entra em toda ordem de trabalho do Claude. Você edita aqui.",
  regras: "O Claude segue estas regras em todo trabalho. Você edita aqui.",
  "guia-testes": "Mantido pelo Claude, com o que cada trabalho ensina. Aqui é só leitura.",
};

function Editor({
  type,
  initial,
  links,
  sectionLink,
  onClose,
}: {
  type: CompanyDocType;
  initial: string;
  links: ReaderLinks;
  sectionLink: (anchor: string) => string;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const save = useSaveCompanyDocument(useCurrentCompany().id);
  const id = useId();
  const submit = () =>
    save.mutate(
      { type, content: text },
      {
        onSuccess: () => {
          showToast({ kind: "success", message: `${DOC_TYPE_LABELS[type]} salva` });
          onClose();
        },
      },
    );

  return (
    <div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <label htmlFor={id} className="font-medium">
            Texto, em markdown
          </label>
          <Textarea
            id={id}
            autoFocus
            mono
            className="mt-2"
            height="min-h-96 max-h-[60dvh]"
            value={text}
            onChange={({ target }) => setText(target.value)}
          />
        </div>
        <section aria-label="Pré-visualização">
          <h3 className="font-medium">Pré-visualização</h3>
          <div className="mt-2 rounded-md bg-surface p-4 ring-1 ring-border ring-inset">
            <Preview text={text} links={links} sectionLink={sectionLink} />
          </div>
        </section>
      </div>
      <div className="mt-6 flex gap-3">
        <Button
          variant="primary"
          loading={save.isPending}
          disabled={text.trim() === "" || text === initial}
          onClick={submit}
        >
          Salvar
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </div>
  );
}

const NO_LINKS = { keyLink: () => ({}), sectionNote: () => null };

function useCompanyLinks(companyId: string, documents: readonly DocumentMeta[]): ReaderLinks {
  return useMemo(
    () => ({
      ...NO_LINKS,
      epicKey: null,
      documents,
      documentLink: ({ type }) => `?documento=${type}`,
      keyLink: (key) =>
        key.startsWith("EP-") && key !== "EP-0" ? { to: `/${companyId}/epicos/${key}` } : {},
    }),
    [companyId, documents],
  );
}

function CompanyDocument({
  type,
  documents,
}: {
  type: CompanyDocType;
  documents: readonly DocumentMeta[];
}) {
  const [isEditing, setEditing] = useState(false);
  const document = documents.find((item) => item.type === type);
  const { data: content } = useDocumentContent(document);
  const links = useCompanyLinks(useCurrentCompany().id, documents);
  const sectionLink = useCallback((anchor: string) => `?documento=${type}#${anchor}`, [type]);
  const isYours = type !== "guia-testes";
  const edit = (
    <Button icon={PenLine} onClick={() => setEditing(true)}>
      Editar
    </Button>
  );

  if (document && content === undefined) return <Skeleton label="Lendo o documento" />;
  if (isEditing) {
    return (
      <div className={`${CARD} p-6`}>
        <Editor
          type={type}
          initial={content ?? ""}
          links={links}
          sectionLink={sectionLink}
          onClose={() => setEditing(false)}
        />
      </div>
    );
  }
  if (!document) {
    return (
      <EmptyState title={`${DOC_TYPE_LABELS[type]} ainda não existe`} action={isYours && edit}>
        <p>
          {isYours
            ? "Escreva a primeira versão."
            : "O Claude escreve este guia quando um trabalho ensina algo sobre os testes."}
        </p>
      </EmptyState>
    );
  }
  return (
    <Reader
      key={document.id}
      document={document}
      links={links}
      sectionLink={sectionLink}
      intro={<p className="mt-1">{PURPOSES[type]}</p>}
      actions={isYours && edit}
    />
  );
}

export function CompanyDocumentsPage() {
  const { id, name } = useCurrentCompany();
  const { data: documents, isPending } = useCompanyDocuments(id);
  const [params, setParams] = useSearchParams();
  const current = TYPES.find((type) => type === params.get("documento")) ?? TYPES[0];

  return (
    <Page
      title="Documentos da empresa"
      crumbs={[{ label: name, to: `/${id}` }]}
      live
      pinned={false}
    >
      {isPending ? (
        <Skeleton />
      ) : (
        <Tabs
          label="Documentos da empresa"
          current={current}
          onChange={(type) => setParams({ documento: type }, { replace: true })}
          tabs={TYPES.map((type) => ({
            id: type,
            label: DOC_TYPE_LABELS[type],
            content: (
              <div className="pt-6">
                <CompanyDocument key={type} type={type} documents={documents ?? []} />
              </div>
            ),
          }))}
        />
      )}
    </Page>
  );
}
