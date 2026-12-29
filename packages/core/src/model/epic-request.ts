import { z } from "zod";
import { pendencySchema } from "./pendency.ts";
import {
  bugKeySchema,
  epicKeySchema,
  pendencyKeySchema,
  requestKeySchema,
  sessionIdSchema,
  timestampSchema,
} from "./shared.ts";

export const REQUEST_STATUSES = ["aberto", "respondido", "concluido", "retirado"] as const;
export const PROPOSAL_ACTIONS = [
  "manter",
  "reescrever",
  "juntar",
  "responder",
  "encerrar",
] as const;
export const PROPOSAL_OUTCOMES = ["aplicada", "recusada", "desatualizada"] as const;

const { kind, title, detail, options, recommendation, whoDecides, blocks } = pendencySchema.shape;
export const pendencyChangesSchema = z.strictObject({
  kind: kind.optional(),
  title: title.optional(),
  detail: detail.optional(),
  options: options.optional(),
  recommendation: recommendation.optional(),
  whoDecides: whoDecides.optional(),
  blocks: blocks.optional(),
});

export const proposalSchema = z.object({
  pendencyKey: pendencyKeySchema,
  action: z.enum(PROPOSAL_ACTIONS),
  reason: z.string().min(1),
  into: pendencyKeySchema.nullable(),
  answer: z.string().nullable(),
  changes: pendencyChangesSchema.nullable(),
  before: pendencySchema,
  outcome: z.enum(PROPOSAL_OUTCOMES).nullable(),
});

export const discardProposalSchema = z.object({
  bugKey: bugKeySchema,
  reason: z.string().min(1),
  title: z.string(),
  version: z.int().min(1),
  outcome: z.enum(PROPOSAL_OUTCOMES).nullable(),
});

export const epicRequestSchema = z.object({
  key: requestKeySchema,
  epicKey: epicKeySchema,
  text: z.string().min(1),
  status: z.enum(REQUEST_STATUSES),
  createdAt: timestampSchema,
  sessionId: sessionIdSchema.nullable(),
  answer: z.string().nullable(),
  answeredAt: timestampSchema.nullable(),
  proposals: z.array(proposalSchema),
  discards: z.array(discardProposalSchema),
  closedAt: timestampSchema.nullable(),
});

export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type ProposalAction = (typeof PROPOSAL_ACTIONS)[number];
export type ProposalOutcome = (typeof PROPOSAL_OUTCOMES)[number];
export type PendencyChanges = z.infer<typeof pendencyChangesSchema>;
export type Proposal = z.infer<typeof proposalSchema>;
export type DiscardProposal = z.infer<typeof discardProposalSchema>;
export type EpicRequest = z.infer<typeof epicRequestSchema>;
