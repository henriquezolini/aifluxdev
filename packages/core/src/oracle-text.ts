import type { OracleMessage, OracleVerdict } from "./model/oracle.ts";
import { plainWords, sectionsOf } from "./text.ts";

export const ORACLE_TITLE_LIMIT = 80;

export const ORACLE_VERDICT_LABELS: Record<OracleVerdict, string> = {
  viavel: "Viável",
  "com-ajustes": "Viável com ajustes",
  "nao-recomendado": "Não recomendado",
  "faltam-informacoes": "Faltam informações",
};

const VERDICT_LINE = /^\s*[*_#\s]*parecer\s*[*_]*\s*:\s*[*_]*\s*([^\n*_]+?)[*_\s.]*(?:\n|$)/i;

export function readOracleVerdict(text: string): { verdict: OracleVerdict | null; body: string } {
  const line = VERDICT_LINE.exec(text);
  const written = plainWords(line?.[1] ?? "");
  const found = Object.entries(ORACLE_VERDICT_LABELS).find(
    ([, label]) => plainWords(label) === written,
  );
  if (!line || !found) return { verdict: null, body: text };
  return { verdict: found[0] as OracleVerdict, body: text.slice(line[0].length).trim() };
}

function shortened(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).replace(/\s+\S*$/, "")}…`;
}

export const ORACLE_LEADS = {
  ideia: "Quero validar esta ideia:",
  mudanca: "Quero mudar:",
  funcionamento: "Explique como funciona hoje:",
  comparacao: "Preciso resolver:",
} as const;

function withoutLead(line: string): string {
  const lead = Object.values(ORACLE_LEADS).find((known) => line.startsWith(known));
  const rest = lead ? line.slice(lead.length).trim() : "";
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : line;
}

export function oracleTitle(text: string): string {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/^(?:[#>*\-\s]|\d+[.)]\s)+/, "").replace(/[;,\s]+$/, ""))
    .filter(Boolean);
  const first = lines.find((line) => !line.endsWith(":")) ?? lines[0] ?? "Nova conversa";
  return shortened(withoutLead(first), ORACLE_TITLE_LIMIT);
}

export type OraclePrompt = {
  context: string;
  text: string;
  attachments: readonly string[];
  historyPath: string | null;
};

const block = (name: string, text: string): string =>
  `<${name}>\n${text.replaceAll(`</${name}>`, `< /${name}>`)}\n</${name}>`;

const pathList = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join("\n");

export function oraclePrompt({ context, text, attachments, historyPath }: OraclePrompt): string {
  return [
    block("contexto_do_painel", context),
    ...(historyPath
      ? [
          block(
            "historico",
            `Esta conversa continua uma anterior. Leia ${historyPath} antes de responder.`,
          ),
        ]
      : []),
    ...(attachments.length > 0
      ? [block("anexos", `Leia todos antes de responder:\n${pathList(attachments)}`)]
      : []),
    block("mensagem", text),
  ].join("\n\n");
}

export const oracleHistory = (
  messages: readonly Pick<OracleMessage, "author" | "text">[],
): string =>
  messages
    .map(({ author, text }) => `# ${author === "voce" ? "Pergunta" : "Resposta"}\n\n${text}\n`)
    .join("\n");

export type EpicFromOracle = { title: string; objective: string };

export function epicFromOracle(
  answer: string,
  { title, link }: { title: string; link: string },
): EpicFromOracle {
  const { lead, sections } = sectionsOf(readOracleVerdict(answer).body);
  const advice = sections.find(({ heading }) => plainWords(heading).startsWith("recomendac"));
  const parts = [lead, advice?.body].filter((part) => part?.trim());
  const summary = parts.length > 0 ? parts.join("\n\n") : (sections[0]?.body ?? "");
  return {
    title,
    objective: `${summary.trim()}\n\nAnálise completa: [conversa com o Oráculo](${link})`,
  };
}
