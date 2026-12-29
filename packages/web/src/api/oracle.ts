import type { OracleDetail, OracleLive, OracleSummary } from "@flux/core";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.ts";
import { keys } from "./keys.ts";

const RECHECK_MS = 5000;

const pathOf = (companyId: string, conversationId?: string): string =>
  `/empresas/${companyId}/oraculo${conversationId ? `/${conversationId}` : ""}`;

export const attachmentUrl = (companyId: string, conversationId: string, name: string): string =>
  `/api${pathOf(companyId, conversationId)}/anexos/${encodeURIComponent(name)}`;

export function applyOracleLive(
  client: QueryClient,
  companyId: string,
  { conversationId, progress }: OracleLive,
): void {
  if (progress === null) {
    void client.invalidateQueries({ queryKey: keys.oracle(companyId) });
    return;
  }
  client.setQueryData<OracleDetail>(keys.oracleConversation(companyId, conversationId), (detail) =>
    detail?.conversation.status === "analisando" ? { ...detail, progress } : detail,
  );
}

export const useOracleList = (companyId: string) =>
  useQuery({
    queryKey: keys.oracleList(companyId),
    queryFn: () => api.get<OracleSummary[]>(pathOf(companyId)),
    refetchInterval: ({ state }) =>
      state.data?.some(({ status }) => status === "analisando") ? RECHECK_MS : false,
  });

export const useOracleConversation = (companyId: string, id: string) =>
  useQuery({
    queryKey: keys.oracleConversation(companyId, id),
    queryFn: () => api.get<OracleDetail>(pathOf(companyId, id)),
    refetchInterval: ({ state }) =>
      state.data?.conversation.status === "analisando" ? RECHECK_MS : false,
    meta: { silent: true },
  });

export type OracleSend = { text: string; files: readonly File[] };

function useOracleChange<Input>(companyId: string, run: (input: Input) => Promise<OracleDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (detail) => {
      client.setQueryData(keys.oracleConversation(companyId, detail.conversation.id), detail);
      return client.invalidateQueries({ queryKey: keys.oracleList(companyId) });
    },
  });
}

export const useAskOracle = (companyId: string, conversationId?: string) =>
  useOracleChange(companyId, ({ text, files }: OracleSend) => {
    const body = new FormData();
    body.append("mensagem", text);
    for (const file of files) body.append("arquivo", file, file.name);
    const path = pathOf(companyId, conversationId);
    return api.upload<OracleDetail>(conversationId ? `${path}/mensagens` : path, { body });
  });

export const useStopOracle = (companyId: string, conversationId: string) =>
  useOracleChange(companyId, () =>
    api.post<OracleDetail>(`${pathOf(companyId, conversationId)}/parar`),
  );

export const useRenameOracle = (companyId: string, conversationId: string) =>
  useOracleChange(companyId, (title: string) =>
    api.patch<OracleDetail>(pathOf(companyId, conversationId), { title }),
  );

export function useDeleteOracle(companyId: string, conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ id: string }>(`${pathOf(companyId, conversationId)}/excluir`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.oracleList(companyId) }),
  });
}
