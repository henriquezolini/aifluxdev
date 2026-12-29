import { z } from "zod";
import { slugSchema, timestampSchema } from "./shared.ts";

export const ORACLE_STATUSES = [
  "analisando",
  "respondida",
  "falhou",
  "parada",
  "interrompida",
] as const;
export const ORACLE_VERDICTS = [
  "viavel",
  "com-ajustes",
  "nao-recomendado",
  "faltam-informacoes",
] as const;

export const oracleConversationSchema = z.object({
  id: z.uuid(),
  companyId: slugSchema,
  title: z.string().min(1),
  status: z.enum(ORACLE_STATUSES),
  verdict: z.enum(ORACLE_VERDICTS).nullable(),
  failure: z.object({ message: z.string().min(1), next: z.string().min(1) }).nullable(),
  sessionId: z.uuid().nullable(),
  previousCostUsd: z.number().min(0),
  sessionCostUsd: z.number().min(0),
  pid: z.int().nullable(),
  startedAt: timestampSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export const oracleMessageSchema = z.object({
  id: z.int().min(1),
  conversationId: z.uuid(),
  author: z.enum(["voce", "oraculo"]),
  text: z.string().min(1),
  attachments: z.array(z.string().min(1)),
  durationMs: z.int().min(0).nullable(),
  filesRead: z.int().min(0).nullable(),
  createdAt: timestampSchema,
});

export type OracleStatus = (typeof ORACLE_STATUSES)[number];
export type OracleVerdict = (typeof ORACLE_VERDICTS)[number];
export type OracleConversation = z.infer<typeof oracleConversationSchema>;
export type OracleFailure = NonNullable<OracleConversation["failure"]>;
export type OracleMessage = z.infer<typeof oracleMessageSchema>;
export type NewOracleMessage = Omit<OracleMessage, "id">;
