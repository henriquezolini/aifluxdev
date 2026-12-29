import type { ExitCode, Stop } from "../stop.ts";
import { EXIT } from "../stop.ts";

export type Answer = { data: unknown; lines: readonly string[]; next: string; anyLength?: true };
export type RawAnswer = { raw: string };
export type Output = { code: ExitCode; text: string };

export const MAX_LINES = 15;
const MAX_BODY = MAX_LINES - 2;

export function oneLine(text: string, limit = 200): string {
  const flat = text.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

const page = (lines: readonly string[], next: string): string =>
  [...lines, "", `Próximo: ${oneLine(next, 2000)}`].join("\n");

const asJson = (data: unknown): string => JSON.stringify(data, null, 2);

function shorten(lines: readonly string[]): readonly string[] {
  if (lines.length <= MAX_BODY) return lines;
  const kept = lines.slice(0, MAX_BODY - 1);
  return [...kept, `… e mais ${lines.length - kept.length} linhas. Tudo: repita com --json`];
}

export function showAnswer(answer: Answer | RawAnswer, json: boolean): Output {
  if ("raw" in answer) return { code: EXIT.ok, text: answer.raw };
  const { data, lines, next, anyLength } = answer;
  if (json) return { code: EXIT.ok, text: asJson(data) };
  return { code: EXIT.ok, text: page(anyLength ? lines : shorten(lines), next) };
}

const PREFIXES = { 0: "", 1: "Recusado", 2: "Uso errado", 3: "Painel fora do ar" } as const;

export function showStop({ exitCode, code, message, next }: Stop, json: boolean): Output {
  if (json) return { code: exitCode, text: asJson({ code, message, next }) };
  return { code: exitCode, text: page([`${PREFIXES[exitCode]}: ${oneLine(message, 2000)}`], next) };
}
