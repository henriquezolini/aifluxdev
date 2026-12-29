import {
  type BugCandidate,
  type BugCard,
  type BugPage,
  type BugQuery,
  type BugSummary,
  GLOBAL_EPIC_KEY,
  type ReleaseDetail,
  type ReleaseSummary,
  type RepoUsage,
} from "@flux/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "./client.ts";
import { api } from "./client.ts";
import { inCompany } from "./epics.ts";
import { affectedBy, keys } from "./keys.ts";

const PAGE = 500;
const TEXT_ENOUGH = 3;

export type BugList = Pick<BugPage, "bugs" | "total">;

async function readBugs(companyId: string, query: BugQuery): Promise<BugList> {
  const bugs: BugCard[] = [];
  let cursor: string | null = null;
  let total = 0;
  do {
    const params = new URLSearchParams({ limite: String(PAGE) });
    for (const [name, value] of Object.entries(query)) params.set(name, String(value));
    if (cursor) params.set("cursor", cursor);
    const page: BugPage = await api.get(`/empresas/${companyId}/bugs?${params}`);
    bugs.push(...page.bugs);
    total = page.total;
    cursor = page.next;
  } while (cursor !== null);
  return { bugs, total };
}

export const useBugs = (companyId: string, query: BugQuery, enabled = true) =>
  useQuery({
    queryKey: keys.bugList(companyId, query),
    queryFn: () => readBugs(companyId, query),
    placeholderData: keepPreviousData,
    enabled,
    meta: { silent: true },
  });

export const useBugCount = (companyId: string, query: BugQuery) =>
  useQuery({
    queryKey: keys.bugList(companyId, { ...query, limite: 1 }),
    queryFn: () => {
      const params = new URLSearchParams({ ...(query as Record<string, string>), limite: "1" });
      return api.get<BugPage>(`/empresas/${companyId}/bugs?${params}`);
    },
    select: ({ total }) => total,
    meta: { silent: true },
  });

export const useBugSummary = (companyId: string) =>
  useQuery({
    queryKey: keys.bugSummary(companyId),
    queryFn: () => api.get<BugSummary>(`/empresas/${companyId}/bugs/resumo`),
    meta: { silent: true },
  });

export const useSimilarBugs = (companyId: string, key: string, title: string) =>
  useQuery({
    queryKey: keys.similarBugs(companyId, key, title),
    queryFn: () => {
      const params = new URLSearchParams({ q: title, exceto: key });
      return api.get<BugCandidate[]>(`/empresas/${companyId}/bugs/buscar?${params}`);
    },
    enabled: title.length >= TEXT_ENOUGH,
    meta: { silent: true },
  });

export const useReleases = (companyId: string) =>
  useQuery({
    queryKey: keys.releases(companyId),
    queryFn: () => api.get<ReleaseSummary[]>(`/empresas/${companyId}/lotes`),
    meta: { silent: true },
  });

export const useRelease = (companyId: string, key: string | null) =>
  useQuery({
    queryKey: keys.release(companyId, key ?? ""),
    queryFn: () => api.get<ReleaseDetail>(inCompany(`/lotes/${key}`, companyId)),
    enabled: key !== null,
    meta: { silent: true },
  });

export const useReleaseRepositories = (companyId: string, key: string) =>
  useQuery({
    queryKey: keys.releaseRepositories(companyId, key),
    queryFn: () => api.get<RepoUsage[]>(inCompany(`/lotes/${key}/repositorios`, companyId)),
    meta: { silent: true },
  });

export type BugCall = { key: string; path: string; body: unknown; method?: "post" | "patch" };
export type BugFailure = { key: string; message: string };

export function useBugCommand(companyId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (calls: readonly BugCall[]): Promise<BugFailure[]> => {
      const failures: BugFailure[] = [];
      for (const { key, path, body, method = "post" } of calls) {
        await api[method](inCompany(path, companyId), body).catch(({ message }: ApiError) =>
          failures.push({ key, message }),
        );
      }
      return failures;
    },
    meta: { silent: true },
    onSettled: (_failures, _error, calls) =>
      Promise.all(
        [null, ...(calls.length === 1 ? [calls[0]?.key ?? null] : [])]
          .flatMap((taskKey) => affectedBy(companyId, { epicKey: GLOBAL_EPIC_KEY, taskKey }))
          .map((filter) => client.invalidateQueries(filter)),
      ),
  });
}

type QueueResult = { key: string; ok: true } | { key: string; ok: false; message: string };

export function useQueueBugs(companyId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { taskKeys: string[]; queued: boolean }): Promise<BugFailure[]> => {
      const { results } = await api.post<{ results: QueueResult[] }>(
        `/empresas/${companyId}/bugs/fila`,
        input,
      );
      return results.flatMap((result) =>
        result.ok ? [] : [{ key: result.key, message: result.message }],
      );
    },
    onSettled: (_failures, _error, { taskKeys }) =>
      Promise.all(
        [null, ...taskKeys]
          .flatMap((taskKey) => affectedBy(companyId, { epicKey: GLOBAL_EPIC_KEY, taskKey }))
          .map((filter) => client.invalidateQueries(filter)),
      ),
  });
}
