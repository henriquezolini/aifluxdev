import { z } from "zod";
import { positiveIntSchema, timestampSchema } from "./shared.ts";

export const criterionSchema = z.object({
  n: positiveIntSchema,
  text: z.string().min(1),
  howToVerify: z.string().min(1),
  checked: z.boolean(),
  evidence: z.string().nullable(),
  checkedBySessionId: z.string().min(1).nullable(),
  checkedAt: timestampSchema.nullable(),
});

export const criterionInputSchema = z.object({
  text: z.string(),
  howToVerify: z.string().default(""),
});

export type Criterion = z.infer<typeof criterionSchema>;
export type CriterionInput = z.input<typeof criterionInputSchema>;
