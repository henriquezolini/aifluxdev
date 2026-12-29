import { expect, test } from "vitest";
import { defineEpicSteps, requirePhase } from "../src/index.ts";
import {
  accepted,
  epic,
  expectActionableRefusals,
  globalEpic,
  NOW,
  refused,
  session,
  snapshot,
  step,
} from "./support.ts";

const A = session("A");
const publishing = epic({ phase: "publicar" });

test("os passos são numerados por tipo, e repetir não gera evento", () => {
  const steps = [
    { kind: "passo" as const, title: "Subir a api" },
    { kind: "preparo" as const, title: "Avisar o grupo" },
    { kind: "passo" as const, title: " Subir a tela " },
  ];
  const change = accepted(defineEpicSteps(snapshot({ epic: publishing }), { steps }, A, NOW));
  expect(change.steps.map(({ kind, n, title }) => `${kind} ${n} ${title}`)).toEqual([
    "preparo 1 Avisar o grupo",
    "passo 1 Subir a api",
    "passo 2 Subir a tela",
  ]);
  expect(change.events).toHaveLength(1);
  const again = snapshot({ epic: publishing, steps: change.steps });
  expect(accepted(defineEpicSteps(again, { steps }, A, NOW)).events).toEqual([]);
});

test("passo já feito não muda; os seguintes podem mudar", () => {
  const steps = [step(1, { title: "Subir a api", doneAt: NOW }), step(2, { title: "Antigo" })];
  const state = snapshot({ epic: epic({ phase: "subir" }), steps });
  refused(
    defineEpicSteps(state, { steps: [{ kind: "passo", title: "Outro" }] }, A, NOW),
    "passo_ja_feito",
  );
  const change = accepted(
    defineEpicSteps(
      state,
      {
        steps: [
          { kind: "passo", title: "Subir a api" },
          { kind: "passo", title: "Novo" },
        ],
      },
      A,
      NOW,
    ),
  );
  expect(change.steps.map((item) => [item.title, item.doneAt])).toEqual([
    ["Subir a api", NOW],
    ["Novo", null],
  ]);
});

test("roteiro sem passo ou com item sem título é recusado", () => {
  const state = snapshot({ epic: publishing });
  refused(
    defineEpicSteps(state, { steps: [{ kind: "preparo", title: "Avisar" }] }, A, NOW),
    "sem_passos",
  );
  refused(
    defineEpicSteps(state, { steps: [{ kind: "passo", title: " " }] }, A, NOW),
    "passo_sem_titulo",
  );
});

test("requirePhase diz em que fase o épico está", () => {
  accepted(requirePhase(publishing, "publicar"));
  expect(refused(requirePhase(publishing, "executar"), "fase_diferente").message).toContain(
    "Publicar",
  );
  refused(requirePhase(globalEpic(), "executar"), "fase_diferente");
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(5));
