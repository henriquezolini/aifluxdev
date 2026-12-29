import { expect, test } from "vitest";
import {
  CRITICALITIES,
  canClaimGlobalBug,
  classifyBug,
  isBlocking,
  TASK_STATUSES,
} from "../src/index.ts";
import { accepted, bug, company, expectActionableRefusals, refused, task } from "./support.ts";

test("regra 9: falha na principal é global, sem ela é do épico, sem conferir é do épico", () => {
  expect(classifyBug({ happensOnMain: true })).toEqual({ origin: "global", reproduced: "sim" });
  expect(classifyBug({ happensOnMain: false })).toEqual({ origin: "epico", reproduced: "sim" });
  expect(classifyBug({ happensOnMain: null })).toEqual({
    origin: "epico",
    reproduced: "nao_conferido",
  });
});

test("regra 9a: bug visto só no código nasce a confirmar", () => {
  expect(classifyBug({ happensOnMain: true, seenOnlyInCode: true })).toEqual({
    origin: "global",
    reproduced: "so_codigo",
  });
});

test("regra 11: só bug do épico, crítico ou alto e aberto, bloqueia", () => {
  const blocking = CRITICALITIES.flatMap((criticality) =>
    TASK_STATUSES.filter((status) => isBlocking(bug({ criticality, status }))).map(
      (status) => `${criticality}/${status}`,
    ),
  );
  expect(blocking).toEqual([
    "critica/todo",
    "critica/doing",
    "critica/blocked",
    "critica/review",
    "alta/todo",
    "alta/doing",
    "alta/blocked",
    "alta/review",
  ]);
  expect(isBlocking(bug({ criticality: "critica", origin: "global" }))).toBe(false);
  expect(isBlocking(task({ criticality: "critica" }))).toBe(false);
});

test("regra 2: bug global com o que segura ou sem o código exigido não é assumível", () => {
  const demanding = company({ bugRequiresCode: true });
  const globalBug = bug({ origin: "global" });
  accepted(canClaimGlobalBug(globalBug, company()));
  accepted(canClaimGlobalBug({ ...globalBug, code: "TS-1" }, demanding));
  refused(canClaimGlobalBug(globalBug, demanding), "bug_sem_codigo");
  refused(canClaimGlobalBug({ ...globalBug, code: " " }, demanding), "bug_sem_codigo");
  refused(canClaimGlobalBug({ ...globalBug, waitingOn: "acesso" }, company()), "bug_esperando");
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(3));
