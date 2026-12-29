import { type Epic, epicSchema } from "@flux/core";
import type { Database, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  companyId: "company_id",
  key: "key",
  kind: "kind",
  title: "title",
  code: "code",
  objective: "objective",
  track: "track",
  phase: "phase",
  phaseState: "phase_state",
  round: "round",
  verdict: "verdict",
  verificationFocus: "verification_focus",
  branchHeads: "branch_heads",
  window: "deploy_window",
  createdAt: "created_at",
  closedAt: "closed_at",
};
const SELECT = `SELECT ${selectList(COLUMNS, "epics")} FROM epics`;
const INSERT = insertInto("epics", COLUMNS);
const UPDATE = `UPDATE epics SET ${assignments(COLUMNS, ["companyId", "key"])}
  WHERE company_id = :companyId AND key = :key`;

const read = (row: Row): Epic => epicSchema.parse(decode(row, { json: ["branchHeads"] }));

export function epicRepo(db: Database) {
  return {
    list: (companyId: string): Epic[] =>
      db
        .all(`${SELECT} WHERE company_id = :companyId ORDER BY CAST(substr(key, 4) AS INTEGER)`, {
          companyId,
        })
        .map(read),
    find: (companyId: string, key: string): Epic | null => {
      const row = db.get(`${SELECT} WHERE company_id = :companyId AND key = :key`, {
        companyId,
        key,
      });
      return row ? read(row) : null;
    },
    insert: (epic: Epic) => db.run(INSERT, pick(COLUMNS, epic)),
    update: (epic: Epic) => db.run(UPDATE, pick(COLUMNS, epic)),
    executionSessions: ({ companyId, key, round }: Epic): string[] =>
      db
        .all(
          `SELECT session_id AS id FROM execution_sessions
           WHERE company_id = :companyId AND epic_key = :key AND round = :round ORDER BY rowid`,
          { companyId, key, round },
        )
        .map((row) => String(row.id)),
    addExecutionSession: ({ companyId, key, round }: Epic, sessionId: string) =>
      db.run(
        `INSERT OR IGNORE INTO execution_sessions (company_id, epic_key, round, session_id)
         VALUES (:companyId, :key, :round, :sessionId)`,
        { companyId, key, round, sessionId },
      ),
  };
}
