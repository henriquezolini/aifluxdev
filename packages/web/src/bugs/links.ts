import { type Action, actionLabel, BUG_NUMBERS, type BugQuery } from "@flux/core";

export type BugPlace = {
  bug: string;
  aba?: "resumo" | "documentos" | "historico";
  documento?: string;
};
const PLACE_PARAMS = ["bug", "aba", "documento", "v"] as const;

export function bugPlaceLink(place: BugPlace, kept: URLSearchParams | null = null): string {
  const params = new URLSearchParams(kept ?? undefined);
  for (const name of PLACE_PARAMS) params.delete(name);
  for (const [name, value] of Object.entries(place)) params.set(name, value);
  return `?${params}`;
}

export const bugLink = (key: string): string => bugPlaceLink({ bug: key });

export const bugsPath = (companyId: string, query: BugQuery = {}): string => {
  const params = new URLSearchParams(query as Record<string, string>);
  return `/${companyId}/bugs${params.size > 0 ? `?${params}` : ""}`;
};

export const publishPath = (companyId: string): string => `/${companyId}/bugs?visao=publicar`;

export const requestPath = (companyId: string, key: string): string =>
  `/${companyId}/bugs?pedido=${key}`;

export const releasePath = (companyId: string, key: string): string =>
  `/${companyId}/bugs/lotes/${key}`;

export const bugDocumentLink = (companyId: string, id: string): string =>
  `/${companyId}/bugs/documentos/${id}`;

const STEPS: readonly Action["code"][] = ["fazer_passo", "fazer_preparo"];

export function bugActionLink(
  companyId: string,
  { code, releaseKey, target }: Action,
): { to: string; label: string } {
  if (releaseKey) {
    const label = STEPS.includes(code) ? "Ver o passo" : actionLabel(code);
    return { to: releasePath(companyId, releaseKey), label };
  }
  if (target?.kind === "pedido") {
    return { to: requestPath(companyId, target.ref), label: actionLabel(code) };
  }
  if (code === "montar_lote") return { to: publishPath(companyId), label: "Montar lote" };
  if (code === "aprovar_bugs") {
    const waiting = bugsPath(companyId, BUG_NUMBERS.conferidos.filter);
    return { to: `${waiting}&visao=lista`, label: "Ver e aprovar" };
  }
  return { to: bugsPath(companyId), label: actionLabel(code) };
}
