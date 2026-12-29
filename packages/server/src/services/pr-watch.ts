import { GLOBAL_EPIC_KEY, isListed } from "@flux/core";
import type { Context } from "./context.ts";
import { syncPullRequest } from "./pull-requests.ts";

const WATCH_INTERVAL_MS = 5 * 60_000;

export async function readOpenPullRequests(
  ctx: Context,
  isStopped: () => boolean = () => false,
): Promise<void> {
  for (const company of ctx.store.companies.list().filter(isListed)) {
    const scope = { actor: { kind: "sistema" as const, name: "github" }, companyId: company.id };
    const epics = ctx.store.epics
      .list(company.id)
      .filter(({ key, closedAt }) => closedAt === null && key !== GLOBAL_EPIC_KEY);
    for (const { key } of epics) {
      for (const { id, state } of ctx.store.pullRequests.ofEpic(company.id, key)) {
        if (isStopped()) return;
        if (state === "aberto") await syncPullRequest(ctx, scope, id, { onlyIfStale: true });
      }
    }
  }
}

export type Watcher = { stop: () => Promise<void> };

export function watchPullRequests(ctx: Context, onError: (error: unknown) => void): Watcher {
  let reading: Promise<void> | null = null;
  let isStopped = false;
  const timer = setInterval(() => {
    reading ??= readOpenPullRequests(ctx, () => isStopped)
      .catch(onError)
      .finally(() => {
        reading = null;
      });
  }, WATCH_INTERVAL_MS);
  timer.unref();
  return {
    stop: async () => {
      isStopped = true;
      clearInterval(timer);
      await reading;
    },
  };
}
