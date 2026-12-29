import type { Epic, EpicDetail, PhaseTrail } from "@flux/core";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";
import { Decisions } from "../src/epic/Aside.tsx";
import { PhaseRail } from "../src/epic/PhaseRail.tsx";
import { panelFor } from "../src/epic/panel.ts";
import { formatSize, withoutMarks } from "../src/lib/format.ts";

const detail = (patch: object) =>
  ({ nextActions: [], choices: [], blockedActions: {}, ...patch }) as unknown as EpicDetail;

test("link do Início abre a decisão, a pendência ou o documento certo", () => {
  const choices = [{ name: "aprovar-plano", code: "aprovar_plano" }];
  expect(panelFor("aprovar_plano", null, detail({ choices }))).toEqual({
    kind: "decisao",
    name: "aprovar-plano",
  });
  const blockedActions = { "aprovar-plano": "Falta resposta." };
  expect(panelFor("aprovar_plano", null, detail({ choices, blockedActions }))).toBeNull();
  const nextActions = [
    { code: "responder_pendencia", target: { kind: "pendencia", ref: "P-1" } },
    { code: "responder_pendencia", target: { kind: "pendencia", ref: "P-2" } },
    { code: "ler_plano", target: { kind: "documento", ref: "EP-1/plano-executivo" } },
  ];
  expect(panelFor("responder_pendencia", "P-2", detail({ nextActions }))).toEqual({
    kind: "pendencia",
    key: "P-2",
  });
  expect(panelFor("ler_plano", null, detail({ nextActions }))).toEqual({
    kind: "documento",
    type: "plano-executivo",
  });
  expect(panelFor("nada", null, detail({ nextActions }))).toBeNull();
});

test("o trilho marca a fase atual e a fase dispensada", () => {
  const trail: PhaseTrail = {
    phases: [
      { phase: "planejar", state: "concluida", completedAt: "2026-05-04T12:00:00Z" },
      { phase: "revisar", state: "pulada", completedAt: null },
      { phase: "executar", state: "atual", completedAt: null },
      { phase: "conferir", state: "futura", completedAt: null },
      { phase: "encerrado", state: "futura", completedAt: null },
    ],
    returned: null,
  };
  render(
    <PhaseRail
      epic={{ phaseState: "trabalho", round: 1 } as Epic}
      trail={trail}
      turn="claude_parado"
    />,
  );
  expect(screen.getByText("04/05")).toBeTruthy();
  expect(screen.getByText("Dispensada")).toBeTruthy();
  const current = document.querySelector("[aria-current=step]");
  expect(current?.textContent).toContain("ExecutarEm trabalho");
});

test("tamanho de arquivo legível", () => {
  expect([13, 49_000, 3 * 1024 * 1024].map(formatSize)).toEqual(["13 B", "48 KB", "3,0 MB"]);
});

test("decisão com marcação aparece formatada, e o resumo da vez, sem marcas", async () => {
  render(
    <MemoryRouter>
      <Decisions
        decisions={[
          {
            ...{ key: "D-1", epicKey: "EP-1", decidedAt: "2026-01-02T12:00:00.000Z" },
            ...{ text: "**Usar** `codigo/muito/longo.ts`", source: "voce", pendencyKey: null },
          },
        ]}
      />
    </MemoryRouter>,
  );
  expect((await screen.findByText("Usar")).tagName).toBe("STRONG");
  expect(screen.getByText("codigo/muito/longo.ts").tagName).toBe("CODE");
  expect(withoutMarks("**Ver** `a_b` em [plano](/x/y) e 2 * 3")).toBe("Ver a_b em plano e 2 * 3");
});
