import { type Event, eventSchema, type NewEvent, TASK_STATUSES } from "@flux/core";
import type { Database, Params, Row } from "../database.ts";
import { decode, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  at: "at",
  actor: "actor",
  companyId: "company_id",
  epicKey: "epic_key",
  taskKey: "task_key",
  type: "type",
  summary: "summary",
  before: "before",
  after: "after",
};
const SELECT = `SELECT events.id, ${selectList(COLUMNS, "events")} FROM events`;
const INSERT = `${insertInto("events", COLUMNS)} RETURNING id`;

export type EventPage = { before: number | null; limit: number };

export type EventFilter = {
  author: Event["actor"]["kind"] | null;
  types: readonly string[] | null;
};
const EVERYTHING: EventPage = { before: null, limit: -1 };

const read = (row: Row): Event =>
  eventSchema.parse(decode(row, { json: ["actor", "before", "after"] }));

export function eventRepo(db: Database) {
  const select = (where: string, params: Params, { before, limit }: EventPage) =>
    db
      .all(
        `${SELECT} WHERE ${where} AND id < coalesce(:before, 9007199254740991)
         ORDER BY id DESC LIMIT :limit`,
        { ...params, before, limit },
      )
      .map(read);
  return {
    insert: (companyId: string, event: NewEvent): Event => {
      const id = Number(db.get(INSERT, pick(COLUMNS, { ...event, companyId }))?.id);
      return { ...event, id, companyId };
    },
    ofEpic: (
      companyId: string,
      epicKey: string,
      page: EventPage,
      { author, types }: EventFilter = { author: null, types: null },
    ): Event[] =>
      select(
        `company_id = :companyId AND epic_key = :epicKey
         AND (:author IS NULL OR json_extract(actor, '$.kind') = :author)
         AND (:types IS NULL OR type IN (SELECT value FROM json_each(:types)))`,
        { companyId, epicKey, author, types: types && JSON.stringify(types) },
        page,
      ),
    phaseChanges: (companyId: string, epicKey: string): Event[] =>
      select(
        `company_id = :companyId AND epic_key = :epicKey
         AND json_extract(after, '$.phase') IS NOT NULL`,
        { companyId, epicKey },
        EVERYTHING,
      ),
    ofTypes: (companyId: string, epicKey: string, types: readonly string[]): Event[] =>
      select(
        `company_id = :companyId AND epic_key = :epicKey
         AND type IN (SELECT value FROM json_each(:types))`,
        { companyId, epicKey, types: JSON.stringify(types) },
        EVERYTHING,
      ),
    lastStatusChanges: (companyId: string, taskKeys: readonly string[]): Event[] =>
      select(
        `id IN (SELECT max(id) FROM events
           WHERE company_id = :companyId AND task_key IN (SELECT value FROM json_each(:keys))
             AND json_extract(after, '$.status') IN (SELECT value FROM json_each(:statuses))
           GROUP BY task_key)`,
        { companyId, keys: JSON.stringify(taskKeys), statuses: JSON.stringify(TASK_STATUSES) },
        EVERYTHING,
      ),
    ofTask: (companyId: string, taskKey: string, page: EventPage = EVERYTHING): Event[] =>
      select("company_id = :companyId AND task_key = :taskKey", { companyId, taskKey }, page),
  };
}
