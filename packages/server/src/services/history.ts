import {
  addNote,
  EVENT_GROUP_NAMES,
  EVENT_GROUPS,
  type Event,
  type EventGroup,
  type HistoryPage,
  ok,
  type Result,
  refuse,
  typesOfGroup,
} from "@flux/core";
import type { EventFilter, EventPage } from "../db/repo/events.ts";
import {
  type Context,
  locate,
  locateEpic,
  locateEpicForWrite,
  locateForWrite,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const AUTHORS = { voce: "voce", claude: "sessao" } as const;

export type History = { events: Event[]; next: number | null };
export type PageQuery = { before: string | undefined; limit: string | undefined };

function readPage({ before, limit }: PageQuery): Result<EventPage> {
  const numbers = [before, limit].filter((value) => value !== undefined);
  if (numbers.some((value) => !/^[1-9]\d{0,14}$/.test(value))) {
    return refuse(
      "dados_invalidos",
      "antes e limite são números inteiros a partir de 1.",
      "corrija e repita: flux historico EP-n --limite 20",
    );
  }
  return ok({
    before: before === undefined ? null : Number(before),
    limit: Math.min(limit === undefined ? DEFAULT_LIMIT : Number(limit), MAX_LIMIT),
  });
}

function paged(query: PageQuery, read: (page: EventPage) => Event[]): Result<History> {
  const page = readPage(query);
  if (!page.ok) return page;
  const { limit } = page.value;
  const found = read({ ...page.value, limit: limit + 1 });
  const events = found.slice(0, limit);
  return ok({ events, next: found.length > limit ? (events.at(-1)?.id ?? null) : null });
}

export type HistoryFilter = { author: string | undefined; group: string | undefined };

const isAuthor = (value: string): value is keyof typeof AUTHORS => Object.hasOwn(AUTHORS, value);
const isGroup = (value: string): value is EventGroup => Object.hasOwn(EVENT_GROUPS, value);

function readFilter({ author, group }: HistoryFilter): Result<EventFilter> {
  if ((author !== undefined && !isAuthor(author)) || (group !== undefined && !isGroup(group))) {
    return refuse(
      "dados_invalidos",
      `autor é ${Object.keys(AUTHORS).join(" ou ")}; tipo é ${EVENT_GROUP_NAMES.join(", ")}.`,
      "corrija o filtro na tela, em Histórico, ou veja tudo: flux historico EP-n",
    );
  }
  return ok({
    author: author === undefined ? null : AUTHORS[author],
    types: group === undefined ? null : typesOfGroup(group),
  });
}

export function epicHistory(
  ctx: Context,
  scope: Scope,
  key: string,
  query: PageQuery & HistoryFilter,
): Result<HistoryPage> {
  const located = locateEpic(ctx, scope, key);
  if (!located.ok) return located;
  const filter = readFilter(query);
  if (!filter.ok) return filter;
  const { events, sessions } = ctx.store;
  const { id } = located.value.company;
  const history = paged(query, (page) => events.ofEpic(id, key, page, filter.value));
  if (!history.ok) return history;
  const roles = history.value.events.flatMap(({ actor }) => {
    const session = actor.kind === "sessao" ? sessions.find(actor.sessionId) : null;
    return session ? [[session.id, session.role] as const] : [];
  });
  return ok({ ...history.value, roles: Object.fromEntries(roles) });
}

export function taskHistory(
  ctx: Context,
  scope: Scope,
  key: string,
  query: PageQuery,
): Result<History> {
  const located = locate(ctx, scope, "tasks", key, (id) => ctx.store.tasks.find(id, key));
  if (!located.ok) return located;
  const { id } = located.value.company;
  return paged(query, (page) => ctx.store.events.ofTask(id, key, page));
}

export type NoteReply = { note: string; epicKey: string; taskKey: string | null };

function saveNote(
  ctx: Context,
  { actor }: WriteScope,
  text: string,
  find: () => Result<{ companyId: string; epicKey: string; taskKey: string | null }>,
): Result<NoteReply> {
  return write(ctx, (record) => {
    const found = find();
    if (!found.ok) return found;
    const { companyId, epicKey, taskKey } = found.value;
    const added = addNote({ epicKey, taskKey }, { text }, actor, ctx.now());
    if (!added.ok) return added;
    record(companyId, added.value.events);
    return ok({ note: added.value.note, epicKey, taskKey });
  });
}

export const addEpicNote = (
  ctx: Context,
  scope: WriteScope,
  key: string,
  text: string,
): Result<NoteReply> =>
  saveNote(ctx, scope, text, () => {
    const located = locateEpicForWrite(ctx, scope, key);
    if (!located.ok) return located;
    return ok({ companyId: located.value.company.id, epicKey: key, taskKey: null });
  });

export const addTaskNote = (
  ctx: Context,
  scope: WriteScope,
  key: string,
  text: string,
): Result<NoteReply> =>
  saveNote(ctx, scope, text, () => {
    const located = locateForWrite(ctx, scope, "tasks", key, (id) => ctx.store.tasks.find(id, key));
    if (!located.ok) return located;
    const { company, item } = located.value;
    return ok({ companyId: company.id, epicKey: item.epicKey, taskKey: key });
  });
