import { ok, type Result, refuse } from "@flux/core";
import type { OracleInput } from "../services/oracle.ts";

export async function readOracleForm(form: FormData): Promise<Result<OracleInput>> {
  const text = form.get("mensagem");
  if (typeof text !== "string") {
    return refuse(
      "dados_invalidos",
      "Falta o campo mensagem.",
      "escreva a pergunta na tela, em Oráculo.",
    );
  }
  const sent = form.getAll("arquivo").filter((item) => item instanceof File);
  const files = await Promise.all(
    sent.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
  );
  return ok({ text, files });
}
