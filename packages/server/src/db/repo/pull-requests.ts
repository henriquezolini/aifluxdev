import { type PullRequest, pullRequestSchema } from "@flux/core";
import type { Database, Params, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  id: "id",
  companyId: "company_id",
  epicKey: "epic_key",
  releaseKey: "release_key",
  repo: "repo",
  branch: "branch",
  baseBranch: "base_branch",
  url: "url",
  number: "number",
  title: "title",
  description: "description",
  state: "state",
  checks: "checks",
  reviewState: "review_state",
  hasConflict: "has_conflict",
  syncedAt: "synced_at",
  order: "sort_order",
  requires: "requires",
  comments: "comments",
};
const SELECT = `SELECT ${selectList(COLUMNS, "pull_requests")},
  (SELECT json_group_array(task_key ORDER BY position) FROM pull_request_tasks
    WHERE pull_request_id = pull_requests.id) AS "taskKeys"
  FROM pull_requests`;
const INSERT = insertInto("pull_requests", COLUMNS);
const UPDATE = `UPDATE pull_requests SET ${assignments(COLUMNS, ["id"])} WHERE id = :id`;

const read = (row: Row): PullRequest =>
  pullRequestSchema.parse(decode(row, { json: ["taskKeys", "comments"], bool: ["hasConflict"] }));

export function pullRequestRepo(db: Database) {
  const select = (where: string, params: Params) =>
    db.all(`${SELECT} WHERE ${where} ORDER BY sort_order, rowid`, params).map(read);
  return {
    ofEpic: (companyId: string, epicKey: string): PullRequest[] =>
      select("company_id = :companyId AND epic_key = :epicKey", { companyId, epicKey }),
    ofGlobalBugs: (companyId: string): PullRequest[] =>
      select(
        `company_id = :companyId AND (release_key IS NOT NULL OR id IN (
          SELECT pull_request_id FROM pull_request_tasks JOIN tasks
          ON tasks.company_id = pull_request_tasks.company_id AND tasks.key = task_key
          WHERE tasks.company_id = :companyId AND tasks.origin = 'global'))`,
        { companyId },
      ),
    find: (id: string): { companyId: string; pullRequest: PullRequest } | null => {
      const row = db.get(`${SELECT} WHERE id = :id`, { id });
      return row ? { companyId: String(row.companyId), pullRequest: read(row) } : null;
    },
    findByUrl: (companyId: string, url: string): PullRequest | null =>
      select("company_id = :companyId AND url = :url", { companyId, url })[0] ?? null,
    save: (companyId: string, pr: PullRequest) => {
      const fields = pick(COLUMNS, { ...pr, companyId });
      if (db.run(UPDATE, fields) === 0) db.run(INSERT, fields);
      db.run("DELETE FROM pull_request_tasks WHERE pull_request_id = :id", { id: pr.id });
      for (const [position, taskKey] of pr.taskKeys.entries()) {
        db.run("INSERT INTO pull_request_tasks VALUES (:id, :companyId, :position, :taskKey)", {
          id: pr.id,
          companyId,
          position,
          taskKey,
        });
      }
    },
  };
}
