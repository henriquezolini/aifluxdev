import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import {
  askOracle,
  type BugCard,
  type Company,
  GLOBAL_EPIC_KEY,
  isEndedBug,
  nameOracleAttachments,
  type OracleAttachment,
  type OracleConversation,
  type OracleDetail,
  type OracleMessage,
  type OracleSummary,
  ok,
  oracleContext,
  oracleHistory,
  oraclePrompt,
  oracleSummary,
  type Result,
  refuse,
  removeOracle,
  renameOracle,
  requireOracleAuthor,
  requireOracleRunning,
} from "@flux/core";
import {
  attachmentPath,
  type OracleFolder,
  readAttachment,
  removeConversation,
  writeAttachment,
  writeHistory,
} from "../oracle/files.ts";
import { documentPath, readDocument } from "../storage/document-files.ts";
import { type Context, findCompany, notFound, type WriteScope, write } from "./context.ts";
import { globalBugs } from "./tasks.ts";

const RELATED_BUGS = 20;
const SEARCHED_BUGS = 60;

type Found = { company: Company; conversation: OracleConversation };

function findConversation(ctx: Context, companyId: string, id: string): Result<Found> {
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  const conversation = ctx.store.oracle.find(companyId, id);
  return conversation
    ? ok({ company: company.value, conversation })
    : notFound("A conversa", "abra a lista do Oráculo na tela.");
}

function detailOf(ctx: Context, conversation: OracleConversation): OracleDetail {
  const { id, status, failure } = conversation;
  return {
    conversation: { ...oracleSummary(conversation), failure },
    messages: ctx.store.oracle.messages(id),
    progress: status === "analisando" ? ctx.oracle.progressOf(id) : null,
  };
}

export function listOracle(ctx: Context, companyId: string): Result<OracleSummary[]> {
  const company = findCompany(ctx, companyId);
  return company.ok ? ok(ctx.store.oracle.list(companyId).map(oracleSummary)) : company;
}

export function viewOracle(ctx: Context, companyId: string, id: string): Result<OracleDetail> {
  const found = findConversation(ctx, companyId, id);
  return found.ok ? ok(detailOf(ctx, found.value.conversation)) : found;
}

export function openAttachment(
  ctx: Context,
  companyId: string,
  id: string,
  name: string,
): Result<Buffer> {
  const found = findConversation(ctx, companyId, id);
  if (!found.ok) return found;
  const names = ctx.store.oracle.messages(id).flatMap(({ attachments }) => attachments);
  if (!names.includes(name)) return notFound(`O anexo ${name}`, "recarregue a conversa na tela.");
  return ok(readAttachment({ home: ctx.home, companyId, id }, name));
}

const isFolder = (path: string): boolean =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

function relatedBugs(ctx: Context, companyId: string, question: string) {
  const listed = globalBugs(ctx, companyId);
  const open: BugCard[] = listed.ok ? listed.value.filter((bug) => !isEndedBug(bug)) : [];
  const byKey = new Map(open.map((bug) => [bug.key, bug]));
  const related = ctx.store.tasks
    .searchBugs(companyId, question, SEARCHED_BUGS)
    .flatMap(({ key }) => byKey.get(key) ?? [])
    .slice(0, RELATED_BUGS);
  return { bugs: related, openBugs: open.length };
}

async function contextFor(ctx: Context, company: Company, question: string): Promise<string> {
  const { store, home } = ctx;
  const { id } = company;
  const repositories = await ctx.git.describeRepositories(company).catch(() => []);
  const epics = store.epics.list(id);
  const documents = store.documents.allOf(id).filter(({ versions }) => versions.length > 0);
  const pathOf = (document: (typeof documents)[number]) =>
    documentPath(home, document, document.versions.at(-1)?.n ?? 1);
  const textOf = (type: string): string => {
    const document = documents.find((item) => item.type === type && item.epicKey === null);
    if (!document) return "";
    return readDocument(home, document, document.versions.at(-1)?.n ?? 1).toString("utf8");
  };
  return oracleContext({
    company,
    overview: textOf("visao-geral"),
    rules: textOf("regras"),
    repositories,
    epics,
    decisions: epics.flatMap(({ key }) => store.decisions.ofEpic(id, key)),
    ...relatedBugs(ctx, id, question),
    documents: documents
      .filter(({ epicKey, releaseKey }) => releaseKey === null && epicKey !== GLOBAL_EPIC_KEY)
      .map((document) => ({ document, path: pathOf(document) })),
    question,
  });
}

const sentBefore = (folder: OracleFolder, earlier: readonly OracleMessage[]): string[] =>
  earlier.flatMap(({ attachments }) => attachments).map((name) => attachmentPath(folder, name));

export type OracleInput = { text: string; files: readonly OracleAttachment[] };

export async function ask(
  ctx: Context,
  { actor }: WriteScope,
  companyId: string,
  id: string | null,
  { text, files }: OracleInput,
): Promise<Result<OracleDetail>> {
  const allowed = requireOracleAuthor(actor);
  if (!allowed.ok) return allowed;
  const company = findCompany(ctx, companyId);
  if (!company.ok) return company;
  if (!isFolder(company.value.rootPath)) {
    return refuse(
      "pasta_inexistente",
      `A pasta ${company.value.rootPath} não existe.`,
      "corrija a pasta na tela, em Configuração.",
    );
  }
  const known = id === null ? null : findConversation(ctx, companyId, id);
  if (known && !known.ok) return known;
  const earlier = known ? ctx.store.oracle.messages(known.value.conversation.id) : [];
  const named = nameOracleAttachments(
    files,
    earlier.flatMap(({ attachments }) => attachments),
  );
  if (!named.ok) return named;

  const questions = earlier.filter(({ author }) => author === "voce").map((item) => item.text);
  const context = await contextFor(ctx, company.value, [...questions, text].join("\n"));

  let paths: string[] = [];
  const asked = write(ctx, (record) => {
    const change = askOracle(
      {
        company: company.value,
        conversation: id === null ? null : ctx.store.oracle.find(companyId, id),
        analysing: ctx.store.oracle.analysing().length,
        text,
        attachments: named.value.map(({ name }) => name),
        newId: randomUUID(),
      },
      actor,
      ctx.now(),
    );
    if (!change.ok) return change;
    const { conversation, message, events } = change.value;
    const folder = { home: ctx.home, companyId, id: conversation.id };
    paths = named.value.map((file) => writeAttachment(folder, file));
    ctx.store.oracle.save(conversation);
    if (message) ctx.store.oracle.addMessage(message);
    record(companyId, events);
    return ok(conversation);
  });
  if (!asked.ok) return asked;

  const conversation = asked.value;
  const folder = { home: ctx.home, companyId, id: conversation.id };
  ctx.oracle.start({
    company: company.value,
    conversation,
    promptOf: (isNewSession) =>
      oraclePrompt({
        context,
        text: text.trim(),
        attachments: isNewSession ? [...sentBefore(folder, earlier), ...paths] : paths,
        historyPath:
          isNewSession && earlier.length > 0 ? writeHistory(folder, oracleHistory(earlier)) : null,
      }),
  });
  return ok(detailOf(ctx, conversation));
}

export async function stopOracle(
  ctx: Context,
  { actor }: WriteScope,
  companyId: string,
  id: string,
): Promise<Result<OracleDetail>> {
  const stopping = write(ctx, (record) => {
    const found = findConversation(ctx, companyId, id);
    if (!found.ok) return found;
    const events = requireOracleRunning(found.value.conversation, actor, ctx.now());
    if (!events.ok) return events;
    record(companyId, events.value);
    return ok(true);
  });
  if (!stopping.ok) return stopping;
  await ctx.oracle.stop(id, "parada");
  return viewOracle(ctx, companyId, id);
}

export function renameConversation(
  ctx: Context,
  { actor }: WriteScope,
  companyId: string,
  id: string,
  title: string,
): Result<OracleDetail> {
  return write(ctx, (record) => {
    const found = findConversation(ctx, companyId, id);
    if (!found.ok) return found;
    const change = renameOracle(found.value.conversation, title, actor, ctx.now());
    if (!change.ok) return change;
    ctx.store.oracle.save(change.value.conversation);
    record(companyId, change.value.events);
    return ok(detailOf(ctx, change.value.conversation));
  });
}

export async function deleteConversation(
  ctx: Context,
  { actor }: WriteScope,
  companyId: string,
  id: string,
): Promise<Result<{ id: string }>> {
  const found = findConversation(ctx, companyId, id);
  if (!found.ok) return found;
  const events = removeOracle(found.value.conversation, actor, ctx.now());
  if (!events.ok) return events;
  await ctx.oracle.stop(id, "excluida");
  const removed = write(ctx, (record) => {
    ctx.store.oracle.remove(companyId, id);
    record(companyId, events.value);
    return ok({ id });
  });
  if (removed.ok) removeConversation({ home: ctx.home, companyId, id });
  return removed;
}
