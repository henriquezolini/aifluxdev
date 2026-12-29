import { expect, test } from "vitest";
import { resolvePendency } from "../src/index.ts";
import {
  accepted,
  expectActionableRefusals,
  NOW,
  pendency,
  refused,
  session,
  system,
  you,
} from "./support.ts";

test("regra 7: só você resolve pendência", () => {
  const command = { answer: "CSV" };
  refused(resolvePendency(pendency(), command, session("A"), NOW), "so_voce");
  refused(resolvePendency(pendency(), command, system, NOW), "so_voce");
  const { pendency: resolved, events } = accepted(resolvePendency(pendency(), command, you, NOW));
  expect(resolved).toMatchObject({ status: "resolvida", answer: "CSV", resolvedAt: NOW });
  expect(events).toHaveLength(1);
});

test("resposta vazia é recusada e repetir não gera evento", () => {
  refused(resolvePendency(pendency(), { answer: " " }, you, NOW), "resposta_obrigatoria");
  const done = pendency({ status: "resolvida", answer: "CSV", resolvedAt: NOW });
  expect(accepted(resolvePendency(done, { answer: "PDF" }, you, NOW))).toEqual({
    pendency: done,
    events: [],
  });
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(3));
