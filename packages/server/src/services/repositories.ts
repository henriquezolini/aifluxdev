import {
  type Company,
  ok,
  type PullRequest,
  pullRequestsInRelease,
  type RepositoryInfo,
  type RepoUsage,
  type Result,
  summarizeRepoUsage,
  type Task,
} from "@flux/core";
import { targetsOf } from "../git/git.ts";
import { type Context, findCompany, locateEpic, locateRelease, type Scope } from "./context.ts";
import { loadRelease, loadSnapshot } from "./snapshots.ts";

export async function listRepositories(
  ctx: Context,
  companyId: string,
): Promise<Result<RepositoryInfo[]>> {
  const company = findCompany(ctx, companyId);
  return company.ok ? ok(await ctx.git.listRepositories(company.value)) : company;
}

async function usageOf(
  ctx: Context,
  company: Company,
  tasks: Task[],
  pullRequests: PullRequest[],
): Promise<Result<RepoUsage[]>> {
  const active = tasks.filter((task) => task.status !== "discarded");
  const targets = targetsOf([...active, { targets: pullRequests }]);
  const facts = await ctx.git.readBranches(company, targets);
  return ok(summarizeRepoUsage(tasks, pullRequests, facts));
}

export async function epicRepositories(
  ctx: Context,
  scope: Scope,
  key: string,
): Promise<Result<RepoUsage[]>> {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const { tasks, pullRequests } = loadSnapshot(ctx, located.value.item);
  return usageOf(ctx, located.value.company, tasks, pullRequests);
}

export async function releaseRepositories(
  ctx: Context,
  scope: Scope,
  key: string,
): Promise<Result<RepoUsage[]>> {
  const located = locateRelease(ctx, scope, key);
  if (!located.ok) return located;
  const snapshot = loadRelease(ctx, located.value.item);
  const bugs = snapshot.tasks.filter((task) => snapshot.release.taskKeys.includes(task.key));
  return usageOf(ctx, located.value.company, bugs, pullRequestsInRelease(snapshot));
}
