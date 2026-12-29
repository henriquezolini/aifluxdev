import { z } from "zod";
import { epicKeySchema, pendencyKeySchema, timestampSchema } from "./shared.ts";

export const PENDENCY_KINDS = ["decisao", "dependencia", "pergunta"] as const;
export const PENDENCY_SCOPES = ["inicio", "tarefa", "publicacao", "subida", "nada"] as const;
export const PENDENCY_STATUSES = ["aberta", "resolvida"] as const;

export const pendencyScopeSchema = z.enum(PENDENCY_SCOPES);

export const pendencySchema = z.object({
  key: pendencyKeySchema,
  epicKey: epicKeySchema,
  kind: z.enum(PENDENCY_KINDS),
  title: z.string().min(1),
  detail: z.string(),
  options: z.array(z.string().min(1)),
  recommendation: z.string().nullable(),
  whoDecides: z.string().nullable(),
  blocks: z.object({
    scope: pendencyScopeSchema,
    ref: z.string().min(1).optional(),
    note: z.string().optional(),
  }),
  status: z.enum(PENDENCY_STATUSES),
  answer: z.string().nullable(),
  resolvedAt: timestampSchema.nullable(),
});

export type PendencyScope = z.infer<typeof pendencyScopeSchema>;
export type Pendency = z.infer<typeof pendencySchema>;
