import { type Release, releaseSchema } from "@flux/core";
import type { Database, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  companyId: "company_id",
  key: "key",
  title: "title",
  status: "status",
  window: "deploy_window",
  createdAt: "created_at",
  closedAt: "closed_at",
};
const SELECT = `SELECT ${selectList(COLUMNS, "releases")},
  (SELECT json_group_array(task_key ORDER BY position) FROM release_tasks
    WHERE release_tasks.company_id = releases.company_id AND release_key = releases.key) AS "taskKeys"
  FROM releases`;
const INSERT = insertInto("releases", COLUMNS);
const UPDATE = `UPDATE releases SET ${assignments(COLUMNS, ["companyId", "key"])}
  WHERE company_id = :companyId AND key = :key`;

const read = (row: Row): Release => releaseSchema.parse(decode(row, { json: ["taskKeys"] }));

export function releaseRepo(db: Database) {
  const list = (companyId: string): Release[] =>
    db.all(`${SELECT} WHERE company_id = :companyId ORDER BY rowid`, { companyId }).map(read);
  return {
    list,
    find: (companyId: string, key: string): Release | null =>
      list(companyId).find((release) => release.key === key) ?? null,
    remove: (companyId: string, releaseKey: string) => {
      const owner = { companyId, releaseKey };
      db.run(
        `DELETE FROM document_versions WHERE document_id IN
          (SELECT id FROM documents WHERE company_id = :companyId AND release_key = :releaseKey)`,
        owner,
      );
      for (const table of ["documents", "deploy_steps", "release_tasks"]) {
        db.run(
          `DELETE FROM ${table} WHERE company_id = :companyId AND release_key = :releaseKey`,
          owner,
        );
      }
      db.run("DELETE FROM releases WHERE company_id = :companyId AND key = :releaseKey", owner);
    },
    save: (release: Release) => {
      const { companyId, key: releaseKey } = release;
      const fields = pick(COLUMNS, release);
      if (db.run(UPDATE, fields) === 0) db.run(INSERT, fields);
      db.run(
        "DELETE FROM release_tasks WHERE company_id = :companyId AND release_key = :releaseKey",
        { companyId, releaseKey },
      );
      for (const [position, taskKey] of release.taskKeys.entries()) {
        db.run("INSERT INTO release_tasks VALUES (:companyId, :releaseKey, :position, :taskKey)", {
          companyId,
          releaseKey,
          position,
          taskKey,
        });
      }
    },
  };
}
