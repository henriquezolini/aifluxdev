import { z } from "zod";
import {
  epicKeySchema,
  positiveIntSchema,
  releaseKeySchema,
  taskKeySchema,
  timestampSchema,
} from "./shared.ts";

export const DEPLOY_STEP_KINDS = ["preparo", "passo"] as const;

export const deployStepSchema = z.object({
  epicKey: epicKeySchema.nullable(),
  releaseKey: releaseKeySchema.nullable(),
  taskKey: taskKeySchema.nullable(),
  kind: z.enum(DEPLOY_STEP_KINDS),
  n: positiveIntSchema,
  title: z.string().min(1),
  doneAt: timestampSchema.nullable(),
  checkedAt: timestampSchema.nullable(),
  checkedBySessionId: z.string().min(1).nullable(),
  evidence: z.string().nullable(),
});

export type DeployStep = z.infer<typeof deployStepSchema>;
