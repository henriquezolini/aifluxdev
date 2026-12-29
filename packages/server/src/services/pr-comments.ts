import {
  type Action,
  type AnalysisInput,
  analyzeComments,
  type CommentDecision,
  concludeComments,
  type concludeCommentsSchema,
  EPIC_TRANSITIONS,
  GLOBAL_EPIC_KEY,
  type InputOf,
  markPublished,
  ok,
  type PullRequest,
  queueBug,
  type Result,
  replyRequest,
  returnToExecution,
  toolTermsIn,
  transferBug,
} from "@flux/core";
import { accessGitHub, publishReply } from "../git/gh.ts";
import { type Context, locateEpic, locateEpicForWrite, type WriteScope, write } from "./context.ts";
import { loadSnapshot, nextActionsOf } from "./snapshots.ts";

export type CommentsReply = { pullRequests: PullRequest[]; nextActions: Action[] };
export type ConclusionReply = CommentsReply & {
  published: number;
  failed: number;
  returned: boolean;
};

const publishing = new Set<string>();
const RETURNABLE: readonly string[] = EPIC_TRANSITIONS.returnToExecution.from;

export function saveCommentAnalysis(
  ctx: Context,
  scope: WriteScope,
  key: string,
  { comments }: { comments: AnalysisInput[] },
): Result<CommentsReply> {
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    const bugs = comments.flatMap(({ bugKey }) => {
      const bug = bugKey && ctx.store.tasks.find(company.id, bugKey);
      return bug ? [bug] : [];
    });
    const { pullRequests } = loadSnapshot(ctx, epic);
    const forbidden = (reply: string) => toolTermsIn(reply, company);
    const change = analyzeComments(
      { epic, company, pullRequests, bugs, forbidden },
      comments,
      scope.actor,
      ctx.now(),
    );
    if (!change.ok) return change;
    for (const pr of change.value.pullRequests) ctx.store.pullRequests.save(company.id, pr);
    record(company.id, change.value.events);
    return ok({
      pullRequests: loadSnapshot(ctx, epic).pullRequests,
      nextActions: nextActionsOf(ctx, epic),
    });
  });
}

function decide(
  ctx: Context,
  scope: WriteScope,
  key: string,
  decisions: CommentDecision[],
): Result<{ returned: boolean }> {
  const { actor } = scope;
  const { store } = ctx;
  return write(ctx, (record) => {
    const located = locateEpicForWrite(ctx, scope, key);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    const snapshot = loadSnapshot(ctx, epic);
    const now = ctx.now();
    const change = concludeComments(snapshot, decisions, actor, now);
    if (!change.ok) return change;
    for (const pr of change.value.pullRequests) store.pullRequests.save(company.id, pr);
    record(company.id, change.value.events);
    for (const task of snapshot.tasks) {
      const isNow = change.value.now.includes(task.key);
      if (!isNow && !change.value.later.includes(task.key)) continue;
      const moved = isNow
        ? queueBug(task, { queued: true }, actor, now)
        : transferBug(
            {
              task,
              epicTasks: snapshot.tasks,
              order: store.tasks.lastOrder(company.id, GLOBAL_EPIC_KEY) + 1,
            },
            actor,
            now,
          );
      if (!moved.ok) return moved;
      store.tasks.update(company.id, moved.value.task);
      record(company.id, moved.value.events);
    }
    const returned = change.value.now.length > 0 && RETURNABLE.includes(epic.phase);
    if (returned) {
      const reason = `comentário de PR a corrigir: ${change.value.now.join(", ")}`;
      const back = returnToExecution(snapshot, { reason }, actor, now);
      if (!back.ok) return back;
      store.epics.update(back.value.epic);
      record(company.id, back.value.events);
    }
    return ok({ returned });
  });
}

async function publishApproved(ctx: Context, scope: WriteScope, key: string) {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const { company, item: epic } = located.value;
  const waiting = loadSnapshot(ctx, epic).pullRequests.flatMap((pr) =>
    pr.comments
      .filter(({ analysis }) => analysis?.status === "publicar")
      .map((comment) => ({ pr, comment })),
  );
  const access = waiting.length > 0 ? await accessGitHub(ctx.home, company.githubAccount) : null;
  let published = 0;
  for (const { pr, comment } of waiting) {
    const lock = `${pr.id} ${comment.id}`;
    const request = replyRequest(pr, comment);
    if (publishing.has(lock)) continue;
    publishing.add(lock);
    try {
      const isSent = request === null || (access !== null && (await publishReply(request, access)));
      if (!isSent) continue;
      write(ctx, (record) => {
        const current = ctx.store.pullRequests.find(pr.id)?.pullRequest;
        if (!current) return ok(null);
        const change = markPublished(
          { pullRequest: current, epicKey: epic.key },
          comment.id,
          scope.actor,
          ctx.now(),
        );
        for (const next of change.pullRequests) ctx.store.pullRequests.save(company.id, next);
        record(company.id, change.events);
        return ok(null);
      });
      published += 1;
    } finally {
      publishing.delete(lock);
    }
  }
  const latest = ctx.store.epics.find(company.id, epic.key) ?? epic;
  return ok({
    published,
    failed: waiting.length - published,
    pullRequests: loadSnapshot(ctx, latest).pullRequests,
    nextActions: nextActionsOf(ctx, latest),
  });
}

export async function concludeEpicComments(
  ctx: Context,
  scope: WriteScope,
  key: string,
  { decisions }: InputOf<typeof concludeCommentsSchema>,
): Promise<Result<ConclusionReply>> {
  const decided = decide(ctx, scope, key, decisions);
  if (!decided.ok) return decided;
  const sent = await publishApproved(ctx, scope, key);
  return sent.ok ? ok({ ...sent.value, ...decided.value }) : sent;
}
