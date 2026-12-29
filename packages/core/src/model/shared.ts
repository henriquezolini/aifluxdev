import { z } from "zod";

export const timestampSchema = z.iso.datetime({ offset: true });
export const epicKeySchema = z.string().regex(/^EP-\d+$/);
export const taskKeySchema = z.string().regex(/^[TB]-\d+$/);
export const bugKeySchema = z.string().regex(/^B-\d+$/);
export const pendencyKeySchema = z.string().regex(/^P-\d+$/);
export const decisionKeySchema = z.string().regex(/^D-\d+$/);
export const releaseKeySchema = z.string().regex(/^L-\d+$/);
export const requestKeySchema = z.string().regex(/^S-\d+$/);
export const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const AGENT_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,38}[\p{L}\p{N}])?$/u;
export const agentNameSchema = z.string().trim().regex(AGENT_NAME, {
  error: "o nome do agente tem até 40 letras, números, espaço, ponto, traço ou sublinhado",
});
export const sessionIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);
export const commitHashSchema = z.string().regex(/^[0-9a-f]{7,64}$/i);
const BAD_IN_BRANCH = /[\s\p{Cc}~^:?*[\\]|\.\.|@\{|\/\/|^[-/]|[/.]$|(?:^|\/)\.|\.lock(?:\/|$)/u;
export const branchNameSchema = z
  .string()
  .min(1)
  .refine((name) => name !== "@" && !BAD_IN_BRANCH.test(name), {
    error: "não é um nome de branch aceito pelo git",
  });
export const repoNameSchema = z
  .string()
  .min(1)
  .refine((name) => !/^[-.]$|^-|\.\.|[/\\\p{Cc}]/u.test(name), {
    error: "não é o nome da pasta de um repositório",
  });
export const positiveIntSchema = z.int().min(1);

export type Timestamp = z.infer<typeof timestampSchema>;
