import { type Decision, decisionSchema, type Pendency, pendencySchema } from "@flux/core";
import type { Database, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const PENDENCY = {
  companyId: "company_id",
  key: "key",
  epicKey: "epic_key",
  kind: "kind",
  title: "title",
  detail: "detail",
  options: "options",
  recommendation: "recommendation",
  whoDecides: "who_decides",
  blocks: "blocks",
  status: "status",
  answer: "answer",
  resolvedAt: "resolved_at",
};
const DECISION = {
  companyId: "company_id",
  key: "key",
  epicKey: "epic_key",
  text: "text",
  decidedAt: "decided_at",
  source: "source",
  pendencyKey: "pendency_key",
};
const SELECT_PENDENCY = `SELECT ${selectList(PENDENCY, "pendencies")} FROM pendencies`;
const INSERT_PENDENCY = insertInto("pendencies", PENDENCY);
const UPDATE_PENDENCY = `UPDATE pendencies SET ${assignments(PENDENCY, ["companyId", "key"])}
  WHERE company_id = :companyId AND key = :key`;
const SELECT_DECISION = `SELECT ${selectList(DECISION, "decisions")} FROM decisions`;
const INSERT_DECISION = insertInto("decisions", DECISION);

const read = (row: Row): Pendency =>
  pendencySchema.parse(decode(row, { json: ["options", "blocks"] }));

export function pendencyRepo(db: Database) {
  return {
    ofEpic: (companyId: string, epicKey: string): Pendency[] =>
      db
        .all(
          `${SELECT_PENDENCY} WHERE company_id = :companyId AND epic_key = :epicKey ORDER BY rowid`,
          { companyId, epicKey },
        )
        .map(read),
    find: (companyId: string, key: string): Pendency | null => {
      const row = db.get(`${SELECT_PENDENCY} WHERE company_id = :companyId AND key = :key`, {
        companyId,
        key,
      });
      return row ? read(row) : null;
    },
    insert: (companyId: string, pendency: Pendency) =>
      db.run(INSERT_PENDENCY, pick(PENDENCY, { ...pendency, companyId })),
    update: (companyId: string, pendency: Pendency) =>
      db.run(UPDATE_PENDENCY, pick(PENDENCY, { ...pendency, companyId })),
  };
}

export function decisionRepo(db: Database) {
  return {
    ofEpic: (companyId: string, epicKey: string): Decision[] =>
      db
        .all(
          `${SELECT_DECISION} WHERE company_id = :companyId AND epic_key = :epicKey ORDER BY rowid`,
          { companyId, epicKey },
        )
        .map((row) => decisionSchema.parse(row)),
    insert: (companyId: string, decision: Decision) =>
      db.run(INSERT_DECISION, pick(DECISION, { ...decision, companyId })),
  };
}
