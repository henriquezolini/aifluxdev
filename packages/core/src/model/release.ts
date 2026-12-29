import { z } from "zod";
import { releaseKeySchema, slugSchema, taskKeySchema, timestampSchema } from "./shared.ts";

export const RELEASE_STATUSES = ["publicar", "publicado", "subindo", "encerrado"] as const;

export const releaseSchema = z.object({
  key: releaseKeySchema,
  companyId: slugSchema,
  title: z.string().min(1),
  taskKeys: z.array(taskKeySchema),
  status: z.enum(RELEASE_STATUSES),
  window: z.string().nullable(),
  createdAt: timestampSchema,
  closedAt: timestampSchema.nullable(),
});

export type Release = z.infer<typeof releaseSchema>;
