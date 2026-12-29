import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { showToast } from "../ui/toast-store.ts";
import { ApiError } from "./client.ts";

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: { silent?: boolean };
    mutationMeta: { silent?: boolean };
    defaultError: ApiError;
  }
}

function report(error: Error, silent: boolean | undefined): void {
  if (silent) return;
  const next = error instanceof ApiError ? error.next : "recarregue a página e repita.";
  showToast({ kind: "error", message: error.message, next });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError: (error, { meta }) => report(error, meta?.silent) }),
    mutationCache: new MutationCache({
      onError: (error, _input, _result, { meta }) => report(error, meta?.silent),
    }),
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
}
