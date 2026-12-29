import { newEvent } from "./changes.ts";
import { type DraftRequest, documentPlace, draftNameOf } from "./document-names.ts";
import { DOC_SPECS, validateDocument } from "./documents.ts";
import { baseNameOf, type FileKind, identifyFile, requireSize } from "./file-formats.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import type { Actor } from "./model/actor.ts";
import type { Company } from "./model/company.ts";
import type { DocType, DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { Release } from "./model/release.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { type OperationName, requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";

export type DocumentOwner =
  | { kind: "epico"; epic: Epic; tasks: Task[] }
  | { kind: "lote"; release: Release }
  | { kind: "empresa"; company: Company };
export type DocumentRequest = DraftRequest;
export type DocumentBody =
  | { kind: "texto"; text: string; bytes: number }
  | { kind: "arquivo"; name: string; data: Uint8Array };
export type DocumentInput = DocumentRequest & {
  description?: string | undefined;
  body: DocumentBody;
};
export type DocumentState = { owner: DocumentOwner; documents: DocumentMeta[] };
export type DocumentChange = { document: DocumentMeta; version: number; events: NewEvent[] };
export type DocumentDraft = { existing: DocumentMeta | null; name: string; saveCommand: string };

type Home = Pick<DocumentMeta, "companyId" | "epicKey" | "releaseKey" | "phase" | "round">;
type Found = { home: Home; ref: string; taskKey: string | null; existing: DocumentMeta | null };

function homeOf(owner: DocumentOwner): Home {
  if (owner.kind === "empresa") {
    const { id: companyId } = owner.company;
    return { companyId, epicKey: null, releaseKey: null, phase: null, round: null };
  }
  if (owner.kind === "lote") {
    const { companyId, key: releaseKey } = owner.release;
    return { companyId, epicKey: null, releaseKey, phase: null, round: null };
  }
  const { companyId, key, kind, phase, round } = owner.epic;
  const isGlobal = kind === "global";
  return { companyId, epicKey: key, releaseKey: null, phase: isGlobal ? null : phase, round };
}

function refOf(owner: DocumentOwner): string {
  if (owner.kind === "empresa") return owner.company.name;
  return owner.kind === "lote" ? owner.release.key : owner.epic.key;
}

function requirePlace(owner: DocumentOwner, type: DocType, taskKey: string | null): Result<true> {
  const { label, maxPerEpic } = DOC_SPECS[type];
  const isOfCompany = maxPerEpic === 0;
  if (owner.kind === "empresa") {
    if (isOfCompany) return ok(true);
    return refuse(
      "documento_do_epico",
      `${label} é documento de um épico, não da empresa.`,
      `grave no épico: flux doc gravar EP-n ${type}`,
    );
  }
  if (isOfCompany) {
    return refuse(
      "documento_da_empresa",
      `${label} é documento da empresa, não de um épico.`,
      `grave na empresa: flux doc empresa gravar ${type}`,
    );
  }
  if (owner.kind === "lote") {
    if (type === "pedido-aprovacao" && taskKey === null) return ok(true);
    return refuse(
      "documento_fora_do_lote",
      `O lote ${owner.release.key} só tem o documento ${DOC_SPECS["pedido-aprovacao"].label}.`,
      `os outros documentos são de cada bug: flux doc gravar ${GLOBAL_EPIC_KEY} ${type} --tarefa B-n`,
    );
  }
  const { epic, tasks } = owner;
  if (taskKey !== null && !tasks.some((task) => task.key === taskKey)) {
    return refuse(
      "tarefa_de_outro_epico",
      `${taskKey} não é de ${epic.key}.`,
      `veja as tarefas: flux tarefa listar ${epic.key}`,
    );
  }
  if (epic.kind === "global" && type === "roteiro-deploy" && taskKey === null) {
    return refuse(
      "tarefa_obrigatoria",
      "O roteiro de deploy de Bugs globais é de um bug.",
      `informe o bug: flux doc gravar ${epic.key} ${type} --tarefa B-n`,
    );
  }
  return ok(true);
}

function findDocument(
  operation: OperationName,
  { owner, documents }: DocumentState,
  request: DocumentRequest & { title: string },
  actor: Actor,
): Result<Found> {
  const { type, title, taskKey = null } = request;
  const home = homeOf(owner);
  const ref = refOf(owner);
  const allowed = requireOperator(operation, actor, ref);
  if (!allowed.ok) return allowed;
  const placed = requirePlace(owner, type, taskKey);
  if (!placed.ok) return placed;
  const byRound = type === "conferencia";
  const existing = documents.find(
    (document) =>
      document.epicKey === home.epicKey &&
      document.releaseKey === home.releaseKey &&
      document.type === type &&
      document.taskKey === taskKey &&
      (!byRound || document.round === home.round) &&
      (byRound || !DOC_SPECS[type].multiple || document.title === title),
  );
  return ok({ home, ref, taskKey, existing: existing ?? null });
}

function identifyBody(type: DocType, body: DocumentBody, ref: string): Result<FileKind> {
  const sized =
    body.kind === "texto" ? requireSize(body.bytes) : requireSize(body.data.length, body.name);
  if (!sized.ok) return sized;
  if (body.kind === "texto") {
    const valid = validateDocument(type, body.text, ref);
    return valid.ok ? ok({ extension: "md", mime: "text/markdown" }) : valid;
  }
  if (type === "anexo" || type === "referencia") return identifyFile(type, body.name, body.data);
  return refuse(
    "arquivo_nao_aceito",
    `${DOC_SPECS[type].label} é um documento de texto e não aceita arquivo.`,
    `grave o texto: flux doc gravar ${ref} ${type}. Arquivo entra como anexo: flux doc anexar ${ref}`,
  );
}

export function saveDocument(
  state: DocumentState & { id: string },
  input: DocumentInput,
  actor: Actor,
  now: Timestamp,
): Result<DocumentChange> {
  const { type, body } = input;
  const spec = DOC_SPECS[type];
  const written = input.title?.trim() ?? "";
  const title = written || (body.kind === "arquivo" ? baseNameOf(body.name) : "") || spec.label;
  const found = findDocument("saveDocument", state, { ...input, title }, actor);
  if (!found.ok) return found;
  const { home, ref, taskKey, existing } = found.value;
  const file = identifyBody(type, body, ref);
  if (!file.ok) return file;
  const { extension, mime } = file.value;
  if (existing && existing.extension !== extension) {
    return refuse(
      "formato_diferente",
      `${existing.title} já existe como .${existing.extension} e não recebe versão .${extension}.`,
      `use outro título: flux doc anexar ${ref} --arquivo caminho --titulo "outro título"`,
    );
  }

  const last = existing?.versions.at(-1)?.n ?? 0;
  const version = last + 1;
  const bytes = body.kind === "texto" ? body.bytes : body.data.length;
  const document: DocumentMeta = {
    ...(existing ?? {
      id: state.id,
      ...home,
      taskKey,
      type,
      deliveredToSessionAt: null,
      mime,
      extension,
    }),
    title: existing && !written ? existing.title : title,
    description: input.description ?? existing?.description ?? "",
    versions: [...(existing?.versions ?? []), { n: version, createdAt: now, actor, bytes }],
  };
  const place = home.releaseKey === null ? {} : { releaseKey: home.releaseKey };
  return ok({
    document,
    version,
    events: [
      newEvent(
        {
          type: "documento_gravado",
          summary: `${home.releaseKey === null ? "" : `${home.releaseKey}: `}${document.title} gravado, versão ${version}`,
          epicKey: home.releaseKey === null ? home.epicKey : GLOBAL_EPIC_KEY,
          taskKey,
          before: existing ? { ...place, documentId: document.id, version: last } : null,
          after: { ...place, documentId: document.id, type, version },
        },
        actor,
        now,
      ),
    ],
  });
}

function freeTitle(name: string, documents: readonly DocumentMeta[]): string {
  const taken = new Set(
    documents.filter(({ type }) => type === "referencia").map(({ title }) => title),
  );
  const [, stem = name, extension = ""] = /^(.+?)(\.[^.]*)?$/.exec(name) ?? [];
  let title = name;
  for (let n = 2; taken.has(title); n++) title = `${stem} (${n})${extension}`;
  return title;
}

export function addReference(
  state: DocumentState & { id: string },
  file: { name: string; data: Uint8Array; description: string },
  actor: Actor,
  now: Timestamp,
): Result<DocumentChange> {
  const name = baseNameOf(file.name);
  if (!name) {
    return refuse(
      "dados_invalidos",
      "O arquivo enviado não tem um nome que possa ser usado.",
      "dê um nome ao arquivo, com a extensão, e envie de novo na tela.",
    );
  }
  return saveDocument(
    state,
    {
      type: "referencia",
      title: freeTitle(name, state.documents),
      description: file.description,
      body: { kind: "arquivo", name, data: file.data },
    },
    actor,
    now,
  );
}

export const isNewReference = ({
  type,
  deliveredToSessionAt,
}: Pick<DocumentMeta, "type" | "deliveredToSessionAt">): boolean =>
  type === "referencia" && deliveredToSessionAt === null;

function requireReference(
  operation: "describeReference" | "removeReference",
  document: DocumentMeta,
  actor: Actor,
): Result<true> {
  const allowed = requireOperator(operation, actor, document.epicKey ?? document.companyId);
  if (!allowed.ok) return allowed;
  if (document.type === "referencia") return ok(true);
  return refuse(
    "so_referencia",
    `${document.title} é ${DOC_SPECS[document.type].label}, e só referência é editada ou removida.`,
    `peça a mudança no Claude Code: /flux:mudar ${document.epicKey ?? ""}`.trim(),
  );
}

export function describeReference(
  document: DocumentMeta,
  { description }: { description: string },
  actor: Actor,
  now: Timestamp,
): Result<{ document: DocumentMeta; events: NewEvent[] }> {
  const allowed = requireReference("describeReference", document, actor);
  if (!allowed.ok) return allowed;
  if (document.description === description) return ok({ document, events: [] });
  const { id, epicKey, taskKey, title } = document;
  return ok({
    document: { ...document, description },
    events: [
      newEvent(
        {
          type: "referencia_descrita",
          summary: description
            ? `${title}: a descrição agora é "${description}"`
            : `${title} ficou sem descrição`,
          epicKey,
          taskKey,
          before: { documentId: id, description: document.description },
          after: { documentId: id, description },
        },
        actor,
        now,
      ),
    ],
  });
}

export function removeReference(
  document: DocumentMeta,
  actor: Actor,
  now: Timestamp,
): Result<{ document: DocumentMeta; events: NewEvent[] }> {
  const allowed = requireReference("removeReference", document, actor);
  if (!allowed.ok) return allowed;
  const { id, epicKey, taskKey, title, description } = document;
  return ok({
    document,
    events: [
      newEvent(
        {
          type: "referencia_removida",
          summary: `${title} removida das referências`,
          epicKey,
          taskKey,
          before: { documentId: id, title, description },
          after: null,
        },
        actor,
        now,
      ),
    ],
  });
}

export function draftDocument(
  state: DocumentState,
  request: DocumentRequest,
  actor: Actor,
): Result<DocumentDraft> {
  const title = request.title?.trim() || DOC_SPECS[request.type].label;
  const found = findDocument("draftDocument", state, { ...request, title }, actor);
  if (!found.ok) return found;
  const { home, ref, taskKey, existing } = found.value;
  if (existing && existing.extension !== "md") {
    return refuse(
      "rascunho_so_de_texto",
      `${existing.title} é um arquivo .${existing.extension} e não tem rascunho.`,
      `envie o arquivo novo: flux doc anexar ${ref} --arquivo caminho --titulo "${existing.title}"`,
    );
  }
  const target = [
    ...(home.epicKey === null && home.releaseKey === null ? ["empresa gravar"] : [`gravar ${ref}`]),
    request.type,
    ...(taskKey === null ? [] : [`--tarefa ${taskKey}`]),
    ...(request.title?.trim() ? [`--titulo ${JSON.stringify(title)}`] : []),
  ].join(" ");
  return ok({
    existing,
    name: draftNameOf(documentPlace(home), { type: request.type, taskKey, title }),
    saveCommand: `flux doc ${target}`,
  });
}

export function pickDocument(
  documents: readonly DocumentMeta[],
  { type, title, taskKey }: DocumentRequest,
  ref: string,
): Result<DocumentMeta> {
  const wanted = title?.trim();
  const found = documents.filter(
    (document) =>
      document.type === type &&
      (taskKey ? document.taskKey === taskKey : wanted || document.taskKey === null) &&
      (!wanted || document.title === wanted),
  );
  const others = documents.filter((document) => document.type === type);
  const isAmbiguous = found.length > 1 && type !== "conferencia";
  const chosen = found.at(-1);
  if (chosen && !isAmbiguous) return ok(chosen);
  const { label } = DOC_SPECS[type];
  const command = ref === "" ? `flux doc empresa ler ${type}` : `flux doc ler ${ref} ${type}`;
  const describe = (document: DocumentMeta) =>
    `${document.title}${document.taskKey === null ? "" : ` (${document.taskKey})`}`;
  if (others.length > 0) {
    return refuse(
      "documento_nao_escolhido",
      `Há mais de um documento ${label}, ou nenhum como o pedido: ${others.map(describe).join("; ")}.`,
      `escolha um: ${command} --titulo "título", ou --tarefa T-n`,
    );
  }
  return refuse(
    "nao_encontrado",
    `${label} ainda não foi escrito${ref === "" ? "" : ` em ${ref}`}.`,
    ref === ""
      ? `escreva: flux doc empresa editar ${type}`
      : `escreva: flux doc editar ${ref} ${type}`,
  );
}
