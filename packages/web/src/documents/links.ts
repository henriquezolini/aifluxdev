import { type DocumentMeta, slugify } from "@flux/core";

const MAX_ANCHOR = 200;
const CONTENT = /^\/api\/documentos\/([\w-]+)\/conteudo(?:#(.*))?$/;

export const anchorOf = (heading: string): string => slugify(heading, MAX_ANCHOR);

export function decodedAnchor(hash: string): string {
  const written = hash.replace(/^#/, "");
  try {
    return decodeURIComponent(written);
  } catch {
    return written;
  }
}

export function matchesAnchor(section: string, wanted: string): boolean {
  const [own, asked] = [anchorOf(section), anchorOf(wanted)];
  return own === asked || (asked.length >= 20 && own.startsWith(asked));
}

export const inDocuments = (id: string): string => `?aba=documentos&documento=${id}`;

export function contentPath(
  { id, companyId, epicKey }: Pick<DocumentMeta, "id" | "companyId" | "epicKey">,
  version?: number,
): string {
  const query = new URLSearchParams({
    empresa: companyId,
    ...(epicKey === null ? {} : { epico: epicKey }),
    ...(version === undefined ? {} : { v: String(version) }),
  });
  return `/documentos/${id}/conteudo?${query}`;
}

export const contentUrl = (...args: Parameters<typeof contentPath>): string =>
  `/api${contentPath(...args)}`;

export function documentIn(href: string): { id: string; anchor: string } | null {
  const [, id, anchor = ""] = CONTENT.exec(href) ?? [];
  return id === undefined ? null : { id, anchor: decodedAnchor(anchor) };
}
