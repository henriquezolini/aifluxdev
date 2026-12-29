import { ok, type Result, refuse } from "./result.ts";
import { plainWords } from "./text.ts";

export const MIN_EVIDENCE_LENGTH = 40;

export const GENERIC_EXPRESSIONS = [
  "sem problemas",
  "sem erros",
  "como esperado",
  "conforme esperado",
  "conforme o esperado",
  "tudo certo",
  "testado",
  "testada",
  "testei",
  "funciona",
  "funcionando",
  "funcionou",
  "passou",
  "passa",
  "passando",
  "feito",
  "pronto",
  "validado",
  "validada",
  "verificado",
  "verificada",
  "conferido",
  "conferida",
  "certo",
  "correto",
  "ok",
] as const;

const FILLER_WORDS = new Set(
  "a as e o os foi esta estao ja tudo todos todas muito bem agora que com isso aqui de do da em no na teste testes criterio".split(
    " ",
  ),
);

const GENERIC_PATTERN = new RegExp(`\\b(?:${GENERIC_EXPRESSIONS.join("|")})\\b`, "g");

export function isMeaningfulEvidence(text: string): boolean {
  if (text.trim().replace(/\s+/g, " ").length < MIN_EVIDENCE_LENGTH) return false;
  return plainWords(text)
    .replace(GENERIC_PATTERN, " ")
    .split(" ")
    .some((word) => word !== "" && !FILLER_WORDS.has(word));
}

export function requireEvidence(text: string, command: string): Result<string> {
  if (isMeaningfulEvidence(text)) return ok(text.trim());
  return refuse(
    "evidencia_insuficiente",
    `A evidência precisa de ao menos ${MIN_EVIDENCE_LENGTH} caracteres e não pode ser só uma expressão genérica.`,
    `diga o que foi executado e o que apareceu: ${command} "comando executado e resultado observado"`,
  );
}
