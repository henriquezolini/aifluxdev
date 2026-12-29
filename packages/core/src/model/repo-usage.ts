import { z } from "zod";
import { pullRequestSchema } from "./pull-request.ts";
import { taskKeySchema, timestampSchema } from "./shared.ts";
import { taskCommitSchema } from "./task.ts";

export const branchUsageSchema = z.object({
  branch: z.string().min(1),
  base: z.string().min(1),
  commits: z.array(taskCommitSchema.omit({ repo: true }).extend({ author: z.string().nullable() })),
  ahead: z.int().min(0).nullable(),
  behind: z.int().min(0).nullable(),
  existsLocally: z.boolean(),
  pushed: z.boolean(),
});

export const repoUsageSchema = z.object({
  repo: z.string().min(1),
  branches: z.array(branchUsageSchema),
  taskKeys: z.array(taskKeySchema),
  pr: pullRequestSchema.nullable(),
  verifiedInGit: z.boolean(),
  fetchedAt: timestampSchema.nullable(),
});

export type BranchUsage = z.infer<typeof branchUsageSchema>;
export type RepoUsage = z.infer<typeof repoUsageSchema>;
