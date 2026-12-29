import { describe, expect, test } from "vitest";
import {
  approvalEffect,
  type Bug,
  boardOf,
  boardSituations,
  bugCard,
  bugSituation,
  describeBug,
  type Epic,
  epicPublicationOf,
  type PullRequest,
  reopenEpic,
  returnToExecution,
  SITUATIONS,
  type Situation,
  situationHint,
  stateLabel,
  taskCard,
  taskSituation,
} from "../src/index.ts";
import { accepted, bug, epic, globalEpic, NOW, pr, snapshot, task, you } from "./support.ts";

const global = (patch: Partial<Bug> = {}): Bug =>
  bug({
    key: "B-1",
    epicKey: "EP-0",
    origin: "global",
    status: "done",
    targets: [
      { repo: "api", branch: "hotfix/b-1" },
      { repo: "web", branch: "hotfix/b-1" },
    ],
    ...patch,
  });
const prs = (...states: PullRequest["state"][]): PullRequest[] =>
  states.map((state, index) =>
    pr({ id: `pr-${index}`, repo: index ? "web" : "api", state, epicKey: null, taskKeys: ["B-1"] }),
  );

describe("situação do bug global", () => {
  test.each<[Bug["status"], PullRequest["state"][], Situation]>([
    ["todo", [], "a_fazer"],
    ["todo", ["em_producao"], "a_fazer"],
    ["doing", [], "em_andamento"],
    ["blocked", [], "bloqueado"],
    ["review", [], "em_conferencia"],
    ["verified", [], "conferido"],
    ["discarded", ["aberto"], "descartado"],
    ["done", [], "pronto_para_pr"],
    ["done", ["fechado"], "pronto_para_pr"],
    ["done", ["aberto"], "pr_aberto"],
    ["done", ["mergeado"], "aguardando_deploy"],
    ["done", ["em_producao"], "concluido"],
    ["done", ["em_producao", "aberto"], "pr_aberto"],
    ["done", ["aberto", "mergeado"], "pr_aberto"],
    ["done", ["em_producao", "mergeado"], "aguardando_deploy"],
    ["done", ["em_producao", "em_producao"], "concluido"],
  ])("%s com PRs %o é %s", (status, states, expected) => {
    const own = global({ status });
    expect(bugSituation(own, [own], prs(...states))).toBe(expected);
  });

  test("os rótulos são os mesmos para tarefa e bug; sem os PRs, done é Aprovado", () => {
    expect(stateLabel(global())).toBe("Aprovado");
    expect(stateLabel({ ...global(), situation: "pr_aberto" })).toBe("PR aberto");
    expect(stateLabel({ ...global(), situation: "concluido" })).toBe("Concluído");
    expect(stateLabel(task({ status: "done" }))).toBe("Aprovado");
    expect(stateLabel(task({ status: "blocked" }))).toBe("Bloqueado");
    expect(stateLabel(task({ status: "verified" }))).toBe("Conferido");
    expect(stateLabel(global({ status: "verified" }))).toBe("Conferido");
  });

  test("o quadro tem uma coluna por situação e cada bug em uma só", () => {
    const tasks = [
      global({ key: "B-1" }),
      global({ key: "B-2", status: "todo", targets: [] }),
      global({ key: "B-3", status: "discarded" }),
    ];
    const cards = tasks.map((task) =>
      bugCard(
        taskCard(task, globalEpic(), tasks, undefined, NOW, "a_fazer") as Parameters<
          typeof bugCard
        >[0],
        { tasks, pullRequests: prs("aberto"), documents: [], releases: [] },
      ),
    );
    const board = boardOf(globalEpic(), cards, []);
    expect(board.map(({ situation }) => situation)).toEqual([...SITUATIONS]);
    const filled = board.flatMap(({ situation, items }) =>
      items.map(({ card }) => [situation, card.key]),
    );
    expect(filled).toEqual([
      ["a_fazer", "B-2"],
      ["pr_aberto", "B-1"],
      ["descartado", "B-3"],
    ]);
  });
});

type Pr = [repo: string, state: PullRequest["state"]];

describe("situação da tarefa de épico: o conjunto sobe junto", () => {
  const commit = (repo: string) => ({ repo, hash: "abc1234", message: "feat: x" });
  const both = [
    task({ key: "T-1", status: "done", commits: [commit("api")] }),
    task({ key: "T-2", status: "done", commits: [commit("web")] }),
    task({ key: "T-3", status: "discarded", commits: [commit("app")] }),
  ];
  const registered = (list: Pr[]) =>
    list.map(([repo, state], index) => pr({ id: `pr-${index}`, repo, state }));
  const situations = (patch: Partial<Epic>, list: Pr[]) => {
    const scene = { epic: epic(patch), tasks: both, pullRequests: registered(list) };
    return both.map((item) => taskSituation(item, scene));
  };

  test.each<[string, Partial<Epic>, Pr[], Situation]>([
    ["sem PR", { phase: "publicar" }, [], "pronto_para_pr"],
    ["PR faltando em um repositório", { phase: "publicar" }, [["api", "aberto"]], "pronto_para_pr"],
    [
      "PR fechado não conta",
      { phase: "publicar" },
      [
        ["api", "aberto"],
        ["web", "fechado"],
      ],
      "pronto_para_pr",
    ],
    [
      "um aberto",
      { phase: "publicar" },
      [
        ["api", "mergeado"],
        ["web", "aberto"],
      ],
      "pr_aberto",
    ],
    [
      "um aberto e um em produção",
      { phase: "subir" },
      [
        ["api", "em_producao"],
        ["web", "aberto"],
      ],
      "pr_aberto",
    ],
    [
      "fechado e refeito",
      { phase: "publicar" },
      [
        ["api", "aberto"],
        ["web", "fechado"],
        ["web", "aberto"],
      ],
      "pr_aberto",
    ],
    [
      "todos mesclados",
      { phase: "subir" },
      [
        ["api", "mergeado"],
        ["web", "mergeado"],
      ],
      "aguardando_deploy",
    ],
    [
      "parte em produção",
      { phase: "subir" },
      [
        ["api", "em_producao"],
        ["web", "mergeado"],
      ],
      "aguardando_deploy",
    ],
    [
      "todos em produção",
      { phase: "subir" },
      [
        ["api", "em_producao"],
        ["web", "em_producao"],
      ],
      "concluido",
    ],
    [
      "encerrado",
      { phase: "encerrado" },
      [
        ["api", "mergeado"],
        ["web", "mergeado"],
      ],
      "concluido",
    ],
    ["trilha simples em execução", { track: "simples", phase: "executar" }, [], "concluido"],
    ["trilha simples encerrada", { track: "simples", phase: "encerrado" }, [], "concluido"],
    [
      "de volta em execução, PR aberto",
      { phase: "executar", round: 2 },
      [
        ["api", "aberto"],
        ["web", "aberto"],
      ],
      "pr_aberto",
    ],
    [
      "de volta em execução, PR mesclado",
      { phase: "executar", round: 2 },
      [
        ["api", "mergeado"],
        ["web", "mergeado"],
      ],
      "aguardando_deploy",
    ],
    [
      "reaberto depois da produção",
      { phase: "executar", round: 2 },
      [
        ["api", "em_producao"],
        ["web", "em_producao"],
      ],
      "aguardando_deploy",
    ],
  ])("%s", (_name, patch, list, expected) => {
    expect(situations(patch, list)).toEqual([expected, expected, "descartado"]);
  });

  test("antes da aprovação, vale o status, com ou sem PR", () => {
    const scene = { epic: epic(), tasks: both, pullRequests: registered([["api", "aberto"]]) };
    const of = (status: Bug["status"]) => taskSituation(bug({ status }), scene);
    expect(
      (["todo", "doing", "blocked", "review", "verified"] as const).map((status) => of(status)),
    ).toEqual(["a_fazer", "em_andamento", "bloqueado", "em_conferencia", "conferido"]);
  });

  test("commit em repositório novo na rodada seguinte volta o conjunto para Pronto para PR", () => {
    const scene = {
      epic: epic({ phase: "publicar", round: 2 }),
      tasks: [...both, task({ key: "T-4", status: "done", commits: [commit("app")] })],
      pullRequests: registered([
        ["api", "mergeado"],
        ["web", "mergeado"],
      ]),
    };
    expect(epicPublicationOf(scene)).toBe("sem_pr");
  });

  test("voltar para execução e reabrir não deixam a tarefa como concluída", () => {
    const pullRequests = registered([
      ["api", "em_producao"],
      ["web", "em_producao"],
    ]);
    const before = snapshot({ epic: epic({ phase: "subir" }), tasks: both, pullRequests });
    const [first] = both;
    if (!first) throw new Error("sem tarefa");
    expect(taskSituation(first, before)).toBe("concluido");
    const returned = accepted(returnToExecution(before, { reason: "Defeito" }, you, NOW));
    expect(taskSituation(first, { ...before, epic: returned.epic })).toBe("aguardando_deploy");
    const closed = { ...before, epic: epic({ phase: "encerrado", phaseState: "entregue" }) };
    const reopened = accepted(
      reopenEpic(closed, { phase: "executar", reason: "Defeito" }, you, NOW),
    );
    expect(taskSituation(first, { ...closed, epic: reopened.epic })).toBe("aguardando_deploy");
  });

  test("o texto de aprovar diz para onde as tarefas vão e que nada sobe", () => {
    const effect = (patch: Partial<Epic>, list: Pr[] = []) =>
      approvalEffect({ epic: epic(patch), tasks: both, pullRequests: registered(list) });
    expect(effect({ phase: "conferir" })).toBe(
      "Aprovar não sobe nada: as tarefas vão para Pronto para PR e o épico segue para Publicar.",
    );
    expect(
      effect({ phase: "conferir", round: 2 }, [
        ["api", "aberto"],
        ["web", "aberto"],
      ]),
    ).toContain("vão para PR aberto");
    expect(effect({ phase: "conferir", track: "simples" })).toBe(
      "Aprovar não sobe nada: as tarefas vão para Concluído e o épico é encerrado.",
    );
  });

  test("a dica de Conferido muda no épico, e a de Concluído na trilha simples", () => {
    expect(situationHint("conferido", globalEpic())).toBe("Falta você aprovar");
    expect(situationHint("conferido", epic())).toBe("Você aprova tudo no fim");
    expect(situationHint("concluido", epic())).toBe("Em produção");
    expect(situationHint("concluido", epic({ track: "simples" }))).toContain("não tem deploy");
  });

  test("a trilha simples não tem colunas de PR nem de deploy", () => {
    expect(boardSituations(epic({ track: "simples" }))).not.toContain("pronto_para_pr");
    expect(boardSituations(epic({ track: "completa" }))).toContain("aguardando_deploy");
  });
});

describe("descrição do bug em blocos", () => {
  test("campos em lista viram blocos; anotações e o resto ficam à parte", () => {
    const read = describeBug(
      "**Registrado em:** 05/03/2026\n\n## O bug\n\n- **Problema:** soma errada\n  - no total\n- **Correção:** somar certo.\n\n## Execução\n\n| Campo | Valor |",
    );
    expect(read.main).toEqual([
      { title: "Problema", text: "soma errada\n- no total" },
      { title: "Correção", text: "somar certo." },
    ]);
    expect(read.notes).toEqual([{ title: "Registrado em", text: "05/03/2026" }]);
    expect(read.more).toEqual([{ title: "Execução", text: "| Campo | Valor |" }]);
  });

  test("seções viram blocos", () => {
    expect(describeBug("## Problema\n\nsoma errada\n\n## Correção\n\nsomar certo").main).toEqual([
      { title: "Problema", text: "soma errada" },
      { title: "Correção", text: "somar certo" },
    ]);
  });

  test("texto sem estrutura fica inteiro", () => {
    expect(describeBug("Some certo.\n\nSem **negrito** no início.")).toEqual({
      main: [{ title: null, text: "Some certo.\n\nSem **negrito** no início." }],
      notes: [],
      more: [],
    });
    expect(describeBug("").main).toEqual([]);
  });

  test("nada se perde quando a lista mistura itens com e sem nome", () => {
    const text = "- **Problema:** um\n- item solto";
    expect(describeBug(`## O bug\n\n${text}`).main).toEqual([{ title: "O bug", text }]);
  });
});
