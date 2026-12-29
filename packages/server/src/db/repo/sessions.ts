import { type Session, sessionSchema } from "@flux/core";
import type { Database } from "../database.ts";
import { assignments, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  id: "id",
  companyId: "company_id",
  cwd: "cwd",
  epicKey: "epic_key",
  role: "role",
  startedAt: "started_at",
  lastSeenAt: "last_seen_at",
  endedAt: "ended_at",
};
const SELECT = `SELECT ${selectList(COLUMNS, "sessions")} FROM sessions`;
const INSERT = insertInto("sessions", COLUMNS);
const UPDATE = `UPDATE sessions SET ${assignments(COLUMNS, ["id"])} WHERE id = :id`;

export function sessionRepo(db: Database) {
  return {
    find: (id: string): Session | null => {
      const row = db.get(`${SELECT} WHERE id = :id`, { id });
      return row ? sessionSchema.parse(row) : null;
    },
    open: (companyId: string): Session[] =>
      db
        .all(`${SELECT} WHERE company_id = :companyId AND ended_at IS NULL ORDER BY last_seen_at`, {
          companyId,
        })
        .map((row) => sessionSchema.parse(row)),
    save: (session: Session) => {
      const fields = pick(COLUMNS, session);
      if (db.run(UPDATE, fields) === 0) db.run(INSERT, fields);
    },
    touch: (id: string, now: string) =>
      db.run("UPDATE sessions SET last_seen_at = :now WHERE id = :id", { id, now }),
  };
}
