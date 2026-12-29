import { describe, expect, test } from "vitest";
import {
  type BoardColumn,
  type BoardFilter,
  boardOf,
  type Epic,
  type Event,
  isStatusChange,
  matchesFilter,
  nextToStart,
  type Situation,
  type Task,
  type TaskCard,
  taskCard,
  taskDecisions,
  taskDetail,
  taskSituation,
} from "../src/index.ts";
import {
  bug,
  checked,
  criterion,
  EVIDENCE,
  epic,
  NOW,
  pendency,
  session,
  task,
  you,
} from "./support.ts";

let nextId = 1;
const event = (type: string, patch: Partial<Event> = {}): Event => ({
  id: nextId++,
  companyId: "exemplo",
  at: NOW,
  actor: you,
  epicKey: "EP-1",
  taskKey: "T-1",
  type,
  summary: "",
  before: null,
  after: null,
  ...patch,
});
const card = (item: Task, last?: Event, tasks: Task[] = [item]): TaskCard =>
  taskCard(
    item,
    epic(),
    tasks,
    last,
    NOW,
    taskSituation(item, { epic: epic(), tasks, pullRequests: [] }),
  );
const since = (day: number): Event =>
  event("tarefa_entregue", { at: `2026-12-0${day}T12:00:00.000Z`, after: { status: "review" } });

const choices = (item: Task, tasks: Task[] = [item]) =>
  taskDecisions(item, epic(), tasks, NOW).map(({ name, place }) => `${place}:${name}`);

describe("decisões da tarefa", () => {
  test.each([
    ["todo", ["menu:descartar"]],
    ["doing", ["menu:descartar"]],
    ["blocked", ["menu:descartar"]],
    ["review", ["secundaria:devolver", "menu:aprovar-sem-conferencia"]],
    ["verified", ["principal:aprovar", "secundaria:devolver"]],
    ["done", ["menu:devolver"]],
    ["discarded", ["principal:restaurar"]],
  ] as const)("em %s", (status, expected) => {
    const found = taskDecisions(task({ status }), epic(), [], NOW);
    expect(found.map(({ name, place }) => `${place}:${name}`)).toEqual(expected);
    expect(found.every(({ blocked }) => blocked === null)).toBe(true);
  });

  test.each([
    ["devolver", "done"],
    ["restaurar", "discarded"],
  ] as const)("%s aparece bloqueado, com o motivo, quando a fase não executa", (name, status) => {
    const blockedIn = (patch: Partial<Epic>) =>
      taskDecisions(task({ status }), epic(patch), [], NOW).find((item) => item.name === name)
        ?.blocked;
    expect(blockedIn({ phase: "publicar" })).toContain("EP-1 está em Publicar");
    expect(blockedIn({ phase: "subir" })).toContain("EP-1 está em Subir");
    expect(blockedIn({ phase: "encerrado" })).toContain("EP-1 está em Encerrado");
    expect(blockedIn({ phase: "conferir" })).toBeNull();
    expect(blockedIn({ kind: "global", phase: "encerrado" })).toBeNull();
  });

  test("bug aberto do épico pode ir para os globais, salvo se outra tarefa depende dele", () => {
    const own = bug();
    expect(choices(own)).toEqual(["secundaria:transferir-para-global", "menu:descartar"]);
    expect(choices(bug({ origin: "global", epicKey: "EP-0" }))).toEqual(["menu:descartar"]);
    expect(choices(bug({ status: "verified" }))).not.toContain("secundaria:transferir-para-global");
    const dependent = task({ dependsOn: ["B-1"] });
    const [transfer] = taskDecisions(own, epic(), [own, dependent], NOW);
    expect(transfer?.blocked).toContain("T-1");
  });
});

describe("cartão", () => {
  test("não leva a descrição e diz por que voltou", () => {
    const item = task({ description: "texto longo" });
    const sent = event("tarefa_devolvida", {
      summary: "T-1 devolvida: falta o filtro",
      after: { status: "todo" },
    });
    const found = card(item, sent);
    expect(found).not.toHaveProperty("description");
    expect(found).toMatchObject({ since: NOW, whyHere: "Devolvida: falta o filtro" });
    expect(card(item, event("tarefa_criada", { summary: "T-1 criada" })).whyHere).toBeNull();
    expect(card(item)).toMatchObject({ since: null, whyHere: null });
  });

  test("só evento com status conta como mudança", () => {
    expect(isStatusChange(event("x", { after: { status: "done" } }))).toBe(true);
    expect(isStatusChange(event("x", { after: { title: "novo" } }))).toBe(false);
    expect(isStatusChange(event("x"))).toBe(false);
  });
});

describe("tarefa inteira", () => {
  const delivered = () =>
    event("tarefa_entregue", { actor: session("A"), after: { status: "review" } });
  const detail = (item: Task, newestFirst: Event[], phases: Event[] = []) =>
    taskDetail(item, epic(), [item], newestFirst, phases, NOW, "a_fazer");

  test("traz a entrega, a rodada dela e quem conferiu", () => {
    const secondRound = event("epico_devolvido", { after: { phase: "executar", round: 2 } });
    const delivery = delivered();
    const verification = event("tarefa_conferida", {
      actor: session("B"),
      summary: `T-1 conferida: ${EVIDENCE}`,
      after: { status: "verified" },
    });
    const thirdRound = event("epico_devolvido", { after: { phase: "executar", round: 3 } });
    const found = detail(
      task({ status: "verified" }),
      [verification, delivery],
      [thirdRound, secondRound],
    );
    expect(found.delivery).toEqual({ at: NOW, sessionId: "A", round: 2 });
    expect(found.verification).toEqual({ at: NOW, sessionId: "B", evidence: EVIDENCE });
    expect(found.refused).toBeNull();
  });

  test("conferência de entrega antiga não vale para a nova, e sem rodada é a primeira", () => {
    const old = event("tarefa_conferida", { after: { status: "verified" } });
    const found = detail(task({ status: "review" }), [delivered(), old]);
    expect(found.verification).toBeNull();
    expect(found.delivery?.round).toBe(1);
    expect(detail(task(), []).delivery).toBeNull();
  });

  test("a reprovação diz o motivo e os critérios, até a próxima entrega", () => {
    const refusal = event("tarefa_reprovada", {
      actor: session("B"),
      summary: "T-1 reprovada: o filtro ignora a loja",
      before: { status: "review", criteria: [checked(1), checked(2)] },
      after: { status: "todo", criteria: [checked(1), criterion(2)] },
    });
    const taken = event("tarefa_assumida", { after: { status: "doing" } });
    expect(detail(task({ status: "doing" }), [taken, refusal]).refused).toEqual({
      text: "Reprovada: o filtro ignora a loja",
      criteria: [2],
    });
    expect(detail(task({ status: "review" }), [delivered(), refusal]).refused).toBeNull();
    const returned = event("tarefa_devolvida", {
      summary: "T-1 devolvida: refazer",
      after: { status: "todo" },
    });
    expect(detail(task(), [returned]).refused).toEqual({
      text: "Devolvida: refazer",
      criteria: [],
    });
  });
});

const allItems = (board: BoardColumn[]) => board.flatMap(({ items }) => items);
const itemsIn = (board: BoardColumn[], wanted: Situation) =>
  board.find(({ situation }) => situation === wanted)?.items ?? [];

describe("quadro", () => {
  test("ordena a fazer pelo plano e o resto pelo mais recente, sem as descartadas", () => {
    const cards = [
      card(task({ key: "T-3", order: 3 })),
      card(task({ key: "T-1", order: 1 })),
      card(task({ key: "T-4", status: "review" }), since(1)),
      card(task({ key: "T-5", status: "review" }), since(2)),
      card(task({ key: "T-6", status: "discarded" })),
    ];
    const board = boardOf(epic(), cards, []);
    const names = (situation: Situation) => itemsIn(board, situation).map((item) => item.card.key);
    expect(names("a_fazer")).toEqual(["T-1", "T-3"]);
    expect(names("em_conferencia")).toEqual(["T-5", "T-4"]);
    expect(allItems(board)).toHaveLength(4);
  });

  test("marca a próxima e o que cada uma espera", () => {
    const cards = [
      card(task({ key: "T-1", status: "doing", order: 1 })),
      card(task({ key: "T-2", order: 2, dependsOn: ["T-1"] })),
      card(task({ key: "T-3", order: 3 })),
      card(task({ key: "T-4", order: 4 })),
    ];
    const held = pendency({ blocks: { scope: "tarefa", ref: "T-3" } });
    const todo = itemsIn(boardOf(epic(), cards, [held]), "a_fazer");
    expect(todo.map(({ card: { key }, isNext, waitsFor }) => [key, isNext, waitsFor])).toEqual([
      ["T-2", false, ["T-1"]],
      ["T-3", false, []],
      ["T-4", true, []],
    ]);
    const state = { tasks: cards, pendencies: [] };
    expect(nextToStart(epic(), state)).toBe("T-3");
    expect(nextToStart(epic({ phase: "planejar" }), state)).toBeNull();
    expect(nextToStart(epic({ phaseState: "entregue" }), state)).toBeNull();
    expect(nextToStart(epic(), { tasks: [], pendencies: [] })).toBeNull();
  });

  test("diz quem move cada cartão em seguida", () => {
    const mover = (status: Task["status"], kind?: "decisao" | "dependencia") => {
      const held = kind ? [pendency({ kind, blocks: { scope: "tarefa", ref: "T-1" } })] : [];
      return allItems(boardOf(epic(), [card(task({ status }))], held))[0]?.mover;
    };
    expect(mover("todo")).toBe("claude");
    expect(mover("blocked")).toBe("claude");
    expect(mover("blocked", "decisao")).toBe("voce");
    expect(mover("todo", "dependencia")).toBe("terceiros");
    expect(mover("doing", "decisao")).toBe("claude");
    expect(mover("review")).toBe("outra_conversa");
    expect(mover("verified")).toBe("voce");
    expect(mover("done")).toBeNull();
  });

  test("filtra por tipo, repositório, criticidade e o que é seu", () => {
    const none: BoardFilter = { type: null, repo: null, criticality: null, onlyYours: false };
    const targets = [{ repo: "api", branch: "feat/x" }];
    const cards = [
      card(task({ key: "T-1", targets })),
      card(task({ key: "T-2", status: "verified" })),
      card(task({ key: "T-3", status: "blocked" })),
      card(bug({ criticality: "alta", targets })),
    ];
    const held = pendency({ blocks: { scope: "tarefa", ref: "T-3" } });
    const items = allItems(boardOf(epic(), cards, [held]));
    const kept = (patch: Partial<BoardFilter>) =>
      items.filter((item) => matchesFilter(item, { ...none, ...patch })).map((i) => i.card.key);
    expect(kept({})).toHaveLength(4);
    expect(kept({ type: "bug" })).toEqual(["B-1"]);
    expect(kept({ repo: "api" }).toSorted()).toEqual(["B-1", "T-1"]);
    expect(kept({ criticality: "alta" })).toEqual(["B-1"]);
    expect(kept({ onlyYours: true })).toEqual(["T-3", "T-2"]);
  });
});
