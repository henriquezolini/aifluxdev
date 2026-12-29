import { type DocumentMeta, documentMetaSchema, type Timestamp } from "@flux/core";
import type { Database, Params, Row } from "../database.ts";
import { assignments, decode, encodeAll, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  id: "id",
  companyId: "company_id",
  epicKey: "epic_key",
  releaseKey: "release_key",
  taskKey: "task_key",
  type: "type",
  title: "title",
  description: "description",
  deliveredToSessionAt: "delivered_to_session_at",
  phase: "phase",
  round: "round",
  mime: "mime",
  extension: "extension",
};
const SELECT = `SELECT ${selectList(COLUMNS, "documents")},
  (SELECT json_group_array(
      json_object('n', n, 'createdAt', created_at, 'actor', json(actor), 'bytes', bytes) ORDER BY n
    ) FROM document_versions WHERE document_id = documents.id) AS "versions"
  FROM documents`;
const INSERT = insertInto("documents", COLUMNS);
const UPDATE = `UPDATE documents SET ${assignments(COLUMNS, ["id"])} WHERE id = :id`;

const read = (row: Row): DocumentMeta =>
  documentMetaSchema.parse(decode(row, { json: ["versions"] }));

export function documentRepo(db: Database) {
  const select = (where: string, params: Params) =>
    db.all(`${SELECT} WHERE ${where} AND removed_at IS NULL ORDER BY rowid`, params).map(read);
  return {
    ofEpic: (companyId: string, epicKey: string): DocumentMeta[] =>
      select("company_id = :companyId AND epic_key = :epicKey", { companyId, epicKey }),
    ofRelease: (companyId: string, releaseKey: string): DocumentMeta[] =>
      select("company_id = :companyId AND release_key = :releaseKey", { companyId, releaseKey }),
    ofCompany: (companyId: string): DocumentMeta[] =>
      select("company_id = :companyId AND epic_key IS NULL AND release_key IS NULL", { companyId }),
    allOf: (companyId: string): DocumentMeta[] => select("company_id = :companyId", { companyId }),
    find: (id: string): DocumentMeta | null => select("id = :id", { id })[0] ?? null,
    remove: (id: string, at: Timestamp) => {
      db.run("UPDATE documents SET removed_at = :at WHERE id = :id", { id, at });
    },
    save: (document: DocumentMeta) => {
      const fields = pick(COLUMNS, document);
      if (db.run(UPDATE, fields) === 0) db.run(INSERT, fields);
      for (const version of document.versions) {
        db.run(
          `INSERT OR IGNORE INTO document_versions
           VALUES (:documentId, :n, :createdAt, :actor, :bytes)`,
          encodeAll({ documentId: document.id, ...version }),
        );
      }
    },
  };
}
