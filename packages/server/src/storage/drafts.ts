import { isUtf8 } from "node:buffer";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";
import { ok, type Result, refuse, requireSize, sessionIdSchema } from "@flux/core";

export type Draft = { path: string; text: string };

const EDIT = "crie o rascunho e use o caminho que ele devolver: flux doc editar EP-n tipo";

const outside = (name: string) =>
  refuse(
    "rascunho_fora_da_sessao",
    `${JSON.stringify(name)} não é um rascunho desta conversa.`,
    EDIT,
  );
const missing = (name: string) =>
  refuse("rascunho_inexistente", `O rascunho ${name} não existe.`, EDIT);

function sessionFolder(home: string, sessionId: string): Result<string> {
  if (!sessionIdSchema.safeParse(sessionId).success) return outside(sessionId);
  return ok(join(realpathSync(home), "rascunhos", sessionId));
}

function isDraftName(name: string): boolean {
  return (
    !isAbsolute(name) &&
    name.endsWith(".md") &&
    !/[\\\p{Cc}]/u.test(name) &&
    name.split("/").every((step) => step !== "" && step !== "." && step !== "..")
  );
}

function realPathOf(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

function resolveDraft(home: string, sessionId: string, name: string): Result<string> {
  const folder = sessionFolder(home, sessionId);
  if (!folder.ok) return folder;
  if (!isDraftName(name)) return outside(name);
  const path = realPathOf(join(folder.value, name));
  if (path === null) return missing(name);
  return path.startsWith(folder.value + sep) ? ok(path) : outside(name);
}

export function readDraft(home: string, sessionId: string, name: string): Result<Draft> {
  const resolved = resolveDraft(home, sessionId, name);
  if (!resolved.ok) return resolved;
  const path = resolved.value;
  if (!lstatSync(path).isFile()) return outside(name);
  const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(file);
    if (!stat.isFile()) return outside(name);
    const sized = requireSize(stat.size);
    if (!sized.ok) return sized;
    const content = readFileSync(file);
    if (isUtf8(content)) return ok({ path, text: content.toString("utf8") });
    return refuse(
      "rascunho_ilegivel",
      `O rascunho ${name} não é um texto em UTF-8.`,
      `salve o arquivo em UTF-8 e grave de novo, ou recomece. ${EDIT}`,
    );
  } finally {
    closeSync(file);
  }
}

export function openDraft(
  home: string,
  sessionId: string,
  name: string,
  initialContent: () => string,
): Result<{ path: string; created: boolean }> {
  const folder = sessionFolder(home, sessionId);
  if (!folder.ok) return folder;
  if (!isDraftName(name)) return outside(name);
  let parent = realpathSync(home);
  for (const step of ["rascunhos", sessionId, ...dirname(name).split("/")]) {
    parent = join(parent, step);
    if (!lstatSync(parent, { throwIfNoEntry: false })) mkdirSync(parent, { mode: 0o700 });
    if (realPathOf(parent) !== parent) return outside(name);
  }
  const path = join(home, "rascunhos", sessionId, name);
  const known = lstatSync(path, { throwIfNoEntry: false });
  if (known) return known.isFile() ? ok({ path, created: false }) : outside(name);
  writeFileSync(path, initialContent(), { flag: "wx", mode: 0o600 });
  return ok({ path, created: true });
}

export function discardDraft({ path }: Draft): void {
  rmSync(path, { force: true });
}
