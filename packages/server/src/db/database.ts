import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Result } from "@flux/core";
import { writeDocument } from "../storage/document-files.ts";

export type Row = Record<string, unknown>;
export type Params = Record<string, SQLInputValue>;

export interface Database {
  all: (sql: string, params?: Params) => Row[];
  get: (sql: string, params?: Params) => Row | undefined;
  run: (sql: string, params?: Params) => number;
  transaction: <T>(work: () => Result<T>) => Result<T>;
  copyTo: (path: string) => void;
  close: () => void;
}

export const MIGRATIONS_DIR = fileURLToPath(new URL("../../src/db/migrations", import.meta.url));

function pendingMigrations(raw: DatabaseSync, dir: string) {
  raw.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT)");
  const applied = new Set(
    raw
      .prepare("SELECT name FROM schema_migrations")
      .all()
      .map((row) => row.name),
  );
  const files = readdirSync(dir)
    .filter((name) => /^\d{3}-.+\.sql$/.test(name))
    .sort();
  return { existing: applied.size > 0, names: files.filter((name) => !applied.has(name)) };
}

function copyDatabase(raw: DatabaseSync, path: string): void {
  rmSync(path, { force: true });
  raw.prepare("VACUUM INTO ?").run(path);
}

function migrate(raw: DatabaseSync, dir: string, backupsDir: string): void {
  const { existing, names } = pendingMigrations(raw, dir);
  for (const name of names) {
    if (existing) {
      copyDatabase(raw, join(backupsDir, `antes-da-migracao-${name.slice(0, 3)}.db`));
    }
    raw.exec("BEGIN IMMEDIATE");
    try {
      raw.exec(readFileSync(join(dir, name), "utf8"));
      raw
        .prepare("INSERT INTO schema_migrations VALUES (?, ?)")
        .run(name, new Date().toISOString());
      raw.exec("COMMIT");
    } catch (error) {
      if (raw.isTransaction) raw.exec("ROLLBACK");
      throw new Error(`A migração ${name} falhou e foi desfeita: ${String(error)}`, {
        cause: error,
      });
    }
  }
}

export function openDatabase(home: string, migrationsDir = MIGRATIONS_DIR): Database {
  const backupsDir = join(home, "backups");
  mkdirSync(backupsDir, { recursive: true, mode: 0o700 });
  const raw = new DatabaseSync(join(home, "flux.db"), { allowBareNamedParameters: true });
  try {
    raw.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    raw.function("save_company_text", (companyId, id, text) => {
      const document = { id: String(id), companyId: String(companyId), extension: "md" };
      writeDocument(home, { ...document, epicKey: null, releaseKey: null }, 1, String(text));
      return Buffer.byteLength(String(text));
    });
    migrate(raw, migrationsDir, backupsDir);
  } catch (error) {
    raw.close();
    throw error;
  }

  const statements = new Map<string, StatementSync>();
  const prepare = (sql: string): StatementSync => {
    const known = statements.get(sql);
    if (known) return known;
    const statement = raw.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };

  return {
    all: (sql, params = {}) => prepare(sql).all(params),
    get: (sql, params = {}) => prepare(sql).get(params),
    run: (sql, params = {}) => Number(prepare(sql).run(params).changes),
    transaction: (work) => {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = work();
        raw.exec(result.ok ? "COMMIT" : "ROLLBACK");
        return result;
      } catch (error) {
        if (raw.isTransaction) raw.exec("ROLLBACK");
        throw error;
      }
    },
    copyTo: (path) => copyDatabase(raw, path),
    close: () => raw.close(),
  };
}
