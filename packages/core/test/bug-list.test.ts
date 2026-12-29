import { describe, expect, test } from "vitest";
import {
  BUG_NUMBERS,
  type Bug,
  type BugCard,
  type BugPage,
  type BugQuery,
  bugCard,
  bugPage,
  bugQuerySchema,
  bugSummary,
  countOpenBugs,
  lacksDeployGuide,
  releaseOf,
  taskCard,
} from "../src/index.ts";
import {
  accepted,
  bug,
  doc,
  expectActionableRefusals,
  globalEpic,
  NOW,
  pr,
  refused,
  release,
} from "./support.ts";

const item = (n: number, patch: Partial<Bug> = {}): Bug =>
  bug({
    key: `B-${n}`,
    epicKey: "EP-0",
    origin: "global",
    order: n,
    targets: [{ repo: "api", branch: `hotfix/b-${n}` }],
    ...patch,
  });

const bugs = [
  item(1, { criticality: "alta", priority: 2 }),
  item(2, { criticality: "critica", category: "seguranca", reproduced: "so_codigo" }),
  item(3, { criticality: "baixa", queued: true }),
  item(4, { queued: true, waitingOn: "o parceiro", foundInEpicKey: "EP-7" }),
  item(5, { status: "doing", queued: true, targets: [{ repo: "web", branch: "hotfix/b-5" }] }),
  item(6, { status: "verified", criticality: "alta", priority: 1 }),
  item(7, { status: "done" }),
  item(8, { status: "done" }),
  item(9, { status: "done" }),
  item(10, { status: "discarded" }),
  item(11, { status: "review", criticality: "alta", category: "seguranca", targets: [] }),
];
const pullRequests = [
  pr({ id: "pr-8", taskKeys: ["B-8"], epicKey: null, releaseKey: "L-2" }),
  pr({ id: "pr-9", taskKeys: ["B-9"], state: "em_producao", epicKey: null, releaseKey: "L-1" }),
];
const releases = [
  release({ key: "L-1", taskKeys: ["B-9"], status: "encerrado" }),
  release({ key: "L-2", taskKeys: ["B-8"], status: "publicado" }),
];
const cards = bugs.map((task) => {
  const card = taskCard(task, globalEpic(), bugs, undefined, NOW, "a_fazer") as Parameters<
    typeof bugCard
  >[0];
  return bugCard(card, { tasks: bugs, pullRequests, documents: [], releases });
});
const page = (query: BugQuery = {}, list: BugCard[] = cards): BugPage =>
  accepted(bugPage(list, bugQuerySchema.parse(query)));
const keys = (query?: BugQuery) => page(query).bugs.map(({ key }) => key.slice(2));

describe("lista de bugs globais", () => {
  test("cada bug leva a situação, os PRs, o lote e a falta do roteiro", () => {
    expect(cards[7]).toMatchObject({
      situation: "pr_aberto",
      pullRequests: [{ id: "pr-8", repo: "api", number: 1, state: "aberto" }],
      release: { key: "L-2", status: "publicado" },
      lacksGuide: false,
    });
    expect(cards[8]).toMatchObject({ situation: "concluido", release: { key: "L-1" } });
    expect(cards[4]).toMatchObject({ situation: "em_andamento", release: null, lacksGuide: true });
    expect(cards[7]).not.toHaveProperty("pullRequests.0.description");
  });

  test("ordem padrão: fila, criticidade, prioridade e chave; arquivado e descartado não entram", () => {
    expect(keys()).toEqual(["4", "3", "2", "6", "1", "11", "5", "7", "8"]);
  });

  test.each<[BugQuery, string[]]>([
    [{ situacao: "a_fazer" }, ["4", "3", "2", "1"]],
    [{ situacao: "pronto_para_pr,pr_aberto" }, ["7", "8"]],
    [{ situacao: "descartado" }, ["10"]],
    [{ situacao: "conferido,em_conferencia" }, ["6", "11"]],
    [{ criticidade: "critica,baixa" }, ["3", "2"]],
    [{ categoria: "seguranca" }, ["2", "11"]],
    [{ comprovacao: "a_confirmar" }, ["2"]],
    [{ comprovacao: "reproduzido", situacao: "a_fazer" }, ["4", "3", "1"]],
    [{ repo: "web" }, ["5"]],
    [{ situacao: "concluido" }, ["9"]],
    [{ situacao: "pr_aberto,aguardando_deploy" }, ["8"]],
    [{ fila: "1" }, ["4", "3"]],
    [{ fila: "0", situacao: "a_fazer" }, ["2", "1"]],
    [{ espera: "1" }, ["4"]],
    [{ lote: "1" }, ["8"]],
    [{ lote: "0", situacao: "pronto_para_pr" }, ["7"]],
    [{ achadoEm: "EP-7" }, ["4"]],
  ])("filtro %o", (query, expected) => {
    expect(keys(query)).toEqual(expected);
  });

  test("busca limita às chaves encontradas", () => {
    const found = accepted(bugPage(cards, bugQuerySchema.parse({}), new Set(["B-1", "B-10"])));
    expect(found.bugs.map(({ key }) => key)).toEqual(["B-1"]);
    expect(found.total).toBe(1);
  });

  test("ordenação por coluna, nos dois sentidos, com a chave no desempate", () => {
    expect(keys({ ordem: "chave" })).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "11"]);
    expect(keys({ ordem: "-chave" })[0]).toBe("11");
    expect(keys({ ordem: "prioridade" }).slice(0, 2)).toEqual(["6", "1"]);
    expect(keys({ ordem: "repositorio" }).slice(-2)).toEqual(["5", "11"]);
    expect(keys({ ordem: "situacao" })[0]).toBe("4");
    expect(keys({ ordem: "-situacao" })[0]).toBe("8");
    expect(keys({ ordem: "titulo" })).toEqual(keys());
    expect(keys({ ordem: "-criticidade" })[0]).toBe("3");
    expect(bugQuerySchema.safeParse({ ordem: "cor" }).success).toBe(false);
  });

  test("páginas não repetem nem pulam, mesmo se o último mudou de status", () => {
    const read: string[] = [];
    let cursor: string | null | undefined;
    while (cursor !== null) {
      const current = page({ limite: 2, ...(cursor ? { cursor } : {}) });
      read.push(...current.bugs.map(({ key }) => key.slice(2)));
      cursor = current.next;
    }
    expect(read).toEqual(keys());
    expect(page({ situacao: "a_fazer", cursor: "B-6" }).bugs.map(({ key }) => key)).toEqual([
      "B-1",
    ]);
    refused(bugPage(cards, bugQuerySchema.parse({ cursor: "B-99" })), "dados_invalidos");
  });

  test("resumo tem a mesma conta da lista com o mesmo filtro", () => {
    const { numbers, criticality, category, situation, repositories } = bugSummary(cards);
    for (const [name, { filter }] of Object.entries(BUG_NUMBERS)) {
      expect(numbers[name as keyof typeof numbers], name).toBe(page(filter).total);
    }
    expect(numbers).toMatchObject({ abertos: 9, critica: 1, segurancaSemCorrecao: 1 });
    expect(numbers.abertos).toBe(countOpenBugs(bugs, pullRequests));
    expect(numbers).toMatchObject({ conferidos: 1, prontos: 1, semReproducao: 1 });
    expect(criticality).toEqual({ critica: 1, alta: 3, media: 4, baixa: 1 });
    expect(category).toEqual({ bug: 7, seguranca: 2 });
    expect(situation).toMatchObject({ a_fazer: 4, pronto_para_pr: 1, pr_aberto: 1 });
    expect(situation).toMatchObject({ aguardando_deploy: 0, concluido: 1, descartado: 1 });
    expect(repositories).toEqual([
      { repo: "api", bugs: 7 },
      { repo: "web", bugs: 1 },
    ]);
  });
});

test("falta o roteiro só em bug global em andamento, e o do grupo serve", () => {
  const working = item(1, { status: "doing", group: "g" });
  const mate = item(2, { group: "g" });
  const guide = doc("roteiro-deploy", { epicKey: "EP-0", taskKey: "B-2" });
  expect(lacksDeployGuide(working, [working, mate], [])).toBe(true);
  expect(lacksDeployGuide(working, [working, mate], [guide])).toBe(false);
  expect(lacksDeployGuide(working, [working, mate], [{ ...guide, versions: [] }])).toBe(true);
  expect(lacksDeployGuide({ ...working, status: "todo" }, [], [])).toBe(false);
  expect(lacksDeployGuide({ ...working, origin: "epico" }, [], [])).toBe(false);
});

test("o lote do bug é o aberto; sem aberto, o último", () => {
  const closed = release({ key: "L-1", status: "encerrado" });
  const open = release({ key: "L-3" });
  expect(releaseOf("B-1", [open, closed])?.key).toBe("L-3");
  expect(releaseOf("B-1", [closed])?.key).toBe("L-1");
  expect(releaseOf("B-2", [closed])).toBeNull();
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(1));
