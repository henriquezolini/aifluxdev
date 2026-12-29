import { describe, expect, test } from "vitest";
import {
  type Bug,
  isInProduction,
  type PullRequest,
  publicationOf,
  publicationOrder,
  publicationPlan,
  pullRequestsOf,
  releaseStepOrder,
} from "../src/index.ts";
import { accepted, bug, expectActionableRefusals, pr, refused } from "./support.ts";

const item = (n: number, patch: Partial<Bug> = {}, repo = "api"): Bug =>
  bug({
    key: `B-${n}`,
    origin: "global",
    status: "done",
    order: n,
    targets: [{ repo, branch: `hotfix/b-${n}` }],
    ...patch,
  });
const order = (bugs: Bug[]) => accepted(publicationOrder(bugs)).map(({ key }) => key);
const steps = (bugs: Bug[]) =>
  accepted(
    releaseStepOrder(
      bugs,
      Object.fromEntries(bugs.map(({ key }) => [key, [`${key}a`, `${key}b`]])),
    ),
  );

describe("publicationOrder", () => {
  test("cadeia e diamante saem na ordem das dependências", () => {
    const chain = [item(1, { dependsOn: ["B-2"] }), item(2, { dependsOn: ["B-3"] }), item(3)];
    expect(order(chain)).toEqual(["B-3", "B-2", "B-1"]);
    const diamond = [
      item(1, { dependsOn: ["B-2", "B-3"] }),
      item(2, { dependsOn: ["B-4"] }),
      item(3, { dependsOn: ["B-4"], criticality: "alta" }),
      item(4),
    ];
    expect(order(diamond)).toEqual(["B-4", "B-3", "B-2", "B-1"]);
  });

  test("no mesmo nível: criticidade, prioridade e repositório", () => {
    const bugs = [
      item(1, {}, "web"),
      item(2, {}, "api"),
      item(3, { priority: 2 }),
      item(4, { priority: 1 }),
      item(5, { criticality: "critica" }),
      item(10),
      item(9, { order: 10 }),
    ];
    expect(order(bugs)).toEqual(["B-5", "B-4", "B-3", "B-2", "B-9", "B-10", "B-1"]);
  });

  test("bugs do grupo saem juntos, depois do que qualquer um deles exige", () => {
    const bugs = [
      item(1, { group: "envio", criticality: "critica" }),
      item(2, { group: "envio", dependsOn: ["B-3"] }),
      item(3),
      item(4, { dependsOn: ["B-1"] }),
    ];
    expect(order(bugs)).toEqual(["B-3", "B-1", "B-2", "B-4"]);
    expect(order([item(1, { group: "g", dependsOn: ["B-2"] }), item(2, { group: "g" })])).toEqual([
      "B-2",
      "B-1",
    ]);
  });

  test("dependência de fora da lista não conta", () => {
    expect(order([item(1, { dependsOn: ["B-99"] })])).toEqual(["B-1"]);
    expect(order([])).toEqual([]);
  });

  test("ciclo é recusado com os bugs envolvidos, e só eles", () => {
    const cycle = [
      item(1, { dependsOn: ["B-2"] }),
      item(2, { dependsOn: ["B-1"] }),
      item(3, { dependsOn: ["B-1"] }),
      item(4),
    ];
    expect(refused(publicationOrder(cycle), "ciclo_de_dependencias").message).toBe(
      "Há dependência em ciclo entre: B-1, B-2.",
    );
    refused(publicationOrder([item(1, { dependsOn: ["B-1"] })]), "ciclo_de_dependencias");
    const throughGroup = [
      item(1, { group: "g" }),
      item(2, { dependsOn: ["B-1"] }),
      item(3, { group: "g", dependsOn: ["B-2"] }),
    ];
    refused(publicationOrder(throughGroup), "ciclo_de_dependencias");
    refused(releaseStepOrder(cycle, {}), "ciclo_de_dependencias");
  });
});

describe("releaseStepOrder", () => {
  test("cadeia mantém a ordem dos passos de cada bug", () => {
    expect(steps([item(1, { dependsOn: ["B-2"] }), item(2)])).toEqual([
      "B-2a",
      "B-2b",
      "B-1a",
      "B-1b",
    ]);
  });

  test("no mesmo nível agrupa por repositório", () => {
    const diamond = [
      item(1),
      item(2, { dependsOn: ["B-1"], priority: 1 }, "web"),
      item(3, { dependsOn: ["B-1"], priority: 2 }, "api"),
      item(4, { dependsOn: ["B-1"], priority: 3 }, "web"),
      item(5, { dependsOn: ["B-2", "B-3", "B-4"] }),
    ];
    expect(order(diamond)).toEqual(["B-1", "B-2", "B-3", "B-4", "B-5"]);
    expect(steps(diamond).filter((name) => name.endsWith("a"))).toEqual([
      "B-1a",
      "B-2a",
      "B-4a",
      "B-3a",
      "B-5a",
    ]);
  });

  test("grupo com o roteiro em um só bug vem depois da dependência do outro", () => {
    const bugs = [item(1, { group: "g" }), item(2, { group: "g", dependsOn: ["B-3"] }), item(3)];
    expect(accepted(releaseStepOrder(bugs, { "B-1": ["grupo"], "B-3": ["antes"] }))).toEqual([
      "antes",
      "grupo",
    ]);
  });
});

test("PR do bug, ou do grupo quando ele não tem o seu, e produção", () => {
  const first = item(1, { group: "g" });
  const mate = item(2, { group: "g" });
  const other = item(3);
  const bugs = [first, mate, other];
  const live = pr({ taskKeys: ["B-1"], state: "em_producao" });
  const closed = pr({ id: "pr-2", taskKeys: ["B-3"], state: "fechado" });
  expect(pullRequestsOf(mate, bugs, [live, closed])).toEqual([live]);
  expect(pullRequestsOf(other, bugs, [live, closed])).toEqual([]);
  expect(isInProduction(mate, bugs, [live])).toBe(true);
  expect(isInProduction(other, bugs, [live, closed])).toBe(false);
  expect(isInProduction({ ...first, status: "todo" }, bugs, [live])).toBe(false);
  const reopened = pr({ id: "pr-3", taskKeys: ["B-1"] });
  expect(isInProduction(first, bugs, [live, reopened])).toBe(false);
});

test.each<[PullRequest["state"][], string]>([
  [[], "sem_pr"],
  [["fechado"], "sem_pr"],
  [["aberto"], "pr_aberto"],
  [["mergeado"], "mergeado"],
  [["em_producao"], "em_producao"],
  [["aberto", "mergeado"], "pr_aberto"],
  [["aberto", "em_producao"], "pr_aberto"],
  [["mergeado", "em_producao"], "mergeado"],
  [["mergeado", "mergeado"], "mergeado"],
  [["fechado", "em_producao"], "em_producao"],
  [["aberto", "mergeado", "em_producao", "fechado"], "pr_aberto"],
])("publicação com PRs %j é %s", (states, expected) => {
  const pullRequests = states.map((state, index) =>
    pr({ id: `pr-${index}`, taskKeys: ["B-1"], state }),
  );
  expect(publicationOf(item(1), [item(1)], pullRequests)).toBe(expected);
  expect(publicationOf(item(2), [item(1), item(2)], pullRequests)).toBe("sem_pr");
});

test("o plano de publicação agrupa por repositório sem furar a dependência", () => {
  const bugs = [item(1, { dependsOn: ["B-2"] }), item(2, {}, "web"), item(3), item(4, {}, "web")];
  const runs = accepted(publicationPlan(bugs));
  expect(runs.map(({ repo, bugs: run }) => [repo, run.map(({ key }) => key)])).toEqual([
    ["api", ["B-3"]],
    ["web", ["B-2", "B-4"]],
    ["api", ["B-1"]],
  ]);
  refused(publicationPlan([item(1, { dependsOn: ["B-1"] })]), "ciclo_de_dependencias");
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(4));
