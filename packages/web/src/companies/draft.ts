import {
  type Company,
  type CompanyEdit,
  type CompanyInput,
  companyEditSchema,
  companyInputSchema,
  DOC_TYPE_LABELS,
  inputProblems,
  prStandardProblem,
  type Refusal,
  validateDocument,
} from "@flux/core";

export type CompanyDraft = Omit<CompanyInput, "id">;
export type DraftField = keyof CompanyDraft;
export type DraftErrors = Partial<Record<DraftField, string>>;

const { id: _, ...DEFAULTS } = companyInputSchema.parse({ name: "-", rootPath: "-" });
export const EMPTY_DRAFT: CompanyDraft = { ...DEFAULTS, name: "", rootPath: "" };

const EDITABLE = Object.keys(companyEditSchema.shape) as (keyof CompanyEdit)[];

export function draftOf(company: Company): CompanyDraft {
  const { id: _id, archivedAt: _archived, ...fields } = company;
  return { ...EMPTY_DRAFT, ...fields };
}

export function changesOf(company: Company, draft: CompanyDraft): CompanyEdit {
  return Object.fromEntries(
    EDITABLE.filter((field) => JSON.stringify(draft[field]) !== JSON.stringify(company[field])).map(
      (field) => [field, draft[field]],
    ),
  );
}

const withCapital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function problemsOf(draft: CompanyDraft): DraftErrors {
  const errors: DraftErrors = {};
  for (const { path, message } of inputProblems(companyInputSchema, draft)) {
    const field = path[0] as DraftField;
    const value = draft[field];
    errors[field] ??=
      typeof value === "string" && value.trim() === ""
        ? "Preencha este campo."
        : `${withCapital(message)}.`;
  }
  const standard = prStandardProblem({
    sections: draft.prStandard.requiredSections.map((name) => ({ name, guidance: "" })),
  });
  if (standard) errors.prStandard = standard;
  for (const [field, type] of [
    ["overview", "visao-geral"],
    ["rules", "regras"],
  ] as const) {
    if (!draft[field].trim()) continue;
    const valid = validateDocument(type, draft[field]);
    if (!valid.ok) errors[field] = valid.message;
  }
  return errors;
}

const FIELD_BY_CODE: Record<string, DraftField> = {
  pasta_inexistente: "rootPath",
  pasta_ja_usada: "rootPath",
  empresa_ja_existe: "name",
  chave_invalida: "name",
};

export function errorOnField({ code, message, next }: Omit<Refusal, "ok">): DraftErrors | null {
  const field = FIELD_BY_CODE[code];
  if (field) return { [field]: `${message} ${withCapital(next)}` };
  if (code !== "documento_invalido") return null;
  return { [message.includes(` ${DOC_TYPE_LABELS.regras} `) ? "rules" : "overview"]: message };
}
