import { existsSync, realpathSync, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  type Actor,
  archiveCompany,
  buildHome,
  type Company,
  type CompanyChange,
  type CompanyEdit,
  type CompanyInput,
  createCompany,
  editCompany,
  type FolderReport,
  type HomeReport,
  isListed,
  ok,
  type Result,
  readPluginInstalls,
  refuse,
  restoreCompany,
  type Timestamp,
  type ToolsReport,
  WAITING_EVENT_TYPES,
} from "@flux/core";
import { findRepositories } from "../git/repositories.ts";
import { CommandUnfinished, checkGhLogin, listClaudePlugins, type Outcome } from "../git/run.ts";
import { type Context, findCompany, notFound, type WriteScope, write } from "./context.ts";
import { addInitialDocuments } from "./documents.ts";
import { loadSnapshot } from "./snapshots.ts";

export function requireFolder(typed: string): Result<string> {
  const path = typed.trim().replace(/^~(?=\/|$)/, homedir());
  try {
    if (isAbsolute(path) && statSync(path).isDirectory()) return ok(realpathSync(path));
  } catch {}
  return refuse(
    "pasta_inexistente",
    `${path || "O caminho vazio"} não existe ou não é uma pasta.`,
    "informe na tela o caminho completo da pasta que tem os repositórios.",
  );
}

export async function inspectFolder(typed: string): Promise<Result<FolderReport>> {
  const folder = requireFolder(typed);
  if (!folder.ok) return folder;
  const path = folder.value;
  const entries = await readdir(path).catch(() => []);
  const repositories = (await findRepositories(path)).filter(({ isCopy }) => !isCopy);
  return ok({ path, isEmpty: entries.length === 0, repositories: repositories.length });
}

async function answerOf(work: Promise<Outcome>): Promise<Outcome | { status: "sem_resposta" }> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof CommandUnfinished) return { status: "sem_resposta" };
    throw error;
  }
}

export async function toolsOf(ctx: Context, id: string): Promise<Result<ToolsReport>> {
  const company = findCompany(ctx, id);
  if (!company.ok) return company;
  const { rootPath } = company.value;
  const [gh, claude] = await Promise.all([
    answerOf(checkGhLogin(ctx.home)),
    answerOf(listClaudePlugins(existsSync(rootPath) ? rootPath : ctx.home)),
  ]);
  const plugins = claude.status === "ok" ? readPluginInstalls(claude.output) : null;
  const accounts = gh.status === "ok" ? gh.output.matchAll(/account ([\w-]+)/g) : [];
  return ok({
    githubAccounts: [...new Set([...accounts].map(([, name = ""]) => name))],
    github: gh.status === "ok" ? "pronto" : gh.status === "recusado" ? "sem_login" : gh.status,
    claude: plugins ? "pronto" : claude.status === "ausente" ? "ausente" : "sem_resposta",
    plugins: plugins ?? [],
  });
}

export const listedCompanies = (ctx: Context): Company[] =>
  ctx.store.companies.list().filter(isListed);

export function addCompany(
  ctx: Context,
  scope: WriteScope,
  input: CompanyInput,
): Result<{ company: Company }> {
  const folder = requireFolder(input.rootPath);
  if (!folder.ok) return folder;
  return write(ctx, (record) => {
    const { store } = ctx;
    const created = createCompany(
      store.companies.list(),
      { ...input, rootPath: folder.value },
      scope.actor,
      ctx.now(),
    );
    if (!created.ok) return created;
    const { company, globalEpic, events } = created.value;
    store.companies.insert(company);
    store.epics.insert(globalEpic);
    record(company.id, events);
    const documents = addInitialDocuments(ctx, record, scope, company, input);
    return documents.ok ? ok({ company }) : documents;
  });
}

export function changeCompany(
  ctx: Context,
  { actor }: WriteScope,
  id: string,
  edit: CompanyEdit,
): Result<{ changed: boolean; company: Company }> {
  const folder = edit.rootPath === undefined ? null : requireFolder(edit.rootPath);
  if (folder && !folder.ok) return folder;
  return write(ctx, (record) => {
    const found = findCompany(ctx, id);
    if (!found.ok) return found;
    const others = ctx.store.companies.list().filter((company) => company.id !== id);
    const patch = folder ? { ...edit, rootPath: folder.value } : edit;
    const change = editCompany(found.value, others, patch, actor, ctx.now());
    if (!change.ok) return change;
    const { company, events } = change.value;
    if (events.length > 0) ctx.store.companies.update(company);
    record(id, events);
    return ok({ changed: events.length > 0, company });
  });
}

type ArchiveRule = (company: Company, actor: Actor, now: Timestamp) => Result<CompanyChange>;

const archiving =
  (rule: ArchiveRule) =>
  (
    ctx: Context,
    { actor }: WriteScope,
    id: string,
  ): Result<{ changed: boolean; company: Company }> =>
    write(ctx, (record) => {
      const found = findCompany(ctx, id);
      if (!found.ok) return found;
      const change = rule(found.value, actor, ctx.now());
      if (!change.ok) return change;
      const { company, events } = change.value;
      if (events.length > 0) ctx.store.companies.update(company);
      record(id, events);
      return ok({ changed: events.length > 0, company });
    });

export const archive = archiving(archiveCompany);
export const restore = archiving(restoreCompany);

function contains(root: string, folder: string): boolean {
  const path = relative(root, folder);
  return path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

export function resolveCompany(ctx: Context, cwd: string): Result<Company> {
  let folder = resolve(cwd);
  try {
    folder = realpathSync(folder);
  } catch {}
  const owner = listedCompanies(ctx)
    .filter((company) => contains(company.rootPath, folder))
    .sort((a, b) => b.rootPath.length - a.rootPath.length)[0];
  if (owner) return ok(owner);
  return notFound(`Empresa com a pasta ${folder}`, "veja as existentes: flux empresa listar");
}

export function homeOf(ctx: Context, id: string): Result<HomeReport> {
  const found = findCompany(ctx, id);
  if (!found.ok) return found;
  const scenes = ctx.store.epics.list(id).map((epic) => ({
    snapshot: loadSnapshot(ctx, epic),
    newestFirst: ctx.store.events.ofTypes(id, epic.key, WAITING_EVENT_TYPES),
  }));
  return ok(buildHome(scenes, ctx.store.sessions.open(id), ctx.now()));
}
