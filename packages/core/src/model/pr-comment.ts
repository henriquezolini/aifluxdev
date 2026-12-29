import { z } from "zod";
import { taskKeySchema, timestampSchema } from "./shared.ts";

export const COMMENT_SOURCES = ["linha", "conversa", "revisao"] as const;
export const COMMENT_RESULTS = [
  "procede",
  "nao_procede",
  "duvida",
  "sem_resposta",
  "corrigido",
] as const;
export const COMMENT_STATUSES = ["proposta", "espera_correcao", "publicar", "encerrada"] as const;

export const commentIdSchema = z.string().regex(/^[lcr]\d+$/);
export const commentAnalysisSchema = z.object({
  result: z.enum(COMMENT_RESULTS),
  reason: z.string(),
  reply: z.string(),
  bugKey: taskKeySchema.nullable(),
  status: z.enum(COMMENT_STATUSES),
});
export const prCommentSchema = z.object({
  id: commentIdSchema,
  source: z.enum(COMMENT_SOURCES),
  replyTo: z.int().nullable(),
  author: z.string(),
  isBot: z.boolean(),
  body: z.string(),
  path: z.string().nullable(),
  line: z.int().nullable(),
  url: z.string(),
  createdAt: timestampSchema,
  analysis: commentAnalysisSchema.nullable(),
  note: z.string().nullable(),
});

export type CommentResult = (typeof COMMENT_RESULTS)[number];
export type CommentAnalysis = z.infer<typeof commentAnalysisSchema>;
export type PrComment = z.infer<typeof prCommentSchema>;
