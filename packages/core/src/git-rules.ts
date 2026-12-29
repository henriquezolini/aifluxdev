import type { Company, PrStandard } from "./model/company.ts";
import type { Epic } from "./model/epic.ts";
import { type PullRequest, pullRequestSchema } from "./model/pull-request.ts";
import type { BranchUsage, RepoUsage } from "./model/repo-usage.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task, TaskTarget } from "./model/task.ts";
import { type Missing, ok, type Result, refuse, refuseMissing } from "./result.ts";
import { missingHeadings, slugify, withoutAccents } from "./text.ts";

export const DEFAULT_PR_STANDARD: PrStandard = {
  requiredSections: [
    "O que muda",
    "O que não muda",
    "Como foi testado",
    "O que o deploy exige",
    "Outros PRs e ordem",
  ],
  guidance:
    "Escreva para quem vai aprovar: frases curtas, o efeito antes do detalhe e só o que foi observado nos testes.",
  forbiddenTerms: ["Co-Authored-By", "Generated with", "claude.ai/", "🤖"],
};

const TOOL_TERMS = [
  { label: "flux", pattern: /(?<![\p{L}\p{N}])flux(?![\p{L}\p{N}])/iu },
  { label: "aiflux", pattern: /aiflux/i },
];

const PATTERN_PARTS: Record<string, string> = {
  "{tipo}": "[a-z][a-z0-9]*",
  "{codigo}": "(?:[A-Za-z][A-Za-z0-9]*-)?\\d+",
  "{slug}": "[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*",
};
const PLACEHOLDER = /(\{tipo\}|\{codigo\}|\{slug\})/;

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

export type BranchExample = { code: string; title: string; type?: string };

export function exampleBranch(pattern: string, example: BranchExample): string {
  return pattern
    .replaceAll("{tipo}", example.type ?? "feat")
    .replaceAll("{codigo}", example.code)
    .replaceAll("{slug}", slugify(example.title) || "assunto");
}

export function matchesBranchPattern(
  branch: string,
  pattern: string,
  example: BranchExample = { code: "TS-123", title: "assunto da mudança" },
): Result<true> {
  const source = pattern
    .split(PLACEHOLDER)
    .map((part) =>
      part === "{codigo}"
        ? `(?:${PATTERN_PARTS[part]}|${escaped(example.code)})`
        : (PATTERN_PARTS[part] ?? escaped(part)),
    )
    .join("");
  if (new RegExp(`^${source}$`).test(branch)) return ok(true);
  return refuse(
    "branch_fora_do_padrao",
    `A branch "${branch}" não segue o modelo ${pattern}.`,
    `use um nome como ${exampleBranch(pattern, example)} e registre: flux tarefa registrar T-n --repo repositorio --branch ${exampleBranch(pattern, example)}`,
  );
}

type BranchNaming = { pattern: string; example: Required<BranchExample> };

export function branchNaming(epic: Epic, company: Company, task?: Task): BranchNaming {
  const isGlobalBug = task?.type === "bug" && task.origin === "global";
  return {
    pattern: isGlobalBug ? company.branchPatternBug : company.branchPatternEpic,
    example: {
      code: task?.code ?? epic.code ?? epic.key,
      title: isGlobalBug ? task.title : epic.title,
      type: task?.type === "bug" ? "fix" : "feat",
    },
  };
}

export function suggestedBranch(epic: Epic, company: Company, task?: Task): string {
  const { pattern, example } = branchNaming(epic, company, task);
  return exampleBranch(pattern, example);
}

export function checkTaskBranch(
  branch: string,
  task: Task,
  epic: Epic,
  company: Company,
): Result<true> {
  const { pattern, example } = branchNaming(epic, company, task);
  const matched = matchesBranchPattern(branch, pattern, example);
  if (matched.ok) return matched;
  return { ...matched, next: matched.next.replace("T-n", task.key) };
}

export type GitFacts = {
  repo: string;
  branch: string;
  commit: string | null;
  repoFound: boolean;
  branchExists: boolean;
  commitExists: boolean;
  commitOnBranch: boolean;
};

export type GitCheck = { verifiedInGit: boolean };

export function checkGitFacts(
  task: Pick<Task, "key" | "targets" | "commits">,
  facts: readonly GitFacts[],
): Result<GitCheck> {
  const unread: string[] = [];
  const problems: Missing[] = [];
  let verifiedInGit = true;

  for (const { repo, branch } of task.targets) {
    const known = facts.find((fact) => fact.repo === repo && fact.branch === branch);
    if (!known) unread.push(`${repo}:${branch}`);
    else if (!known.repoFound) verifiedInGit = false;
    else if (!known.branchExists) {
      problems.push({
        what: `a branch ${branch} não existe em ${repo}`,
        next: `crie a branch ${branch} em ${repo} e registre: flux tarefa registrar ${task.key} --repo ${repo} --branch ${branch}`,
      });
    }
  }
  for (const { repo, hash } of task.commits) {
    const known = facts.filter((fact) => fact.repo === repo && fact.commit === hash);
    if (known.length === 0) unread.push(`${repo}@${hash}`);
    else if (!known.some((fact) => fact.repoFound)) verifiedInGit = false;
    else if (!known.some((fact) => fact.commitExists && fact.commitOnBranch)) {
      const branches = known.map((fact) => fact.branch).join(", ");
      problems.push({
        what: known.some((fact) => fact.commitExists)
          ? `o commit ${hash} não está na branch ${branches} de ${repo}`
          : `o commit ${hash} não existe em ${repo}`,
        next: `use um commit de ${branches}: flux tarefa registrar ${task.key} --commit hash --repo ${repo}`,
      });
    }
  }

  if (unread.length > 0) {
    return refuse(
      "git_nao_lido",
      `O git ainda não foi lido para: ${unread.join(", ")}.`,
      `repita o comando. Se continuar, veja a tarefa: flux tarefa ver ${task.key}`,
    );
  }
  if (problems.length > 0) {
    return refuse(
      "git_nao_confere",
      `O git não confere com ${task.key}: ${problems.map((problem) => problem.what).join("; ")}.`,
      [...new Set(problems.map((problem) => problem.next))].join("; "),
    );
  }
  return ok({ verifiedInGit });
}

export type PullRequestDraft = Pick<
  PullRequest,
  "title" | "url" | "repo" | "branch" | "description"
>;

const isWebLink = (url: string): boolean =>
  /^https?:\/\/[^\s/]+\/\S+$/i.test(url) && pullRequestSchema.shape.url.safeParse(url).success;

const FIX_DESCRIPTION = "corrija a descrição e confira: flux pr conferir --arquivo corpo.md";

export const toolTermsIn = (text: string, { hideToolInArtifacts }: Company): string[] =>
  hideToolInArtifacts
    ? TOOL_TERMS.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label)
    : [];

function missingInText(
  { title, description }: Pick<PullRequestDraft, "title" | "description">,
  company: Company,
): Missing[] {
  const { prStandard } = company;
  const text = withoutAccents(`${title}\n${description}`);
  const forbidden = [
    ...prStandard.forbiddenTerms.filter((term) => text.includes(withoutAccents(term))),
    ...toolTermsIn(text, company),
  ];
  const problems = [
    ...(description.trim()
      ? missingHeadings(description, prStandard.requiredSections, [2, 3]).map(
          (section) => `seção "${section}"`,
        )
      : ["descrição"]),
    ...forbidden.map((term) => `retirar o termo proibido "${term}"`),
  ];
  return problems.map((what) => ({ what, next: FIX_DESCRIPTION }));
}

export function validatePullRequestDescription(
  description: string,
  company: Company,
): Result<true> {
  const missing = missingInText({ title: "", description }, company);
  if (missing.length === 0) return ok(true);
  return refuseMissing(
    "descricao_fora_do_padrao",
    "A descrição não segue o padrão de PR da empresa.",
    missing,
  );
}

export function validatePullRequest(
  pr: PullRequestDraft,
  company: Company,
  knownBranches: readonly TaskTarget[],
): Result<true> {
  const branchKnown = knownBranches.some(
    (known) => known.repo === pr.repo && known.branch === pr.branch,
  );
  const missing: Missing[] = [
    ...(pr.title.trim()
      ? []
      : [{ what: "título", next: 'informe o título: flux pr registrar ... --titulo "título"' }]),
    ...(isWebLink(pr.url)
      ? []
      : [{ what: "link do PR", next: "informe o link: flux pr registrar ... --url url" }]),
    ...(pr.repo.trim()
      ? []
      : [{ what: "repositório", next: "informe: flux pr registrar ... --repo repositorio" }]),
    ...(branchKnown
      ? []
      : [
          {
            what: `branch já registrada em uma tarefa ("${pr.branch}" em ${pr.repo || "nenhum repositório"} não está)`,
            next: `registre a branch na tarefa: flux tarefa registrar T-n --repo ${pr.repo || "repositorio"} --branch ${pr.branch || "branch"}`,
          },
        ]),
    ...missingInText(pr, company),
  ];
  if (missing.length === 0) return ok(true);
  return refuseMissing("pr_fora_do_padrao", "O PR não pode ser registrado.", missing);
}

export type BranchFacts = {
  repo: string;
  branch: string;
  base: string;
  repoFound: boolean;
  existsLocally: boolean;
  pushed: boolean;
  ahead: number | null;
  behind: number | null;
  commits: BranchUsage["commits"];
  fetchedAt: Timestamp | null;
};

export function summarizeRepoUsage(
  tasks: readonly Task[],
  prs: readonly PullRequest[],
  gitFacts: readonly BranchFacts[],
): RepoUsage[] {
  const active = tasks.filter((task) => task.status !== "discarded");
  const targets = active.flatMap((task) => task.targets);
  const used = [...targets, ...prs.map(({ repo, branch }) => ({ repo, branch }))];
  const repos = [...new Set(used.map(({ repo }) => repo))].sort();

  return repos.map((repo) => {
    const ownTasks = active.filter((task) => task.targets.some((target) => target.repo === repo));
    const ownPrs = prs.filter((pr) => pr.repo === repo);
    const names = [
      ...new Set(used.filter((item) => item.repo === repo).map((item) => item.branch)),
    ];
    const facts = names.map((branch) =>
      gitFacts.find((fact) => fact.repo === repo && fact.branch === branch && fact.repoFound),
    );
    return {
      repo,
      branches: names.map((branch, index): BranchUsage => {
        const fact = facts[index];
        if (fact?.existsLocally) {
          const { base, commits, ahead, behind, existsLocally, pushed } = fact;
          return { branch, base, commits, ahead, behind, existsLocally, pushed };
        }
        const planned = gitFacts.find((item) => item.repo === repo && item.branch === branch);
        const registered = ownTasks
          .filter((task) => task.targets.some((t) => t.repo === repo && t.branch === branch))
          .flatMap((task) => task.commits.filter((commit) => commit.repo === repo));
        const unique = new Map(
          registered.map(({ hash, message }) => [hash, { hash, message, author: null }]),
        );
        return {
          branch,
          base: planned?.base ?? ownPrs.find((pr) => pr.branch === branch)?.baseBranch ?? "main",
          commits: [...unique.values()],
          ahead: null,
          behind: null,
          existsLocally: false,
          pushed: fact?.pushed ?? false,
        };
      }),
      taskKeys: ownTasks.map((task) => task.key),
      pr: ownPrs.findLast((pr) => pr.state !== "fechado") ?? ownPrs.at(-1) ?? null,
      verifiedInGit: facts.every((fact) => fact !== undefined),
      fetchedAt: facts.find((fact) => fact?.fetchedAt)?.fetchedAt ?? null,
    };
  });
}
