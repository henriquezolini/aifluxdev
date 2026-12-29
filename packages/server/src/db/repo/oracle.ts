import {
  type NewOracleMessage,
  type OracleConversation,
  type OracleMessage,
  oracleConversationSchema,
  oracleMessageSchema,
} from "@flux/core";
import type { Database, Params, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const CONVERSATION = {
  id: "id",
  companyId: "company_id",
  title: "title",
  status: "status",
  verdict: "verdict",
  failure: "failure",
  sessionId: "session_id",
  previousCostUsd: "previous_cost_usd",
  sessionCostUsd: "session_cost_usd",
  pid: "pid",
  startedAt: "started_at",
  createdAt: "created_at",
  updatedAt: "updated_at",
};
const MESSAGE = {
  conversationId: "conversation_id",
  author: "author",
  text: "text",
  attachments: "attachments",
  durationMs: "duration_ms",
  filesRead: "files_read",
  createdAt: "created_at",
};
const SELECT = `SELECT ${selectList(CONVERSATION, "oracle_conversations")} FROM oracle_conversations`;
const INSERT = insertInto("oracle_conversations", CONVERSATION);
const UPDATE = `UPDATE oracle_conversations SET ${assignments(CONVERSATION, ["id", "companyId"])}
  WHERE id = :id AND company_id = :companyId`;
const SELECT_MESSAGES = `SELECT oracle_messages.id AS id, ${selectList(MESSAGE, "oracle_messages")}
  FROM oracle_messages`;
const INSERT_MESSAGE = insertInto("oracle_messages", MESSAGE);

const read = (row: Row): OracleConversation =>
  oracleConversationSchema.parse(decode(row, { json: ["failure"] }));
const readMessage = (row: Row): OracleMessage =>
  oracleMessageSchema.parse(decode(row, { json: ["attachments"] }));

export function oracleRepo(db: Database) {
  const select = (where: string, params: Params = {}) =>
    db.all(`${SELECT} WHERE ${where} ORDER BY updated_at DESC, rowid DESC`, params).map(read);
  return {
    list: (companyId: string): OracleConversation[] =>
      select("company_id = :companyId", { companyId }),
    analysing: (): OracleConversation[] => select("status = 'analisando'"),
    find: (companyId: string, id: string): OracleConversation | null =>
      select("company_id = :companyId AND id = :id", { companyId, id })[0] ?? null,
    messages: (conversationId: string): OracleMessage[] =>
      db
        .all(`${SELECT_MESSAGES} WHERE conversation_id = :conversationId ORDER BY id`, {
          conversationId,
        })
        .map(readMessage),
    save: (conversation: OracleConversation) => {
      const fields = pick(CONVERSATION, conversation);
      if (db.run(UPDATE, fields) === 0) db.run(INSERT, fields);
    },
    addMessage: (message: NewOracleMessage) => db.run(INSERT_MESSAGE, pick(MESSAGE, message)),
    remove: (companyId: string, id: string) =>
      db.run("DELETE FROM oracle_conversations WHERE company_id = :companyId AND id = :id", {
        companyId,
        id,
      }),
  };
}
