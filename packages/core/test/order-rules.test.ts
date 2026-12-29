import { describe, expect, test } from "vitest";
import {
  type Action,
  bugQueue,
  bugsToVerify,
  commitGuide,
  describeWait,
  type Event,
  prSections,
  reviewRequests,
  suggestedBranch,
  troubledPullRequests,
  whyRefused,
  whyReturned,
} from "../src/index.ts";
import { bug, company, epic, globalEpic, NOW, pendency, pr, task, you } from "./support.ts";

const global = (key: string, patch: Parameters<typeof bug>[0] = {}) =>
  bug({ key, epicKey: "EP-0", origin: "global", title: `Bug ${key}`, order: 1, ...patch });
const keys = (items: { key: string }[]) => items.map(({ key }) => key);

describe("fila de correção", () => {
  const pendencies = [pendency({ epicKey: "EP-0", blocks: { scope: "tarefa", ref: "B-7" } })];
  const tasks = [
    global("B-1", { queued: true, dependsOn: ["B-2"], criticality: "critica" }),
    global("B-2", { queued: true, criticality: "baixa" }),
    global("B-3", { queued: true, waitingOn: "resposta do parceiro" }),
    global("B-4"),
    global("B-5", { queued: true, dependsOn: ["B-4"] }),
    global("B-6", { queued: true, status: "blocked", blockedReason: "sem acesso" }),
    global("B-7", { queued: true }),
    global("B-8", { queued: true, status: "review" }),
    global("B-9", { status: "doing", ownerSessionId: "A" }),
  ];

  test("marcados, na ordem de dependência, com o motivo de quem fica de fora", () => {
    const queue = bugQueue({ tasks, pendencies }, company());
    expect(keys(queue.running)).toEqual(["B-9"]);
    expect(keys(queue.ready)).toEqual(["B-2", "B-1"]);
    expect(Object.fromEntries(queue.left.map(({ key, reason }) => [key, reason]))).toEqual({
      "B-3": "espera: resposta do parceiro",
      "B-5": "depende de B-4",
      "B-6": "está bloqueado: sem acesso",
      "B-7": "espera a resposta de P-1",
    });
  });

  test("citados no atalho valem mesmo sem marca, e o que não serve é dito", () => {
    const queue = bugQueue({ tasks, pendencies }, company(), ["B-4", "B-8", "B-99"]);
    expect(queue.running).toEqual([]);
    expect(keys(queue.ready)).toEqual(["B-4"]);
    expect(queue.left).toEqual([
      { key: "B-99", reason: "não está em Bugs globais" },
      { key: "B-8", reason: 'está em "Aguardando conferência"' },
    ]);
  });

  test("empresa que exige código deixa de fora o bug sem código", () => {
    const strict = company({ bugRequiresCode: true });
    const list = [global("B-1", { queued: true }), global("B-2", { queued: true, code: "TS-1" })];
    const queue = bugQueue({ tasks: list, pendencies: [] }, strict);
    expect(keys(queue.ready)).toEqual(["B-2"]);
    expect(queue.left[0]?.reason).toContain("código");
    const blocked = global("B-3", { queued: true, status: "blocked" });
    expect(bugQueue({ tasks: [blocked], pendencies: [] }, strict).left[0]?.reason).toContain(
      "sem motivo",
    );
  });
});

describe("conferência de bugs", () => {
  const review = Array.from({ length: 25 }, (_, i) =>
    global(`B-${i + 1}`, { status: "review", order: i, deliveredBySessionId: "A" }),
  );

  test("10 por conversa, com quantos ficam", () => {
    const found = bugsToVerify([...review, task()], "B");
    expect(keys(found.now)).toEqual(keys(review.slice(0, 10)));
    expect(found.remaining).toBe(15);
    expect(found.worked).toEqual([]);
    expect(bugsToVerify(review, null).now).toHaveLength(10);
  });

  test("quem corrigiu não confere, e os citados que não servem são ditos", () => {
    expect(bugsToVerify(review, "A")).toMatchObject({ now: [], remaining: 0, left: [] });
    const found = bugsToVerify([...review, global("B-30")], "B", ["B-3", "B-30", "B-40"]);
    expect(keys(found.now)).toEqual(["B-3"]);
    expect(found.left).toEqual([
      { key: "B-40", reason: "não está em Bugs globais" },
      { key: "B-30", reason: 'está em "A fazer"' },
    ]);
  });
});

test("branch sugerida: do épico e do bug global", () => {
  const own = company({ branchPatternBug: "hotfix/{codigo}-{slug}" });
  expect(suggestedBranch(epic({ title: "Exportar em CSV" }), own)).toBe(
    "feat/EP-1-exportar-em-csv",
  );
  expect(suggestedBranch(epic({ code: "TS-9", title: "Exportar" }), own, bug())).toBe(
    "fix/TS-9-exportar",
  );
  expect(suggestedBranch(globalEpic(), own, global("B-1", { code: "TS-7" }))).toBe(
    "hotfix/TS-7-bug-b-1",
  );
});

test("commit: sem padrão, com modelo e com texto livre", () => {
  const example = { type: "feat", code: "TS-1", title: "Exportar" };
  const guide = (commitPattern: string) => commitGuide(company({ commitPattern }), example);
  expect(guide(" ")).toContain("git log --oneline -10");
  expect(guide("{tipo}({codigo}): {titulo}")).toBe('como em "feat(TS-1): Exportar"');
  expect(guide("tipo e assunto,\nem português")).toBe("seguindo: tipo e assunto, em português");
});

test("seções do PR: orientação da empresa, a padrão e a genérica", () => {
  const prStandard = {
    requiredSections: ["O que muda", "Risco", "Extra"],
    guidance: "- **Risco:** o pior caso\nFrases curtas: sempre.\n\nSem jargão.",
    forbiddenTerms: [],
  };
  const { sections, general } = prSections({ prStandard });
  expect(sections.map(({ name }) => name)).toEqual(prStandard.requiredSections);
  expect(sections[0]?.guidance).toContain("para quem usa o sistema");
  expect(sections[1]?.guidance).toBe("o pior caso");
  expect(sections[2]?.guidance).toContain("não se aplica");
  expect(general).toBe("Frases curtas: sempre. Sem jargão.");
});

test("PRs que pedem volta", () => {
  const troubled = troubledPullRequests([pr(), pr({ id: "2", checks: "falhando" })]);
  expect(troubled.map(({ pr: { id }, problems }) => [id, problems])).toEqual([
    ["2", ["verificação falhando"]],
  ]);
});

test("motivos: da volta, da reprovação e do pedido de revisão", () => {
  const events = (...items: [string, string, string?][]): Event[] =>
    items.map(([type, summary, taskKey = null], index) => ({
      id: index + 1,
      at: NOW,
      actor: you,
      companyId: "exemplo",
      epicKey: "EP-1",
      type,
      summary,
      taskKey,
      before: null,
      after: null,
    }));
  const history = events(
    ["nota", "Nota"],
    ["conferencia_devolvida", "Conferência devolvida: faltou"],
    ["tarefa_reprovada", "T-1 reprovada: sem data", "T-1"],
    ["tarefa_entregue", "T-2 entregue", "T-2"],
    ["tarefa_reprovada", "T-2 reprovada: antiga", "T-2"],
    ["ajustes_pedidos", "Ajustes pedidos no plano: x"],
    ["fase_entregue", "Planejar entregue"],
    ["revisao_pedida", "Revisão antiga"],
  );
  expect(whyReturned(history)).toBe("Conferência devolvida: faltou");
  expect(whyReturned([])).toBeNull();
  expect(whyRefused("T-1", history)).toBe("T-1 reprovada: sem data");
  expect(whyRefused("T-2", history)).toBeNull();
  expect(whyRefused("T-3", history)).toBeNull();
  expect(reviewRequests(history)).toEqual(["Ajustes pedidos no plano: x"]);
  expect(reviewRequests(history.slice(7))).toEqual(["Revisão antiga"]);
});

test("frase de quem é a vez", () => {
  const action = (actor: Action["actor"], title: string): Action => ({
    actor,
    title,
    code: "ler_plano",
    detail: "",
  });
  const yours = action("voce", "Ler o plano");
  const outside = action("terceiros", "Aguardar P-2: acesso");
  expect(describeWait([yours, outside], "EP-1")).toBe(
    "a vez é minha, não do Claude; na tela, em EP-1, falta: ler o plano; de terceiros: aguardar P-2: acesso.",
  );
  expect(describeWait([outside], "EP-1")).toContain("a vez é de terceiros; falta: aguardar P-2");
  expect(describeWait([], "EP-1")).toBeNull();
});
