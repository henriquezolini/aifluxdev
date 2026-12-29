import { type Task, taskSchema } from "@flux/core";
import type { Database, Params, Row } from "../database.ts";
import { assignments, decode, encodeAll, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  companyId: "company_id",
  key: "key",
  epicKey: "epic_key",
  type: "type",
  title: "title",
  description: "description",
  code: "code",
  targets: "targets",
  criticality: "criticality",
  priority: "priority",
  status: "status",
  order: "sort_order",
  blockedReason: "blocked_reason",
  ownerSessionId: "owner_session_id",
  agent: "agent",
  deliveredBySessionId: "delivered_by_session_id",
  deliveryNote: "delivery_note",
  isFinalValidation: "is_final_validation",
  version: "version",
  origin: "origin",
  category: "category",
  foundInEpicKey: "found_in_epic_key",
  foundInTaskKey: "found_in_task_key",
  reproduced: "reproduced",
  severityConfirmed: "severity_confirmed",
  queued: "queued",
  waitingOn: "waiting_on",
  group: "bug_group",
};
const child = (table: string, value: string, order = "position") =>
  `(SELECT json_group_array(${value} ORDER BY ${order}) FROM ${table}
    WHERE ${table}.company_id = tasks.company_id AND ${table}.task_key = tasks.key)`;
const SELECT = `SELECT ${selectList(COLUMNS, "tasks")},
  ${child(
    "criteria",
    `json_object('n', n, 'text', text, 'howToVerify', how_to_verify,
      'checked', json(iif(checked, 'true', 'false')), 'evidence', evidence,
      'checkedBySessionId', checked_by_session_id, 'checkedAt', checked_at)`,
    "n",
  )} AS "criteria",
  ${child("task_commits", "json_object('repo', repo, 'hash', hash, 'message', message)")} AS "commits",
  ${child("task_dependencies", "depends_on")} AS "dependsOn",
  ${child("task_sessions", "session_id")} AS "workedSessionIds"
  FROM tasks`;
const ORDER = "ORDER BY tasks.sort_order, tasks.id";
const INSERT = insertInto("tasks", COLUMNS);
const UPDATE = `UPDATE tasks SET ${assignments(COLUMNS, ["companyId", "key", "type"])}
  WHERE company_id = :companyId AND key = :key AND version < :version AND type = :type`;

const read = (row: Row): Task =>
  taskSchema.parse(
    decode(row, {
      json: ["targets", "criteria", "commits", "dependsOn", "workedSessionIds"],
      bool: ["isFinalValidation", "severityConfirmed", "queued"],
    }),
  );

export type BugMatch = { key: string; excerpt: string };

function everyWord(text: string): string | null {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length > 0 ? words.map((word) => `"${word}"*`).join(" ") : null;
}

function searchTerms(text: string): string | null {
  const words = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])];
  const strong = words.filter((word) => word.length > 2);
  const used = strong.length > 0 ? strong : words;
  return used.length > 0 ? used.map((word) => `"${word}"*`).join(" OR ") : null;
}

export function taskRepo(db: Database) {
  const select = (where: string, params: Params) =>
    db.all(`${SELECT} WHERE ${where} ${ORDER}`, params).map(read);

  const saveChildren = (companyId: string, task: Task) => {
    const owner = { companyId, taskKey: task.key };
    for (const table of ["criteria", "task_commits", "task_dependencies", "task_sessions"]) {
      db.run(`DELETE FROM ${table} WHERE company_id = :companyId AND task_key = :taskKey`, owner);
    }
    for (const criterion of task.criteria) {
      db.run(
        `INSERT INTO criteria VALUES (:companyId, :taskKey, :n, :text, :howToVerify, :checked,
          :evidence, :checkedBySessionId, :checkedAt)`,
        encodeAll({ ...owner, ...criterion }),
      );
    }
    for (const [position, commit] of task.commits.entries()) {
      db.run(
        "INSERT INTO task_commits VALUES (:companyId, :taskKey, :position, :repo, :hash, :message)",
        encodeAll({ ...owner, position, ...commit }),
      );
    }
    for (const [position, dependsOn] of task.dependsOn.entries()) {
      db.run("INSERT INTO task_dependencies VALUES (:companyId, :taskKey, :position, :dependsOn)", {
        ...owner,
        position,
        dependsOn,
      });
    }
    for (const [position, sessionId] of task.workedSessionIds.entries()) {
      db.run("INSERT INTO task_sessions VALUES (:companyId, :taskKey, :position, :sessionId)", {
        ...owner,
        position,
        sessionId,
      });
    }
  };

  return {
    ofEpic: (companyId: string, epicKey: string): Task[] =>
      select("tasks.epic_key = :epicKey AND tasks.company_id = :companyId", { companyId, epicKey }),
    find: (companyId: string, key: string): Task | null =>
      select("tasks.company_id = :companyId AND tasks.key = :key", { companyId, key })[0] ?? null,
    dependenciesOf: (companyId: string, key: string): Task[] =>
      select(
        `tasks.company_id = :companyId AND tasks.key IN
          (SELECT depends_on FROM task_dependencies WHERE company_id = :companyId AND task_key = :key)`,
        { companyId, key },
      ),
    ownedBy: (companyId: string, sessionId: string): Task[] =>
      select("tasks.owner_session_id = :sessionId AND tasks.company_id = :companyId", {
        companyId,
        sessionId,
      }),
    lastOrder: (companyId: string, epicKey: string): number =>
      Number(
        db.get(
          "SELECT coalesce(max(sort_order), 0) AS last FROM tasks WHERE company_id = :companyId AND epic_key = :epicKey",
          { companyId, epicKey },
        )?.last ?? 0,
      ),
    insert: (companyId: string, task: Task) => {
      db.run(INSERT, pick(COLUMNS, { ...task, companyId }));
      saveChildren(companyId, task);
    },
    update: (companyId: string, task: Task) => {
      const changed = db.run(UPDATE, pick(COLUMNS, { ...task, companyId }));
      if (changed !== 1) throw new Error(`${task.key} não foi gravada: versão ${task.version}.`);
      saveChildren(companyId, task);
    },
    matching: (companyId: string, epicKey: string, text: string): string[] =>
      db
        .all(
          `SELECT key FROM tasks WHERE company_id = :companyId AND epic_key = :epicKey AND (
             instr(lower(key), :typed) = 1 OR instr(lower(coalesce(code, '')), :typed) > 0
             OR (:terms IS NOT NULL
               AND id IN (SELECT rowid FROM tasks_fts WHERE tasks_fts MATCH :terms)))`,
          { companyId, epicKey, typed: text.trim().toLowerCase(), terms: everyWord(text) },
        )
        .map((row) => String(row.key)),
    searchBugs: (companyId: string, text: string, limit: number, except = ""): BugMatch[] => {
      const terms = searchTerms(text);
      if (terms === null) return [];
      return db
        .all(
          `SELECT tasks.key AS key, snippet(tasks_fts, -1, '', '', '…', 16) AS excerpt
           FROM tasks_fts JOIN tasks ON tasks.id = tasks_fts.rowid
           WHERE tasks_fts MATCH :terms AND tasks.company_id = :companyId AND tasks.type = 'bug'
             AND tasks.key <> :except
           ORDER BY bm25(tasks_fts, 3.0, 1.0) LIMIT :limit`,
          { terms, companyId, limit, except },
        )
        .map((row) => ({ key: String(row.key), excerpt: String(row.excerpt) }));
    },
  };
}
