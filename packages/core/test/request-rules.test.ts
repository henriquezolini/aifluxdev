import { describe, expect, test } from "vitest";
import {
  answerRequest,
  concludeRequest,
  createRequest,
  type EpicRequest,
  type Pendency,
  type RequestAnswer,
  readInputFile,
  takeRequest,
  withdrawRequest,
} from "../src/index.ts";
import {
  accepted,
  bug,
  epic,
  expectActionableRefusals,
  globalEpic,
  NOW,
  pendency,
  refused,
  request,
  session,
  task,
  you,
} from "./support.ts";

const A = session("A");
const LATER = "2026-12-28T13:00:00.000Z";
const reason = "Conferido em D-1";
const free = { scope: "nada" } as const;
type Proposals = RequestAnswer["proposals"];

const board = [
  pendency({ key: "P-1", title: "Um?" }),
  pendency({ key: "P-2", title: "Dois?" }),
  pendency({ key: "P-3", title: "Três?", blocks: free }),
  pendency({ key: "P-4", title: "Quatro?", blocks: { scope: "subida" } }),
  pendency({ key: "P-5", title: "Cinco?", status: "resolvida", answer: "Sim", resolvedAt: NOW }),
];
const answer = (proposals: Proposals, patch: Partial<EpicRequest> = {}, pendencies = board) =>
  answerRequest(
    { request: request(patch), pendencies, tasks: [task()] },
    { answer: "Pronto", proposals, discards: [] },
    A,
    NOW,
  );
const answered = (proposals: Proposals) => accepted(answer(proposals)).request;
const conclude = (asked: EpicRequest, keys: string[], pendencies: Pendency[] = board) =>
  concludeRequest(
    { request: asked, pendencies, tasks: [] },
    { accepted: keys, answeredAt: asked.answeredAt ?? NOW },
    you,
    LATER,
  );

describe("fazer e retirar", () => {
  test("você ou uma sessão pede, em épico aberto ou em bugs globais", () => {
    const state = { epic: epic(), key: "S-1" };
    const mine = accepted(createRequest(state, { text: " Revise " }, you, NOW));
    expect(mine.request).toMatchObject({ status: "aberto", text: "Revise", sessionId: null });
    expect(mine.events).toMatchObject([{ type: "pedido_criado", epicKey: "EP-1" }]);
    expect(accepted(createRequest(state, { text: "x" }, A, NOW)).request.sessionId).toBe("A");
    refused(createRequest(state, { text: " " }, you, NOW), "texto_obrigatorio");
    const bugs = { ...state, epic: globalEpic() };
    expect(accepted(createRequest(bugs, { text: "x" }, you, NOW)).request.epicKey).toBe("EP-0");
    refused(
      createRequest({ ...state, epic: epic({ closedAt: NOW }) }, { text: "x" }, you, NOW),
      "epico_encerrado",
    );
  });

  test("quem pega a ordem fica com o pedido, só enquanto está aberto", () => {
    expect(takeRequest(request(), "B").sessionId).toBe("B");
    expect(takeRequest(request({ status: "concluido" }), "B").sessionId).toBeNull();
  });

  test("só você retira, e só sem resposta", () => {
    refused(withdrawRequest(request(), A, NOW), "so_voce");
    refused(withdrawRequest(answered([]), you, NOW), "pedido_respondido");
    const { request: gone } = accepted(withdrawRequest(request(), you, NOW));
    expect(gone).toMatchObject({ status: "retirado", closedAt: NOW });
    expect(accepted(withdrawRequest(gone, you, LATER)).events).toEqual([]);
    refused(answer([], { status: "retirado" }), "pedido_encerrado");
  });
});

describe("responder", () => {
  test("só uma sessão responde, e nada muda nas pendências", () => {
    const state = { request: request(), pendencies: board, tasks: [] };
    refused(
      answerRequest(state, { answer: "x", proposals: [], discards: [] }, you, NOW),
      "so_sessao",
    );
    refused(
      answerRequest(state, { answer: " ", proposals: [], discards: [] }, A, NOW),
      "resposta_obrigatoria",
    );
    const done = answered([{ pendencyKey: "P-1", action: "encerrar", reason }]);
    expect(done).toMatchObject({ status: "respondido", answer: "Pronto", sessionId: "A" });
    expect(done.proposals).toMatchObject([{ before: board[0], outcome: null }]);
    const again = answerRequest(
      { ...state, request: done },
      { answer: "Outra", proposals: [], discards: [] },
      A,
      LATER,
    );
    expect(accepted(again).request).toMatchObject({ answer: "Outra", proposals: [], discards: [] });
  });

  test.each<[string, Proposals]>([
    ["pendência de fora", [{ pendencyKey: "P-9", action: "manter", reason }]],
    ["já resolvida", [{ pendencyKey: "P-5", action: "manter", reason }]],
    [
      "repetida",
      [
        { pendencyKey: "P-1", action: "manter", reason },
        { pendencyKey: "P-1", action: "encerrar", reason },
      ],
    ],
    ["responder sem resposta", [{ pendencyKey: "P-1", action: "responder", reason }]],
    ["encerrar com resposta", [{ pendencyKey: "P-1", action: "encerrar", reason, answer: "x" }]],
    [
      "reescrever igual",
      [{ pendencyKey: "P-1", action: "reescrever", reason, changes: { title: "Um?" } }],
    ],
    [
      "segurar tarefa de fora",
      [
        {
          pendencyKey: "P-1",
          action: "reescrever",
          reason,
          changes: { blocks: { scope: "tarefa", ref: "T-9" } },
        },
      ],
    ],
    ["juntar consigo", [{ pendencyKey: "P-1", action: "juntar", reason, into: "P-1" }]],
    ["juntar com resolvida", [{ pendencyKey: "P-3", action: "juntar", reason, into: "P-5" }]],
    [
      "juntar com a que sai",
      [
        { pendencyKey: "P-1", action: "juntar", reason, into: "P-2" },
        { pendencyKey: "P-2", action: "encerrar", reason },
      ],
    ],
    ["juntar o que segura outra", [{ pendencyKey: "P-1", action: "juntar", reason, into: "P-4" }]],
  ])("proposta recusada: %s", (_nome, proposals) => {
    refused(answer(proposals), "proposta_invalida");
  });
});

describe("concluir", () => {
  const all: Proposals = [
    { pendencyKey: "P-1", action: "juntar", reason, into: "P-2" },
    { pendencyKey: "P-2", action: "reescrever", reason, changes: { title: "Dois, e um?" } },
    { pendencyKey: "P-3", action: "responder", reason, answer: "Vírgula" },
    { pendencyKey: "P-4", action: "encerrar", reason },
  ];

  test("regra 7: só você aplica", () => {
    const asked = answered(all);
    const command = { accepted: ["P-1"], answeredAt: NOW };
    refused(
      concludeRequest({ request: asked, pendencies: board, tasks: [] }, command, A, LATER),
      "so_voce",
    );
  });

  test("aplica todas de uma vez, e só a respondida vira decisão", () => {
    const done = accepted(conclude(answered(all), ["P-1", "P-2", "P-3", "P-4"]));
    expect(Object.fromEntries(done.pendencies.map((item) => [item.key, item]))).toMatchObject({
      "P-1": { status: "resolvida", answer: `Juntada com P-2. ${reason}` },
      "P-2": { status: "aberta", title: "Dois, e um?", blocks: { scope: "inicio" } },
      "P-3": { status: "resolvida", answer: "Vírgula" },
      "P-4": { status: "resolvida", answer: `Encerrada sem resposta. ${reason}` },
    });
    expect(done.answered.map(({ key }) => key)).toEqual(["P-3"]);
    expect(done.events.map(({ type }) => type)).toEqual([
      "pendencia_editada",
      "pendencia_resolvida",
      "pendencia_resolvida",
      "pendencia_resolvida",
      "pedido_concluido",
    ]);
    expect(done.request.status).toBe("concluido");
    expect(accepted(conclude(done.request, [])).events).toEqual([]);
  });

  test("a desmarcada fica como estava", () => {
    const done = accepted(conclude(answered(all), ["P-3"]));
    expect(done.pendencies.map(({ key }) => key)).toEqual(["P-3"]);
    expect(done.request.proposals.map(({ outcome }) => outcome)).toEqual([
      "recusada",
      "recusada",
      "aplicada",
      "recusada",
    ]);
  });

  test("pendência que mudou depois da resposta não é tocada, e as outras seguem", () => {
    const now = board.map((item) => (item.key === "P-3" ? { ...item, detail: "Outro" } : item));
    const done = accepted(conclude(answered(all), ["P-3", "P-4"], now));
    expect(done.pendencies.map(({ key }) => key)).toEqual(["P-4"]);
    expect(done.request.proposals[2]?.outcome).toBe("desatualizada");
  });

  test("juntar não é aplicado se a outra já saiu", () => {
    const now = board.map((item) =>
      item.key === "P-2" ? { ...item, status: "resolvida" as const, answer: "Sim" } : item,
    );
    const done = accepted(conclude(answered(all), ["P-1"], now));
    expect(done.pendencies).toEqual([]);
    expect(done.request.proposals[0]?.outcome).toBe("desatualizada");
  });

  test("juntar não solta o que a outra só seguraria depois de reescrita", () => {
    const proposals: Proposals = [
      { pendencyKey: "P-1", action: "juntar", reason, into: "P-4" },
      {
        pendencyKey: "P-4",
        action: "reescrever",
        reason,
        changes: { blocks: { scope: "inicio" } },
      },
    ];
    expect(accepted(conclude(answered(proposals), ["P-1", "P-4"])).pendencies).toHaveLength(2);
    expect(accepted(conclude(answered(proposals), ["P-1"])).pendencies).toEqual([]);
  });

  test("sem resposta, resposta trocada ou chave estranha é recusado", () => {
    refused(conclude(request(), []), "pedido_sem_resposta");
    const asked = answered([{ pendencyKey: "P-1", action: "manter", reason }]);
    refused(conclude(asked, ["P-1"]), "mudou");
    const old = { accepted: [], answeredAt: LATER };
    refused(
      concludeRequest({ request: asked, pendencies: board, tasks: [] }, old, you, LATER),
      "mudou",
    );
  });
});

test("o arquivo de propostas não inventa campo que não veio", () => {
  const text = JSON.stringify([
    { pendencia: "P-1", acao: "reescrever", motivo: "x", mudancas: { titulo: "Novo?" } },
  ]);
  const { proposals } = accepted(readInputFile("propostas", text, "pedido responder"));
  expect(proposals).toEqual([
    { pendencyKey: "P-1", action: "reescrever", reason: "x", changes: { title: "Novo?" } },
  ]);
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(10));

describe("descartes de bugs globais", () => {
  const legacy = "Só acontece no sistema antigo";
  const bugs = [
    bug({ key: "B-1", epicKey: "EP-0" }),
    bug({ key: "B-2", epicKey: "EP-0", status: "blocked", blockedReason: "Falta acesso" }),
    bug({ key: "B-3", epicKey: "EP-0", status: "doing", ownerSessionId: "B" }),
    bug({ key: "B-4", epicKey: "EP-0", status: "done" }),
  ];
  const propose = (keys: string[], patch: Partial<EpicRequest> = {}) =>
    answerRequest(
      { request: request({ epicKey: "EP-0", ...patch }), pendencies: [], tasks: bugs },
      {
        answer: "Pronto",
        proposals: [],
        discards: keys.map((bugKey) => ({ bugKey, reason: legacy })),
      },
      A,
      NOW,
    );
  const approve = (asked: EpicRequest, keys: string[], tasks = bugs) =>
    concludeRequest(
      { request: asked, pendencies: [], tasks },
      { accepted: keys, answeredAt: asked.answeredAt ?? NOW },
      you,
      LATER,
    );

  test("só o aprovado é descartado, com o motivo no histórico", () => {
    const asked = accepted(propose(["B-1", "B-2"])).request;
    expect(asked.discards).toMatchObject([{ bugKey: "B-1", title: "Bug", outcome: null }, {}]);
    const { tasks, request: done, events } = accepted(approve(asked, ["B-2"]));
    expect(tasks).toMatchObject([{ key: "B-2", status: "discarded", blockedReason: null }]);
    expect(done.discards.map(({ outcome }) => outcome)).toEqual(["recusada", "aplicada"]);
    expect(events).toMatchObject([
      { type: "tarefa_descartada", summary: `B-2 descartada: ${legacy}` },
      { type: "pedido_concluido", summary: "S-1 concluído: 1 de 2 propostas aplicadas" },
    ]);
  });

  test("bug que mudou ou foi assumido depois da resposta não é descartado", () => {
    const asked = accepted(propose(["B-1", "B-2"])).request;
    const now = bugs.map((item) =>
      item.key === "B-1" ? { ...item, status: "doing" as const, version: item.version + 1 } : item,
    );
    const { tasks, request: done } = accepted(approve(asked, ["B-1", "B-2"], now));
    expect(tasks.map(({ key }) => key)).toEqual(["B-2"]);
    expect(done.discards.map(({ outcome }) => outcome)).toEqual(["desatualizada", "aplicada"]);
    refused(approve(asked, ["B-3"]), "mudou");
  });

  test.each([
    ["em andamento", ["B-3"], {}],
    ["em produção", ["B-4"], {}],
    ["que não existe", ["B-9"], {}],
    ["repetido", ["B-1", "B-1"], {}],
    ["em pedido sobre épico", ["B-1"], { epicKey: "EP-1" }],
  ])("recusa bug %s", (_name, keys, patch) => {
    refused(propose(keys, patch), "proposta_invalida");
  });

  test("o arquivo de descartes lê os nomes em português", () => {
    expect(
      accepted(
        readInputFile(
          "descartes",
          JSON.stringify([{ bug: "B-1", motivo: legacy }]),
          "pedido responder",
        ),
      ),
    ).toEqual({
      discards: [{ bugKey: "B-1", reason: legacy }],
    });
  });
});
