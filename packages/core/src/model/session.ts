import { z } from "zod";
import { epicKeySchema, slugSchema, timestampSchema } from "./shared.ts";

export const SESSION_ROLES = [
  "planejar",
  "executar",
  "conferir",
  "publicar",
  "subir",
  "livre",
] as const;

export const sessionSchema = z.object({
  id: z.string().min(1),
  companyId: slugSchema,
  cwd: z.string().min(1),
  epicKey: epicKeySchema.nullable(),
  role: z.enum(SESSION_ROLES),
  startedAt: timestampSchema,
  lastSeenAt: timestampSchema,
  endedAt: timestampSchema.nullable(),
});

export type Session = z.infer<typeof sessionSchema>;
