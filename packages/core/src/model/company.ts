import { z } from "zod";
import { trackSchema } from "./phase.ts";
import { slugSchema, timestampSchema } from "./shared.ts";

export const prStandardSchema = z.object({
  requiredSections: z.array(z.string().min(1)),
  guidance: z.string(),
  forbiddenTerms: z.array(z.string().min(1)),
});

export const companySchema = z.object({
  id: slugSchema,
  name: z.string().min(1),
  rootPath: z.string().min(1),
  scale: z.string().default(""),
  track: trackSchema.default("completa"),
  mainBranch: z.string().min(1).default("main"),
  hideToolInArtifacts: z.boolean().default(false),
  branchPatternEpic: z.string().min(1).default("{tipo}/{codigo}-{slug}"),
  branchPatternBug: z.string().min(1).default("hotfix/{slug}"),
  commitPattern: z.string().default(""),
  prStandard: prStandardSchema,
  bugRequiresCode: z.boolean().default(false),
  githubAccount: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, "não é uma conta do GitHub")
    .nullable()
    .default(null),
  archivedAt: timestampSchema.nullable().default(null),
});

export type PrStandard = z.infer<typeof prStandardSchema>;
export type Company = z.infer<typeof companySchema>;
