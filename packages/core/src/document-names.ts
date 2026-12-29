import { DOC_SPECS } from "./documents.ts";
import type { DocType, DocumentMeta } from "./model/document.ts";
import { slugify } from "./text.ts";

export type DraftRequest = {
  type: DocType;
  title?: string | undefined;
  taskKey?: string | null | undefined;
};

const MAX_SLUG = 100;

export function documentPlace({
  epicKey,
  releaseKey,
}: Pick<DocumentMeta, "epicKey" | "releaseKey">): string {
  return epicKey ?? releaseKey ?? "empresa";
}

export function draftFileName({
  type,
  taskKey,
  title,
}: Pick<DocumentMeta, "type" | "taskKey" | "title">): string {
  const { label, maxPerEpic } = DOC_SPECS[type];
  const isTitled = maxPerEpic === null && type !== "conferencia" && title !== label;
  const parts = [type, taskKey?.toLowerCase(), isTitled ? slugify(title, MAX_SLUG) : ""];
  return `${parts.filter(Boolean).join("-")}.md`;
}

export function draftNameOf(place: string, { type, title, taskKey = null }: DraftRequest): string {
  const file = draftFileName({ type, taskKey, title: title?.trim() || DOC_SPECS[type].label });
  return `${place}/${file}`;
}
