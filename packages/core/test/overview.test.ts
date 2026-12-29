import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  type Action,
  EVENT_GROUP_NAMES,
  type Event,
  epicDecisions,
  isNewReference,
  type NextActionSnapshot,
  nextAction,
  openBugsByCriticality,
  type Phase,
  type PhaseState,
  phaseTrail,
  requireReferenceFormat,
  silentMinutes,
  stepExcerpt,
  typesOfGroup,
  WAITING_EVENT_TYPES,
  waitingSince,
} from "../src/index.ts";
import {
  accepted,
  bug,
  doc,
  epic,
  globalEpic,
  NOW,
  pendency,
  pr,
  refused,
  snapshot,
  step,
  task,
  you,
} from "./support.ts";

const view = (patch: Partial<NextActionSnapshot> = {}): NextActionSnapshot => ({
  ...snapshot(),
  requests: [],
  sessions: [],
  releases: [],
  ...patch,
});
const at = (
  phase: Phase,
  phaseState: PhaseState,
  patch: Partial<NextActionSnapshot> = {},
): NextActionSnapshot => view({ ...patch, epic: epic({ ...patch.epic, phase, phaseState }) });

const choices = (state: NextActionSnapshot) =>
  epicDecisions(state, NOW).available.map(({ name, place }) => `${place}:${name}`);
const blocked = (state: NextActionSnapshot) => epicDecisions(state, NOW).blockedActions;

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T12:00:00.000Z`;
let nextId = 1;
const event = (type: string, date: string, patch: Partial<Event> = {}): Event => ({
  id: nextId++,
  companyId: "exemplo",
  at: date,
  actor: you,
  epicKey: "EP-1",
  taskKey: null,
  type,
  summary: type,
  before: null,
  after: null,
  ...patch,
});
const moved = (from: Phase, to: Phase, date: string, rounds: [number, number] = [1, 1]) =>
  event("fase", date, {
    before: { phase: from, round: rounds[0] },
    after: { phase: to, round: rounds[1] },
  });

describe("decisões da faixa", () => {
  test("planejar entregue: revisão é a principal e aprovar sem revisão fica no menu", () => {
    const state = at("planejar", "entregue");
    expect(choices(state)).toEqual(["principal:pedir-revisao", "menu:aprovar-sem-revisao"]);
    expect(blocked(state)).toEqual({});
  });

  test("pendência de início trava a aprovação com o motivo, e resolvida libera", () => {
    const state = at("revisar", "entregue", { pendencies: [pendency()] });
    expect(choices(state)).toEqual(["principal:aprovar-plano", "secundaria:pedir-ajustes"]);
    expect(blocked(state)["aprovar-plano"]).toContain("P-1");
    expect(blocked(state)["pedir-ajustes"]).toBeUndefined();
    const free = at("revisar", "entregue", { pendencies: [pendency({ status: "resolvida" })] });
    expect(blocked(free)).toEqual({});
  });

  test("o rótulo da aprovação da conferência segue a trilha", () => {
    const labelOf = (track: "simples" | "completa") =>
      epicDecisions(at("conferir", "entregue", { epic: epic({ track }) }), NOW).available[0]?.label;
    expect(labelOf("simples")).toBe("Aprovar e encerrar");
    expect(labelOf("completa")).toBe("Aprovar e seguir para publicação");
  });

  test("PR com mudanças pedidas põe a volta como principal", () => {
    const clean = at("publicar", "entregue", { pullRequests: [pr()] });
    expect(choices(clean)).toEqual(["principal:iniciar-subida", "secundaria:voltar-para-execucao"]);
    const troubled = at("publicar", "entregue", {
      pullRequests: [pr({ reviewState: "mudancas_pedidas" })],
    });
    expect(choices(troubled)).toEqual([
      "secundaria:iniciar-subida",
      "principal:voltar-para-execucao",
    ]);
  });

  test("subir: encerrar só aparece quando pode, e o passo espera o preparo", () => {
    const prep = step(1, { kind: "preparo" });
    const waiting = at("subir", "trabalho", { steps: [prep, step(1)] });
    expect(choices(waiting)).toEqual(["secundaria:voltar-para-execucao"]);
    expect(epicDecisions(waiting, NOW).markable).toEqual({ preparo: 1, passo: 1 });
    expect(blocked(waiting)["marcar-passo"]).toBeTruthy();
    const prepared = at("subir", "trabalho", { steps: [{ ...prep, doneAt: NOW }, step(1)] });
    expect(epicDecisions(prepared, NOW).markable).toEqual({ preparo: null, passo: 1 });
    expect(blocked(prepared)["marcar-passo"]).toBeUndefined();
    const done = [step(1, { doneAt: NOW, checkedAt: NOW })];
    expect(choices(at("subir", "trabalho", { steps: done }))).toContain("principal:encerrar");
    const withBug = at("subir", "trabalho", {
      steps: done,
      tasks: [bug({ criticality: "baixa" })],
    });
    expect(choices(withBug)).not.toContain("principal:encerrar");
  });

  test("foco da conferência vale em executar e em conferir sem conversa", () => {
    expect(choices(at("executar", "trabalho"))).toEqual(["secundaria:foco-da-conferencia"]);
    expect(choices(at("conferir", "trabalho"))).toEqual(["secundaria:foco-da-conferencia"]);
    expect(choices(view({ epic: globalEpic() }))).toEqual([]);
    expect(epicDecisions(at("planejar", "trabalho"), NOW).markable).toEqual({
      preparo: null,
      passo: null,
    });
  });

  test("épico encerrado só pode ser reaberto", () => {
    const closed = epic({ closedAt: NOW });
    expect(choices(at("encerrado", "entregue", { epic: closed }))).toEqual(["menu:reabrir"]);
  });

  test("toda situação entregue tem um botão para a ação que a vez pede", () => {
    for (const phase of ["planejar", "revisar", "conferir", "publicar"] as const) {
      const scene = at(phase, "entregue");
      const codes = epicDecisions(scene, NOW).available.map(({ code }) => code);
      const asked = nextAction(scene, NOW).some(({ code }) => codes.includes(code));
      expect(asked, phase).toBe(true);
    }
  });
});

describe("trilho das fases", () => {
  test("concluídas têm a data da última saída; o resto é atual ou futuro", () => {
    const trail = phaseTrail(epic({ phase: "executar" }), [
      moved("revisar", "executar", day(3)),
      moved("planejar", "revisar", day(2)),
      event("nota", day(1)),
    ]);
    expect(trail.phases.slice(0, 4)).toEqual([
      { phase: "planejar", state: "concluida", completedAt: day(2) },
      { phase: "revisar", state: "concluida", completedAt: day(3) },
      { phase: "executar", state: "atual", completedAt: null },
      { phase: "conferir", state: "futura", completedAt: null },
    ]);
    expect(trail.returned).toBeNull();
  });

  test("revisão pulada não vira concluída", () => {
    const trail = phaseTrail(epic({ phase: "executar" }), [moved("planejar", "executar", day(2))]);
    expect(trail.phases[1]).toEqual({ phase: "revisar", state: "pulada", completedAt: null });
  });

  test("a volta da rodada nova é desenhada, e fase sem evento fica sem data", () => {
    const trail = phaseTrail(epic({ phase: "executar", round: 2 }), [
      moved("conferir", "executar", day(5), [1, 2]),
      moved("executar", "conferir", day(4)),
    ]);
    expect(trail.returned).toEqual({ from: "conferir", to: "executar" });
    expect(trail.phases[0]).toEqual({ phase: "planejar", state: "concluida", completedAt: null });
  });

  test("encerrado fecha a última fase com a data", () => {
    const trail = phaseTrail(epic({ phase: "encerrado", closedAt: day(9) }), []);
    expect(trail.phases.at(-1)).toMatchObject({ state: "concluida", completedAt: day(9) });
  });
});

describe("espera desde quando", () => {
  const act = (code: Action["code"], target?: Action["target"]): Action => ({
    actor: "voce",
    code,
    title: "x",
    detail: "x",
    ...(target ? { target } : {}),
  });

  test("pendência conta da criação dela e fase conta da última mudança", () => {
    const events = [
      event("pendencia_criada", day(4), { after: { key: "P-2" } }),
      event("fase_entregue", day(3)),
      event("pendencia_criada", day(2), { after: { key: "P-1" } }),
    ];
    const since = (action: Action) => waitingSince(action, view(), events);
    expect(since(act("responder_pendencia", { kind: "pendencia", ref: "P-1" }))).toBe(day(2));
    expect(since(act("pedir_revisao"))).toBe(day(3));
    expect(since(act("voltar_para_execucao"))).toBe(NOW);
  });

  test("bugs globais contam do que espera há mais tempo", () => {
    const state = view({
      epic: globalEpic(),
      tasks: [
        bug({ key: "B-1", status: "verified", origin: "global" }),
        bug({ key: "B-2", status: "verified", origin: "global" }),
        bug({ key: "B-3", status: "done", origin: "global" }),
      ],
    });
    const events = [
      event("tarefa_aprovada", day(8), { taskKey: "B-3" }),
      event("tarefa_conferida", day(6), { taskKey: "B-2" }),
      event("tarefa_conferida", day(5), { taskKey: "B-1" }),
    ];
    expect(waitingSince(act("aprovar_bugs"), state, events)).toBe(day(5));
    expect(waitingSince(act("montar_lote"), state, events)).toBe(day(8));
  });

  test("PR com problema conta da última leitura", () => {
    const events = [event("pr_lido_do_github", day(7)), event("fase_entregue", day(3))];
    expect(waitingSince(act("voltar_para_execucao"), view(), events)).toBe(day(7));
    expect(WAITING_EVENT_TYPES).not.toContain("epico_editado");
  });
});

describe("apoio da visão geral", () => {
  test("sem sinal só avisa a partir de cinco minutos", () => {
    const now = Date.parse(NOW);
    const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    expect(silentMinutes(ago(4), now)).toBeNull();
    expect(silentMinutes(ago(7), now)).toBe(7);
  });

  test("bugs abertos por criticidade ignoram tarefa e bug fechado", () => {
    const tasks = [
      task(),
      bug({ criticality: "alta" }),
      bug({ criticality: "alta", status: "discarded" }),
      bug({ criticality: "baixa" }),
    ];
    expect(openBugsByCriticality(tasks)).toEqual({ critica: 0, alta: 1, media: 0, baixa: 1 });
  });

  test("referência é nova até ser entregue a uma sessão", () => {
    expect(isNewReference(doc("referencia"))).toBe(true);
    expect(isNewReference(doc("referencia", { deliveredToSessionAt: NOW }))).toBe(false);
    expect(isNewReference(doc("conferencia"))).toBe(false);
  });

  test("formato de referência é recusado pelo nome, antes do envio", () => {
    accepted(requireReferenceFormat("tela.PNG"));
    accepted(requireReferenceFormat("pagina.htm"));
    const { message } = refused(requireReferenceFormat("demo.mp4"), "formato_nao_aceito");
    expect(message).toContain("demo.mp4");
    expect(message).toContain("png");
  });

  test("trecho do roteiro vai do passo até a próxima seção", () => {
    const script = [
      "# Roteiro",
      "## Passo 1: Subir o banco",
      "Rodar a migração.",
      "```sh",
      "## não é título",
      "```",
      "### Detalhe",
      "## Passo 10. Outro",
      "Fim.",
    ].join("\n");
    expect(stepExcerpt(script, 1)).toEqual({
      heading: "Passo 1: Subir o banco",
      body: "Rodar a migração.\n```sh\n## não é título\n```\n### Detalhe",
    });
    expect(stepExcerpt(script, 10)?.body).toBe("Fim.");
    expect(stepExcerpt(script, 2)).toBeNull();
  });

  test("todo tipo de evento escrito no core está em exatamente um grupo", () => {
    const grouped = EVENT_GROUP_NAMES.flatMap((name) => [...typesOfGroup(name)]);
    expect(new Set(grouped).size).toBe(grouped.length);
    const folder = new URL("../src/", import.meta.url);
    const written = readdirSync(folder)
      .filter((name) => name.endsWith(".ts") && name !== "oracle-stream.ts")
      .flatMap((name) => {
        const source = readFileSync(new URL(name, folder), "utf8");
        return [...source.matchAll(/type: "([a-z]+_[a-z_]+)"/g)].map(([, type]) => type ?? "");
      });
    expect(written.length).toBeGreaterThan(10);
    expect(
      written.filter((type) => !grouped.includes(type) && !/^(empresa|oraculo)_/.test(type)),
    ).toEqual([]);
  });
});
