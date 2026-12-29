import {
  type Company,
  commitGuide,
  type DocumentMeta,
  type Epic,
  isNewReference,
  PHASE_LABELS,
  prSections,
} from "@flux/core";
import { joined, type OrderScene, oneLine } from "./scene.ts";
import { fillFile, type Values } from "./template.ts";

const IMAGES = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
const SHEETS = ["xlsx", "xls"];

function kindOf({ extension }: DocumentMeta): string {
  if (IMAGES.includes(extension)) return `imagem ${extension}`;
  if (SHEETS.includes(extension) || extension === "csv") return `planilha ${extension}`;
  return extension === "pdf" ? "PDF" : `arquivo ${extension}`;
}

export function referencesOf({ snapshot }: OrderScene): DocumentMeta[] {
  return snapshot.documents.filter(
    ({ type, versions }) => type === "referencia" && versions.length > 0,
  );
}

function references(scene: OrderScene, documents: DocumentMeta[]): string {
  return fillFile("referencias", {
    itens: documents.map((document) => ({
      titulo: oneLine(document.title),
      descricao: oneLine(document.description),
      arquivo: kindOf(document),
      nova: isNewReference(document),
      caminho: scene.pathOf(document),
    })),
    haPlanilha: documents.some(({ extension }) => SHEETS.includes(extension)),
    haNovas: documents.some(isNewReference),
  });
}

function companyBlock({ company, overview, rules, testGuidePath }: OrderScene): string {
  return fillFile("empresa", {
    nome: company.name,
    pasta: company.rootPath,
    principal: company.mainBranch,
    visaoGeral: overview.trim(),
    semVisaoGeral: overview.trim() === "",
    escala: company.scale.trim().replace(/\.$/, ""),
    regras: rules.trim(),
    guiaDeTestes: testGuidePath,
    semGuiaDeTestes: testGuidePath === null,
  });
}

export function epicTitle({ key, title, kind, phase, round }: Epic): string {
  const place = kind === "normal" && `fase ${PHASE_LABELS[phase]}, rodada ${round}`;
  return joined(key, oneLine(title), place);
}

export function commonBlocks(
  scene: OrderScene,
  heading: string,
  {
    shown = [],
    otherConversation = false,
  }: { shown?: DocumentMeta[]; otherConversation?: boolean },
): Values {
  const { company } = scene;
  return {
    abertura: fillFile("abertura", {
      cabecalho: heading,
      outraConversa: otherConversation,
      empresa: companyBlock(scene),
      referencias: shown.length > 0 && references(scene, shown),
      comoTrabalhar: fillFile("como-trabalhar", {}),
    }),
    quadro: fillFile("quadro", { semCitarFerramenta: company.hideToolInArtifacts }),
    principal: company.mainBranch,
  };
}

export const workRules = ({ company }: OrderScene, folder: string): string =>
  fillFile("regras-de-trabalho", { copia: copyFolder(company, folder) });

export const coordinationText = (
  { company }: OrderScene,
  work: "corrigir" | "conferir",
  place: "epico" | "bugs",
  branch: string | null = null,
): string =>
  fillFile("coordenar", {
    branch,
    principal: company.mainBranch,
    chave: place === "epico" ? "T-n" : "B-n",
    copia: copyFolder(company, place === "epico" ? "T-n" : "B-n"),
    corrige: work === "corrigir",
    confere: work === "conferir",
    epico: place === "epico",
    bugs: place === "bugs",
  });

export const copyFolder = ({ rootPath }: Company, folder: string): string =>
  `${rootPath}/.worktrees/${folder}/repositório`;

export type TitleExample = { type: string; code: string; title: string };
const ANY_TITLE: TitleExample = { type: "feat", code: "código", title: "assunto" };

export const epicExample = (epic: Epic): TitleExample => ({
  type: "feat",
  code: epic.code ?? epic.key,
  title: oneLine(epic.title),
});

export function prStandardText(company: Company, example: TitleExample = ANY_TITLE): string {
  const { sections, general } = prSections(company);
  return fillFile("padrao-de-pr", {
    titulo: commitGuide(company, example),
    haSecoes: sections.length > 0,
    semSecoes: sections.length === 0,
    secoes: sections.map(({ name, guidance }) => ({ nome: name, orientacao: guidance })),
    orientacaoGeral: general,
    principal: company.mainBranch,
    semCitarFerramenta: company.hideToolInArtifacts,
    proibidos: company.prStandard.forbiddenTerms.join(", "),
  });
}
