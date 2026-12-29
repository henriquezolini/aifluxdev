import { z } from "zod";
import { requireYou } from "./actor-rules.ts";
import { newEvent } from "./changes.ts";
import {
  baseNameOf,
  extensionOf,
  identifyFile,
  isPlainText,
  requireSize,
  viewOf,
} from "./file-formats.ts";
import type { Actor } from "./model/actor.ts";
import type { Company } from "./model/company.ts";
import type { NewEvent } from "./model/event.ts";
import type { NewOracleMessage, OracleConversation, OracleFailure } from "./model/oracle.ts";
import type { Timestamp } from "./model/shared.ts";
import { MAX_ORACLE_ANALYSES, SECRET_PATHS } from "./oracle-policy.ts";
import { ORACLE_TITLE_LIMIT, oracleTitle, readOracleVerdict } from "./oracle-text.ts";
import type { OracleSummary } from "./replies.ts";
import { ok, type Result, refuse } from "./result.ts";

export const MAX_ORACLE_TEXT = 60_000;
export const MAX_ORACLE_ATTACHMENTS = 10;
export const oracleRenameSchema = z.object({ title: z.string() });

const PLACE = "Oráculo";

export type OracleAttachment = { name: string; data: Uint8Array };

const isSecretName = (name: string): boolean =>
  SECRET_PATHS.filter((path) => !path.includes("/")).some((path) => {
    const pattern = path.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*");
    return new RegExp(`^${pattern}$`, "i").test(name);
  });

export function requireOracleFile(name: string, bytes: number): Result<true> {
  if (isSecretName(name)) {
    return refuse(
      "anexo_secreto",
      `${name} parece guardar senha ou chave, e o Oráculo não lê segredos.`,
      "envie na tela só o trecho que importa, sem os valores.",
    );
  }
  if (extensionOf(name) === "xlsx") {
    return refuse(
      "formato_nao_aceito",
      `O Oráculo não lê ${name}: planilha do Excel não abre como texto.`,
      "exporte em CSV e envie de novo na tela.",
    );
  }
  return requireSize(bytes, name);
}

function requireOracleAttachment({ name, data }: OracleAttachment): Result<true> {
  const allowed = requireOracleFile(name, data.length);
  if (!allowed.ok) return allowed;
  const kind = identifyFile("anexo", name, data);
  if (!kind.ok) return kind;
  const isShown = ["imagem", "pdf"].includes(viewOf(kind.value.extension));
  if (isShown || isPlainText(data)) return ok(true);
  return refuse(
    "formato_nao_aceito",
    `O Oráculo não lê ${name}. Ele aceita imagem, PDF e arquivo de texto.`,
    "converta o arquivo e envie de novo na tela.",
  );
}

export function nameOracleAttachments(
  files: readonly OracleAttachment[],
  taken: readonly string[],
): Result<OracleAttachment[]> {
  if (files.length > MAX_ORACLE_ATTACHMENTS) {
    return refuse(
      "anexos_demais",
      `Cada mensagem leva até ${MAX_ORACLE_ATTACHMENTS} arquivos.`,
      "retire alguns na tela e envie o resto na mensagem seguinte.",
    );
  }
  const used = new Set(taken);
  const named: OracleAttachment[] = [];
  for (const { name: written, data } of files) {
    const name = baseNameOf(written) || "anexo.txt";
    const allowed = requireOracleAttachment({ name, data });
    if (!allowed.ok) return allowed;
    const [, stem = name, extension = ""] = /^(.+?)(\.[^.]+)?$/.exec(name) ?? [];
    let free = name;
    for (let n = 2; used.has(free); n++) free = `${stem}-${n}${extension}`;
    used.add(free);
    named.push({ name: free, data });
  }
  return ok(named);
}

export const requireOracleAuthor = (actor: Actor): Result<true> =>
  requireYou(actor, "Perguntar ao Oráculo", PLACE);

export type OracleQuestion = {
  company: Pick<Company, "id">;
  conversation: OracleConversation | null;
  analysing: number;
  text: string;
  attachments: readonly string[];
  newId: string;
};
export type OracleChange = {
  conversation: OracleConversation;
  message: NewOracleMessage | null;
  events: NewEvent[];
};

export function askOracle(
  { company, conversation, analysing, text, attachments, newId }: OracleQuestion,
  actor: Actor,
  now: Timestamp,
): Result<OracleChange> {
  const allowed = requireOracleAuthor(actor);
  if (!allowed.ok) return allowed;
  const written = text.trim();
  if (!written) {
    return refuse("texto_obrigatorio", "A mensagem está vazia.", "escreva a pergunta na tela.");
  }
  if (written.length > MAX_ORACLE_TEXT) {
    return refuse(
      "texto_longo",
      `A mensagem passa de ${MAX_ORACLE_TEXT.toLocaleString("pt-BR")} caracteres.`,
      "envie o texto longo como anexo na tela.",
    );
  }
  if (conversation?.status === "analisando") {
    return refuse(
      "oraculo_ocupado",
      "O Oráculo ainda está respondendo nesta conversa.",
      "espere a resposta ou pare a análise na tela.",
    );
  }
  if (analysing >= MAX_ORACLE_ANALYSES) {
    return refuse(
      "oraculo_cheio",
      `Já há ${MAX_ORACLE_ANALYSES} análises em andamento.`,
      "espere uma terminar ou pare uma delas na tela.",
    );
  }
  const base: OracleConversation = conversation ?? {
    id: newId,
    companyId: company.id,
    title: oracleTitle(written),
    status: "analisando",
    verdict: null,
    failure: null,
    sessionId: null,
    previousCostUsd: 0,
    sessionCostUsd: 0,
    pid: null,
    startedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const asked: OracleConversation = {
    ...base,
    status: "analisando",
    failure: null,
    startedAt: now,
    updatedAt: now,
  };
  const event = {
    type: conversation ? "oraculo_continuado" : "oraculo_perguntado",
    summary: conversation ? "Conversa com o Oráculo continuada" : "Pergunta feita ao Oráculo",
    after: { conversationId: asked.id },
  };
  return ok({
    conversation: asked,
    message: {
      conversationId: asked.id,
      author: "voce",
      text: written,
      attachments: [...attachments],
      durationMs: null,
      filesRead: null,
      createdAt: now,
    },
    events: [newEvent(event, actor, now)],
  });
}

export type OracleOutcome =
  | { kind: "respondida"; text: string; filesRead: number }
  | { kind: "falhou"; failure: OracleFailure }
  | { kind: "parada" }
  | { kind: "interrompida" };

export function finishOracle(
  conversation: OracleConversation,
  outcome: OracleOutcome,
  now: Timestamp,
): Pick<OracleChange, "conversation" | "message"> {
  if (conversation.status !== "analisando") return { conversation, message: null };
  const ended: OracleConversation = {
    ...conversation,
    status: outcome.kind,
    failure: outcome.kind === "falhou" ? outcome.failure : null,
    pid: null,
    updatedAt: now,
  };
  if (outcome.kind !== "respondida") return { conversation: ended, message: null };
  const { verdict } = readOracleVerdict(outcome.text);
  return {
    conversation: { ...ended, verdict: verdict ?? conversation.verdict },
    message: {
      conversationId: conversation.id,
      author: "oraculo",
      text: outcome.text,
      attachments: [],
      durationMs: Math.max(0, Date.parse(now) - Date.parse(conversation.startedAt)),
      filesRead: outcome.filesRead,
      createdAt: now,
    },
  };
}

export function requireOracleRunning(
  { status }: OracleConversation,
  actor: Actor,
  now: Timestamp,
): Result<NewEvent[]> {
  const allowed = requireYou(actor, "Parar a análise", PLACE);
  if (!allowed.ok) return allowed;
  if (status !== "analisando") {
    return refuse(
      "oraculo_parado",
      "Não há análise em andamento nesta conversa.",
      "envie uma mensagem na tela para continuar.",
    );
  }
  const event = { type: "oraculo_parado", summary: "Análise do Oráculo parada" };
  return ok([newEvent(event, actor, now)]);
}

export function renameOracle(
  conversation: OracleConversation,
  title: string,
  actor: Actor,
  now: Timestamp,
): Result<Pick<OracleChange, "conversation" | "events">> {
  const allowed = requireYou(actor, "Renomear a conversa", PLACE);
  if (!allowed.ok) return allowed;
  const written = title.replace(/\s+/g, " ").trim();
  if (!written || written.length > ORACLE_TITLE_LIMIT) {
    return refuse(
      "nome_invalido",
      `O nome precisa ter de 1 a ${ORACLE_TITLE_LIMIT} caracteres.`,
      "corrija o nome na tela.",
    );
  }
  const event = { type: "oraculo_renomeado", summary: "Conversa com o Oráculo renomeada" };
  return ok({
    conversation: { ...conversation, title: written },
    events: [newEvent(event, actor, now)],
  });
}

export function removeOracle(
  { id }: OracleConversation,
  actor: Actor,
  now: Timestamp,
): Result<NewEvent[]> {
  const allowed = requireYou(actor, "Excluir a conversa", PLACE);
  if (!allowed.ok) return allowed;
  const event = {
    type: "oraculo_excluido",
    summary: "Conversa com o Oráculo excluída",
    before: { conversationId: id },
  };
  return ok([newEvent(event, actor, now)]);
}

export const oracleSummary = ({
  id,
  title,
  status,
  verdict,
  startedAt,
  updatedAt,
  previousCostUsd,
  sessionCostUsd,
}: OracleConversation): OracleSummary => ({
  id,
  title,
  status,
  verdict,
  startedAt,
  updatedAt,
  costUsd: previousCostUsd + sessionCostUsd,
});
