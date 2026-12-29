import { documentPlace, draftFileName } from "./document-names.ts";
import { DOC_SPECS } from "./documents.ts";
import type { DocumentMeta } from "./model/document.ts";
import { markCodeLines, slugify } from "./text.ts";

function decoded(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

function targetOf(source: DocumentMeta, path: string): { place: string; name: string } | null {
  const steps = [documentPlace(source)];
  for (const step of path.split("/")) {
    if (step === "" || step === ".") continue;
    if (step !== "..") steps.push(step);
    else if (steps.pop() === undefined) return null;
  }
  const [place, name, ...deeper] = steps;
  return place && name && deeper.length === 0 ? { place, name: name.toLowerCase() } : null;
}

function namesOf(document: DocumentMeta, source: DocumentMeta): string[] {
  const { type, title, taskKey, extension } = document;
  const isPlain = DOC_SPECS[type].maxPerEpic !== null || type === "conferencia";
  return [
    draftFileName(document),
    title,
    `${title}.${extension}`,
    `${slugify(title)}.${extension}`,
    ...(isPlain && taskKey === source.taskKey ? [`${type}.${extension}`] : []),
  ].map((name) => name.toLowerCase());
}

export function resolveDocumentLink(
  source: DocumentMeta,
  href: string,
  documents: readonly DocumentMeta[],
): DocumentMeta | null {
  if (/^(?:[a-z][a-z0-9+.-]*:|[/\\#?])/i.test(href)) return null;
  const path = decoded(href.replace(/[?#].*$/, ""));
  const target = path === null ? null : targetOf(source, path);
  if (!target) return null;
  const matches = documents.filter(
    (document) =>
      document.companyId === source.companyId &&
      documentPlace(document) === target.place &&
      namesOf(document, source).includes(target.name),
  );
  return (
    matches.findLast((document) => document.taskKey === source.taskKey) ?? matches.at(-1) ?? null
  );
}

const INLINE_LINK = /(\]\(\s*)(<[^<>]*>|[^\s()<>]+)(?=\s*\)|\s+["'(])/g;
const LINK_DEFINITION = /^( {0,3}\[[^\]]+\]:\s*)(<[^<>]*>|\S+)/;

export function replaceLinks(markdown: string, urlOf: (href: string) => string | null): string {
  const replace = (whole: string, before: string, written: string): string => {
    const url = urlOf(written.replace(/^<(.*)>$/, "$1"));
    return url === null ? whole : `${before}${url}`;
  };
  const inLine = (line: string): string => {
    if (LINK_DEFINITION.test(line)) return line.replace(LINK_DEFINITION, replace);
    return line
      .split(/(`+[^`]*`+)/)
      .map((part) => (part.startsWith("`") ? part : part.replace(INLINE_LINK, replace)))
      .join("");
  };
  return markCodeLines(markdown.split("\n"))
    .map(({ line, isCode }) => (isCode ? line : inLine(line)))
    .join("\n");
}

export function rewriteDocumentLinks(
  markdown: string,
  source: DocumentMeta,
  documents: readonly DocumentMeta[],
  urlOf: (document: DocumentMeta) => string,
): string {
  return replaceLinks(markdown, (href) => {
    const document = resolveDocumentLink(source, href, documents);
    return document && `${urlOf(document)}${/#.*$/.exec(href)?.[0] ?? ""}`;
  });
}
