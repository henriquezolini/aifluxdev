import { z } from "zod";
import { bugCategorySchema, bugFieldsSchema, reproducedSchema } from "./bug.ts";
import { criterionInputSchema, criterionSchema } from "./criterion.ts";
import {
  branchNameSchema,
  commitHashSchema,
  epicKeySchema,
  repoNameSchema,
  taskKeySchema,
} from "./shared.ts";

export const TASK_TYPES = ["etapa", "bug"] as const;
export const CRITICALITIES = ["critica", "alta", "media", "baixa"] as const;
export const TASK_STATUSES = [
  "todo",
  "doing",
  "blocked",
  "review",
  "verified",
  "done",
  "discarded",
] as const;

export const taskStatusSchema = z.enum(TASK_STATUSES);
export const criticalitySchema = z.enum(CRITICALITIES);
export const prioritySchema = z.int().min(1).max(4);

export const taskTargetSchema = z.object({
  repo: z.string().min(1),
  branch: z.string().min(1),
});

export const taskTargetInputSchema = z.object({
  repo: repoNameSchema,
  branch: branchNameSchema,
});

export const taskCommitSchema = z.object({
  repo: z.string().min(1),
  hash: commitHashSchema,
  message: z.string(),
});

const commonFieldsSchema = z.object({
  key: taskKeySchema,
  epicKey: epicKeySchema,
  title: z.string().min(1),
  description: z.string(),
  code: z.string().min(1).nullable(),
  targets: z.array(taskTargetSchema),
  criticality: criticalitySchema,
  priority: prioritySchema.nullable(),
  status: taskStatusSchema,
  order: z.number(),
  dependsOn: z.array(taskKeySchema),
  criteria: z.array(criterionSchema),
  commits: z.array(taskCommitSchema),
  blockedReason: z.string().nullable(),
  ownerSessionId: z.string().min(1).nullable(),
  agent: z.string().min(1).nullable(),
  workedSessionIds: z.array(z.string().min(1)),
  deliveredBySessionId: z.string().min(1).nullable(),
  deliveryNote: z.string().nullable(),
  isFinalValidation: z.boolean(),
  version: z.int().min(1),
});

export const stageTaskSchema = commonFieldsSchema.extend({ type: z.literal("etapa") });
export const bugTaskSchema = commonFieldsSchema
  .extend({ type: z.literal("bug") })
  .extend(bugFieldsSchema.shape);
export const taskSchema = z.discriminatedUnion("type", [stageTaskSchema, bugTaskSchema]);

const commonInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
  code: z.string().min(1).nullable().default(null),
  targets: z.array(taskTargetInputSchema).default([]),
  criticality: criticalitySchema.default("media"),
  priority: prioritySchema.nullable().default(null),
  dependsOn: z.array(taskKeySchema).default([]),
  criteria: z.array(criterionInputSchema).default([]),
});

export const stageTaskInputSchema = commonInputSchema.extend({
  type: z.literal("etapa"),
  isFinalValidation: z.boolean().default(false),
});

export const bugTaskInputSchema = commonInputSchema.extend({
  type: z.literal("bug"),
  category: bugCategorySchema.default("bug"),
  foundInEpicKey: epicKeySchema.nullable().default(null),
  foundInTaskKey: taskKeySchema.nullable().default(null),
  reproduced: reproducedSchema,
  severityConfirmed: z.boolean().default(false),
  waitingOn: z.string().nullable().default(null),
  group: z.string().min(1).nullable().default(null),
});

export const taskInputSchema = z.discriminatedUnion("type", [
  stageTaskInputSchema,
  bugTaskInputSchema,
]);

export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type Criticality = z.infer<typeof criticalitySchema>;
export type TaskTarget = z.infer<typeof taskTargetSchema>;
export type TaskCommit = z.infer<typeof taskCommitSchema>;
export type TaskFields = z.infer<typeof commonFieldsSchema>;
export type StageTask = z.infer<typeof stageTaskSchema>;
export type Bug = z.infer<typeof bugTaskSchema>;
export type Task = z.infer<typeof taskSchema>;
type WithoutDescription<T> = T extends unknown ? Omit<T, "description"> : never;
export type TaskSummary = WithoutDescription<Task>;
export type TaskInput = z.infer<typeof taskInputSchema>;
