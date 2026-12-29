import { describe, expect, test } from "vitest";
import {
  applyGitHubReading,
  editPullRequest,
  gitHubReadingSchema,
  isSyncDue,
  type PullRequest,
  type PullRequestOwner,
  pullRequestInputSchema,
  pullRequestsInRelease,
  registerPullRequest,
  requireGitHubLink,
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
  release,
  session,
  step,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const targets = [{ repo: "api", branch: "feat/x" }];
const draft = {
  title: "Exportar",
  url: "https://github.com/exemplo/api/pull/12",
  repo: "api",
  branch: "feat/x",
  description: "Texto.",
};
const inEpic = (patch: Partial<Extract<PullRequestOwner, { kind: "epico" }>> = {}) =>
  ({
    kind: "epico",
    epic: epic(),
    company: company({ mainBranch: "develop" }),
    tasks: [task({ targets }), task({ key: "T-2" })],
    steps: [],
    ...patch,
  }) satisfies PullRequestOwner;
const inRelease = (patch: Partial<Extract<PullRequestOwner, { kind: "lote" }>> = {}) =>
  ({
    kind: "lote",
    release: release(),
    company: company(),
    tasks: [
      bug({ origin: "global", status: "done", targets }),
      bug({ key: "B-2", origin: "global", status: "done" }),
    ],
    steps: [],
    ...patch,
  }) satisfies PullRequestOwner;
const register = (
  owner: PullRequestOwner,
  patch: object = {},
  registered: PullRequest | null = null,
  actor = A,
) =>
  registerPullRequest(
    { id: "novo", owner, registered },
    pullRequestInputSchema.parse({ ...draft, ...patch }),
    actor,
    NOW,
  );

describe("regra 4c: registerPullRequest", () => {
  test("PR do épico nasce aberto, com o número do link, a principal e as tarefas da branch", () => {
    const { pullRequest, events } = accepted(register(inEpic()));
    expect(pullRequest).toMatchObject({
      id: "novo",
      epicKey: "EP-1",
      releaseKey: null,
      taskKeys: ["T-1"],
      baseBranch: "develop",
      number: 12,
      state: "aberto",
      syncedAt: null,
    });
    expect(events).toMatchObject([{ type: "pr_registrado", epicKey: "EP-1", before: null }]);
    const outside = { url: "https://example.invalid/api/12", baseBranch: "release" };
    expect(accepted(register(inEpic(), outside)).pullRequest).toMatchObject({
      number: null,
      baseBranch: "release",
    });
  });

  test("PR do lote guarda o bug dono e o evento diz o lote", () => {
    const { pullRequest, events } = accepted(register(inRelease()));
    expect(pullRequest).toMatchObject({ epicKey: null, releaseKey: "L-1", taskKeys: ["B-1"] });
    expect(events[0]).toMatchObject({ epicKey: "EP-0", after: { releaseKey: "L-1" } });
    expect(events[0]?.summary).toContain("L-1: ");
    refused(register(inRelease(), { taskKeys: ["B-2"] }), "tarefa_de_outro_lugar");
    refused(register(inRelease({ release: release({ status: "encerrado" }) })), "lote_encerrado");
  });

  test("tarefa de fora, tarefa descartada, épico encerrado e importador são recusados", () => {
    refused(register(inEpic(), { taskKeys: ["T-9"] }), "tarefa_de_outro_lugar");
    const discarded = inEpic({ tasks: [task({ targets, status: "discarded" })] });
    refused(register(discarded), "pr_fora_do_padrao");
    refused(register(inEpic({ epic: epic({ phase: "encerrado" }) })), "epico_encerrado");
    refused(register(inEpic(), {}, null, system), "autor_nao_permitido");
    refused(register(inEpic(), { url: "https://[/x" }), "pr_fora_do_padrao");
  });

  test("bug global só tem PR pelo lote, salvo o que já existia", () => {
    const global = inEpic({ epic: globalEpic(), tasks: [bug({ origin: "global", targets })] });
    refused(register(global), "pr_so_em_lote");
    const { pullRequest } = accepted(register(global, { existing: true }));
    expect(pullRequest).toMatchObject({ epicKey: "EP-0", releaseKey: null, taskKeys: ["B-1"] });
    expect(pullRequestsInRelease({ release: release(), pullRequests: [pullRequest] })).toHaveLength(
      1,
    );
    expect(
      pullRequestsInRelease({
        release: release({ taskKeys: ["B-2"] }),
        pullRequests: [pullRequest],
      }),
    ).toEqual([]);
  });

  test("no lote, só para bug que você já aprovou", () => {
    const sentBack = bug({ origin: "global", status: "todo", targets });
    const { message } = refused(register(inRelease({ tasks: [sentBack] })), "bug_nao_aprovado");
    expect(message).toContain('B-1 está em "A fazer"');
    const other = bug({ key: "B-2", origin: "global", status: "done", targets });
    const both = release({ taskKeys: ["B-1", "B-2"] });
    const owner = inRelease({ release: both, tasks: [sentBack, other] });
    accepted(register(owner, { taskKeys: ["B-2"] }));
    refused(register(owner, { taskKeys: ["B-1", "B-2"] }), "bug_nao_aprovado");
  });

  test("repetir o mesmo link atualiza, ou não faz nada; em outro lugar é recusado", () => {
    const { pullRequest } = accepted(register(inEpic(), { taskKeys: ["T-1", "T-2"] }));
    expect(accepted(register(inEpic(), {}, pullRequest)).events).toEqual([]);
    const again = accepted(
      register(
        inEpic(),
        { description: "Outro.", order: 2, requires: "web", baseBranch: "main" },
        { ...pullRequest, state: "mergeado" },
      ),
    );
    expect(again.pullRequest).toMatchObject({
      description: "Outro.",
      order: 2,
      requires: "web",
      state: "mergeado",
      taskKeys: ["T-1", "T-2"],
    });
    expect(again.events[0]).toMatchObject({ before: { order: null }, after: { order: 2 } });
    refused(register(inRelease(), {}, pullRequest), "pr_ja_registrado");
    refused(register(inEpic(), {}, pr({ epicKey: null, releaseKey: "L-1" })), "pr_ja_registrado");
  });
});

describe("editPullRequest", () => {
  const edit = (patch: object, owner: PullRequestOwner = inEpic(), current = pr(), actor = you) =>
    editPullRequest({ pullRequest: current, owner }, patch, actor, NOW);

  test("estado informado à mão apaga a data de leitura; repetir não muda nada", () => {
    const read = pr({ syncedAt: NOW });
    const manual = accepted(edit({ state: "mergeado" }, inEpic(), read));
    expect(manual.pullRequest).toMatchObject({ state: "mergeado", syncedAt: null });
    expect(accepted(edit({ order: 1 }, inEpic(), read)).pullRequest.syncedAt).toBe(NOW);
    expect(accepted(edit({ state: "aberto" })).events).toEqual([]);
    refused(edit({ order: 1 }, inEpic(), pr(), system), "autor_nao_permitido");
  });

  test("descrição nova passa pela regra 4c", () => {
    accepted(edit({ description: "Outra." }));
    refused(edit({ description: "" }, inEpic(), pr({ description: "Uma." })), "pr_fora_do_padrao");
  });

  test("em produção só com todos os passos conferidos; no lote, só pela conferência", () => {
    const production = { state: "em_producao" };
    refused(edit(production), "producao_pelos_passos");
    refused(edit(production, inEpic({ steps: [step(1)] })), "producao_pelos_passos");
    const done = [step(1, { doneAt: NOW, checkedAt: NOW })];
    accepted(edit(production, inEpic({ steps: done })));
    accepted(edit(production, inEpic({ epic: globalEpic() })));
    refused(edit(production, inRelease({ steps: done })), "producao_pelos_passos");
    const deployed = pr({ state: "em_producao", releaseKey: "L-1", epicKey: null });
    refused(edit({ state: "aberto" }, inRelease(), deployed), "producao_pelos_passos");
  });
});

describe("leitura do GitHub", () => {
  const reading = (patch: object = {}) =>
    gitHubReadingSchema.parse({
      state: "OPEN",
      statusCheckRollup: [],
      reviewDecision: "",
      mergeable: "MERGEABLE",
      baseRefName: "main",
      title: "Título do GitHub",
      ...patch,
    });
  const read = (patch: object, current = pr()) =>
    accepted(applyGitHubReading(current, reading(patch), null, A, NOW)).pullRequest;

  test.each([
    [null, "desconhecido"],
    [[{ status: "COMPLETED", conclusion: "SUCCESS" }, { state: "SUCCESS" }], "passando"],
    [[{ status: "COMPLETED", conclusion: "SKIPPED" }], "passando"],
    [[{ status: "IN_PROGRESS", conclusion: "" }, { state: "SUCCESS" }], "pendente"],
    [[{ state: "PENDING" }], "pendente"],
    [[{ status: "QUEUED" }, { status: "COMPLETED", conclusion: "FAILURE" }], "falhando"],
    [[{ state: "ERROR" }], "falhando"],
    [[{ status: "COMPLETED", conclusion: "CANCELLED" }], "falhando"],
    [[{ status: "COMPLETED" }], "pendente"],
  ])("verificações %j viram %s", (statusCheckRollup, checks) => {
    expect(read({ statusCheckRollup }).checks).toBe(checks);
  });

  test("estado, revisão, conflito e base são traduzidos; título e descrição ficam", () => {
    const changed = accepted(
      applyGitHubReading(
        pr(),
        reading({
          state: "MERGED",
          reviewDecision: "CHANGES_REQUESTED",
          mergeable: "CONFLICTING",
          baseRefName: "develop",
        }),
        null,
        A,
        NOW,
      ),
    );
    expect(changed.pullRequest).toMatchObject({
      state: "mergeado",
      reviewState: "mudancas_pedidas",
      hasConflict: true,
      baseBranch: "develop",
      title: "PR",
      syncedAt: NOW,
    });
    expect(changed.events).toMatchObject([{ type: "pr_lido_do_github" }]);
    expect(read({ state: "CLOSED" }).state).toBe("fechado");
    expect(read({ reviewDecision: "APPROVED" }).reviewState).toBe("aprovado");
    expect(read({ reviewDecision: "REVIEW_REQUIRED" }).reviewState).toBe("sem_revisao");
    expect(read({ mergeable: "UNKNOWN" }, pr({ hasConflict: true })).hasConflict).toBe(true);
  });

  test("em produção não volta atrás, e leitura igual não gera evento", () => {
    expect(read({ state: "MERGED" }, pr({ state: "em_producao" })).state).toBe("em_producao");
    const same = accepted(
      applyGitHubReading(pr({ reviewState: "sem_revisao" }), reading(), null, A, NOW),
    );
    expect(same).toMatchObject({ events: [], pullRequest: { syncedAt: NOW } });
    accepted(applyGitHubReading(pr(), reading(), null, system, NOW));
  });

  test("só link de PR do GitHub é lido", () => {
    accepted(requireGitHubLink("https://github.com/exemplo/api.v2/pull/12", "x"));
    for (const url of [
      "-R",
      "--web",
      "http://github.com/a/b/pull/1",
      "https://github.com/a/b/pull/1/files",
      "https://github.com/a/b/pull/0",
      "https://github.com/a/../pull/1",
      "https://github.com/-a/b/pull/1",
      "https://github.com.mal.example/a/b/pull/1",
      "https://github.com/a/b/pull/1\n--web",
      "https://example.invalid/a/b/pull/1",
    ]) {
      refused(requireGitHubLink(url, "x"), "pr_fora_do_github");
    }
  });

  test("a página relê no máximo a cada 2 minutos", () => {
    expect(isSyncDue(null, NOW)).toBe(true);
    expect(isSyncDue(NOW, "2026-12-28T12:01:59.000Z")).toBe(false);
    expect(isSyncDue(NOW, "2026-12-28T12:02:00.000Z")).toBe(true);
  });
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(20));
