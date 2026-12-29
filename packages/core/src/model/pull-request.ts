import { z } from "zod";
import { prCommentSchema } from "./pr-comment.ts";
import {
  epicKeySchema,
  positiveIntSchema,
  releaseKeySchema,
  taskKeySchema,
  timestampSchema,
} from "./shared.ts";

export const PR_STATES = ["aberto", "mergeado", "em_producao", "fechado"] as const;
export const PR_CHECKS = ["passando", "falhando", "pendente", "desconhecido"] as const;
export const PR_REVIEW_STATES = [
  "aprovado",
  "mudancas_pedidas",
  "sem_revisao",
  "desconhecido",
] as const;

export const pullRequestSchema = z.object({
  id: z.string().min(1),
  epicKey: epicKeySchema.nullable(),
  releaseKey: releaseKeySchema.nullable(),
  taskKeys: z.array(taskKeySchema),
  repo: z.string().min(1),
  branch: z.string().min(1),
  baseBranch: z.string().min(1),
  url: z.url(),
  number: positiveIntSchema.nullable(),
  title: z.string().min(1),
  description: z.string(),
  state: z.enum(PR_STATES),
  checks: z.enum(PR_CHECKS),
  reviewState: z.enum(PR_REVIEW_STATES),
  hasConflict: z.boolean(),
  syncedAt: timestampSchema.nullable(),
  order: z.int().nullable(),
  requires: z.string().nullable(),
  comments: z.array(prCommentSchema),
});

export type PullRequest = z.infer<typeof pullRequestSchema>;
