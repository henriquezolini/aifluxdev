import { DOC_TYPE_LABELS } from "./labels.ts";
import type { DocType } from "./model/document.ts";
import type { Phase } from "./model/phase.ts";
import { ok, type Result, refuse } from "./result.ts";
import { missingHeadings, withoutCodeBlocks } from "./text.ts";

export type DocSpec = {
  label: string;
  audience: string;
  phase: Phase | null;
  multiple: boolean;
  requiredHeadings: readonly string[];
  maxPerEpic: number | null;
};

const single = { multiple: false, maxPerEpic: 1 } as const;
const many = { multiple: true, maxPerEpic: null } as const;
const ofCompany = {
  audience: "Claude",
  phase: null,
  multiple: false,
  requiredHeadings: [],
  maxPerEpic: 0,
} as const;

export const DOC_SPECS: Record<DocType, DocSpec> = {
  plano: {
    label: DOC_TYPE_LABELS.plano,
    audience: "Quem implementa",
    phase: "planejar",
    ...single,
    requiredHeadings: [
      "Resumo técnico",
      "Situação atual",
      "Impacto",
      "Solução",
      "Estratégia de testes",
      "Deploy e volta",
      "O que não foi conferido",
    ],
  },
  "plano-executivo": {
    label: DOC_TYPE_LABELS["plano-executivo"],
    audience: "Diretoria",
    phase: "planejar",
    ...single,
    requiredHeadings: [
      "Resumo",
      "Descrição da mudança",
      "Justificativa",
      "Análise de impacto",
      "Riscos",
      "Plano de execução",
      "Plano de rollback",
    ],
  },
  relatorio: {
    label: DOC_TYPE_LABELS.relatorio,
    audience: "Você",
    phase: "executar",
    ...single,
    requiredHeadings: ["Em resumo", "O que foi feito", "Como foi testado", "O que falta"],
  },
  conferencia: {
    label: DOC_TYPE_LABELS.conferencia,
    audience: "Você",
    phase: "conferir",
    ...many,
    requiredHeadings: [
      "Veredito",
      "Bloqueios",
      "Ressalvas",
      "Defeitos encontrados",
      "O que foi conferido e passou",
      "O que não foi possível conferir",
      "Diferenças entre os documentos e o observado",
    ],
  },
  "roteiro-deploy": {
    label: DOC_TYPE_LABELS["roteiro-deploy"],
    audience: "Você, no dia",
    phase: "executar",
    ...single,
    requiredHeadings: ["Antes de começar", "Passo 1", "Volta completa"],
  },
  "pedido-aprovacao": {
    label: DOC_TYPE_LABELS["pedido-aprovacao"],
    audience: "Grupo de tecnologia",
    phase: "publicar",
    ...single,
    requiredHeadings: [],
  },
  referencia: {
    label: DOC_TYPE_LABELS.referencia,
    audience: "Claude",
    phase: null,
    ...many,
    requiredHeadings: [],
  },
  anexo: {
    label: DOC_TYPE_LABELS.anexo,
    audience: "Quem precisar",
    phase: null,
    ...many,
    requiredHeadings: [],
  },
  "visao-geral": { label: DOC_TYPE_LABELS["visao-geral"], ...ofCompany },
  regras: { label: DOC_TYPE_LABELS.regras, ...ofCompany },
  "guia-testes": { label: DOC_TYPE_LABELS["guia-testes"], ...ofCompany },
};

const HTML_TAGS = new Set(
  "a abbr b blockquote br code dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr i img input ins kbd li mark ol p picture pre s small span strong sub summary sup table tbody td tfoot th thead tr u ul".split(
    " ",
  ),
);
const HTML_ATTRIBUTES =
  /^(?:\s+(?:[a-z][\w:-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)|open|checked|disabled|hidden))*\s*\/?$/i;

function isHtmlOrLink(content: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:\S+$/i.test(content) || /^[^\s@]+@[^\s@]+$/.test(content)) return true;
  const tag = /^[a-z][a-z0-9]*/i.exec(content)?.[0] ?? "";
  return HTML_TAGS.has(tag.toLowerCase()) && HTML_ATTRIBUTES.test(content.slice(tag.length));
}

export function templateMarkers(markdown: string): string[] {
  const found = [...withoutCodeBlocks(markdown).matchAll(/<(\p{L}[^<>\n]*)>/gu)];
  return [
    ...new Set(found.filter((match) => !isHtmlOrLink(match[1] ?? "")).map((match) => match[0])),
  ];
}

export function validateDocument(type: DocType, markdown: string, ref = "EP-n"): Result<true> {
  const save =
    DOC_SPECS[type].maxPerEpic === 0
      ? `flux doc empresa gravar ${type}`
      : `flux doc gravar ${ref} ${type}`;
  const { label, requiredHeadings } = DOC_SPECS[type];
  if (!markdown.trim()) {
    return refuse(
      "documento_vazio",
      `O documento ${label} está vazio.`,
      `escreva o conteúdo no rascunho e grave: ${save}`,
    );
  }
  const missing = missingHeadings(markdown, requiredHeadings, [2]);
  const markers = templateMarkers(markdown);
  if (missing.length === 0 && markers.length === 0) return ok(true);
  const problems = [
    ...(missing.length > 0
      ? [`Falta o título: ${missing.map((title) => `"## ${title}"`).join(", ")}.`]
      : []),
    ...(markers.length > 0 ? [`Marcador de modelo não preenchido: ${markers.join(", ")}.`] : []),
  ];
  return refuse(
    "documento_invalido",
    `O documento ${label} não pode ser gravado. ${problems.join(" ")}`,
    `corrija o rascunho (código com < e > vai em bloco de código) e grave de novo: ${save}`,
  );
}
