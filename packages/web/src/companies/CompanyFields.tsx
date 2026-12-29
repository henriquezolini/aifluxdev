import {
  EXAMPLE_WORK,
  exampleBranch,
  type FolderReport,
  slugify,
  TRACK_LABELS,
  TRACKS,
} from "@flux/core";
import { Check } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useFolder, useTools } from "../api/queries.ts";
import { plural } from "../lib/format.ts";
import { CARD, Disclosure, FormSection } from "../shell/Page.tsx";
import { Field, Input, Select, Switch, Textarea } from "../ui/Field.tsx";
import type { CompanyDraft, DraftErrors, DraftField } from "./draft.ts";
import { PrStandardEditor } from "./PrStandardEditor.tsx";

const TYPING_PAUSE_MS = 350;

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

function describeFolder({ isEmpty, repositories }: FolderReport): string {
  if (repositories > 0) return plural(repositories, "repositório", "repositórios");
  return isEmpty ? "vazia" : "sem repositórios";
}

const TRACK_HINTS = {
  completa: "com PR e deploy",
  simples: "sem PR nem deploy",
} as const;

type FieldsProps = {
  draft: CompanyDraft;
  errors: DraftErrors;
  savedId: string | null;
  onChange: (patch: Partial<CompanyDraft>) => void;
};

function FolderStatus({ folder }: { folder: FolderReport | undefined }) {
  return (
    <span role="status" className="flex items-center gap-1.5">
      {folder && <Check aria-hidden className="size-4 text-success" />}
      {folder ? `Pasta encontrada: ${describeFolder(folder)}.` : "Procurando a pasta."}
    </span>
  );
}

function Identity({ draft, errors, savedId, onChange }: FieldsProps) {
  const typedPath = draft.rootPath.trim();
  const settledPath = useSettled(typedPath);
  const folder = useFolder(settledPath);
  const isSettled = settledPath === typedPath;
  const pathError =
    errors.rootPath ?? (isSettled && folder.error ? folder.error.message : undefined);
  const id = savedId ?? slugify(draft.name);
  return (
    <div className="space-y-6">
      <Field
        label="Nome"
        error={errors.name}
        aside={
          id && (
            <>
              Identificador: <span className="font-mono text-text">{id}</span>
              {savedId ? ". Não muda." : ". Fica no endereço e não muda depois de criado."}
            </>
          )
        }
      >
        <Input
          value={draft.name}
          onChange={({ target }) => onChange({ name: target.value })}
          autoComplete="off"
        />
      </Field>
      <Field
        label="Pasta no WSL"
        hint="Caminho completo da pasta que tem os repositórios."
        error={pathError}
        aside={
          typedPath && !pathError && <FolderStatus folder={isSettled ? folder.data : undefined} />
        }
      >
        <Input
          mono
          value={draft.rootPath}
          placeholder="/home/voce/empresa"
          onChange={({ target }) => onChange({ rootPath: target.value })}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
    </div>
  );
}

function Context({ draft, errors, savedId, onChange }: FieldsProps) {
  return (
    <div className="space-y-6">
      <Field
        label="Porte e escala"
        optional
        hint="O volume que toda consulta, rotina e migração precisa aguentar."
      >
        <Input
          value={draft.scale}
          placeholder="cerca de 1.500 clientes e 1.000.000 de registros principais"
          onChange={({ target }) => onChange({ scale: target.value })}
        />
      </Field>
      {savedId === null && (
        <>
          <Field
            label="Visão geral"
            optional
            hint="O que a empresa faz, os sistemas e quem usa. Entra em toda ordem de trabalho. Aceita markdown."
            error={errors.overview}
          >
            <Textarea
              height="min-h-24 max-h-96"
              value={draft.overview}
              onChange={({ target }) => onChange({ overview: target.value })}
            />
          </Field>
          <Field
            label="Regras"
            hint="Autoria, git, produção e padrões que o Claude segue sempre. Ajuste o modelo ao que vale aí."
            error={errors.rules}
          >
            <Textarea
              height="min-h-32 max-h-72"
              value={draft.rules}
              onChange={({ target }) => onChange({ rules: target.value })}
            />
          </Field>
        </>
      )}
    </div>
  );
}

function Branches({ draft, errors, onChange }: FieldsProps) {
  const example = (pattern: string) => (
    <>
      Exemplo: <span className="font-mono text-text">{exampleBranch(pattern, EXAMPLE_WORK)}</span>
    </>
  );
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <Field label="Trilha padrão" hint="As fases de um épico novo.">
        <Select
          value={draft.track}
          onChange={({ target }) => {
            const track = TRACKS.find((item) => item === target.value);
            if (track) onChange({ track });
          }}
        >
          {TRACKS.map((track) => (
            <option key={track} value={track}>
              {TRACK_LABELS[track]}, {TRACK_HINTS[track]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Branch principal" hint="A que está em produção." error={errors.mainBranch}>
        <Input
          mono
          value={draft.mainBranch}
          onChange={({ target }) => onChange({ mainBranch: target.value })}
        />
      </Field>
      <Field
        label="Branch de épico"
        hint="Aceita {tipo}, {codigo} e {slug}."
        error={errors.branchPatternEpic}
        aside={example(draft.branchPatternEpic)}
      >
        <Input
          mono
          value={draft.branchPatternEpic}
          onChange={({ target }) => onChange({ branchPatternEpic: target.value })}
        />
      </Field>
      <Field
        label="Branch de bug global"
        hint="Aceita {tipo}, {codigo} e {slug}."
        error={errors.branchPatternBug}
        aside={example(draft.branchPatternBug)}
      >
        <Input
          mono
          value={draft.branchPatternBug}
          onChange={({ target }) => onChange({ branchPatternBug: target.value })}
        />
      </Field>
    </div>
  );
}

function GitHubAccount({ draft, savedId, errors, onChange }: FieldsProps & { savedId: string }) {
  const { data } = useTools(savedId);
  const chosen = draft.githubAccount;
  const known = data?.githubAccounts ?? [];
  const accounts = chosen !== null && !known.includes(chosen) ? [...known, chosen] : known;
  return (
    <Field
      label="Conta do GitHub"
      hint="Com qual conta o painel lê os PRs e publica as respostas que você aprova. Ela precisa ter acesso aos repositórios desta empresa."
      error={errors.githubAccount}
      aside={
        data && accounts.length === 0
          ? 'Nenhuma conta encontrada nesta máquina. Veja como entrar em "GitHub e plugin do Claude Code", abaixo.'
          : undefined
      }
    >
      <Select
        value={chosen ?? ""}
        onChange={({ target }) => onChange({ githubAccount: target.value || null })}
      >
        <option value="">A que estiver ativa no gh</option>
        {accounts.map((account) => (
          <option key={account} value={account}>
            {account}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Publication({ savedId, ...props }: FieldsProps) {
  const { draft, errors, onChange } = props;
  return (
    <div className="space-y-6">
      {savedId !== null && <GitHubAccount {...props} savedId={savedId} />}
      <Field
        label="Padrão de commit"
        hint="O formato e os tipos aceitos. Com {tipo}, {codigo} e {titulo}, vira um exemplo pronto."
        error={errors.commitPattern}
      >
        <Input
          mono
          value={draft.commitPattern}
          onChange={({ target }) => onChange({ commitPattern: target.value })}
        />
      </Field>
      <PrStandardEditor
        value={draft.prStandard}
        commitPattern={draft.commitPattern}
        error={errors.prStandard}
        onChange={(prStandard) => onChange({ prStandard })}
      />
      <div className="space-y-4 border-t border-border pt-6">
        <Switch
          label="Não citar a ferramenta em código, commit e PR"
          hint="PR que cita o painel ou o flux é recusado."
          checked={draft.hideToolInArtifacts}
          onChange={(hideToolInArtifacts) => onChange({ hideToolInArtifacts })}
        />
        <Switch
          label="Exigir código da tarefa em bug global"
          hint="O Claude só assume um bug global com o código preenchido, como o número dele no Jira."
          checked={draft.bugRequiresCode}
          onChange={(bugRequiresCode) => onChange({ bugRequiresCode })}
        />
      </div>
    </div>
  );
}

type Part = {
  title: string;
  intro: string;
  summary: (draft: CompanyDraft) => ReactNode;
  fields: readonly DraftField[];
  Fields: (props: FieldsProps) => ReactNode;
};

const PARTS: readonly Part[] = [
  {
    title: "Contexto para o Claude",
    intro: "O que o Claude lê antes de qualquer trabalho.",
    summary: () => "Porte, visão geral e regras. As regras já vêm com um modelo.",
    fields: ["scale", "overview", "rules"],
    Fields: Context,
  },
  {
    title: "Trilha e branches",
    intro: "Por quais fases um épico passa e como as branches se chamam.",
    summary: ({ track, mainBranch }) =>
      `Trilha ${TRACK_LABELS[track].toLowerCase()}, branch principal ${mainBranch}`,
    fields: ["track", "mainBranch", "branchPatternEpic", "branchPatternBug"],
    Fields: Branches,
  },
  {
    title: "Commit e PR",
    intro: "O formato que o painel cobra antes de registrar um commit ou um PR.",
    summary: ({ commitPattern, prStandard }) =>
      `${commitPattern}, PR com ${plural(prStandard.requiredSections.length, "seção", "seções")}`,
    fields: [
      "githubAccount",
      "commitPattern",
      "prStandard",
      "hideToolInArtifacts",
      "bugRequiresCode",
    ],
    Fields: Publication,
  },
];

export function NewCompanyFields(props: Omit<FieldsProps, "savedId">) {
  const all = { ...props, savedId: null };
  return (
    <div className="space-y-8">
      <div className={`${CARD} p-6`}>
        <Identity {...all} />
      </div>
      <section aria-label="Ajustes opcionais">
        <h2 className="text-base font-semibold">Ajustes opcionais</h2>
        <p className="mt-1 text-text-muted">
          Já vêm com um padrão. Você também pode mudar depois, em Configuração.
        </p>
        <div className={`${CARD} mt-4 divide-y divide-border`}>
          {PARTS.map(({ title, summary, fields, Fields }) => (
            <Disclosure
              key={title}
              title={title}
              summary={summary(props.draft)}
              forceOpen={fields.some((field) => props.errors[field] !== undefined)}
            >
              <Fields {...all} />
            </Disclosure>
          ))}
        </div>
      </section>
    </div>
  );
}

export function SavedCompanyFields({
  disabled,
  ...props
}: FieldsProps & { savedId: string; disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-8">
      <FormSection title="Empresa" intro="Como ela aparece no painel e onde estão os repositórios.">
        <Identity {...props} />
      </FormSection>
      {PARTS.map(({ title, intro, Fields }) => (
        <FormSection key={title} title={title} intro={intro}>
          <Fields {...props} />
        </FormSection>
      ))}
    </fieldset>
  );
}
