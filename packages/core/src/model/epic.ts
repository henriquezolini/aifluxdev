import { z } from "zod";
import { phaseSchema, phaseStateSchema, trackSchema } from "./phase.ts";
import { epicKeySchema, positiveIntSchema, slugSchema, timestampSchema } from "./shared.ts";

export const EPIC_KINDS = ["normal", "global"] as const;
export const VERDICTS = ["pode-subir", "ressalvas", "nao-pode"] as const;

export const verdictSchema = z.enum(VERDICTS);

export const branchHeadSchema = z.object({
  repo: z.string().min(1),
  branch: z.string().min(1),
  hash: z.string().min(1).nullable(),
});

export const epicSchema = z.object({
  key: epicKeySchema,
  companyId: slugSchema,
  kind: z.enum(EPIC_KINDS),
  title: z.string().min(1),
  code: z.string().min(1).nullable(),
  objective: z.string(),
  track: trackSchema,
  phase: phaseSchema,
  phaseState: phaseStateSchema,
  round: positiveIntSchema,
  verdict: verdictSchema.nullable(),
  verificationFocus: z.string().nullable(),
  branchHeads: z.array(branchHeadSchema),
  window: z.string().nullable(),
  createdAt: timestampSchema,
  closedAt: timestampSchema.nullable(),
});

export type Verdict = z.infer<typeof verdictSchema>;
export type BranchHead = z.infer<typeof branchHeadSchema>;
export type Epic = z.infer<typeof epicSchema>;
