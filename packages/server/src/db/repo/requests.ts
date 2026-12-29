import { type EpicRequest, epicRequestSchema } from "@flux/core";
import type { Database, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const REQUEST = {
  companyId: "company_id",
  key: "key",
  epicKey: "epic_key",
  text: "text",
  status: "status",
  createdAt: "created_at",
  sessionId: "session_id",
  answer: "answer",
  answeredAt: "answered_at",
  proposals: "proposals",
  discards: "discards",
  closedAt: "closed_at",
};
const SELECT = `SELECT ${selectList(REQUEST, "requests")} FROM requests`;
const INSERT = insertInto("requests", REQUEST);
const UPDATE = `UPDATE requests SET ${assignments(REQUEST, ["companyId", "key"])}
  WHERE company_id = :companyId AND key = :key`;

const read = (row: Row): EpicRequest =>
  epicRequestSchema.parse(decode(row, { json: ["proposals", "discards"] }));

export function requestRepo(db: Database) {
  return {
    ofEpic: (companyId: string, epicKey: string): EpicRequest[] =>
      db
        .all(`${SELECT} WHERE company_id = :companyId AND epic_key = :epicKey ORDER BY rowid`, {
          companyId,
          epicKey,
        })
        .map(read),
    find: (companyId: string, key: string): EpicRequest | null => {
      const row = db.get(`${SELECT} WHERE company_id = :companyId AND key = :key`, {
        companyId,
        key,
      });
      return row ? read(row) : null;
    },
    insert: (companyId: string, request: EpicRequest) =>
      db.run(INSERT, pick(REQUEST, { ...request, companyId })),
    update: (companyId: string, request: EpicRequest) =>
      db.run(UPDATE, pick(REQUEST, { ...request, companyId })),
  };
}
