import { z } from "zod";
import { epicKeySchema, taskKeySchema } from "./shared.ts";

export const BUG_ORIGINS = ["epico", "global"] as const;
export const BUG_CATEGORIES = ["bug", "seguranca"] as const;
export const REPRODUCED_VALUES = ["sim", "so_codigo", "nao_conferido"] as const;

export const bugOriginSchema = z.enum(BUG_ORIGINS);
export const bugCategorySchema = z.enum(BUG_CATEGORIES);
export const reproducedSchema = z.enum(REPRODUCED_VALUES);

export const bugFieldsSchema = z.object({
  origin: bugOriginSchema,
  category: bugCategorySchema,
  foundInEpicKey: epicKeySchema.nullable(),
  foundInTaskKey: taskKeySchema.nullable(),
  reproduced: reproducedSchema,
  severityConfirmed: z.boolean(),
  queued: z.boolean(),
  waitingOn: z.string().nullable(),
  group: z.string().min(1).nullable(),
});

export type BugOrigin = z.infer<typeof bugOriginSchema>;
export type BugCategory = z.infer<typeof bugCategorySchema>;
export type Reproduced = z.infer<typeof reproducedSchema>;
export type BugFields = z.infer<typeof bugFieldsSchema>;
