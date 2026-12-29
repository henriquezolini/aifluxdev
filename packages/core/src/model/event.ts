import { z } from "zod";
import { actorSchema } from "./actor.ts";
import { epicKeySchema, slugSchema, taskKeySchema, timestampSchema } from "./shared.ts";

const changeSchema = z.record(z.string(), z.unknown()).nullable();

export const eventSchema = z.object({
  id: z.int().min(1),
  at: timestampSchema,
  actor: actorSchema,
  companyId: slugSchema,
  epicKey: epicKeySchema.nullable(),
  taskKey: taskKeySchema.nullable(),
  type: z.string().min(1),
  summary: z.string().min(1),
  before: changeSchema,
  after: changeSchema,
});

export type Event = z.infer<typeof eventSchema>;
export type NewEvent = Omit<Event, "id" | "companyId">;
