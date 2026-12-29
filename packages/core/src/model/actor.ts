import { z } from "zod";

export const actorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("voce") }),
  z.object({ kind: z.literal("sessao"), sessionId: z.string().min(1) }),
  z.object({ kind: z.literal("sistema"), name: z.string().min(1) }),
]);

export type Actor = z.infer<typeof actorSchema>;
