import { expect, test } from "vitest";
import * as core from "../src/index.ts";
import {
  bug,
  checked,
  company,
  doc,
  epic,
  NOW,
  pendency,
  pr,
  session,
  step,
  system,
  task,
  you,
} from "./support.ts";

test("cada esquema aceita a entidade completa", () => {
  const examples = [
    [core.companySchema, company()],
    [core.epicSchema, epic({ branchHeads: [{ repo: "api", branch: "x", hash: null }] })],
    [core.taskSchema, task({ criteria: [checked(1)] })],
    [core.taskSchema, bug()],
    [core.pendencySchema, pendency()],
    [core.documentMetaSchema, doc("plano")],
    [core.pullRequestSchema, pr()],
    [core.deployStepSchema, step(1)],
    [
      core.decisionSchema,
      {
        key: "D-1",
        epicKey: "EP-1",
        text: "CSV",
        decidedAt: NOW,
        source: "pendencia",
        pendencyKey: "P-1",
      },
    ],
    [
      core.repoUsageSchema,
      {
        repo: "api",
        branches: [
          {
            branch: "x",
            base: "main",
            commits: [{ hash: "abcdef1", message: "m", author: null }],
            ahead: 1,
            behind: 0,
            existsLocally: true,
            pushed: false,
          },
        ],
        taskKeys: ["T-1"],
        pr: null,
        verifiedInGit: true,
        fetchedAt: null,
      },
    ],
    [
      core.releaseSchema,
      {
        key: "L-1",
        companyId: "exemplo",
        title: "Lote",
        taskKeys: ["B-1"],
        status: "publicar",
        window: null,
        createdAt: NOW,
        closedAt: null,
      },
    ],
    [
      core.sessionSchema,
      {
        id: "A",
        companyId: "exemplo",
        cwd: "/tmp",
        epicKey: null,
        role: "livre",
        startedAt: NOW,
        lastSeenAt: NOW,
        endedAt: null,
      },
    ],
    [
      core.eventSchema,
      {
        id: 1,
        at: NOW,
        actor: you,
        companyId: "exemplo",
        epicKey: "EP-1",
        taskKey: null,
        type: "plano_aprovado",
        summary: "Plano aprovado",
        before: null,
        after: { phase: "executar" },
      },
    ],
  ] as const;
  for (const [schema, example] of examples) expect(schema.parse(example)).toEqual(example);
  for (const actor of [you, system, session("A")]) {
    expect(core.actorSchema.parse(actor)).toEqual(actor);
  }
});

test("esquemas recusam chave, enum e data fora do formato", () => {
  expect(core.epicSchema.safeParse(epic({ key: "12" })).success).toBe(false);
  expect(core.taskSchema.safeParse({ ...task(), status: "outro" }).success).toBe(false);
  expect(core.taskSchema.safeParse({ ...bug(), origin: undefined }).success).toBe(false);
  expect(core.epicSchema.safeParse(epic({ createdAt: "ontem" })).success).toBe(false);
  expect(core.companySchema.safeParse(company({ id: "../fora" })).success).toBe(false);
});

test("nome de branch e de repositório que não serve ao git é recusado", () => {
  for (const name of ["feat/TS-1-x", "main", "ação", "a.b"]) {
    expect(core.branchNameSchema.safeParse(name).success, name).toBe(true);
  }
  for (const name of [
    ..."-x|--output=/tmp/x|a..b|a b|a~1|a^|a:b|a?|a*|a[b|a\\b|/a|a/|a//b|.a|a/.b|a.|a.lock|a.lock/b|@|a@{1}".split(
      "|",
    ),
    "",
    "a\nb",
  ]) {
    expect(core.branchNameSchema.safeParse(name).success, name).toBe(false);
  }
  for (const name of ["api", "api", "site.com", ".github"]) {
    expect(core.repoNameSchema.safeParse(name).success, name).toBe(true);
  }
  for (const name of ["", ".", "..", "../api", "a/b", "a\\b", "a..b", "-api", "a\0"]) {
    expect(core.repoNameSchema.safeParse(name).success, name).toBe(false);
  }
});

test("empresa nasce com os padrões da especificação", () => {
  expect(company()).toMatchObject({
    track: "completa",
    mainBranch: "main",
    branchPatternEpic: "{tipo}/{codigo}-{slug}",
    branchPatternBug: "hotfix/{slug}",
    bugRequiresCode: false,
  });
});

test("fases, trilhas e colunas", () => {
  expect(core.phasesOf("completa")).toEqual(core.PHASES_COMPLETA);
  expect(core.phasesOf("simples")).toEqual([
    "planejar",
    "revisar",
    "executar",
    "conferir",
    "encerrado",
  ]);
  expect(core.boardSituations({ kind: "global", track: "completa" })).toEqual(core.SITUATIONS);
  expect(core.boardSituations({ kind: "normal", track: "completa" })).toEqual(
    core.SITUATIONS.filter((situation) => situation !== "descartado"),
  );
  expect(core.boardSituations({ kind: "normal", track: "simples" })).toEqual([
    "a_fazer",
    "em_andamento",
    "bloqueado",
    "em_conferencia",
    "conferido",
    "concluido",
  ]);
});

test("todo valor de situação, fase e documento tem rótulo", () => {
  expect(Object.keys(core.SITUATION_LABELS)).toEqual([...core.SITUATIONS]);
  expect(Object.keys(core.PHASE_LABELS)).toEqual([...core.PHASES_COMPLETA]);
  expect(Object.keys(core.DOC_TYPE_LABELS)).toEqual([...core.DOC_TYPES]);
});
