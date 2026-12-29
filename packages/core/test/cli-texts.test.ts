import { describe, expect, test } from "vitest";
import {
  type Action,
  addNote,
  COMMANDS,
  describeTurn,
  firstStepOfOrder,
  INPUT_FILES,
  type InputFileName,
  missingForRelease,
  nextReleaseStep,
  nextStep,
  nextStepOfEpics,
  nextTaskStep,
  pickDocument,
  readInputFile,
  requireNewBug,
  resumeStep,
  SHORTCUTS,
  similarBugs,
  validatePullRequestDescription,
} from "../src/index.ts";
import {
  accepted,
  bug,
  checked,
  company,
  criterion,
  doc,
  epic,
  expectActionableRefusals,
  NOW,
  refused,
  release,
  releaseSnapshot,
  session,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const viewer = { sessionId: "A" };
const claude = (patch: Partial<Action> = {}): Action => ({
  actor: "claude",
  code: "executar",
  title: "Executar T-1",
  detail: "",
  command: "/flux:seguir EP-1",
  target: { kind: "tarefa", ref: "T-1" },
  ...patch,
});
const yours: Action = { actor: "voce", code: "ler_plano", title: "Ler o plano", detail: "" };
const outside: Action = {
  actor: "terceiros",
  code: "aguardar_terceiros",
  title: "Aguardar P-2: acesso",
  detail: "",
};

describe("próximo passo", () => {
  test("a ação do Claude vem antes da sua e vira comando", () => {
    expect(nextStep([yours, claude()], "EP-1")).toBe("flux proximo EP-1");
    const publish = claude({ code: "publicar_lote", command: "/flux:bugs publicar L-1" });
    expect(nextStep([publish], "EP-0")).toBe("flux proximo --ordem bugs publicar L-1");
    const { command: _, ...working } = claude();
    expect(nextStep([working], "EP-1")).toBe("flux proximo EP-1");
    expect(nextStep([working], "L-1")).toBe("flux lote ver L-1");
  });

  test("só quem acabou de entregar é mandado para uma conversa nova", () => {
    const verify = claude({ code: "conferir", newConversation: true });
    expect(nextStep([verify], "EP-1", { justDelivered: true })).toBe(
      "peça para abrir uma conversa nova e digitar /flux:seguir EP-1",
    );
    expect(nextStep([verify], "EP-1")).toBe("flux proximo EP-1");
  });

  test("sem ação do Claude, diz quem se espera", () => {
    expect(nextStep([yours], "EP-1")).toBe("peça na tela, em EP-1: ler o plano");
    expect(nextStep([outside], "EP-1")).toBe("aguardar P-2: acesso. Veja: flux situacao EP-1");
    expect(nextStep([], "EP-1")).toContain("flux situacao");
    expect(describeTurn([outside, claude(), yours])).toBe(
      "você (Ler o plano); Claude (Executar T-1); terceiros (Aguardar P-2: acesso)",
    );
    expect(describeTurn([])).toBe("ninguém");
  });

  test("primeiro passo de cada ordem", () => {
    const step = (code: Action["code"], ref = "T-1", place = "EP-1") =>
      firstStepOfOrder([claude({ code, target: { kind: "tarefa", ref } })], place);
    expect(step("planejar")).toBe('ao terminar, rode: flux fase entregar EP-1 "nota"');
    expect(step("executar")).toBe("flux tarefa ver T-1");
    expect(step("conferir")).toBe("flux tarefa listar EP-1 --status review");
    expect(step("publicar")).toBe("flux repos EP-1");
    expect(step("definir_passos")).toBe("flux subida definir EP-1 --arquivo passos.json");
    expect(step("conferir_passo", "L-1 passo 2", "L-1")).toBe(
      'flux subida conferir L-1 2 "evidência"',
    );
    expect(step("publicar_lote", "", "L-1")).toBe("flux lote ver L-1");
    expect(firstStepOfOrder([yours], "EP-1")).toContain("na tela");
    const fromGlobal = claude({ code: "publicar_lote", command: "/flux:bugs publicar L-1" });
    expect(firstStepOfOrder([fromGlobal], "EP-0")).toBe("flux proximo --ordem bugs publicar L-1");
  });

  test("tarefa: do assumir ao entregar", () => {
    const doing = { status: "doing", ownerSessionId: "A" } as const;
    expect(nextTaskStep(task(), viewer)).toBe("flux assumir T-1");
    expect(nextTaskStep(task({ ...doing, criteria: [checked(1), criterion(2)] }), viewer)).toBe(
      'valide o critério #2 e rode: flux criterio T-1 2 --evidencia "..."',
    );
    const targets = [{ repo: "api", branch: "feat/x" }];
    const ready = { ...doing, criteria: [checked(1)] };
    expect(nextTaskStep(task({ ...ready, targets }), viewer)).toContain("--commit hash --repo api");
    expect(nextTaskStep(task(ready), viewer)).toBe('flux entregar T-1 "nota"');
    expect(nextTaskStep(task(ready), { sessionId: "B" })).toBe("flux proximo EP-1");
    expect(nextTaskStep(task({ status: "blocked" }), viewer)).toBe("flux retomar T-1");
    const review = task({ status: "review", workedSessionIds: ["A"] });
    expect(nextTaskStep(review, viewer)).toBe("flux proximo EP-1");
    expect(nextTaskStep(review, { sessionId: "B" })).toContain("flux conferir T-1 aprovar");
    expect(nextTaskStep(review, { sessionId: null })).toContain("flux conferir T-1 aprovar");
  });

  test("lista de épicos e retomada", () => {
    const closed = { ...epic({ closedAt: NOW }), nextActions: [claude()] };
    expect(nextStepOfEpics([closed])).toContain("flux epico criar");
    const waiting = { ...epic({ key: "EP-2" }), nextActions: [yours] };
    expect(nextStepOfEpics([closed, waiting])).toContain("em EP-2");
    expect(nextStepOfEpics([waiting, { ...epic(), nextActions: [claude()] }])).toBe(
      "flux proximo EP-1",
    );
    expect(resumeStep("EP-1")).toContain("flux proximo EP-1");
    expect(resumeStep("EP-0")).toContain("flux situacao");
  });
});

describe("arquivos de entrada", () => {
  test.each(Object.keys(INPUT_FILES) as InputFileName[])("o exemplo de %s é aceito", (name) => {
    accepted(readInputFile(name, JSON.stringify(INPUT_FILES[name].example), "tarefa criar"));
  });

  test("tarefas: lista, objeto com a lista ou uma só; os campos viram os do modelo", () => {
    const one = { titulo: "A", criterios: [{ texto: "x", comoVerificar: "y" }] };
    for (const data of [one, [one], { tarefas: [one] }]) {
      expect(accepted(readInputFile("tarefas", JSON.stringify(data), "c")).tasks).toMatchObject([
        { title: "A", criteria: [{ text: "x", howToVerify: "y" }] },
      ]);
    }
  });

  test("o erro cita o campo do arquivo, e o JSON quebrado é dito", () => {
    const wrong = refused(
      readInputFile("tarefas", '[{"titulo":"A"},{"criterios":[{"texto":3}]}]', "tarefa criar"),
      "dados_invalidos",
    );
    expect(wrong.message).toContain("tarefas.2.titulo: ");
    expect(wrong.message).toContain("tarefas.2.criterios.1.texto: ");
    expect(wrong.next).toContain("flux ajuda tarefa criar");
    refused(readInputFile("bug", "{", "bug criar"), "json_invalido");
    refused(readInputFile("bug", "3", "bug criar"), "dados_invalidos");
    refused(readInputFile("tarefa", '{"foo":1}', "tarefa editar"), "dados_invalidos");
  });
});

test("nota: entra só no histórico, com o texto intacto", () => {
  const place = { epicKey: "EP-1", taskKey: "T-1" };
  const text = 'aspas "a" e `b` $(c)\nlinha 2';
  expect(accepted(addNote(place, { text }, A, NOW)).events).toMatchObject([
    { type: "nota", taskKey: "T-1", actor: A, after: { text } },
  ]);
  refused(addNote({ ...place, taskKey: null }, { text: " " }, you, NOW), "texto_obrigatorio");
  refused(addNote(place, { text }, system, NOW), "autor_nao_permitido");
});

test("regra 10: bug parecido divide ao menos metade das palavras do título", () => {
  const known = { ...bug({ title: "Exportação sem cabeçalho" }), excerpt: "" };
  expect(similarBugs("Cabeçalho some ao exportar", [known])).toEqual([known]);
  expect(similarBugs("Tela de login sem botão", [known])).toEqual([]);
  expect(similarBugs("", [known])).toEqual([]);
  accepted(requireNewBug("Tela de login", [known]));
  const refusal = refused(requireNewBug("Exportação sem cabeçalho", [known]), "bug_parecido");
  expect(refusal.message).toContain("B-1 (EP-1, A fazer): Exportação sem cabeçalho");
  expect(refusal.next).toContain("--novo");
});

test("documento: escolhe o pedido, o da última rodada, ou diz as opções", () => {
  const plan = doc("plano");
  const first = doc("conferencia", { id: "c1" });
  const second = doc("conferencia", { id: "c2", round: 2 });
  const guide = doc("roteiro-deploy", { taskKey: "B-1", title: "Roteiro" });
  const other = doc("roteiro-deploy", { taskKey: "B-2", title: "Roteiro" });
  const all = [plan, first, second, guide, other];
  expect(accepted(pickDocument(all, { type: "plano" }, "EP-1"))).toBe(plan);
  expect(accepted(pickDocument(all, { type: "conferencia" }, "EP-1"))).toBe(second);
  expect(accepted(pickDocument(all, { type: "roteiro-deploy", taskKey: "B-2" }, "EP-1"))).toBe(
    other,
  );
  const unclear = refused(
    pickDocument(all, { type: "roteiro-deploy", title: "Roteiro" }, "EP-1"),
    "documento_nao_escolhido",
  );
  expect(unclear.message).toContain("Roteiro (B-1); Roteiro (B-2)");
  expect(refused(pickDocument(all, { type: "relatorio" }, "EP-1"), "nao_encontrado").next).toBe(
    "escreva: flux doc editar EP-1 relatorio",
  );
  expect(refused(pickDocument([], { type: "regras" }, ""), "nao_encontrado").next).toBe(
    "escreva: flux doc empresa editar regras",
  );
});

test("descrição de PR é validada sem link nem branch", () => {
  const strict = company({
    prStandard: { requiredSections: ["O que muda"], guidance: "", forbiddenTerms: ["Generated"] },
  });
  accepted(validatePullRequestDescription("## O que muda\n\nTexto", strict));
  const wrong = refused(
    validatePullRequestDescription("generated", strict),
    "descricao_fora_do_padrao",
  );
  expect(wrong.message).toContain('seção "O que muda"; retirar o termo proibido "Generated"');
});

test("lote: o que falta só existe enquanto ele é publicado", () => {
  const state = releaseSnapshot({ tasks: [bug({ status: "done", origin: "global" })] });
  expect(missingForRelease(state).map(({ what }) => what)).toEqual([
    "PR de B-1",
    "documento Pedido de aprovação do lote",
    "passos de B-1",
  ]);
  const [first] = missingForRelease(state);
  expect(nextReleaseStep(state.release, missingForRelease(state), [])).toBe(first?.next);
  expect(nextReleaseStep(state.release, [], [])).toBe('flux lote entregar L-1 "nota"');
  expect(nextReleaseStep(release({ status: "publicado" }), [], [yours])).toContain("em L-1");
  expect(missingForRelease({ ...state, release: release({ status: "publicado" }) })).toEqual([]);
});

test("catálogo: nomes únicos, campos preenchidos e uma frase por resumo", () => {
  for (const list of [COMMANDS, SHORTCUTS]) {
    expect(new Set(list.map(({ name }) => name)).size).toBe(list.length);
    for (const item of list) {
      for (const field of ["usage", "summary", "when", "example"] as const) {
        expect(item[field].trim(), `${item.name}.${field}`).not.toBe("");
      }
      expect(item.summary, item.name).toMatch(/^[^.]+\.$/);
    }
  }
  for (const { name, usage, example } of COMMANDS) {
    expect(usage.startsWith(`flux ${name}`), usage).toBe(true);
    expect(example.startsWith(`flux ${name}`), example).toBe(true);
  }
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(10));
