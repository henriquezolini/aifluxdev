import type { HistoryPage, LiveEvent, TaskCard, TaskDecision, TaskDetail } from "@flux/core";
import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./client.ts";
import { inCompany } from "./epics.ts";
import { affectedBy, keys } from "./keys.ts";

const SINGLE_CARDS_LIMIT = 10;
const HISTORY_PAGE = 20;

const tasksPath = (companyId: string, epicKey: string, query = "") =>
  inCompany(`/epicos/${epicKey}/tarefas${query}`, companyId);

export const useTasks = (companyId: string, epicKey: string) =>
  useQuery({
    queryKey: keys.tasks(companyId, epicKey),
    queryFn: () => api.get<TaskCard[]>(tasksPath(companyId, epicKey)),
    meta: { silent: true },
  });

export const useTask = (companyId: string, taskKey: string) =>
  useQuery({
    queryKey: keys.task(companyId, taskKey),
    queryFn: () => api.get<TaskDetail>(inCompany(`/tarefas/${taskKey}`, companyId)),
    staleTime: 0,
    meta: { silent: true },
  });

export const useTaskHistory = (companyId: string, taskKey: string) =>
  useInfiniteQuery({
    queryKey: [...keys.task(companyId, taskKey), "eventos"],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      const before = pageParam === null ? "" : `&antes=${pageParam}`;
      return api.get<Pick<HistoryPage, "events" | "next">>(
        inCompany(`/tarefas/${taskKey}/eventos?limite=${HISTORY_PAGE}${before}`, companyId),
      );
    },
    getNextPageParam: ({ next }) => next,
    staleTime: 0,
  });

function placed(
  cards: readonly TaskCard[],
  taskKey: string,
  fresh: TaskCard | undefined,
): TaskCard[] {
  if (!fresh) return cards.filter(({ key }) => key !== taskKey);
  const current = cards.find(({ key }) => key === taskKey);
  if (!current) return [...cards, fresh];
  return cards.map((card) => (card === current && card.version <= fresh.version ? fresh : card));
}

async function refreshCard(
  client: QueryClient,
  companyId: string,
  epicKey: string,
  taskKey: string,
): Promise<void> {
  const queryKey = keys.tasks(companyId, epicKey);
  const path = tasksPath(companyId, epicKey, `?chave=${taskKey}`);
  const found = await api.get<TaskCard[]>(path).catch(() => null);
  if (found === null) return client.invalidateQueries({ queryKey });
  client.setQueryData<TaskCard[]>(queryKey, (cards) => cards && placed(cards, taskKey, found[0]));
}

export async function refreshCards(
  client: QueryClient,
  companyId: string,
  events: readonly Pick<LiveEvent, "epicKey" | "taskKey">[],
): Promise<void> {
  const changed = new Map<string, Set<string>>();
  for (const { epicKey, taskKey } of events) {
    if (epicKey === null || taskKey === null) continue;
    changed.set(epicKey, (changed.get(epicKey) ?? new Set()).add(taskKey));
  }
  await Promise.all(
    [...changed].map(async ([epicKey, taskKeys]) => {
      const queryKey = keys.tasks(companyId, epicKey);
      const list = client.getQueryState(queryKey);
      if (!list) return;
      const isReading = list.data === undefined || list.fetchStatus !== "idle";
      if (isReading || taskKeys.size > SINGLE_CARDS_LIMIT) {
        return client.invalidateQueries({ queryKey });
      }
      await Promise.all(
        [...taskKeys].map((taskKey) => refreshCard(client, companyId, epicKey, taskKey)),
      );
    }),
  );
}

export type Decided = {
  task: Pick<TaskCard, "key" | "version">;
  choice: Pick<TaskDecision, "command">;
  reason?: string;
};

export function useDecideTask(companyId: string, epicKey: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ task: { key, version }, choice, reason }: Decided) =>
      api.post<unknown>(inCompany(`/tarefas/${key}/${choice.command}`, companyId), {
        version,
        ...(reason ? { reason } : {}),
      }),
    meta: { silent: true },
    onSettled: async (_reply, _error, { task }) => {
      const event = { epicKey, taskKey: task.key };
      await Promise.all([
        refreshCards(client, companyId, [event]),
        ...affectedBy(companyId, event).map((filter) => client.invalidateQueries(filter)),
      ]);
    },
  });
}
