import type { z } from "zod";
import { changedFields, newEvent, previousFields } from "./changes.ts";
import type { companyEditSchema, companyInputSchema } from "./commands.ts";
import { globalEpicOf } from "./epic-edit.ts";
import type { Actor } from "./model/actor.ts";
import { type Company, companySchema } from "./model/company.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";
import { slugify } from "./text.ts";

export type CompanyInput = z.infer<typeof companyInputSchema>;
export type CompanyEdit = z.infer<typeof companyEditSchema>;
export type CompanyChange = { company: Company; events: NewEvent[] };

export const RESERVED_COMPANY_IDS = ["resolver", "nova", "empresas", "como-usar", "api"] as const;

function requireFreeFolder(rootPath: string, others: Company[]): Result<true> {
  const owner = others.find((company) => company.rootPath === rootPath);
  if (!owner) return ok(true);
  return refuse(
    "pasta_ja_usada",
    `A pasta ${rootPath} já é da empresa ${owner.name}${owner.archivedAt === null ? "" : ", que está arquivada"}.`,
    owner.archivedAt === null
      ? `abra a empresa ${owner.id} na tela ou escolha outra pasta.`
      : `abra /${owner.id}/configuracao na tela e restaure a empresa, ou escolha outra pasta.`,
  );
}

export function createCompany(
  existing: Company[],
  input: CompanyInput,
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange & { globalEpic: Epic }> {
  const allowed = requireOperator("createCompany", actor, "Empresas");
  return allowed.ok ? newCompany(existing, input, actor, now) : allowed;
}

export function newCompany(
  existing: Company[],
  input: Omit<CompanyInput, "overview" | "rules">,
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange & { globalEpic: Epic }> {
  const id = input.id ?? slugify(input.name);
  if (!id || RESERVED_COMPANY_IDS.some((reserved) => reserved === id)) {
    return refuse(
      "chave_invalida",
      `O nome "${input.name}" não gera uma chave que possa ser usada.`,
      "informe outra chave na tela, com letras minúsculas, números e hífen.",
    );
  }
  if (existing.some((company) => company.id === id)) {
    return refuse(
      "empresa_ja_existe",
      `Já existe a empresa ${id}.`,
      "escolha outra chave na tela ou veja as existentes: flux empresa listar",
    );
  }
  const free = requireFreeFolder(input.rootPath, existing);
  if (!free.ok) return free;
  const company = companySchema.parse({ ...input, id });
  return ok({
    company,
    globalEpic: globalEpicOf(company, now),
    events: [
      newEvent(
        { type: "empresa_criada", summary: `Empresa ${company.name} criada`, after: company },
        actor,
        now,
      ),
    ],
  });
}

export function editCompany(
  company: Company,
  others: Company[],
  edit: CompanyEdit,
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange> {
  const allowed = requireOperator("editCompany", actor, company.name);
  if (!allowed.ok) return allowed;
  const patch = changedFields(company, edit as Partial<Company>);
  if (Object.keys(patch).length === 0) return ok({ company, events: [] });
  if (patch.rootPath !== undefined) {
    const free = requireFreeFolder(patch.rootPath, others);
    if (!free.ok) return free;
  }
  return ok({
    company: { ...company, ...patch },
    events: [
      newEvent(
        {
          type: "empresa_editada",
          summary: `Empresa ${company.name} editada`,
          before: previousFields(company, patch),
          after: patch,
        },
        actor,
        now,
      ),
    ],
  });
}

function setArchived(
  company: Company,
  archivedAt: Timestamp | null,
  { type, verb }: { type: string; verb: string },
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange> {
  const allowed = requireOperator("archiveCompany", actor, company.name);
  if (!allowed.ok) return allowed;
  if ((company.archivedAt === null) === (archivedAt === null)) return ok({ company, events: [] });
  return ok({
    company: { ...company, archivedAt },
    events: [
      newEvent(
        {
          type,
          summary: `Empresa ${company.name} ${verb}`,
          before: { archivedAt: company.archivedAt },
          after: { archivedAt },
        },
        actor,
        now,
      ),
    ],
  });
}

export const archiveCompany = (
  company: Company,
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange> =>
  setArchived(company, now, { type: "empresa_arquivada", verb: "arquivada" }, actor, now);

export const restoreCompany = (
  company: Company,
  actor: Actor,
  now: Timestamp,
): Result<CompanyChange> =>
  setArchived(company, null, { type: "empresa_restaurada", verb: "restaurada" }, actor, now);

export const isListed = (company: Company): boolean => company.archivedAt === null;
