import { DOC_SPECS } from "./documents.ts";
import { baseNameOf } from "./file-formats.ts";
import type { DocType, DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import { withoutAccents } from "./text.ts";

export const MAIN_DOC_TYPES = [
  "plano-executivo",
  "plano",
  "conferencia",
  "relatorio",
  "pedido-aprovacao",
  "roteiro-deploy",
] as const satisfies readonly DocType[];

const ONLY_IN_FULL_TRACK: readonly DocType[] = ["pedido-aprovacao", "roteiro-deploy"];

export type MainDocument = { type: DocType; label: string; documents: DocumentMeta[] };
export type TreeFile = { kind: "arquivo"; path: string; name: string; document: DocumentMeta };
export type TreeFolder = {
  kind: "pasta";
  path: string;
  name: string;
  count: number;
  children: TreeNode[];
};
export type TreeNode = TreeFile | TreeFolder;
export type DocumentIndex = { main: MainDocument[]; files: TreeNode[] };

const isMain = ({ type, taskKey }: DocumentMeta): boolean =>
  taskKey === null && MAIN_DOC_TYPES.some((main) => main === type);

const newestRoundFirst = (a: DocumentMeta, b: DocumentMeta) => (b.round ?? 0) - (a.round ?? 0);

export function mainDocuments(
  { track }: Pick<Epic, "track">,
  documents: readonly DocumentMeta[],
): MainDocument[] {
  return MAIN_DOC_TYPES.map((type) => ({
    type,
    label: DOC_SPECS[type].label,
    documents: documents
      .filter((document) => document.type === type && isMain(document))
      .sort(newestRoundFirst),
  })).filter(
    ({ type, documents: written }) =>
      written.length > 0 || track === "completa" || !ONLY_IN_FULL_TRACK.includes(type),
  );
}

export type DocumentNotes = { summary: string; offStandard: string; origin: string };

export function documentNotes({ description }: Pick<DocumentMeta, "description">): DocumentNotes {
  const notes: DocumentNotes = { summary: "", offStandard: "", origin: "" };
  const rest: string[] = [];
  for (const line of description.split("\n")) {
    const [, origin] = /^Origem: (.+)$/.exec(line) ?? [];
    const [, offStandard] = /^Fora do padrão\. (.+)$/.exec(line) ?? [];
    if (origin) notes.origin = origin.trim();
    else if (offStandard) notes.offStandard = offStandard.trim();
    else rest.push(line);
  }
  return { ...notes, summary: rest.join("\n").trim() };
}

const segmentsOf = (path: string): string[] =>
  path.split(/[/\\]/).filter((part) => !/^\s*\.*\s*$/.test(part));

function writtenPath({ type, title }: DocumentMeta): string[] {
  const parts = type === "anexo" || type === "referencia" ? segmentsOf(title) : [];
  return parts.length > 1 ? parts : [];
}

function fallbackPath(document: DocumentMeta): string[] {
  const { type, taskKey } = document;
  const name = documentName(document);
  if (type === "referencia") return ["Referências", name];
  return taskKey === null ? ["Anexos", name] : ["Tarefas", taskKey, name];
}

const byName = (a: TreeNode, b: TreeNode) =>
  Number(a.kind === "arquivo") - Number(b.kind === "arquivo") ||
  a.name.localeCompare(b.name, "pt-BR", { numeric: true });

const countOf = (nodes: readonly TreeNode[]): number =>
  nodes.reduce((total, node) => total + (node.kind === "pasta" ? node.count : 1), 0);

function settled(nodes: readonly TreeNode[]): TreeNode[] {
  return nodes
    .map((node) => {
      if (node.kind === "arquivo") return node;
      const children = settled(node.children);
      return { ...node, children, count: countOf(children) };
    })
    .sort(byName);
}

type SameFolder = (existing: string, wanted: string) => boolean;

export function documentTree(documents: readonly DocumentMeta[]): TreeNode[] {
  const files = documents.filter((document) => !isMain(document));
  const origins = documents.map((document) => segmentsOf(documentNotes(document).origin));
  const roots = new Set(origins.filter(({ length }) => length > 0).map(([root]) => root));
  const root: TreeNode[] = [];

  const add = (document: DocumentMeta, parts: readonly string[], isSameFolder: SameFolder) => {
    let siblings = root;
    let path = "";
    for (const part of parts.slice(0, -1)) {
      let folder = siblings.find(
        (node): node is TreeFolder => node.kind === "pasta" && isSameFolder(node.name, part),
      );
      if (!folder) {
        folder = { kind: "pasta", path: `${path}${part}/`, name: part, count: 0, children: [] };
        siblings.push(folder);
      }
      path = folder.path;
      siblings = folder.children;
    }
    const name = parts.at(-1) ?? documentName(document);
    siblings.push({ kind: "arquivo", path: `${path}${name}`, name, document });
  };

  const loose: DocumentMeta[] = [];
  for (const document of files) {
    const origin = segmentsOf(documentNotes(document).origin);
    const parts =
      origin.length > 0
        ? origin.slice(roots.size === 1 && origin.length > 1 ? 1 : 0)
        : writtenPath(document);
    if (parts.length > 0) add(document, parts, (a, b) => a === b);
    else loose.push(document);
  }
  for (const document of loose) {
    add(document, fallbackPath(document), (a, b) => withoutAccents(a) === withoutAccents(b));
  }
  return settled(root);
}

export function documentIndex(
  epic: Pick<Epic, "track">,
  documents: readonly DocumentMeta[],
): DocumentIndex {
  return { main: mainDocuments(epic, documents), files: documentTree(documents) };
}

function matchingNodes(nodes: readonly TreeNode[], wanted: string): TreeNode[] {
  return nodes.flatMap((node): TreeNode[] => {
    if (withoutAccents(node.name).includes(wanted)) return [node];
    if (node.kind === "arquivo") return [];
    const children = matchingNodes(node.children, wanted);
    return children.length > 0 ? [{ ...node, children, count: countOf(children) }] : [];
  });
}

export function filterIndex({ main, files }: DocumentIndex, search: string): DocumentIndex {
  const wanted = withoutAccents(search.trim());
  if (!wanted) return { main, files };
  return {
    main: main.filter(({ label, documents }) =>
      [label, ...documents.map(({ title }) => title)].some((text) =>
        withoutAccents(text).includes(wanted),
      ),
    ),
    files: matchingNodes(files, wanted),
  };
}

export function foldersOf(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((node) =>
    node.kind === "pasta" ? [node.path, ...foldersOf(node.children)] : [],
  );
}

export function branchOf(nodes: readonly TreeNode[], documentId: string): string[] {
  for (const node of nodes) {
    if (node.kind === "arquivo") continue;
    const isHere = node.children.some(
      (child) => child.kind === "arquivo" && child.document.id === documentId,
    );
    const below = isHere ? [] : branchOf(node.children, documentId);
    if (isHere || below.length > 0) return [node.path, ...below];
  }
  return [];
}

export function openingDocument(
  epic: Pick<Epic, "track">,
  documents: readonly DocumentMeta[],
): DocumentMeta | undefined {
  return mainDocuments(epic, documents).flatMap(({ documents: written }) => written)[0];
}

export function documentTitle({ type, title, round }: DocumentMeta): string {
  const { label } = DOC_SPECS[type];
  return type === "conferencia" && round !== null && title === label
    ? `${title}, rodada ${round}`
    : title;
}

export function documentName(document: DocumentMeta): string {
  const { type } = document;
  const title = documentTitle(document);
  return type === "anexo" || type === "referencia" ? baseNameOf(title) || title : title;
}
