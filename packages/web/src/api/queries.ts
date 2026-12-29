import type {
  Company,
  CompanyEdit,
  companyInputSchema,
  DocType,
  DocumentMeta,
  EpicSummary,
  FolderReport,
  InputOf,
  RepositoryInfo,
  ToolsReport,
} from "@flux/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { contentPath } from "../documents/links.ts";
import { api } from "./client.ts";
import { keys } from "./keys.ts";

export const useCompanies = () =>
  useQuery({ queryKey: keys.companies, queryFn: () => api.get<Company[]>("/empresas") });

export const useCompany = (id: string) =>
  useQuery({
    queryKey: keys.company(id),
    queryFn: () => api.get<Company>(`/empresas/${id}`),
    enabled: id !== "",
    meta: { silent: true },
  });

export const useEpics = (companyId: string | null) =>
  useQuery({
    queryKey: keys.epics(companyId ?? ""),
    queryFn: () => api.get<EpicSummary[]>(`/empresas/${companyId}/epicos`),
    enabled: companyId !== null,
  });

export const useFolder = (path: string) =>
  useQuery({
    queryKey: keys.folder(path),
    queryFn: () => api.get<FolderReport>(`/pastas?caminho=${encodeURIComponent(path)}`),
    enabled: path !== "",
    staleTime: 0,
    meta: { silent: true },
  });

export const useRepositories = (companyId: string) =>
  useQuery({
    queryKey: keys.repositories(companyId),
    queryFn: () => api.get<RepositoryInfo[]>(`/empresas/${companyId}/repositorios`),
  });

export const useTools = (companyId: string) =>
  useQuery({
    queryKey: keys.tools(companyId),
    queryFn: () => api.get<ToolsReport>(`/empresas/${companyId}/ferramentas`),
  });

export const useCompanyDocuments = (companyId: string) =>
  useQuery({
    queryKey: keys.documents(companyId),
    queryFn: () => api.get<DocumentMeta[]>(`/empresas/${companyId}/documentos`),
  });

export function useDocumentContent(
  document: DocumentMeta | undefined,
  {
    version = document?.versions.at(-1)?.n ?? 0,
    form = "original",
  }: { version?: number; form?: "original" | "leitura" } = {},
) {
  const links = form === "leitura" ? "&links=1" : "";
  return useQuery({
    queryKey: keys.content(document?.id ?? "", version, form),
    queryFn: () => api.text(`${document ? contentPath(document, version) : ""}${links}`),
    enabled: document !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    meta: { silent: form === "leitura" },
  });
}

export const useDocument = (companyId: string, documentId: string) =>
  useQuery({
    queryKey: keys.document(companyId, documentId),
    queryFn: () => api.get<DocumentMeta>(`/documentos/${documentId}?empresa=${companyId}`),
    meta: { silent: true },
  });

type CompanyReply = { company: Company };

function useCompanyMutation<Input>(send: (input: Input) => Promise<CompanyReply>, silent = false) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    meta: { silent },
    onSuccess: async ({ company }) => {
      client.setQueryData(keys.company(company.id), company);
      await client.invalidateQueries({ queryKey: keys.companies });
    },
  });
}

export const useCreateCompany = () =>
  useCompanyMutation(
    (input: Partial<InputOf<typeof companyInputSchema>>) =>
      api.post<CompanyReply>("/empresas", input),
    true,
  );

export function useEditCompany(id: string) {
  const client = useQueryClient();
  return useCompanyMutation(async (edit: CompanyEdit) => {
    const reply = await api.patch<CompanyReply>(`/empresas/${id}`, edit);
    await client.invalidateQueries({ queryKey: keys.repositories(id) });
    return reply;
  }, true);
}

export const useArchiveCompany = (id: string) =>
  useCompanyMutation((action: "arquivar" | "restaurar") =>
    api.post<CompanyReply>(`/empresas/${id}/${action}`),
  );

export function useSaveCompanyDocument(companyId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { type: DocType; content: string }) =>
      api.post(`/empresas/${companyId}/documentos`, input),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.documents(companyId) }),
  });
}
