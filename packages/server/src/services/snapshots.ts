import {
  type Action,
  type Epic,
  GLOBAL_EPIC_KEY,
  type NextActionSnapshot,
  nextAction,
  nextReleaseAction,
  type PullRequest,
  type Release,
  type ReleaseContext,
  type ReleaseSnapshot,
} from "@flux/core";
import type { Context } from "./context.ts";

export function nextReleaseActionsOf(ctx: Context, release: ReleaseSnapshot): Action[] {
  const sessions = ctx.store.sessions.open(release.release.companyId);
  return nextReleaseAction(release, sessions, ctx.now());
}

export function loadReleaseContext({ store }: Context, companyId: string): ReleaseContext {
  return {
    tasks: store.tasks.ofEpic(companyId, GLOBAL_EPIC_KEY),
    pullRequests: store.pullRequests.ofGlobalBugs(companyId),
    otherReleases: store.releases.list(companyId),
  };
}

export function loadRelease(ctx: Context, release: Release): ReleaseSnapshot {
  const context = loadReleaseContext(ctx, release.companyId);
  return snapshotOf(ctx, release, context, context.otherReleases);
}

function snapshotOf(
  { store }: Context,
  release: Release,
  shared: Pick<ReleaseSnapshot, "tasks" | "pullRequests">,
  releases: Release[],
): ReleaseSnapshot {
  const { companyId, key } = release;
  return {
    tasks: shared.tasks,
    pullRequests: shared.pullRequests,
    release,
    otherReleases: releases.filter((other) => other.key !== key),
    documents: store.documents.ofRelease(companyId, key),
    steps: store.steps.list({ companyId, column: "release_key", key }),
  };
}

function loadReleases(
  ctx: Context,
  companyId: string,
  shared: Pick<ReleaseSnapshot, "tasks" | "pullRequests">,
): ReleaseSnapshot[] {
  const releases = ctx.store.releases.list(companyId);
  return releases.map((release) => snapshotOf(ctx, release, shared, releases));
}

export function pullRequestsOfEpic({ store }: Context, epic: Epic): PullRequest[] {
  const { companyId, key, kind } = epic;
  return kind === "global"
    ? store.pullRequests.ofGlobalBugs(companyId)
    : store.pullRequests.ofEpic(companyId, key);
}

export function loadSnapshot(ctx: Context, epic: Epic): NextActionSnapshot {
  const { store } = ctx;
  const { companyId, key } = epic;
  const isGlobal = epic.kind === "global";
  const tasks = store.tasks.ofEpic(companyId, key);
  const pullRequests = pullRequestsOfEpic(ctx, epic);
  return {
    epic,
    tasks,
    requests: store.requests.ofEpic(companyId, key),
    pendencies: store.pendencies.ofEpic(companyId, key),
    documents: store.documents.ofEpic(companyId, key),
    pullRequests,
    steps: store.steps.list({ companyId, column: "epic_key", key }),
    roundExecutionSessionIds: store.epics.executionSessions(epic),
    sessions: store.sessions.open(companyId),
    releases: isGlobal ? loadReleases(ctx, companyId, { tasks, pullRequests }) : [],
  };
}

export function nextActionsOf(ctx: Context, epic: Epic): Action[] {
  return nextAction(loadSnapshot(ctx, epic), ctx.now());
}
