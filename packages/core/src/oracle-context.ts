import type { BugCard } from "./bug-list.ts";
import { CRITICALITY_LABELS, DOC_TYPE_LABELS, PHASE_LABELS, SITUATION_LABELS } from "./labels.ts";
import type { Company } from "./model/company.ts";
import type { Decision } from "./model/decision.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import type { RepositoryState } from "./replies.ts";
import { plainWords } from "./text.ts";

export const ORACLE_CONTEXT_LIMIT = 28_000;

const LIMITS = {
  overview: 4000,
  rules: 3000,
  repositories: 6000,
  epics: 4000,
  decisions: 3500,
  bugs: 3500,
  documents: 3000,
} as const;
const LINE_LIMIT = 280;
const SHOWN_DOCUMENTS = ["plano", "relatorio", "conferencia", "roteiro-deploy", "guia-testes"];

export type OracleScene = {
  company: Pick<Company, "name" | "rootPath" | "scale" | "mainBranch">;
  overview: string;
  rules: string;
  repositories: readonly RepositoryState[];
  epics: readonly Epic[];
  decisions: readonly Decision[];
  bugs: readonly Pick<BugCard, "key" | "title" | "criticality" | "situation" | "targets">[];
  openBugs: number;
  documents: readonly { document: DocumentMeta; path: string }[];
  question: string;
};

const oneLine = (text: string, limit = LINE_LIMIT): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
};

function fitted(lines: readonly string[], limit: number): string {
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    size += line.length + 1;
    if (size > limit) break;
    kept.push(line);
  }
  const missing = lines.length - kept.length;
  if (missing > 0) kept.push(`- (e mais ${missing}, só no painel)`);
  return kept.join("\n");
}

function clipped(text: string, limit: number): string {
  const clean = text.trim();
  return clean.length > limit ? `${clean.slice(0, limit)}…\n(texto cortado)` : clean;
}

const longWords = (text: string): Set<string> =>
  new Set(
    plainWords(text)
      .split(" ")
      .filter((word) => word.length > 3),
  );

function byRelevance<T>(
  items: readonly T[],
  question: string,
  textOf: (item: T) => string,
): readonly T[] {
  const wanted = longWords(question);
  const score = (item: T) => [...longWords(textOf(item))].filter((word) => wanted.has(word)).length;
  return items
    .map((item) => ({ item, score: score(item) }))
    .toSorted((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

function repositoryLine({ name, path, currentBranch, lastCommit }: RepositoryState): string {
  const place = path === name ? `\`${name}\`` : `\`${name}\` (em \`${path}\`)`;
  const branch = currentBranch ? `branch \`${currentBranch}\`` : "sem branch ativa";
  const commit = lastCommit
    ? `, último commit ${lastCommit.date}: ${oneLine(lastCommit.message, 100)}`
    : "";
  return `- ${place}: ${branch}${commit}`;
}

function epicLine({ key, title, phase, objective, closedAt }: Epic): string {
  const place = closedAt === null ? `fase ${PHASE_LABELS[phase]}` : "encerrado";
  const purpose = closedAt === null && objective.trim() ? `. ${oneLine(objective)}` : "";
  return `- ${key}, ${oneLine(title, 120)} (${place})${purpose}`;
}

const section = (title: string, text: string): string[] =>
  text.trim() ? [`## ${title}`, text] : [];

export function oracleContext(scene: OracleScene): string {
  const { company, question } = scene;
  const epics = scene.epics.filter(({ kind }) => kind === "normal");
  const newest = [...epics].reverse();
  const listed = [
    ...newest.filter(({ closedAt }) => closedAt === null),
    ...byRelevance(
      newest.filter(({ closedAt }) => closedAt !== null),
      question,
      ({ title }) => title,
    ),
  ];
  const decisions = byRelevance([...scene.decisions].reverse(), question, ({ text }) => text);
  const documents = scene.documents.filter(({ document: { type } }) =>
    SHOWN_DOCUMENTS.includes(type),
  );
  const parts = [
    `Empresa: ${company.name}. Pasta com os repositórios: ${company.rootPath}. Branch principal: ${company.mainBranch}.`,
    ...section("Porte", clipped(company.scale, 1000)),
    ...section("Visão geral", clipped(scene.overview, LIMITS.overview)),
    ...section("Regras da empresa", clipped(scene.rules, LIMITS.rules)),
    ...section(
      "Repositórios na máquina",
      fitted(scene.repositories.map(repositoryLine), LIMITS.repositories) ||
        "Nenhum repositório git encontrado na pasta.",
    ),
    ...section("Épicos", fitted(listed.map(epicLine), LIMITS.epics) || "Nenhum épico registrado."),
    ...section(
      "Decisões registradas",
      fitted(
        decisions.map(({ key, epicKey, text }) => `- ${key} (${epicKey}): ${oneLine(text)}`),
        LIMITS.decisions,
      ),
    ),
    ...section(
      "Bugs globais abertos",
      [
        `${scene.openBugs} no total. Os mais parecidos com a pergunta:`,
        fitted(
          scene.bugs.map(
            ({ key, title, criticality, situation, targets }) =>
              `- ${key}, ${oneLine(title, 160)} (${CRITICALITY_LABELS[criticality]}, ${SITUATION_LABELS[situation]}${targets.length > 0 ? `, ${[...new Set(targets.map(({ repo }) => repo))].join(", ")}` : ""})`,
          ),
          LIMITS.bugs,
        ) || "nenhum.",
      ].join("\n"),
    ),
    ...section(
      "Documentos do painel que você pode ler",
      fitted(
        documents.map(
          ({ document: { epicKey, type }, path }) =>
            `- ${DOC_TYPE_LABELS[type]}${epicKey ? ` do ${epicKey}` : " da empresa"}: ${path}`,
        ),
        LIMITS.documents,
      ),
    ),
  ];
  return clipped(parts.join("\n\n"), ORACLE_CONTEXT_LIMIT);
}
