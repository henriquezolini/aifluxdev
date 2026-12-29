import type { DocType, DocumentMeta, Phase } from "@flux/core";

export const latestOfType = (
  documents: readonly DocumentMeta[],
  type: DocType,
): DocumentMeta | undefined =>
  documents
    .filter((document) => document.type === type)
    .toSorted((a, b) => (b.round ?? 0) - (a.round ?? 0))[0];

export const MAIN_DOCUMENTS: Record<Phase, readonly DocType[]> = {
  planejar: ["plano-executivo", "plano"],
  revisar: ["plano-executivo", "plano"],
  executar: ["plano-executivo", "plano"],
  conferir: ["conferencia", "relatorio"],
  publicar: ["pedido-aprovacao", "roteiro-deploy", "conferencia"],
  subir: ["roteiro-deploy", "pedido-aprovacao"],
  encerrado: ["relatorio", "conferencia"],
};
