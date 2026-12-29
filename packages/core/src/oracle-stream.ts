import type { OracleFailure } from "./model/oracle.ts";
import { excessOf, type OracleOpening } from "./oracle-policy.ts";

const TRAIL_LENGTH = 6;
const DETAIL_LIMIT = 400;

export type OracleProgress = {
  text: string;
  activity: string;
  trail: readonly string[];
  filesRead: number;
};
export type OracleResult = { isError: boolean; text: string; costUsd: number | null };
export type OracleReading = {
  progress: OracleProgress;
  sessionId: string | null;
  excess: readonly string[];
  apiError: string | null;
  lostSession: boolean;
  result: OracleResult | null;
};
export type OraclePlace = { path: string; name: string };

export const START_OF_READING: OracleReading = {
  progress: { text: "", activity: "Abrindo o Claude Code", trail: [], filesRead: 0 },
  sessionId: null,
  excess: [],
  apiError: null,
  lostSession: false,
  result: null,
};

type ToolUse = { type: "tool_use"; name: string; input: Record<string, unknown> };
type StreamLine = OracleOpening & {
  type?: string;
  subtype?: string;
  session_id?: string;
  event?: {
    type?: string;
    content_block?: { type?: string };
    delta?: { type?: string; text?: string };
  };
  message?: { content?: readonly { type?: string }[] };
  error?: unknown;
  attempt?: number;
  max_retries?: number;
  is_error?: boolean;
  result?: string;
  errors?: readonly string[];
  total_cost_usd?: number;
  startup_failure_reason?: string;
};

function placeOf(path: string, places: readonly OraclePlace[]): string {
  for (const { path: root, name } of places) {
    if (path === root) return name;
    if (path.startsWith(`${root}/`)) {
      const inside = path.slice(root.length + 1);
      return name ? `${name}: ${inside}` : inside;
    }
  }
  return path;
}

function describeUse({ name, input }: ToolUse, places: readonly OraclePlace[]): string {
  const at = (value: unknown) => (typeof value === "string" ? placeOf(value, places) : "");
  if (name === "Read") return `Lendo ${at(input.file_path)}`;
  const where = at(input.path);
  const inside = where ? ` em ${where}` : "";
  if (name === "Grep") return `Procurando "${String(input.pattern ?? "")}"${inside}`;
  if (name === "Glob") return `Listando ${at(input.pattern)}${inside}`;
  return `Usando ${name}`;
}

const isToolUse = (part: { type?: string }): part is ToolUse => part.type === "tool_use";

function withProgress(reading: OracleReading, change: Partial<OracleProgress>): OracleReading {
  return { ...reading, progress: { ...reading.progress, ...change } };
}

function readEvent(reading: OracleReading, event: NonNullable<StreamLine["event"]>): OracleReading {
  const { text } = reading.progress;
  if (event.type === "message_start") return withProgress(reading, { text: "" });
  if (event.type === "content_block_start") {
    if (event.content_block?.type === "thinking") {
      return withProgress(reading, { activity: "Pensando no que foi lido" });
    }
    if (event.content_block?.type === "text") {
      return withProgress(reading, { activity: "Escrevendo" });
    }
    return reading;
  }
  const { delta } = event;
  if (event.type !== "content_block_delta" || delta?.type !== "text_delta") return reading;
  return withProgress(reading, { text: text + (delta.text ?? "") });
}

function readToolUses(
  reading: OracleReading,
  uses: readonly ToolUse[],
  places: readonly OraclePlace[],
): OracleReading {
  if (uses.length === 0) return reading;
  const { trail, filesRead } = reading.progress;
  const steps = uses.map((use) => describeUse(use, places));
  return withProgress(reading, {
    text: "",
    activity: steps.at(-1) ?? "",
    trail: [...trail, ...steps].slice(-TRAIL_LENGTH),
    filesRead: filesRead + uses.filter(({ name }) => name === "Read").length,
  });
}

export function readOracleLine(
  reading: OracleReading,
  written: unknown,
  places: readonly OraclePlace[],
): OracleReading {
  if (typeof written !== "object" || written === null) return reading;
  const line = written as StreamLine;
  if (line.type === "stream_event" && line.event) return readEvent(reading, line.event);
  if (line.type === "assistant") {
    const apiError = typeof line.error === "string" ? line.error : reading.apiError;
    const uses = (line.message?.content ?? []).filter(isToolUse);
    return readToolUses({ ...reading, apiError }, uses, places);
  }
  if (line.type === "system" && line.subtype === "init") {
    return withProgress(
      { ...reading, sessionId: line.session_id ?? null, excess: excessOf(line) },
      { activity: "Entendendo a pergunta" },
    );
  }
  if (line.type === "system" && line.subtype === "api_retry") {
    const count = line.max_retries ? ` (${line.attempt} de ${line.max_retries})` : "";
    return withProgress(reading, { activity: `O serviço está ocupado. Tentando de novo${count}` });
  }
  if (line.type !== "result") return reading;
  return {
    ...reading,
    lostSession: line.startup_failure_reason === "resume_target_not_found",
    result: {
      isError: line.is_error === true,
      text: (line.result ?? line.errors?.join("\n") ?? "").trim(),
      costUsd: line.total_cost_usd ?? null,
    },
  };
}

export type OracleTrouble =
  | { kind: "ausente" }
  | { kind: "tempo"; minutes: number }
  | { kind: "excesso"; excess: readonly string[] }
  | { kind: "erro"; reading: Pick<OracleReading, "apiError" | "result">; output: string };

const AUTH = /not logged in|\/login|invalid api key|authentication|oauth/i;
const LIMIT = /hit your .*limit|usage limit|credit balance|spend limit|out of .*credits/i;
const BUSY = /overloaded|529|temporarily limiting/i;
const RESETS = /resets ([^\n·|]+)/i;
const REPEAT = "envie a mensagem de novo na tela.";

export function oracleFailure(trouble: OracleTrouble): OracleFailure {
  if (trouble.kind === "ausente") {
    return {
      message: "O Claude Code não foi encontrado nesta máquina.",
      next: "instale o Claude Code, confira com claude --version e envie a mensagem de novo na tela.",
    };
  }
  if (trouble.kind === "tempo") {
    return {
      message: `A análise passou de ${trouble.minutes} minutos e foi encerrada.`,
      next: "envie uma pergunta mais restrita na tela: um repositório ou um fluxo por vez.",
    };
  }
  if (trouble.kind === "excesso") {
    return {
      message: `A análise foi encerrada antes de começar: o Claude Code abriu com mais do que a leitura (${trouble.excess.join(", ")}).`,
      next: "confira se o Claude Code foi atualizado ou tem configuração da organização, e repita na tela.",
    };
  }
  const { reading, output } = trouble;
  const detail = (reading.result?.text || output).trim().slice(0, DETAIL_LIMIT);
  const kind = reading.apiError ?? "";
  if (LIMIT.test(detail) || kind === "billing_error") {
    const reset = RESETS.exec(detail)?.[1]?.trim();
    return {
      message: `O limite de uso da sua conta do Claude foi atingido${reset ? `. Volta em ${reset}` : ""}.`,
      next: "espere o limite voltar e envie a mensagem de novo na tela.",
    };
  }
  if (kind === "rate_limit" || kind === "overloaded" || BUSY.test(detail)) {
    return {
      message: "O serviço do Claude está ocupado agora.",
      next: `espere um pouco e ${REPEAT}`,
    };
  }
  if (kind === "authentication_failed" || kind === "oauth_org_not_allowed" || AUTH.test(detail)) {
    return {
      message: "O Claude Code está sem login.",
      next: "abra um terminal, digite claude, faça /login e envie a mensagem de novo na tela.",
    };
  }
  return {
    message: detail
      ? `O Claude Code terminou sem responder: ${detail}`
      : "O Claude Code terminou sem responder e não disse o motivo.",
    next: REPEAT,
  };
}
