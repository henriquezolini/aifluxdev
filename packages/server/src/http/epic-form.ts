import { type EpicInput, epicInputSchema, ok, parseInput, type Result, refuse } from "@flux/core";
import type { ReferenceFile } from "../services/documents.ts";

export async function readEpicForm(
  form: FormData,
): Promise<Result<{ epic: EpicInput; files: ReferenceFile[] }>> {
  const descriptions = form.getAll("descricao");
  const uploads = form.getAll("arquivo").filter((entry) => typeof entry !== "string");
  let written: unknown;
  try {
    written = JSON.parse(String(form.get("epico")));
  } catch {
    return refuse(
      "dados_invalidos",
      "O campo epico do formulário não é um JSON válido.",
      "crie o épico na tela, em Novo épico, ou com: flux epico criar --titulo texto",
    );
  }
  const epic = parseInput(epicInputSchema, written);
  if (!epic.ok) return epic;
  const files = await Promise.all(
    uploads.map(async (upload, index) => ({
      name: upload.name,
      description: String(descriptions[index] ?? "").trim(),
      data: new Uint8Array(await upload.arrayBuffer()),
    })),
  );
  return ok({ epic: epic.value, files });
}
