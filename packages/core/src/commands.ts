import { z } from "zod";
import { DEFAULT_RULES } from "./company-documents.ts";
import { DEFAULT_PR_STANDARD } from "./git-rules.ts";
import { BUG_CATEGORIES, bugCategorySchema } from "./model/bug.ts";
import { companySchema, prStandardSchema } from "./model/company.ts";
import { criterionInputSchema } from "./model/criterion.ts";
import { DEPLOY_STEP_KINDS } from "./model/deploy-step.ts";
import { docTypeSchema } from "./model/document.ts";
import { verdictSchema } from "./model/epic.ts";
import { PROPOSAL_ACTIONS, pendencyChangesSchema } from "./model/epic-request.ts";
import { PENDENCY_KINDS, pendencySchema } from "./model/pendency.ts";
import { phaseSchema, trackSchema } from "./model/phase.ts";
import { COMMENT_RESULTS, commentIdSchema } from "./model/pr-comment.ts";
import { pullRequestSchema } from "./model/pull-request.ts";
import { SESSION_ROLES } from "./model/session.ts";
import {
  agentNameSchema,
  branchNameSchema,
  bugKeySchema,
  epicKeySchema,
  pendencyKeySchema,
  positiveIntSchema,
  repoNameSchema,
  requestKeySchema,
  sessionIdSchema,
  slugSchema,
  taskKeySchema,
  timestampSchema,
} from "./model/shared.ts";
import {
  bugTaskInputSchema,
  CRITICALITIES,
  criticalitySchema,
  prioritySchema,
  stageTaskInputSchema,
  taskTargetInputSchema,
} from "./model/task.ts";
import { ok, type Result, refuse } from "./result.ts";
import { SITUATIONS } from "./situation.ts";

const portuguese = z.locales.pt().localeError;

export type InputSchema = z.ZodType;
export type InputOf<Schema extends InputSchema> = z.infer<Schema>;

export type InputProblem = { path: readonly PropertyKey[]; message: string };

export function inputProblems(schema: InputSchema, data: unknown): InputProblem[] {
  const parsed = schema.safeParse(data, { error: portuguese });
  if (parsed.success) return [];
  return parsed.error.issues.map(({ path, message }) => ({ path, message }));
}

export function parseInput<Schema extends InputSchema>(
  schema: Schema,
  data: unknown,
  nameOf: (path: readonly PropertyKey[]) => string = (path) => path.join("."),
): Result<InputOf<Schema>> {
  const parsed = schema.safeParse(data);
  if (parsed.success) return ok(parsed.data);
  const problems = inputProblems(schema, data).map(({ path, message }) => {
    const field = nameOf(path);
    return field ? `${field}: ${message}` : message;
  });
  return refuse(
    "dados_invalidos",
    `Os dados enviados não servem. ${problems.join("; ")}.`,
    "corrija os campos citados e repita. Os formatos estão em: flux ajuda",
  );
}

const title = z.string().trim().min(1);
const text = z.string().default("");
const nullableText = z.string().trim().min(1).nullable();
const expectedVersion = { version: positiveIntSchema.optional() };

export const emptySchema = z.strictObject({});
export const reasonSchema = z.strictObject({ reason: text });

export const companyInputSchema = companySchema
  .omit({ archivedAt: true })
  .extend({
    id: slugSchema.optional(),
    name: title,
    overview: text,
    rules: z.string().default(DEFAULT_RULES),
    mainBranch: branchNameSchema.default("main"),
    commitPattern: z.string().default("tipo(codigo): assunto"),
    hideToolInArtifacts: z.boolean().default(true),
    prStandard: prStandardSchema.default(DEFAULT_PR_STANDARD),
  })
  .strict();
export const companyEditSchema = z
  .strictObject({
    name: title,
    rootPath: z.string().min(1),
    scale: z.string(),
    track: trackSchema,
    mainBranch: branchNameSchema,
    hideToolInArtifacts: z.boolean(),
    branchPatternEpic: z.string().min(1),
    branchPatternBug: z.string().min(1),
    commitPattern: z.string(),
    prStandard: prStandardSchema,
    bugRequiresCode: z.boolean(),
    githubAccount: companySchema.shape.githubAccount.unwrap(),
  })
  .partial();

export const epicInputSchema = z.strictObject({
  title,
  code: nullableText.default(null),
  objective: text,
  track: trackSchema.optional(),
  verificationFocus: nullableText.default(null),
  window: nullableText.default(null),
});
export const epicEditSchema = z
  .strictObject({
    title,
    code: nullableText,
    objective: z.string(),
    track: trackSchema,
    verificationFocus: nullableText,
    window: nullableText,
  })
  .partial();

const batchDependency = z.string().regex(/^(?:[TB]-\d+|#[1-9]\d*)$/);
export const taskBatchItemSchema = stageTaskInputSchema
  .extend({
    type: z.literal("etapa").default("etapa"),
    title,
    dependsOn: z.array(batchDependency).default([]),
  })
  .strict();
export const taskBatchSchema = z.strictObject({ tasks: z.array(taskBatchItemSchema).min(1) });
export const taskEditSchema = z
  .strictObject({
    title,
    description: z.string(),
    code: nullableText,
    targets: z.array(taskTargetInputSchema),
    criticality: criticalitySchema,
    priority: prioritySchema.nullable(),
    waitingOn: nullableText,
    group: nullableText,
    order: z.number(),
    dependsOn: z.array(taskKeySchema),
    criteria: z.array(criterionInputSchema),
    version: positiveIntSchema,
  })
  .partial();

export const bugInputSchema = bugTaskInputSchema
  .omit({ type: true, reproduced: true, foundInEpicKey: true })
  .extend({
    title,
    category: bugCategorySchema.default("bug"),
    happensOnMain: z.boolean().nullable(),
    seenOnlyInCode: z.boolean().default(false),
  })
  .strict();

export const claimSchema = z.strictObject({
  forceReason: z.string().optional(),
  agent: agentNameSchema.optional(),
  ...expectedVersion,
});
export const resumeSchema = z.strictObject({
  agent: agentNameSchema.optional(),
  ...expectedVersion,
});
export const criterionCommandSchema = z.strictObject({
  n: positiveIntSchema,
  evidence: text,
  uncheck: z.boolean().default(false),
  ...expectedVersion,
});
export const recordSchema = z
  .strictObject({
    repo: repoNameSchema.optional(),
    branch: branchNameSchema.optional(),
    hash: z
      .string()
      .min(1)
      .refine((hash) => !hash.startsWith("-"), { error: "não é um hash de commit" })
      .optional(),
    message: text,
    ...expectedVersion,
  })
  .refine(({ branch, hash }) => branch !== undefined || hash !== undefined, {
    message: "informe branch, hash ou os dois",
  });
export const deliverSchema = z.strictObject({
  note: text,
  noCommitReason: z.string().optional(),
  ...expectedVersion,
});
export const blockSchema = z.strictObject({
  reason: text,
  dependsOnYou: z.boolean().optional(),
  pendencyKey: pendencyKeySchema.optional(),
  ...expectedVersion,
});
export const versionedSchema = z.strictObject(expectedVersion);
export const versionedReasonSchema = z.strictObject({ reason: text, ...expectedVersion });
export const verifySchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("aprovar"), evidence: text, ...expectedVersion }),
  z.strictObject({
    result: z.literal("reprovar"),
    reason: text,
    hasDefect: z.boolean().optional(),
    bugKey: taskKeySchema.optional(),
    criteria: z.array(positiveIntSchema).optional(),
    ...expectedVersion,
  }),
]);
export const queueSchema = z.strictObject({
  queued: z.boolean().default(true),
  ...expectedVersion,
});

export const queueBatchSchema = z.strictObject({
  taskKeys: z.array(taskKeySchema).min(1),
  queued: z.boolean().default(true),
});

const oneOrMore = <const Values extends readonly [string, ...string[]]>(values: Values) =>
  z
    .string()
    .transform((text) => text.split(","))
    .pipe(z.array(z.enum(values)))
    .optional();
const yesOrNo = z
  .enum(["0", "1"])
  .transform((value) => value === "1")
  .optional();

export const BUG_PROOFS = ["a_confirmar", "reproduzido"] as const;
export const BUG_SORTS = [
  "chave",
  "titulo",
  "criticidade",
  "prioridade",
  "repositorio",
  "situacao",
] as const;
export type BugSort = (typeof BUG_SORTS)[number];
export const MAX_BUGS_PER_PAGE = 500;
export const bugQuerySchema = z.object({
  situacao: oneOrMore(SITUATIONS),
  criticidade: oneOrMore(CRITICALITIES),
  categoria: oneOrMore(BUG_CATEGORIES),
  comprovacao: z.enum(BUG_PROOFS).optional(),
  repo: z.string().min(1).optional(),
  fila: yesOrNo,
  espera: yesOrNo,
  lote: yesOrNo,
  achadoEm: epicKeySchema.optional(),
  q: z.string().optional(),
  ordem: z
    .string()
    .regex(new RegExp(`^-?(?:${BUG_SORTS.join("|")})$`), {
      error: `use ${BUG_SORTS.join(", ")}, com "-" na frente para inverter`,
    })
    .transform((text) => ({
      by: text.replace("-", "") as BugSort,
      descending: text.startsWith("-"),
    }))
    .optional(),
  limite: z.coerce.number().int().min(1).max(MAX_BUGS_PER_PAGE).default(100),
  cursor: taskKeySchema.optional(),
});

export const deliverPhaseSchema = z.strictObject({ note: text });
export const commentSchema = z.strictObject({ comment: z.string().optional() });
export const planChangesSchema = z.strictObject({ text });
export const verdictCommandSchema = z.strictObject({ verdict: verdictSchema, reason: text });
export const reopenSchema = z.strictObject({ phase: phaseSchema, reason: text });

export const pendencyInputSchema = z.strictObject({
  kind: z.enum(PENDENCY_KINDS),
  title,
  detail: text,
  options: z.array(z.string().min(1)).default([]),
  recommendation: nullableText.default(null),
  whoDecides: nullableText.default(null),
  blocks: pendencySchema.shape.blocks,
});
export const answerSchema = z.strictObject({ answer: text });
export const decisionInputSchema = z.strictObject({ text });
export const requestInputSchema = z.strictObject({ text });
export const proposalInputSchema = z.strictObject({
  pendencyKey: pendencyKeySchema,
  action: z.enum(PROPOSAL_ACTIONS),
  reason: title,
  into: pendencyKeySchema.optional(),
  answer: title.optional(),
  changes: pendencyChangesSchema.optional(),
});
export const proposalBatchSchema = z.strictObject({ proposals: z.array(proposalInputSchema) });
export const discardInputSchema = z.strictObject({ bugKey: bugKeySchema, reason: title });
export const discardBatchSchema = z.strictObject({ discards: z.array(discardInputSchema) });
export const requestAnswerSchema = z.strictObject({
  answer: text,
  proposals: z.array(proposalInputSchema).default([]),
  discards: z.array(discardInputSchema).default([]),
});
export const concludeRequestSchema = z.strictObject({
  accepted: z.array(z.union([pendencyKeySchema, bugKeySchema])).default([]),
  answeredAt: timestampSchema,
});
export const commentAnalysisBatchSchema = z.strictObject({
  comments: z
    .array(
      z.strictObject({
        id: commentIdSchema,
        result: z.enum(COMMENT_RESULTS),
        reason: title,
        reply: z.string().default(""),
        bugKey: bugKeySchema.nullable().default(null),
      }),
    )
    .min(1),
});
export const concludeCommentsSchema = z.strictObject({
  decisions: z
    .array(
      z.strictObject({
        id: commentIdSchema,
        action: z.enum(["responder", "nao_responder", "reanalisar"]),
        reply: z.string().optional(),
        note: z.string().optional(),
        bug: z.enum(["agora", "depois"]).optional(),
      }),
    )
    .min(1),
});
export const noteInputSchema = z.strictObject({ text });

const documentRequest = {
  type: docTypeSchema,
  title: z.string().optional(),
  taskKey: taskKeySchema.nullable().optional(),
};
const documentText = { content: z.string().optional(), draft: z.string().optional() };
export const documentInputSchema = z
  .strictObject({
    ...documentRequest,
    ...documentText,
    description: z.string().optional(),
    contentBase64: z.string().optional(),
    fileName: z.string().min(1).optional(),
  })
  .refine(
    ({ content, draft, contentBase64 }) =>
      [content, draft, contentBase64].filter((sent) => sent !== undefined).length === 1,
    { message: "informe só um: content, contentBase64 ou draft" },
  )
  .refine(({ contentBase64, fileName }) => contentBase64 === undefined || fileName !== undefined, {
    path: ["fileName"],
    message: "informe o nome do arquivo",
  })
  .refine(({ draft, fileName }) => draft === undefined || fileName === undefined, {
    path: ["fileName"],
    message: "rascunho é texto e não leva nome de arquivo",
  });
export const companyDocumentInputSchema = z
  .strictObject({ type: docTypeSchema, ...documentText })
  .refine(({ content, draft }) => (content === undefined) !== (draft === undefined), {
    message: "informe só um: content ou draft",
  });
export const referenceEditSchema = z.strictObject({ description: z.string().trim().max(500) });

export const draftInputSchema = z.strictObject(documentRequest);
export const companyDraftInputSchema = z.strictObject({ type: docTypeSchema });

export const epicStepsSchema = z.strictObject({
  steps: z.array(z.strictObject({ kind: z.enum(DEPLOY_STEP_KINDS), title: z.string() })),
});
export const stepDoneSchema = z.strictObject({ kind: z.enum(DEPLOY_STEP_KINDS).default("passo") });
export const stepCheckSchema = z.strictObject({ evidence: text });

const taskKeys = z.array(taskKeySchema).min(1);
export const releaseInputSchema = z.strictObject({
  taskKeys: z.array(taskKeySchema),
  title: z.string().optional(),
  window: z.string().optional(),
});
export const releaseTasksSchema = z.strictObject({ taskKeys });
export const releaseStepsSchema = z.strictObject({
  steps: z.array(
    z.strictObject({ kind: z.enum(DEPLOY_STEP_KINDS), title: z.string(), taskKey: taskKeySchema }),
  ),
});

const { state, checks, reviewState } = pullRequestSchema.shape;
const pullRequestOrder = z.int().nullable();
export const pullRequestInputSchema = z.strictObject({
  title: text,
  url: text,
  repo: text,
  branch: text,
  description: text,
  baseBranch: branchNameSchema.optional(),
  taskKeys: taskKeys.optional(),
  order: pullRequestOrder.optional(),
  requires: nullableText.optional(),
  existing: z.boolean().default(false),
});
export const pullRequestEditSchema = z
  .strictObject({
    title,
    description: z.string(),
    order: pullRequestOrder,
    requires: nullableText,
    state,
    checks,
    reviewState,
    hasConflict: z.boolean(),
  })
  .partial();
export const pullRequestSyncSchema = z.strictObject({ onlyIfStale: z.boolean().default(false) });

export const sessionInputSchema = z.strictObject({
  id: sessionIdSchema,
  cwd: z.string().min(1),
  companyId: slugSchema.optional(),
  epicKey: epicKeySchema.nullable().optional(),
  role: z.enum(SESSION_ROLES).optional(),
});

export const WORK_ORDERS = [
  "novo",
  "bug",
  "bugs-globais",
  "bugs-conferir",
  "bugs-publicar",
  "bugs-subir",
  "mudar",
  "pedir",
] as const;
export const workOrderQuerySchema = z
  .object({
    nome: z.enum(WORK_ORDERS),
    lote: z
      .string()
      .regex(/^L-\d+$/)
      .optional(),
    epico: epicKeySchema.optional(),
    pedido: requestKeySchema.optional(),
    bugs: z.string().optional(),
  })
  .refine(({ nome, lote }) => !["bugs-publicar", "bugs-subir"].includes(nome) || lote, {
    path: ["lote"],
    message: "esta ordem precisa da chave do lote",
  });
export type WorkOrderQuery = z.infer<typeof workOrderQuerySchema>;
