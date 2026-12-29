import type { Database } from "./database.ts";
import { companyRepo } from "./repo/companies.ts";
import { documentRepo } from "./repo/documents.ts";
import { epicRepo } from "./repo/epics.ts";
import { eventRepo } from "./repo/events.ts";
import { oracleRepo } from "./repo/oracle.ts";
import { decisionRepo, pendencyRepo } from "./repo/pendencies.ts";
import { pullRequestRepo } from "./repo/pull-requests.ts";
import { releaseRepo } from "./repo/releases.ts";
import { requestRepo } from "./repo/requests.ts";
import { sessionRepo } from "./repo/sessions.ts";
import { stepRepo } from "./repo/steps.ts";
import { taskRepo } from "./repo/tasks.ts";

export type KeyKind = "EP" | "T" | "B" | "P" | "D" | "L" | "S";

const NEXT_KEY = `INSERT INTO counters (company_id, kind, value) VALUES (:companyId, :kind, 1)
  ON CONFLICT (company_id, kind) DO UPDATE SET value = value + 1 RETURNING value`;

const KEYED_TABLES = {
  epics: "epics",
  tasks: "tasks",
  pendencies: "pendencies",
  releases: "releases",
  requests: "requests",
} as const;

export type KeyedTable = keyof typeof KEYED_TABLES;

export function createStore(db: Database) {
  return {
    companies: companyRepo(db),
    epics: epicRepo(db),
    tasks: taskRepo(db),
    pendencies: pendencyRepo(db),
    requests: requestRepo(db),
    decisions: decisionRepo(db),
    documents: documentRepo(db),
    pullRequests: pullRequestRepo(db),
    steps: stepRepo(db),
    releases: releaseRepo(db),
    sessions: sessionRepo(db),
    events: eventRepo(db),
    oracle: oracleRepo(db),
    nextKey: (companyId: string, kind: KeyKind): string =>
      `${kind}-${db.get(NEXT_KEY, { companyId, kind })?.value}`,
    companiesWith: (table: KeyedTable, key: string): string[] =>
      db
        .all(`SELECT company_id AS id FROM ${KEYED_TABLES[table]} WHERE key = :key`, { key })
        .map((row) => String(row.id)),
  };
}

export type Store = ReturnType<typeof createStore>;
