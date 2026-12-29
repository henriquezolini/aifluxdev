import { describe, expect, test } from "vitest";
import {
  type Bug,
  bugCard,
  bugPublication,
  type DeployStep,
  guideExcerpt,
  nextReleaseAction,
  type ReleaseSnapshot,
  releaseView,
  taskCard,
} from "../src/index.ts";
import {
  bug,
  doc,
  EVIDENCE,
  globalEpic,
  NOW,
  pr,
  release,
  releaseSnapshot,
  step,
} from "./support.ts";

const done = (n: number, patch: Partial<Bug> = {}): Bug =>
  bug({
    key: `B-${n}`,
    epicKey: "EP-0",
    origin: "global",
    status: "done",
    order: n,
    targets: [{ repo: "api", branch: `hotfix/b-${n}` }],
    ...patch,
  });
const passo = (n: number, taskKey: string, patch: Partial<DeployStep> = {}): DeployStep =>
  step(n, { epicKey: null, releaseKey: "L-1", taskKey, ...patch });
const checked = {
  doneAt: NOW,
  checkedAt: NOW,
  checkedBySessionId: "A",
  evidence: EVIDENCE,
};
const guide = (taskKey: string) =>
  doc("roteiro-deploy", { id: `roteiro-${taskKey}`, epicKey: "EP-0", taskKey });

const tasks = [
  done(1, { dependsOn: ["B-2"] }),
  done(2, { group: "frete", targets: [{ repo: "web", branch: "hotfix/frete" }] }),
  done(3, { group: "frete", targets: [{ repo: "web", branch: "hotfix/frete" }] }),
];
const state = (
  status: ReleaseSnapshot["release"]["status"],
  patch: Partial<ReleaseSnapshot> = {},
): ReleaseSnapshot =>
  releaseSnapshot({
    release: release({ status, taskKeys: ["B-1", "B-2", "B-3"] }),
    tasks,
    ...patch,
  });
const guides = [guide("B-1"), guide("B-2")];

describe("página do lote", () => {
  test("põe os bugs na ordem de publicação e conta os passos de cada um", () => {
    const steps = [passo(1, "B-2", checked), passo(2, "B-2"), passo(3, "B-1")];
    const pullRequests = [
      pr({ epicKey: null, releaseKey: "L-1", taskKeys: ["B-2", "B-3"], state: "mergeado" }),
    ];
    const { progress } = releaseView(state("subindo", { steps, pullRequests }), guides, NOW);
    expect(progress).toEqual([
      { key: "B-2", checked: 1, total: 2, situation: "aguardando_deploy", removal: null },
      { key: "B-3", checked: 1, total: 2, situation: "aguardando_deploy", removal: null },
      { key: "B-1", checked: 0, total: 1, situation: "pronto_para_pr", removal: null },
    ]);
  });

  test("cada passo aponta a parte certa do roteiro do bug dono, ou do grupo", () => {
    const steps = [
      passo(1, "B-2"),
      passo(2, "B-3"),
      passo(3, "B-1"),
      passo(1, "B-1", { kind: "preparo" }),
    ];
    const view = releaseView(state("subindo", { steps }), guides, NOW);
    expect(view.script).toMatchObject([
      { n: 1, repo: "web", documentId: "roteiro-B-2", part: 1, parts: 2 },
      { n: 2, repo: "web", documentId: "roteiro-B-2", part: 2, parts: 2 },
      { n: 3, repo: "api", documentId: "roteiro-B-1", part: 1, parts: 1 },
      { kind: "preparo", n: 1, documentId: "roteiro-B-1", part: 1, parts: 1 },
    ]);
    expect(view.guides.map(({ id }) => id)).toEqual(["roteiro-B-2", "roteiro-B-1"]);
    expect(releaseView(state("subindo", { steps }), [], NOW).script[0]?.documentId).toBeNull();
  });

  test("em publicar dá para cancelar e retirar, com o motivo quando não dá", () => {
    const free = releaseView(state("publicar"), guides, NOW);
    expect(free.decisions).toEqual([{ name: "cancelar", label: "Cancelar lote", blocked: null }]);
    expect(free.markable).toEqual({ preparo: null, passo: null });
    expect(free.blockedStep).toBeNull();
    const removal = (key: string) => free.progress.find((item) => item.key === key)?.removal;
    expect(removal("B-1")).toEqual({ blocked: null });
    expect(removal("B-2")?.blocked).toContain("B-1 depende de B-2");
    const pullRequests = [pr({ epicKey: null, releaseKey: "L-1", taskKeys: ["B-1"] })];
    const held = releaseView(state("publicar", { pullRequests }), guides, NOW);
    expect(held.decisions[0]?.blocked).toContain("já tem PR registrado");
  });

  test("na subida diz qual passo marcar e o que segura o encerramento", () => {
    const steps = [passo(1, "B-2", { doneAt: NOW }), passo(2, "B-1")];
    const view = releaseView(state("subindo", { steps }), guides, NOW);
    expect(view.markable).toEqual({ preparo: null, passo: 2 });
    expect(view.blockedStep).toBeNull();
    expect(view.decisions).toMatchObject([{ name: "encerrar" }]);
    expect(view.decisions[0]?.blocked).not.toBeNull();
    const prep = passo(1, "B-2", { kind: "preparo", title: "Avisar o time" });
    const waiting = releaseView(state("subindo", { steps: [prep, ...steps] }), guides, NOW);
    expect(waiting.markable).toEqual({ preparo: 1, passo: 2 });
    expect(waiting.blockedStep).toContain("Avisar o time");
    expect(releaseView(state("publicado"), guides, NOW).decisions).toEqual([
      { name: "iniciar-subida", label: "Iniciar subida", blocked: null },
    ]);
  });

  test("a ação do lote diz de qual lote é", () => {
    expect(
      nextReleaseAction(state("publicado"), [], NOW).map(({ releaseKey }) => releaseKey),
    ).toEqual(["L-1", "L-1"]);
  });
});

describe("trecho do roteiro do bug", () => {
  const script =
    "## Contexto\nx\n## Passo 1: Subir\nA\n## Passo 2: Conferir\nB\n## Voltar atrás\nC";

  test("acha pelo título e, sem título igual, pela posição", () => {
    expect(guideExcerpt(script, { title: "Conferir", part: 1, parts: 3 })?.body).toBe("B");
    expect(guideExcerpt(script, { title: "Outro nome", part: 1, parts: 2 })?.body).toBe("A");
  });

  test("não arrisca trecho quando a contagem não bate", () => {
    expect(guideExcerpt(script, { title: "Outro nome", part: 1, parts: 3 })).toBeNull();
  });
});

test("o cartão de bug global leva PRs, lote e roteiro", () => {
  const scene = {
    tasks,
    pullRequests: [],
    documents: [],
    releases: [release({ taskKeys: ["B-1"] })],
  };
  const card = taskCard(tasks[0] as Bug, globalEpic(), tasks, undefined, NOW, "pronto_para_pr");
  expect(card).not.toHaveProperty("lacksGuide");
  if (card.type !== "bug") throw new Error("era para ser bug");
  expect(bugCard(card, scene).situation).toBe("pronto_para_pr");
  expect(bugPublication(card, scene)).toMatchObject({
    situation: "pronto_para_pr",
    release: { key: "L-1" },
    lacksGuide: false,
  });
});
