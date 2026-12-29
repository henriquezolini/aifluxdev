import { describe, expect, test } from "vitest";
import {
  type BranchFacts,
  checkGitFacts,
  checkTaskBranch,
  DEFAULT_PR_STANDARD,
  type GitFacts,
  matchesBranchPattern,
  type PullRequestDraft,
  repoUsageSchema,
  summarizeRepoUsage,
  validatePullRequest,
} from "../src/index.ts";
import {
  accepted,
  bug,
  company,
  epic,
  expectActionableRefusals,
  globalEpic,
  NOW,
  pr,
  refused,
  task,
} from "./support.ts";

const EPIC_PATTERN = "{tipo}/{codigo}-{slug}";

describe("matchesBranchPattern", () => {
  test.each([
    ["feat/LE-107-exportar-pedidos", EPIC_PATTERN],
    ["fix/EP-12-ajuste", EPIC_PATTERN],
    ["feat/5027-ajuste", EPIC_PATTERN],
    ["hotfix/erro-no-envio", "hotfix/{slug}"],
    ["release.1", "release.{codigo}"],
  ])("aceita %s em %s", (branch, pattern) => {
    accepted(matchesBranchPattern(branch, pattern));
  });

  test.each([
    ["minha-branch", EPIC_PATTERN],
    ["feat/exportar-pedidos", EPIC_PATTERN],
    ["feat/LE-107", EPIC_PATTERN],
    ["feat/LE-107-", EPIC_PATTERN],
    ["feat/LE-107-a b", EPIC_PATTERN],
    ["x/feat/LE-107-a", EPIC_PATTERN],
    ["feat/erro", "hotfix/{slug}"],
    ["releasex1", "release.{codigo}"],
    ["", EPIC_PATTERN],
  ])("recusa %j em %s", (branch, pattern) => {
    refused(matchesBranchPattern(branch, pattern), "branch_fora_do_padrao");
  });

  test("a recusa diz o modelo e um exemplo com o código e o título", () => {
    const refusal = refused(
      matchesBranchPattern("minha-branch", EPIC_PATTERN, {
        code: "LE-107",
        title: "Exportar pedidos: integração (versão nova) com o cliente externo",
      }),
      "branch_fora_do_padrao",
    );
    expect(refusal.message).toContain(EPIC_PATTERN);
    expect(refusal.next).toContain("feat/LE-107-exportar-pedidos-integracao-versao-nova ");
  });

  test("código fora do formato comum vale quando é o do épico", () => {
    accepted(matchesBranchPattern("feat/PORTAL-x", EPIC_PATTERN, { code: "PORTAL", title: "x" }));
  });
});

test("o exemplo usa o código da tarefa, depois o do épico, depois a chave", () => {
  const nextOf = (own: string | null, epicCode: string | null) =>
    refused(
      checkTaskBranch("x", task({ code: own }), epic({ code: epicCode }), company()),
      "branch_fora_do_padrao",
    ).next;
  expect(nextOf("TS-2", "TS-1")).toContain("feat/TS-2-epico");
  expect(nextOf(null, "TS-1")).toContain("feat/TS-1-epico");
  expect(nextOf(null, null)).toContain("feat/EP-1-epico");
  const globalBug = bug({ origin: "global", title: "!!!" });
  refused(
    checkTaskBranch("feat/TS-1-x", globalBug, globalEpic(), company()),
    "branch_fora_do_padrao",
  );
  accepted(checkTaskBranch("feat/TS-1-x", bug(), epic(), company()));
});

describe("regra 4b: checkGitFacts", () => {
  const fact = (patch: Partial<GitFacts> = {}): GitFacts => ({
    repo: "api",
    branch: "x",
    commit: null,
    repoFound: true,
    branchExists: true,
    commitExists: false,
    commitOnBranch: false,
    ...patch,
  });
  const targets = [
    { repo: "api", branch: "x" },
    { repo: "api", branch: "y" },
  ];
  const commits = [{ repo: "api", hash: "abcdef1", message: "m" }];
  const own = { key: "T-1", targets, commits };

  test("commit em uma das branches do repositório é aceito", () => {
    const facts = [
      fact(),
      fact({ branch: "y" }),
      fact({ commit: "abcdef1", commitExists: true }),
      fact({ branch: "y", commit: "abcdef1", commitExists: true, commitOnBranch: true }),
    ];
    expect(accepted(checkGitFacts(own, facts))).toEqual({ verifiedInGit: true });
  });

  test("recusa lista tudo o que não confere", () => {
    const refusal = refused(
      checkGitFacts(own, [
        fact({ branchExists: false }),
        fact({ branch: "y" }),
        fact({ branch: "y", commit: "abcdef1", commitExists: true }),
      ]),
      "git_nao_confere",
    );
    expect(refusal.message).toContain("a branch x não existe em api");
    expect(refusal.message).toContain("o commit abcdef1 não está na branch y de api");
    const absent = refused(
      checkGitFacts({ ...own, targets: [] }, [fact({ commit: "abcdef1" })]),
      "git_nao_confere",
    );
    expect(absent.message).toContain("o commit abcdef1 não existe em api");
  });

  test("repositório não encontrado é aceito sem conferência; fato ausente é recusado", () => {
    const lost = { repoFound: false, branchExists: false };
    expect(
      accepted(
        checkGitFacts(own, [
          fact(lost),
          fact({ ...lost, branch: "y" }),
          fact({ ...lost, commit: "abcdef1" }),
        ]),
      ),
    ).toEqual({ verifiedInGit: false });
    const refusal = refused(checkGitFacts(own, [fact()]), "git_nao_lido");
    expect(refusal.message).toContain("api:y, api@abcdef1");
  });

  test("tarefa sem código não precisa de fatos", () => {
    accepted(checkGitFacts({ key: "T-1", targets: [], commits: [] }, []));
  });
});

describe("regra 4c: validatePullRequest", () => {
  const sections = DEFAULT_PR_STANDARD.requiredSections;
  const body = (titles: string[]) => titles.map((title) => `## ${title}\n\nTexto.`).join("\n\n");
  const known = [{ repo: "api", branch: "feat/TS-1-x" }];
  const strict = company({ prStandard: DEFAULT_PR_STANDARD });
  const draft = (patch: Partial<PullRequestDraft> = {}): PullRequestDraft => ({
    title: "Permissão nova",
    url: "https://github.com/exemplo/api/pull/1",
    repo: "api",
    branch: "feat/TS-1-x",
    description: body(sections),
    ...patch,
  });
  const validate = (patch: Partial<PullRequestDraft>, target = strict) =>
    validatePullRequest(draft(patch), target, known);

  test("aceita o PR completo, com ### e sem diferenciar acento e caixa", () => {
    accepted(validate({}));
    accepted(validate({ description: body(sections).replaceAll("## ", "### ") }));
    accepted(validate({ description: body(sections).toUpperCase().replace("NÃO", "NAO") }));
  });

  test("seção faltando é listada, e só ela", () => {
    for (const missing of sections) {
      const refusal = refused(
        validate({ description: body(sections.filter((title) => title !== missing)) }),
        "pr_fora_do_padrao",
      );
      expect(refusal.message).toBe(`O PR não pode ser registrado. Falta: seção "${missing}".`);
    }
  });

  test.each(["co-authored-by: Fulano", "GENERATED WITH algo", "https://Claude.AI/code/1", "🤖"])(
    "termo proibido é recusado em qualquer caixa: %s",
    (term) => {
      const inBody = refused(
        validate({ description: `${body(sections)}\n\n${term}` }),
        "pr_fora_do_padrao",
      );
      expect(inBody.message).toContain("termo proibido");
      refused(validate({ title: `PR ${term}` }), "pr_fora_do_padrao");
    },
  );

  test("menção ao painel só é proibida quando a empresa pede", () => {
    const description = `${body(sections)}\n\nFeito com o flux.`;
    accepted(validate({ description }));
    const hidden = { ...strict, hideToolInArtifacts: true };
    refused(validate({ description }, hidden), "pr_fora_do_padrao");
    accepted(validate({ description: `${body(sections)}\n\nMuda o fluxo do painel.` }, hidden));
  });

  test("título, link, repositório, branch e descrição faltando saem na mesma recusa", () => {
    const refusal = refused(
      validate({ title: " ", url: "javascript:alert(1)", repo: "", branch: "", description: "" }),
      "pr_fora_do_padrao",
    );
    for (const item of [
      "título",
      "link do PR",
      "repositório",
      "branch já registrada",
      "descrição",
    ]) {
      expect(refusal.message).toContain(item);
    }
  });

  test("branch que nenhuma tarefa registrou é recusada, mesmo existindo em outro repositório", () => {
    refused(validate({ branch: "feat/TS-1-y" }), "pr_fora_do_padrao");
    refused(validate({ repo: "web" }), "pr_fora_do_padrao");
  });
});

describe("summarizeRepoUsage", () => {
  const commit = { hash: "abcdef1", message: "m" };
  const tasks = [
    task({
      targets: [
        { repo: "web", branch: "x" },
        { repo: "api", branch: "x" },
      ],
      commits: [{ repo: "api", ...commit }],
    }),
    task({
      key: "T-2",
      targets: [{ repo: "api", branch: "x" }],
      commits: [{ repo: "api", ...commit }],
    }),
    task({ key: "T-3", targets: [{ repo: "fora", branch: "x" }], status: "discarded" }),
  ];
  const facts: BranchFacts = {
    repo: "api",
    branch: "x",
    base: "develop",
    repoFound: true,
    existsLocally: true,
    pushed: true,
    ahead: 3,
    behind: 12,
    commits: [
      { ...commit, author: "Ana" },
      { hash: "abcdef2", message: "n", author: "Bia" },
    ],
    fetchedAt: NOW,
  };

  test("junta tarefas, branches, PR e fatos por repositório", () => {
    const usage = summarizeRepoUsage(tasks, [pr({ branch: "x" })], [facts]);
    for (const item of usage) repoUsageSchema.parse(item);
    expect(
      usage.map(({ repo, taskKeys, verifiedInGit }) => [repo, taskKeys, verifiedInGit]),
    ).toEqual([
      ["api", ["T-1", "T-2"], true],
      ["web", ["T-1"], false],
    ]);
    expect(usage[0]).toMatchObject({
      branches: [{ branch: "x", base: "develop", ahead: 3, behind: 12, pushed: true }],
      pr: { id: "pr-1" },
    });
    expect(usage[0]?.branches[0]?.commits).toHaveLength(2);
    expect(usage.map(({ fetchedAt }) => fetchedAt)).toEqual([NOW, null]);
  });

  test("sem o repositório na máquina, usa o que a tarefa registrou", () => {
    const lost = { ...facts, repoFound: false };
    const [api] = summarizeRepoUsage(tasks, [], [lost]);
    expect(api).toMatchObject({
      verifiedInGit: false,
      pr: null,
      branches: [
        {
          base: "develop",
          commits: [{ ...commit, author: null }],
          ahead: null,
          existsLocally: false,
        },
      ],
    });
    const [viaPr] = summarizeRepoUsage(tasks, [pr({ branch: "x", baseBranch: "release" })], []);
    expect(viaPr?.branches[0]?.base).toBe("release");
  });

  test("branch apagada da máquina mostra os commits registrados e se foi enviada", () => {
    const gone = { ...facts, existsLocally: false, commits: [], ahead: null, behind: null };
    expect(summarizeRepoUsage(tasks, [], [gone])[0]).toMatchObject({
      verifiedInGit: true,
      branches: [{ commits: [{ ...commit, author: null }], existsLocally: false, pushed: true }],
    });
  });

  test("PR fechado só aparece se for o único", () => {
    const closed = pr({ id: "velho", state: "fechado" });
    expect(summarizeRepoUsage([], [closed], [])[0]?.pr?.id).toBe("velho");
    expect(summarizeRepoUsage([], [pr(), closed], [])[0]?.pr?.id).toBe("pr-1");
  });
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(30));
