import { DOC_TYPES, type DocType, type DraftRequest } from "@flux/core";
import { type Arg, type Input, keyOption, TASK, text } from "../args.ts";

export const placePath = (key: string): string => {
  if (key.startsWith("L-")) return `/lotes/${key}`;
  return key.startsWith("EP-") ? `/epicos/${key}` : `/tarefas/${key}`;
};

export const docType = (values: readonly DocType[] = DOC_TYPES): Arg => ({
  name: "tipo",
  label: `o tipo do documento (${values.join(", ")})`,
  values,
});
export const DOCUMENT_OPTIONS = { tarefa: keyOption(TASK), titulo: text };

export function documentRequest(input: Input, type = input.get("tipo") as DocType): DraftRequest {
  const title = input.find("titulo");
  const taskKey = input.find("tarefa");
  return {
    type,
    ...(title === undefined ? {} : { title }),
    ...(taskKey === undefined ? {} : { taskKey }),
  };
}
