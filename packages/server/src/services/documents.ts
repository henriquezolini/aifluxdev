import { randomUUID } from "node:crypto";
import {
  type Action,
  addReference,
  type Company,
  type companyDocumentInputSchema,
  type DocumentBody,
  type DocumentChange,
  type DocumentDraft,
  type DocumentMeta,
  type DocumentOwner,
  type DocumentRequest,
  describeReference,
  type documentInputSchema,
  draftDocument,
  type Epic,
  type InputOf,
  initialCompanyDocuments,
  type NewEvent,
  ok,
  type Release,
  type Result,
  type referenceEditSchema,
  refuse,
  removeReference,
  rewriteDocumentLinks,
  saveDocument,
} from "@flux/core";
import {
  documentPath,
  readDocument,
  readTemplate,
  writeDocument,
} from "../storage/document-files.ts";
import { type Draft, discardDraft, openDraft, readDraft } from "../storage/drafts.ts";
import {
  type Context,
  findCompany,
  locateEpic,
  locateEpicForWrite,
  locateRelease,
  locateReleaseForWrite,
  notFound,
  type Recorder,
  requireOwnSession,
  type Scope,
  type WriteScope,
  write,
} from "./context.ts";
import { loadRelease, nextActionsOf, nextReleaseActionsOf } from "./snapshots.ts";

type SavedDocument = { document: DocumentMeta; version: number };
type SavedInEpic = SavedDocument & { nextActions: Action[] };
export type OpenedDraft = {
  path: string;
  draft: string;
  from: "rascunho" | "versao" | "modelo";
  saveCommand: string;
};
type BodyInput = Partial<
  Pick<InputOf<typeof documentInputSchema>, "content" | "contentBase64" | "draft" | "fileName">
>;

export function listDocuments(ctx: Context, scope: Scope, epicKey: string): Result<DocumentMeta[]> {
  const located = locateEpic(ctx, scope, epicKey);
  if (!located.ok) return located;
  return ok(ctx.store.documents.ofEpic(located.value.company.id, epicKey));
}

export function listCompanyDocuments(ctx: Context, companyId: string): Result<DocumentMeta[]> {
  const company = findCompany(ctx, companyId);
  return company.ok ? ok(ctx.store.documents.ofCompany(companyId)) : company;
}

export function listReleaseDocuments(
  ctx: Context,
  scope: Scope,
  releaseKey: string,
): Result<DocumentMeta[]> {
  const located = locateRelease(ctx, scope, releaseKey);
  if (!located.ok) return located;
  return ok(ctx.store.documents.ofRelease(located.value.company.id, releaseKey));
}

type OwnerOf = () => Result<DocumentOwner>;

const epicOwner =
  (ctx: Context, scope: WriteScope, epicKey: string) =>
  (): Result<Extract<DocumentOwner, { kind: "epico" }>> => {
    const located = locateEpicForWrite(ctx, scope, epicKey);
    if (!located.ok) return located;
    const { company, item: epic } = located.value;
    return ok({ kind: "epico", epic, tasks: ctx.store.tasks.ofEpic(company.id, epicKey) });
  };

const releaseOwner =
  (ctx: Context, scope: WriteScope, releaseKey: string): OwnerOf =>
  () => {
    const located = locateReleaseForWrite(ctx, scope, releaseKey);
    return located.ok ? ok({ kind: "lote", release: located.value.item }) : located;
  };

const companyOwner =
  (ctx: Context, scope: WriteScope, companyId: string): OwnerOf =>
  () => {
    const company = findCompany(ctx, companyId);
    if (!company.ok) return company;
    const own = requireOwnSession(ctx, scope.actor, companyId);
    return own.ok ? ok({ kind: "empresa", company: company.value }) : own;
  };

function documentsOf({ store }: Context, owner: DocumentOwner): DocumentMeta[] {
  if (owner.kind === "empresa") return store.documents.ofCompany(owner.company.id);
  if (owner.kind === "epico") return store.documents.ofEpic(owner.epic.companyId, owner.epic.key);
  return store.documents.ofRelease(owner.release.companyId, owner.release.key);
}

type NewDocumentState = { owner: DocumentOwner; documents: DocumentMeta[]; id: string };

type Decided = { change: DocumentChange; body: DocumentBody };

function decide(
  ctx: Context,
  owner: DocumentOwner,
  body: DocumentBody,
  rule: (state: NewDocumentState) => Result<DocumentChange>,
): Result<Decided> {
  const change = rule({ owner, documents: documentsOf(ctx, owner), id: randomUUID() });
  return change.ok ? ok({ change: change.value, body }) : change;
}

function keep(ctx: Context, record: Recorder, { change, body }: Decided): SavedDocument {
  const { document, version, events } = change;
  ctx.store.documents.save(document);
  record(document.companyId, events);
  writeDocument(ctx.home, document, version, body.kind === "texto" ? body.text : body.data);
  return { document, version };
}

function store(
  ctx: Context,
  record: Recorder,
  owner: DocumentOwner,
  body: DocumentBody,
  rule: (state: NewDocumentState) => Result<DocumentChange>,
): Result<SavedDocument> {
  const decided = decide(ctx, owner, body, rule);
  return decided.ok ? ok(keep(ctx, record, decided.value)) : decided;
}

const textBody = (text: string): DocumentBody => ({
  kind: "texto",
  text,
  bytes: Buffer.byteLength(text),
});

function readBody(
  ctx: Context,
  { actor }: WriteScope,
  { content = "", contentBase64, draft, fileName }: BodyInput,
): Result<{ body: DocumentBody; draft: Draft | null }> {
  if (draft !== undefined) {
    if (actor.kind !== "sessao") {
      return refuse(
        "rascunho_so_da_sessao",
        "Rascunho pertence a uma conversa do Claude Code.",
        "escreva o texto na tela, ou grave da própria conversa: flux doc gravar EP-n tipo",
      );
    }
    const read = readDraft(ctx.home, actor.sessionId, draft);
    return read.ok ? ok({ body: textBody(read.value.text), draft: read.value }) : read;
  }
  if (fileName === undefined) return ok({ body: textBody(content), draft: null });
  const data = Buffer.from(
    contentBase64 ?? content,
    contentBase64 === undefined ? "utf8" : "base64",
  );
  if (contentBase64 !== undefined && data.toString("base64") !== contentBase64) {
    return refuse(
      "dados_invalidos",
      "contentBase64 não está em base64.",
      "envie o arquivo pelo comando: flux doc anexar EP-n --arquivo caminho",
    );
  }
  return ok({ body: { kind: "arquivo", name: fileName, data }, draft: null });
}

function save(
  ctx: Context,
  scope: WriteScope,
  ownerOf: OwnerOf,
  input: DocumentRequest & BodyInput & { description?: string | undefined },
): Result<SavedDocument & { owner: DocumentOwner }> {
  const read = readBody(ctx, scope, input);
  if (!read.ok) return read;
  const { body, draft } = read.value;
  const saved = write(ctx, (record) => {
    const owner = ownerOf();
    if (!owner.ok) return owner;
    const stored = store(ctx, record, owner.value, body, (state) =>
      saveDocument(state, { ...input, body }, scope.actor, ctx.now()),
    );
    return stored.ok ? ok({ ...stored.value, owner: owner.value }) : stored;
  });
  if (saved.ok && draft) discardDraft(draft);
  return saved;
}

const withNextActions = (ctx: Context, saved: SavedDocument, epic: Epic): SavedInEpic => ({
  ...saved,
  nextActions: nextActionsOf(ctx, epic),
});

export function addDocument(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  input: InputOf<typeof documentInputSchema>,
): Result<SavedInEpic> {
  const saved = save(ctx, scope, epicOwner(ctx, scope, epicKey), input);
  if (!saved.ok) return saved;
  const { owner, ...document } = saved.value;
  return ok(withNextActions(ctx, document, (owner as { epic: Epic }).epic));
}

export function addReleaseDocument(
  ctx: Context,
  scope: WriteScope,
  releaseKey: string,
  input: InputOf<typeof documentInputSchema>,
): Result<SavedInEpic> {
  const saved = save(ctx, scope, releaseOwner(ctx, scope, releaseKey), input);
  if (!saved.ok) return saved;
  const { owner, ...document } = saved.value;
  const release = loadRelease(ctx, (owner as { release: Release }).release);
  return ok({ ...document, nextActions: nextReleaseActionsOf(ctx, release) });
}

export function addCompanyDocument(
  ctx: Context,
  scope: WriteScope,
  companyId: string,
  input: InputOf<typeof companyDocumentInputSchema>,
): Result<SavedDocument> {
  const saved = save(ctx, scope, companyOwner(ctx, scope, companyId), input);
  if (!saved.ok) return saved;
  const { document, version } = saved.value;
  return ok({ document, version });
}

export function addInitialDocuments(
  ctx: Context,
  record: Recorder,
  { actor }: WriteScope,
  company: Company,
  texts: { overview: string; rules: string },
): Result<true> {
  const accepted: Decided[] = [];
  for (const { type, text } of initialCompanyDocuments(texts, readTemplate("guia-testes"))) {
    const body = textBody(text);
    const decided = decide(ctx, { kind: "empresa", company }, body, (state) =>
      saveDocument(state, { type, body }, actor, ctx.now()),
    );
    if (!decided.ok) return decided;
    accepted.push(decided.value);
  }
  for (const decided of accepted) keep(ctx, record, decided);
  return ok(true);
}

export type ReferenceFile = { name: string; description: string; data: Uint8Array };

export function addReferences(
  ctx: Context,
  record: Recorder,
  { actor }: WriteScope,
  epic: Epic,
  files: readonly ReferenceFile[],
): Result<DocumentMeta[]> {
  const owner: DocumentOwner = { kind: "epico", epic, tasks: [] };
  const accepted: Decided[] = [];
  for (const file of files) {
    const decided = decide(ctx, owner, { kind: "arquivo", ...file }, (state) => {
      const documents = [...state.documents, ...accepted.map(({ change }) => change.document)];
      return addReference({ ...state, documents }, file, actor, ctx.now());
    });
    if (!decided.ok) return decided;
    accepted.push(decided.value);
  }
  return ok(accepted.map((decided) => keep(ctx, record, decided).document));
}

export function uploadReference(
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  file: ReferenceFile,
): Result<SavedInEpic> {
  return write(ctx, (record) => {
    const owner = epicOwner(ctx, scope, epicKey)();
    if (!owner.ok) return owner;
    const saved = store(ctx, record, owner.value, { kind: "arquivo", ...file }, (state) =>
      addReference(state, file, scope.actor, ctx.now()),
    );
    return saved.ok ? ok(withNextActions(ctx, saved.value, owner.value.epic)) : saved;
  });
}

function startDraft(
  ctx: Context,
  { actor }: WriteScope,
  ownerOf: OwnerOf,
  request: DocumentRequest,
): Result<OpenedDraft> {
  const owner = ownerOf();
  if (!owner.ok) return owner;
  const state = { owner: owner.value, documents: documentsOf(ctx, owner.value) };
  const planned: Result<DocumentDraft> = draftDocument(state, request, actor);
  if (!planned.ok) return planned;
  const { existing, name, saveCommand } = planned.value;
  const last = existing?.versions.at(-1);
  const opened = openDraft(ctx.home, actor.kind === "sessao" ? actor.sessionId : "", name, () =>
    existing && last
      ? readDocument(ctx.home, existing, last.n).toString("utf8")
      : readTemplate(request.type),
  );
  if (!opened.ok) return opened;
  const { path, created } = opened.value;
  const from = created ? (last ? "versao" : "modelo") : "rascunho";
  return ok({ path, draft: name, from, saveCommand });
}

export const startEpicDraft = (
  ctx: Context,
  scope: WriteScope,
  epicKey: string,
  request: DocumentRequest,
): Result<OpenedDraft> => startDraft(ctx, scope, epicOwner(ctx, scope, epicKey), request);

export const startReleaseDraft = (
  ctx: Context,
  scope: WriteScope,
  releaseKey: string,
  request: DocumentRequest,
): Result<OpenedDraft> => startDraft(ctx, scope, releaseOwner(ctx, scope, releaseKey), request);

export const startCompanyDraft = (
  ctx: Context,
  scope: WriteScope,
  companyId: string,
  request: DocumentRequest,
): Result<OpenedDraft> => startDraft(ctx, scope, companyOwner(ctx, scope, companyId), request);

export type DocumentRef = { id: string; epicKey?: string | undefined };

function findDocument(
  { store }: Context,
  { actor, companyId }: Scope,
  { id, epicKey }: DocumentRef,
): Result<DocumentMeta> {
  const document = store.documents.find(id);
  const reader =
    companyId ??
    (actor?.kind === "sessao" ? store.sessions.find(actor.sessionId)?.companyId : undefined);
  const isReachable =
    (reader === undefined || document?.companyId === reader) &&
    (epicKey === undefined || document?.epicKey === epicKey);
  return document && isReachable
    ? ok(document)
    : notFound(`Documento ${id}`, "veja a lista: flux doc listar EP-n");
}

function changeReference(
  ctx: Context,
  scope: WriteScope,
  id: string,
  rule: (document: DocumentMeta) => Result<{ document: DocumentMeta; events: NewEvent[] }>,
  apply: (document: DocumentMeta) => void,
): Result<{ document: DocumentMeta; changed: boolean }> {
  return write(ctx, (record) => {
    const found = findDocument(ctx, scope, { id });
    if (!found.ok) return found;
    const change = rule(found.value);
    if (!change.ok) return change;
    const { document, events } = change.value;
    if (events.length > 0) apply(document);
    record(document.companyId, events);
    return ok({ document, changed: events.length > 0 });
  });
}

export const editReference = (
  ctx: Context,
  scope: WriteScope,
  id: string,
  edit: InputOf<typeof referenceEditSchema>,
) =>
  changeReference(
    ctx,
    scope,
    id,
    (document) => describeReference(document, edit, scope.actor, ctx.now()),
    (document) => ctx.store.documents.save(document),
  );

export const discardReference = (ctx: Context, scope: WriteScope, id: string) =>
  changeReference(
    ctx,
    scope,
    id,
    (document) => removeReference(document, scope.actor, ctx.now()),
    (document) => ctx.store.documents.remove(document.id, ctx.now()),
  );

export function viewDocument(
  ctx: Context,
  scope: Scope,
  ref: DocumentRef,
): Result<DocumentMeta & { path: string }> {
  const found = findDocument(ctx, scope, ref);
  if (!found.ok) return found;
  const document = found.value;
  const last = document.versions.at(-1)?.n ?? 1;
  return ok({ ...document, path: documentPath(ctx.home, document, last) });
}

export function readContent(
  ctx: Context,
  scope: Scope,
  ref: DocumentRef,
  { version: wanted, links }: { version: string | undefined; links: boolean },
): Result<{ document: DocumentMeta; content: Buffer }> {
  const found = findDocument(ctx, scope, ref);
  if (!found.ok) return found;
  const document = found.value;
  const version =
    wanted === undefined
      ? document.versions.at(-1)
      : document.versions.find(({ n }) => String(n) === wanted);
  if (!version) {
    return notFound(
      `Versão ${wanted ?? ""} de ${document.title}`,
      "veja as versões do documento na tela ou leia a última: flux doc ler EP-n tipo",
    );
  }
  const content = readDocument(ctx.home, document, version.n);
  if (!links || document.extension !== "md") return ok({ document, content });
  const resolved = rewriteDocumentLinks(
    content.toString("utf8"),
    document,
    ctx.store.documents.allOf(document.companyId),
    (target) => `/api/documentos/${target.id}/conteudo`,
  );
  return ok({ document, content: Buffer.from(resolved) });
}
