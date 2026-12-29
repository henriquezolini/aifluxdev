import type {
  DocumentMeta,
  EpicDetail,
  EpicInput,
  HistoryPage,
  HomeReport,
  PullRequest,
  RepoUsage,
} from "@flux/core";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./client.ts";
import { affectedBy, keys } from "./keys.ts";

const REFRESH_MS = 30_000;
const HISTORY_PAGE = 40;

export const inCompany = (path: string, companyId: string) =>
  `${path}${path.includes("?") ? "&" : "?"}empresa=${encodeURIComponent(companyId)}`;

export const useHome = (companyId: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.home(companyId),
    queryFn: () => api.get<HomeReport>(`/empresas/${companyId}/inicio`),
    refetchInterval: REFRESH_MS,
    enabled,
  });

export const useEpic = (companyId: string, epicKey: string) =>
  useQuery({
    queryKey: keys.epic(companyId, epicKey),
    queryFn: () => api.get<EpicDetail>(inCompany(`/epicos/${epicKey}`, companyId)),
    refetchInterval: REFRESH_MS,
    meta: { silent: true },
  });

export const useEpicRepositories = (companyId: string, epicKey: string) =>
  useQuery({
    queryKey: keys.epicRepositories(companyId, epicKey),
    queryFn: () => api.get<RepoUsage[]>(inCompany(`/epicos/${epicKey}/repositorios`, companyId)),
  });

export const useHistory = (companyId: string, epicKey: string, author: string, group: string) =>
  useInfiniteQuery({
    queryKey: keys.history(companyId, epicKey, author, group),
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ limite: String(HISTORY_PAGE) });
      if (author) query.set("autor", author);
      if (group) query.set("tipo", group);
      if (pageParam !== null) query.set("antes", String(pageParam));
      return api.get<HistoryPage>(inCompany(`/epicos/${epicKey}/eventos?${query}`, companyId));
    },
    getNextPageParam: ({ next }) => next,
    placeholderData: keepPreviousData,
  });

type Command = { path: string; body?: unknown; method?: "post" | "patch" };

export function useCommand(companyId: string, { silent = false } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body, method = "post" }: Command) =>
      api[method]<unknown>(inCompany(path, companyId), body ?? {}),
    meta: { silent },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.company(companyId) }),
  });
}

export type SyncReply = { read: boolean; onGitHub: string | null; pullRequest: PullRequest };

export function useSyncPullRequests(companyId: string, epicKey: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, onlyIfStale }: { ids: string[]; onlyIfStale: boolean }) => {
      const read = ids.map(async (id) => {
        const reply = await api
          .post<SyncReply>(inCompany(`/prs/${id}/sincronizar`, companyId), { onlyIfStale })
          .catch(() => null);
        return [id, reply] as const;
      });
      return new Map(await Promise.all(read));
    },
    meta: { silent: true },
    onSuccess: () =>
      Promise.all(
        affectedBy(companyId, { epicKey, taskKey: null }).map((filter) =>
          client.invalidateQueries(filter),
        ),
      ),
  });
}

export type Attachment = { file: File; description: string };

export function useCreateEpic(companyId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ epic, files }: { epic: Partial<EpicInput>; files: readonly Attachment[] }) => {
      const form = new FormData();
      form.append("epico", JSON.stringify(epic));
      for (const { file, description } of files) {
        form.append("arquivo", file, file.name);
        form.append("descricao", description);
      }
      return api.upload<Pick<EpicDetail, "epic">>(`/empresas/${companyId}/epicos/com-referencias`, {
        body: form,
      });
    },
    meta: { silent: true },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.company(companyId) }),
  });
}

export function useSendReference(companyId: string, epicKey: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ file, description }: Attachment) =>
      api.upload<{ document: DocumentMeta }>(
        inCompany(`/epicos/${epicKey}/referencias`, companyId),
        {
          body: file,
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Flux-Filename": encodeURIComponent(file.name),
            "X-Flux-Descricao": encodeURIComponent(description),
          },
        },
      ),
    meta: { silent: true },
    onSettled: () => client.invalidateQueries({ queryKey: keys.epic(companyId, epicKey) }),
  });
}
