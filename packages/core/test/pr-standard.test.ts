import { expect, test } from "vitest";
import {
  DEFAULT_PR_STANDARD,
  prSections,
  prSkeleton,
  prStandardProblem,
  writePrStandard,
} from "../src/index.ts";

const { forbiddenTerms } = DEFAULT_PR_STANDARD;

test("editar o padrão de PR e ler de novo dá o mesmo resultado", () => {
  const { sections, general } = prSections({ prStandard: DEFAULT_PR_STANDARD });
  expect(writePrStandard({ sections, general, forbiddenTerms })).toEqual(DEFAULT_PR_STANDARD);

  const edited = [
    { name: "Risco", guidance: "o pior caso\nem produção." },
    ...sections.slice(1),
    { name: " Extra ", guidance: "" },
  ];
  const prStandard = writePrStandard({
    sections: edited,
    general,
    forbiddenTerms: [" x ", ""],
  });
  expect(prStandard.requiredSections.at(-1)).toBe("Extra");
  expect(prStandard.forbiddenTerms).toEqual(["x"]);
  expect(prSections({ prStandard })).toMatchObject({
    general,
    sections: [{ name: "Risco", guidance: "o pior caso em produção." }, {}, {}, {}, {}, {}],
  });
});

test("problemas do padrão de PR são ditos", () => {
  const problem = (...names: string[]) =>
    prStandardProblem({ sections: names.map((name) => ({ name, guidance: "" })) });
  expect(problem("Risco", "Teste")).toBeNull();
  expect(problem("Risco", " ")).toContain("precisa de um nome");
  expect(problem("Risco: alto")).toContain("dois-pontos");
  expect(problem("Risco", "risco")).toContain("mesmo nome");
});

test("esqueleto do PR usa o padrão de commit e as seções", () => {
  const skeleton = prSkeleton({
    commitPattern: "{tipo}({codigo}): {titulo}",
    prStandard: DEFAULT_PR_STANDARD,
  });
  expect(skeleton.title).toBe('como em "feat(TS-0000): avisos por central"');
  expect(skeleton.sections.map(({ name }) => name)).toEqual(DEFAULT_PR_STANDARD.requiredSections);
});
