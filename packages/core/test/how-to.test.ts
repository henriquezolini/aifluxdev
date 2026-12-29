import { expect, test } from "vitest";
import {
  type Action,
  boardSituations,
  COMMAND_GROUPS,
  COMMANDS,
  countOpenBugs,
  epicPath,
  epicReturns,
  findCommands,
  globalBugCycle,
  nextAction,
  nextActionReference,
  PHASES_COMPLETA,
  PHASES_SIMPLES,
  taskCycle,
  turnOf,
} from "../src/index.ts";
import { bug, epic, NOW, task } from "./support.ts";

const scene = { tasks: [], pendencies: [], documents: [], pullRequests: [], steps: [] };

test("a lista tem seis fases na trilha completa e quatro na simples", () => {
  expect(epicPath(PHASES_COMPLETA).map(({ label }) => label)).toEqual([
    "Planejar",
    "Revisar",
    "Executar",
    "Conferir",
    "Publicar",
    "Subir",
  ]);
  const simple = epicPath(PHASES_SIMPLES);
  expect(simple.map(({ phase }) => phase)).toEqual(["planejar", "revisar", "executar", "conferir"]);
  const codes = simple.at(-1)?.steps.map(({ code }) => code);
  expect(codes).toContain("decidir_bugs_abertos");
  expect(epicPath(PHASES_COMPLETA)[3]?.steps.map(({ code }) => code)).not.toContain(
    "decidir_bugs_abertos",
  );
  expect(simple.at(-1)?.steps.at(-1)?.label).toBe("Aprovar e encerrar");
});

test.each(epicPath(PHASES_COMPLETA).map((item) => [item.phase, item] as const))(
  "%s: quem age, o atalho e a conversa nova são os de nextAction",
  (phase, { steps }) => {
    for (const phaseState of ["trabalho", "entregue"] as const) {
      const actions = nextAction(
        {
          ...scene,
          epic: epic({ phase: phase as "planejar", phaseState }),
          roundExecutionSessionIds: [],
          sessions: [],
          releases: [],
          requests: [],
        },
        NOW,
      );
      expect(actions.length).toBeGreaterThan(0);
      for (const action of actions) {
        expect(steps.find(({ code }) => code === action.code)).toMatchObject({
          actor: action.actor,
          command: action.command?.replace("EP-1", "EP-n") ?? null,
          newConversation: action.newConversation ?? false,
        });
      }
    }
  },
);

test("fase acrescentada à lista recebida aparece", () => {
  const extra = {
    scope: "epico",
    phase: "auditar" as "planejar",
    track: null,
    place: "auditar",
    condition: "—",
    actions: [
      { code: "conferir", actor: "claude", command: "/flux:seguir EP-n", newConversation: true },
    ],
  } as const;
  const path = epicPath(
    ["planejar", "auditar", "publicar"],
    [...nextActionReference(), { ...extra, actions: [...extra.actions] }],
  );
  expect(path[1]).toMatchObject({
    phase: "auditar",
    label: "auditar",
    steps: [{ actor: "claude", newConversation: true, condition: null }],
  });
});

test("as duas voltas na trilha completa, e só a da conferência na simples", () => {
  expect(epicReturns(PHASES_COMPLETA)).toMatchObject([
    { from: ["Conferir"], to: "Executar", actor: "claude" },
    { from: ["Publicar", "Subir"], to: "Executar", actor: "voce" },
  ]);
  expect(epicReturns(PHASES_SIMPLES)).toHaveLength(1);
});

test("ciclo da tarefa: uma linha por coluna do quadro, com quem move", () => {
  const cycle = taskCycle();
  expect(cycle.map(({ situation }) => situation)).toEqual(
    boardSituations({ kind: "normal", track: "completa" }),
  );
  for (const { moves } of cycle) expect(moves.length).toBeGreaterThan(0);
  expect(cycle.find(({ situation }) => situation === "pronto_para_pr")?.moves).toEqual([
    { actor: "voce", how: "Aprovar", newConversation: false },
  ]);
  expect(cycle.find(({ situation }) => situation === "conferido")?.moves).toEqual([
    {
      actor: "claude",
      how: 'flux conferir T aprovar "evidência"',
      newConversation: true,
    },
  ]);
});

test("ciclo do bug global começa em você e termina no lote encerrado", () => {
  const cycle = globalBugCycle();
  expect(cycle[0]).toMatchObject({ actor: "voce", label: "Marcar para corrigir agora" });
  expect(cycle.at(-1)).toMatchObject({ actor: "voce", label: "Encerrar lote" });
  expect(cycle.find(({ code }) => code === "conferir_bugs")).toMatchObject({
    command: "/flux:bugs conferir",
    newConversation: true,
  });
});

test("todo comando do Claude está em um grupo, uma vez só", () => {
  const grouped = COMMAND_GROUPS.flatMap(({ names }) => names);
  const ofClaude = COMMANDS.filter(({ audience }) => audience === "claude").map(({ name }) => name);
  expect([...grouped].sort()).toEqual([...ofClaude].sort());
});

test("de quem é a vez", () => {
  const action = (patch: Partial<Action>): Action => ({
    actor: "claude",
    code: "executar",
    title: "",
    detail: "",
    ...patch,
  });
  const working = { sessionId: "A", taskKeys: [], lastSeenAt: NOW };
  expect(turnOf([])).toBeNull();
  expect(turnOf([action({ actor: "terceiros" })])).toBe("terceiros");
  expect(turnOf([action({}), action({ actor: "terceiros" })])).toBe("claude_parado");
  expect(turnOf([action({ working })])).toBe("claude_trabalhando");
  expect(turnOf([action({ working }), action({ actor: "voce" })])).toBe("voce");
});

test("bugs abertos: não conta etapa, conferido nem concluído", () => {
  expect(
    countOpenBugs(
      [
        task(),
        bug({ key: "B-1", status: "todo" }),
        bug({ key: "B-2", status: "review" }),
        bug({ key: "B-3", status: "verified" }),
        bug({ key: "B-4", status: "done" }),
      ],
      [],
    ),
  ).toBe(2);
});

test("busca de comandos: por texto, sem acento, só os do Claude", () => {
  const names = (query: string) =>
    findCommands(query).flatMap(({ commands }) => commands.map(({ name }) => name));
  expect(names("entregar")).toContain("entregar");
  expect(names("CRITERIO")).toContain("criterio");
  expect(names("")).toHaveLength(COMMANDS.filter(({ audience }) => audience === "claude").length);
  expect(names("nada disso existe")).toEqual([]);
});
