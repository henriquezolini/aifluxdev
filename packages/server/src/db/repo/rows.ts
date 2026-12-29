import type { SQLInputValue } from "node:sqlite";
import type { Row } from "../database.ts";

export type Shape = { json?: readonly string[]; bool?: readonly string[] };

export function decode(row: Row, { json = [], bool = [] }: Shape): Row {
  const decoded = { ...row };
  for (const field of json) {
    const value = row[field];
    decoded[field] = typeof value === "string" ? JSON.parse(value) : null;
  }
  for (const field of bool) decoded[field] = row[field] === null ? null : row[field] === 1;
  return decoded;
}

export function encode(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number") return value;
  return JSON.stringify(value);
}

export function encodeAll(fields: object): Record<string, SQLInputValue> {
  return Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, encode(value)]));
}

export type Columns = Readonly<Record<string, string>>;

export function selectList(columns: Columns, table: string): string {
  return Object.entries(columns)
    .map(([field, column]) => `${table}.${column} AS "${field}"`)
    .join(", ");
}

export function insertInto(table: string, columns: Columns): string {
  const fields = Object.keys(columns);
  return `INSERT INTO ${table} (${Object.values(columns).join(", ")}) VALUES (${fields.map((field) => `:${field}`).join(", ")})`;
}

export function assignments(columns: Columns, except: readonly string[]): string {
  return Object.entries(columns)
    .filter(([field]) => !except.includes(field))
    .map(([field, column]) => `${column} = :${field}`)
    .join(", ");
}

export function pick(columns: Columns, fields: object): Record<string, SQLInputValue> {
  const values = encodeAll(fields);
  return Object.fromEntries(Object.keys(columns).map((field) => [field, values[field] ?? null]));
}
