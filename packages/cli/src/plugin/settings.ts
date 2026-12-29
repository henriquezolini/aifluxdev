import {
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

type Json = Record<string, unknown>;
export type Grants = { allow: readonly string[]; additionalDirectories: readonly string[] };
export type Edit = (current: readonly string[], ours: readonly string[]) => string[];
export type SettingsChange = "gravado" | "igual" | "invalido";

export const include: Edit = (current, ours) => [
  ...current,
  ...ours.filter((item) => !current.includes(item)),
];
export const exclude: Edit = (current, ours) => current.filter((item) => !ours.includes(item));

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function readSettings(path: string): Json | null {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? {} : null;
  }
  try {
    const settings: unknown = JSON.parse(text);
    return isObject(settings) ? settings : null;
  } catch {
    return null;
  }
}

function edited(settings: Json, grants: Grants, edit: Edit): Json | null {
  const permissions = settings.permissions ?? {};
  if (!isObject(permissions)) return null;
  const next: Json = { ...permissions };
  for (const field of ["allow", "additionalDirectories"] as const) {
    const current = permissions[field] ?? [];
    if (!isList(current)) return null;
    const items = edit(current, grants[field]);
    if (items.length > 0) next[field] = items;
    else if (current.length > 0) delete next[field];
  }
  const { permissions: _, ...others } = settings;
  if (Object.keys(next).length === 0 && settings.permissions === undefined) return others;
  return { ...settings, permissions: next };
}

function realTarget(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

export function changeSettings(path: string, grants: Grants, edit: Edit): SettingsChange {
  const settings = readSettings(path);
  const next = settings && edited(settings, grants, edit);
  if (!next) return "invalido";
  if (JSON.stringify(next) === JSON.stringify(settings)) return "igual";
  const target = realTarget(path);
  const mode = statSync(target, { throwIfNoEntry: false })?.mode ?? 0o600;
  const temporary = `${target}.${process.pid}.flux`;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: mode & 0o777 });
  renameSync(temporary, target);
  return "gravado";
}
