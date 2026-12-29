import { z } from "zod";
import { actorSchema } from "./actor.ts";
import { phaseSchema } from "./phase.ts";
import {
  epicKeySchema,
  positiveIntSchema,
  releaseKeySchema,
  slugSchema,
  taskKeySchema,
  timestampSchema,
} from "./shared.ts";

export const DOC_TYPES = [
  "plano",
  "plano-executivo",
  "relatorio",
  "conferencia",
  "roteiro-deploy",
  "pedido-aprovacao",
  "referencia",
  "anexo",
  "visao-geral",
  "regras",
  "guia-testes",
] as const;

export const docTypeSchema = z.enum(DOC_TYPES);

export const documentVersionSchema = z.object({
  n: positiveIntSchema,
  createdAt: timestampSchema,
  actor: actorSchema,
  bytes: z.int().min(0),
});

export const documentMetaSchema = z.object({
  id: z.string().min(1),
  companyId: slugSchema,
  epicKey: epicKeySchema.nullable(),
  releaseKey: releaseKeySchema.nullable(),
  taskKey: taskKeySchema.nullable(),
  type: docTypeSchema,
  title: z.string().min(1),
  description: z.string(),
  deliveredToSessionAt: timestampSchema.nullable(),
  phase: phaseSchema.nullable(),
  round: positiveIntSchema.nullable(),
  versions: z.array(documentVersionSchema),
  mime: z.string().min(1),
  extension: z.string().regex(/^[a-z0-9]{1,16}$/),
});

export type DocType = z.infer<typeof docTypeSchema>;
export type DocumentVersion = z.infer<typeof documentVersionSchema>;
export type DocumentMeta = z.infer<typeof documentMetaSchema>;
