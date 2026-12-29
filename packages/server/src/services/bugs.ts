import {
  type Action,
  type BugCandidate,
  type BugPage,
  type BugSummary,
  type bugInputSchema,
  bugPage,
  type bugQuerySchema,
  bugSummary,
  classifyBug,
  GLOBAL_EPIC_KEY,
  type InputOf,
  ok,
  type Result,
  type Task,
  taskSituation,
} from "@flux/core";
import { type Context, findCompany, type WriteScope } from "./context.ts";
import { pullRequestsOfEpic } from "./snapshots.ts";
import { addBug, globalBugs } from "./tasks.ts";

const CANDIDATES = 5;

export type BugInput = InputOf<typeof bugInputSchema>;

export function registerBug(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  { happensOnMain, seenOnlyInCode, ...fields }: BugInput,
): Result<{ bug: Task; nextActions: Action[] }> {
  const { origin, reproduced } = classifyBug({ happensOnMain, seenOnlyInCode });
  return addBug(ctx, scope, epicKey, (foundIn) => ({
    global: origin === "global",
    input: {
      ...fields,
      type: "bug",
      reproduced,
      foundInEpicKey: foundIn.kind === "global" ? null : foundIn.key,
    },
  }));
}

export function listBugs(
  ctx: Context,
  companyId: string,
  { q, ...query }: InputOf<typeof bugQuerySchema>,
): Result<BugPage> {
  const bugs = globalBugs(ctx, companyId);
  if (!bugs.ok) return bugs;
  const text = q?.trim();
  const found = text ? ctx.store.tasks.matching(companyId, GLOBAL_EPIC_KEY, text) : null;
  return bugPage(bugs.value, query, found && new Set(found));
}

export function summarizeBugs(ctx: Context, companyId: string): Result<BugSummary> {
  const bugs = globalBugs(ctx, companyId);
  return bugs.ok ? ok(bugSummary(bugs.value)) : bugs;
}

export function searchBugs(
  ctx: Context,
  companyId: string,
  text: string,
  except?: string,
): Result<BugCandidate[]> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  const { store } = ctx;
  return ok(
    store.tasks
      .searchBugs(companyId, text, CANDIDATES, except)
      .flatMap(({ key: found, excerpt }) => {
        const bug = store.tasks.find(companyId, found);
        const epic = bug && store.epics.find(companyId, bug.epicKey);
        if (!epic) return [];
        const { key, epicKey, title, status, criticality } = bug;
        const situation = taskSituation(bug, {
          epic,
          tasks: store.tasks.ofEpic(companyId, epicKey),
          pullRequests: pullRequestsOfEpic(ctx, epic),
        });
        return [{ key, epicKey, title, status, criticality, situation, excerpt }];
      }),
  );
}
