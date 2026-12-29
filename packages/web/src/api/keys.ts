import { type BugQuery, GLOBAL_EPIC_KEY, type LiveEvent } from "@flux/core";

export const keys = {
  companies: ["empresas"],
  folder: (path: string) => ["pasta", path],
  company: (id: string) => ["empresa", id],
  epics: (id: string) => ["empresa", id, "epicos"],
  home: (id: string) => ["empresa", id, "inicio"],
  documents: (id: string) => ["empresa", id, "documentos"],
  content: (documentId: string, version: number, form: "original" | "leitura") => [
    "conteudo",
    documentId,
    version,
    form,
  ],
  document: (id: string, documentId: string) => ["empresa", id, "documento", documentId],
  repositories: (id: string) => ["empresa", id, "repositorios"],
  tools: (id: string) => ["empresa", id, "ferramentas"],
  epic: (id: string, epicKey: string) => ["empresa", id, "epico", epicKey],
  epicRepositories: (id: string, epicKey: string) => [
    "empresa",
    id,
    "epico",
    epicKey,
    "repositorios",
  ],
  history: (id: string, epicKey: string, author: string, group: string) => [
    "empresa",
    id,
    "epico",
    epicKey,
    "eventos",
    author,
    group,
  ],
  tasks: (id: string, epicKey: string) => ["empresa", id, "tarefas", epicKey],
  bugs: (id: string) => ["empresa", id, "bugs"],
  bugList: (id: string, query: BugQuery) => ["empresa", id, "bugs", "lista", query],
  bugSummary: (id: string) => ["empresa", id, "bugs", "resumo"],
  similarBugs: (id: string, key: string, title: string) => [
    "empresa",
    id,
    "bugs",
    "parecidos",
    key,
    title,
  ],
  oracle: (id: string) => ["empresa", id, "oraculo"],
  oracleList: (id: string) => ["empresa", id, "oraculo", "conversas"],
  oracleConversation: (id: string, conversationId: string) => [
    "empresa",
    id,
    "oraculo",
    "conversa",
    conversationId,
  ],
  releases: (id: string) => ["empresa", id, "lotes"],
  release: (id: string, key: string) => ["empresa", id, "lotes", key],
  releaseRepositories: (id: string, key: string) => ["empresa", id, "lotes", key, "repositorios"],
  task: (id: string, taskKey: string) => ["empresa", id, "tarefa", taskKey],
} satisfies Record<string, readonly string[] | ((...args: never[]) => readonly unknown[])>;

export type Affected = { queryKey: readonly unknown[]; exact?: boolean };

export function affectedBy(
  companyId: string,
  { type, epicKey, taskKey }: Pick<LiveEvent, "epicKey" | "taskKey"> & { type?: string },
): Affected[] {
  if (type?.startsWith("oraculo_")) return [{ queryKey: keys.oracle(companyId) }];
  if (epicKey === null) {
    return [
      { queryKey: keys.companies },
      { queryKey: keys.company(companyId), exact: true },
      { queryKey: keys.documents(companyId) },
    ];
  }
  const global = [{ queryKey: keys.bugs(companyId) }, { queryKey: keys.releases(companyId) }];
  return [
    { queryKey: keys.epics(companyId) },
    { queryKey: keys.home(companyId) },
    { queryKey: keys.epic(companyId, epicKey) },
    ...(epicKey === GLOBAL_EPIC_KEY ? global : []),
    ...(taskKey === null ? [] : [{ queryKey: keys.task(companyId, taskKey) }]),
  ];
}
