import { randomUUID } from "node:crypto";
import {
  type Action,
  applyGitHubReading,
  type Company,
  descriptionOnGitHub,
  editPullRequest,
  GLOBAL_EPIC_KEY,
  isSyncDue,
  ok,
  type PullRequest,
  type PullRequestChange,
  type PullRequestEdit,
  type PullRequestInput,
  type PullRequestOwner,
  type PullRequestSync,
  pullRequestsInRelease,
  type Result,
  registerPullRequest,
  requireGitHubLink,
  requireOperator,
} from "@flux/core";
import { accessGitHub, type PullRequestReading, readPullRequest } from "../git/gh.ts";
import {
  type Context,
  findCompany,
  locateEpic,
  locateEpicForWrite,
  locateRelease,
  locateReleaseForWrite,
  notFound,
  type Recorder,
  requireOwnSession,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { loadRelease, loadSnapshot, nextActionsOf, nextReleaseActionsOf } from "./snapshots.ts";

export type PullRequestReply = {
  changed: boolean;
  pullRequest: PullRequest;
  nextActions: Action[];
};
export type SyncReply = PullRequestReply & { read: boolean; onGitHub: string | null };

export function listEpicPullRequests(
  ctx: Context,
  scope: Scope,
  key: string,
): Result<PullRequest[]> {
  const located = locateEpic(ctx, scope, key);
  return located.ok ? ok(loadSnapshot(ctx, located.value.item).pullRequests) : located;
}

export function listReleasePullRequests(
  ctx: Context,
  scope: Scope,
  key: string,
): Result<PullRequest[]> {
  const located = locateRelease(ctx, scope, key);
  return located.ok ? ok(pullRequestsInRelease(loadRelease(ctx, located.value.item))) : located;
}

function epicOwner(ctx: Context, company: Company, key: string): Result<PullRequestOwner> {
  const epic = ctx.store.epics.find(company.id, key);
  if (!epic) return notFound(key, "confira a chave: flux situacao");
  const { tasks, steps } = loadSnapshot(ctx, epic);
  return ok({ kind: "epico", epic, company, tasks, steps });
}

function releaseOwner(ctx: Context, company: Company, key: string): Result<PullRequestOwner> {
  const release = ctx.store.releases.find(company.id, key);
  if (!release) return notFound(`Lote ${key}`, "veja os lotes: flux lote listar");
  const { tasks, steps } = loadRelease(ctx, release);
  return ok({ kind: "lote", release, company, tasks, steps });
}

const ownerOf = (
  ctx: Context,
  company: Company,
  { releaseKey, epicKey }: PullRequest,
): Result<PullRequestOwner> =>
  releaseKey === null
    ? epicOwner(ctx, company, epicKey ?? GLOBAL_EPIC_KEY)
    : releaseOwner(ctx, company, releaseKey);

const actionsFor = (ctx: Context, owner: PullRequestOwner): Action[] =>
  owner.kind === "lote"
    ? nextReleaseActionsOf(ctx, loadRelease(ctx, owner.release))
    : nextActionsOf(ctx, owner.epic);

function save(
  ctx: Context,
  record: Recorder,
  owner: PullRequestOwner,
  { pullRequest, events }: PullRequestChange,
): PullRequestReply {
  ctx.store.pullRequests.save(owner.company.id, pullRequest);
  record(owner.company.id, events);
  return { changed: events.length > 0, pullRequest, nextActions: actionsFor(ctx, owner) };
}

function register(
  ctx: Context,
  scope: WriteScope,
  input: PullRequestInput,
  findOwner: () => Result<PullRequestOwner>,
): Result<PullRequestReply> {
  return write(ctx, (record) => {
    const owner = findOwner();
    if (!owner.ok) return owner;
    const registered = ctx.store.pullRequests.findByUrl(owner.value.company.id, input.url);
    const change = registerPullRequest(
      { id: randomUUID(), owner: owner.value, registered },
      input,
      scope.actor,
      ctx.now(),
    );
    return change.ok ? ok(save(ctx, record, owner.value, change.value)) : change;
  });
}

export function addEpicPullRequest(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: PullRequestInput,
): Result<PullRequestReply> {
  return register(ctx, scope, input, () => {
    const located = locateEpicForWrite(ctx, scope, key);
    return located.ok ? epicOwner(ctx, located.value.company, key) : located;
  });
}

export function addReleasePullRequest(
  ctx: Context,
  scope: WriteScope,
  key: string,
  input: PullRequestInput,
): Result<PullRequestReply> {
  return register(ctx, scope, input, () => {
    const located = locateReleaseForWrite(ctx, scope, key);
    return located.ok ? releaseOwner(ctx, located.value.company, key) : located;
  });
}

type Found = { pullRequest: PullRequest; owner: PullRequestOwner };

function findForWrite(ctx: Context, { actor }: WriteScope, id: string): Result<Found> {
  const found = ctx.store.pullRequests.find(id);
  if (!found) return notFound(`PR ${id}`, "veja os PRs do épico: flux repos EP-n");
  const own = requireOwnSession(ctx, actor, found.companyId);
  if (!own.ok) return own;
  const company = findCompany(ctx, found.companyId);
  if (!company.ok) return company;
  const { pullRequest } = found;
  const owner = ownerOf(ctx, company.value, pullRequest);
  return owner.ok ? ok({ pullRequest, owner: owner.value }) : owner;
}

export function changePullRequest(
  ctx: Context,
  scope: WriteScope,
  id: string,
  edit: PullRequestEdit,
): Result<PullRequestReply> {
  return write(ctx, (record) => {
    const found = findForWrite(ctx, scope, id);
    if (!found.ok) return found;
    const change = editPullRequest(found.value, edit, scope.actor, ctx.now());
    return change.ok ? ok(save(ctx, record, found.value.owner, change.value)) : change;
  });
}

function saveReading(
  ctx: Context,
  scope: WriteScope,
  id: string,
  { reading, comments }: PullRequestReading,
): Result<SyncReply> {
  return write(ctx, (record) => {
    const found = findForWrite(ctx, scope, id);
    if (!found.ok) return found;
    const { pullRequest, owner } = found.value;
    const change = applyGitHubReading(pullRequest, reading, comments, scope.actor, ctx.now());
    if (!change.ok) return change;
    const onGitHub = descriptionOnGitHub(pullRequest, reading);
    return ok({ ...save(ctx, record, owner, change.value), read: true, onGitHub });
  });
}

export async function syncPullRequest(
  ctx: Context,
  scope: WriteScope,
  id: string,
  { onlyIfStale }: PullRequestSync,
): Promise<Result<SyncReply>> {
  const found = findForWrite(ctx, scope, id);
  if (!found.ok) return found;
  const { pullRequest, owner } = found.value;
  const allowed = requireOperator("syncPullRequest", scope.actor, id);
  if (!allowed.ok) return allowed;
  const link = requireGitHubLink(pullRequest.url, id);
  if (!link.ok) return link;
  const now = ctx.now();
  const lastTry = ctx.syncTries.get(id) ?? pullRequest.syncedAt;
  if (!onlyIfStale || isSyncDue(lastTry, now)) {
    ctx.syncTries.set(id, now);
    const access = await accessGitHub(ctx.home, owner.company.githubAccount);
    const withComments = pullRequest.epicKey !== null && pullRequest.epicKey !== GLOBAL_EPIC_KEY;
    const reading = access && (await readPullRequest(link.value, access, { withComments }));
    if (reading) return saveReading(ctx, scope, id, reading);
  }
  const nextActions = actionsFor(ctx, owner);
  return ok({ changed: false, read: false, onGitHub: null, pullRequest, nextActions });
}
