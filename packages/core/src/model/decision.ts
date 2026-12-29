import { z } from "zod";
import { decisionKeySchema, epicKeySchema, pendencyKeySchema, timestampSchema } from "./shared.ts";

export const DECISION_SOURCES = ["voce", "sessao", "pendencia"] as const;

export const decisionSchema = z.object({
  key: decisionKeySchema,
  epicKey: epicKeySchema,
  text: z.string().min(1),
  decidedAt: timestampSchema,
  source: z.enum(DECISION_SOURCES),
  pendencyKey: pendencyKeySchema.nullable(),
});

export type Decision = z.infer<typeof decisionSchema>;
