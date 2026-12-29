import { describe, expect, test } from "vitest";
import {
  type Actor,
  approvePlan,
  approvePlanWithoutReview,
  approveVerification,
  askPlanChanges,
  type BranchHead,
  checkStep,
  closeEpic,
  defineEpicSteps,
  deliverPhase,
  EPIC_TRANSITIONS,
  type EpicChange,
  type EpicSnapshot,
  giveVerdict,
  markPrepDone,
  markStepDone,
  PHASE_STATES,
  PHASES_COMPLETA,
  type Phase,
  type PhaseState,
  type Result,
  rejectVerification,
  reopenEpic,
  requestReview,
  returnToExecution,
  startDeploy,
  type Task,
  type Verdict,
} from "../src/index.ts";
import {
  accepted,
  bug,
  collectedRefusals,
  doc,
  EVIDENCE,
  epic,
  expectActionableRefusals,
  globalEpic,
  NOW,
  pendency,
  pr,
  refused,
  session,
  snapshot,
  step,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const B = session("B");

const at = (
  phase: Phase,
  phaseState: PhaseState,
  patch: Partial<EpicSnapshot> = {},
): EpicSnapshot => snapshot({ ...patch, epic: epic({ ...patch.epic, phase, phaseState }) });

const allDocs = [
  doc("plano"),
  doc("plano-executivo"),
  doc("relatorio"),
  doc("roteiro-deploy"),
  doc("conferencia"),
  doc("pedido-aprovacao"),
];
const final = task({ key: "T-9", isFinalValidation: true });
const doneStep = { doneAt: NOW };
const checkedStep = { doneAt: NOW, checkedAt: NOW, checkedBySessionId: "B", evidence: EVIDENCE };

const verdict = (
  state: EpicSnapshot,
  value: Verdict,
  actor: Actor = B,
  currentHeads: BranchHead[] = [],
) => giveVerdict(state, { verdict: value, reason: "motivo", currentHeads }, actor, NOW);
const deliver = (state: EpicSnapshot, actor: Actor = A, branchHeads: BranchHead[] = []) =>
  deliverPhase(state, { note: "pronto", branchHeads }, actor, NOW);

const commands: Record<
  keyof typeof EPIC_TRANSITIONS,
  (state: EpicSnapshot, actor: Actor) => Result<EpicChange>
> = {
  deliverPhase: (s, a) => deliver(s, a),
  requestReview: (s, a) => requestReview(s, { comment: "ver custo" }, a, NOW),
  approvePlan: (s, a) => approvePlan(s, {}, a, NOW),
  approvePlanWithoutReview: (s, a) => approvePlanWithoutReview(s, { reason: "simples" }, a, NOW),
  askPlanChanges: (s, a) => askPlanChanges(s, { text: "detalhar" }, a, NOW),
  giveVerdict: (s, a) => verdict(s, "pode-subir", a),
  approveVerification: (s, a) => approveVerification(s, {}, a, NOW),
  rejectVerification: (s, a) => rejectVerification(s, { reason: "faltou" }, a, NOW),
  startDeploy: (s, a) => startDeploy(s, {}, a, NOW),
  defineEpicSteps: (s, a) =>
    defineEpicSteps(s, { steps: s.steps.map(({ kind, title }) => ({ kind, title })) }, a, NOW),
  markPrepDone: (s, a) => markPrepDone(s, { n: 1 }, a, NOW),
  markStepDone: (s, a) => markStepDone(s, { n: 2 }, a, NOW),
  checkStep: (s, a) => checkStep(s, { n: 1, evidence: EVIDENCE }, a, NOW),
  returnToExecution: (s, a) => returnToExecution(s, { reason: "PR" }, a, NOW),
  closeEpic: (s, a) => closeEpic(s, {}, a, NOW),
  reopenEpic: (s, a) => reopenEpic(s, { phase: "executar", reason: "voltou" }, a, NOW),
};

const ACCEPTED: Record<string, string> = {
  "deliverPhase planejar/trabalho": "planejar/entregue",
  "deliverPhase planejar/entregue": "=",
  "deliverPhase revisar/trabalho": "revisar/entregue",
  "deliverPhase revisar/entregue": "=",
  "deliverPhase executar/trabalho": "conferir/trabalho",
  "deliverPhase executar/entregue": "=",
  "deliverPhase publicar/trabalho": "publicar/entregue",
  "deliverPhase publicar/entregue": "=",
  "requestReview planejar/entregue": "revisar/trabalho",
  "approvePlan revisar/entregue": "executar/trabalho",
  "approvePlanWithoutReview planejar/entregue": "executar/trabalho",
  "askPlanChanges revisar/entregue": "revisar/trabalho",
  "giveVerdict conferir/trabalho": "conferir/entregue",
  "approveVerification conferir/entregue": "publicar/trabalho",
  "rejectVerification conferir/entregue": "executar/trabalho",
  "startDeploy publicar/entregue": "subir/trabalho",
  "defineEpicSteps publicar/trabalho": "=",
  "defineEpicSteps publicar/entregue": "=",
  "defineEpicSteps subir/trabalho": "=",
  "defineEpicSteps subir/entregue": "=",
  "markPrepDone subir/trabalho": "subir/trabalho",
  "markPrepDone subir/entregue": "subir/entregue",
  "markStepDone subir/trabalho": "=",
  "markStepDone subir/entregue": "=",
  "checkStep subir/trabalho": "=",
  "checkStep subir/entregue": "=",
  "returnToExecution conferir/trabalho": "executar/trabalho",
  "returnToExecution conferir/entregue": "executar/trabalho",
  "returnToExecution publicar/trabalho": "executar/trabalho",
  "returnToExecution publicar/entregue": "executar/trabalho",
  "returnToExecution subir/trabalho": "executar/trabalho",
  "returnToExecution subir/entregue": "executar/trabalho",
  "closeEpic subir/trabalho": "encerrado/entregue",
  "closeEpic subir/entregue": "encerrado/entregue",
  "reopenEpic encerrado/trabalho": "executar/trabalho",
  "reopenEpic encerrado/entregue": "executar/trabalho",
};

test("cada comando só vale na posição e com o ator da tabela", () => {
  const outcomes: Record<string, string> = {};
  for (const [name, run] of Object.entries(commands)) {
    const { who } = EPIC_TRANSITIONS[name as keyof typeof commands];
    const forYou = who !== "sessao";
    for (const phase of PHASES_COMPLETA) {
      for (const phaseState of PHASE_STATES) {
        const state = at(phase, phaseState, {
          tasks: [{ ...final, status: phase === "planejar" ? "todo" : "done" }],
          documents: allDocs,
          steps: [step(1, { kind: "preparo" }), step(1, checkedStep), step(2, checkedStep)],
        });
        const result = run(state, forYou ? you : B);
        const place = `${name} ${phase}/${phaseState}`;
        if (result.ok) {
          const { epic: after, events } = result.value;
          outcomes[place] = events.length === 0 ? "=" : `${after.phase}/${after.phaseState}`;
        } else {
          expect(
            ["transicao_invalida", "conferencia_pede_veredito"],
            `${place}: ${result.code}`,
          ).toContain(result.code);
          collectedRefusals.push(result);
        }
        const wrongs = who === "ambos" ? [] : forYou ? [B, system] : [you, system];
        for (const wrong of wrongs) {
          refused(run(state, wrong), forYou ? "so_voce" : "so_sessao");
        }
      }
    }
  }
  expect(outcomes).toEqual(ACCEPTED);
});

test("o efeito descrito para o README é o destino observado", () => {
  for (const [place, outcome] of Object.entries(ACCEPTED)) {
    const [name, before] = place.split(" ") as [keyof typeof commands, string];
    const [phase] = outcome.split("/");
    if (outcome === "=" || name === "reopenEpic" || before.startsWith(`${phase}/`)) continue;
    expect(EPIC_TRANSITIONS[name].effect, place).toContain(`\`${phase}\``);
  }
});

test("épico global recusa todo comando de fase", () => {
  for (const [name, run] of Object.entries(commands)) {
    const forYou = EPIC_TRANSITIONS[name as keyof typeof commands].who !== "sessao";
    const refusal = refused(
      run(snapshot({ epic: globalEpic() }), forYou ? you : A),
      "epico_global_sem_fase",
    );
    expect(refusal.next).toContain("por bug");
  }
});

describe("regra 12: entregar planejar", () => {
  const ready = { tasks: [final], documents: allDocs };

  test("aceita com os dois documentos, tarefa com critério e a tarefa final", () => {
    expect(accepted(deliver(at("planejar", "trabalho", ready))).epic.phaseState).toBe("entregue");
  });

  test("recusa com a lista completa do que falta", () => {
    const refusal = refused(deliver(at("planejar", "trabalho")), "fase_incompleta");
    for (const item of [
      "documento Plano;",
      "documento Plano executivo",
      "ao menos uma tarefa",
      "tarefa final de validação",
    ]) {
      expect(refusal.message).toContain(item);
    }
    const noCriteria = refused(
      deliver(at("planejar", "trabalho", { ...ready, tasks: [final, task({ criteria: [] })] })),
      "fase_incompleta",
    );
    expect(noCriteria.message).toBe("EP-1 não pode entregar Planejar. Falta: critério em T-1.");
  });

  test("tarefa descartada, documento sem versão e de outro épico não contam", () => {
    const refusal = refused(
      deliver(
        at("planejar", "trabalho", {
          tasks: [{ ...final, status: "discarded" }],
          documents: [doc("plano", { versions: [] }), doc("plano-executivo", { epicKey: "EP-2" })],
        }),
      ),
      "fase_incompleta",
    );
    expect(refusal.message.split(";")).toHaveLength(4);
  });
});

describe("regra 13: revisar e aprovar o plano", () => {
  const pendencies = [pendency()];

  test("pendência de início segura a entrega e as duas aprovações", () => {
    refused(deliver(at("revisar", "trabalho", { pendencies })), "fase_incompleta");
    refused(
      approvePlan(at("revisar", "entregue", { pendencies }), {}, you, NOW),
      "pendencia_de_inicio",
    );
    refused(
      approvePlanWithoutReview(
        at("planejar", "entregue", { pendencies }),
        { reason: "simples" },
        you,
        NOW,
      ),
      "pendencia_de_inicio",
    );
  });

  test("pendência resolvida ou de outro escopo não segura", () => {
    const harmless = [
      pendency({ status: "resolvida" }),
      pendency({ key: "P-2", blocks: { scope: "publicacao" } }),
    ];
    accepted(deliver(at("revisar", "trabalho", { pendencies: harmless })));
    accepted(approvePlan(at("revisar", "entregue", { pendencies: harmless }), {}, you, NOW));
  });

  test("aprovar sem revisão exige motivo e pedir ajustes exige o texto", () => {
    refused(
      approvePlanWithoutReview(at("planejar", "entregue"), { reason: "" }, you, NOW),
      "motivo_obrigatorio",
    );
    refused(
      askPlanChanges(at("revisar", "entregue"), { text: " " }, you, NOW),
      "texto_obrigatorio",
    );
  });

  test("pedir revisão aceita sem comentário", () => {
    const { events } = accepted(requestReview(at("planejar", "entregue"), {}, you, NOW));
    expect(events[0]?.summary).toBe("Revisão do plano pedida");
  });
});

describe("regra 14: entregar executar", () => {
  const execute = (tasks: Task[], patch: Partial<EpicSnapshot> = {}) =>
    deliver(at("executar", "trabalho", { tasks, documents: allDocs, ...patch }));

  test("doing, blocked, etapa em todo e bug bloqueante em todo impedem", () => {
    refused(execute([task({ status: "doing" })]), "fase_incompleta");
    refused(execute([task({ status: "blocked" })]), "fase_incompleta");
    refused(execute([task()]), "fase_incompleta");
    refused(execute([bug({ criticality: "alta" })]), "fase_incompleta");
  });

  test("bug baixo em todo não impede", () => {
    accepted(execute([task({ status: "review" }), bug({ criticality: "baixa" })]));
  });

  test("relatório sempre; roteiro só na trilha completa", () => {
    const documents = [doc("relatorio")];
    const refusal = refused(execute([], { documents }), "fase_incompleta");
    expect(refusal.message).toContain("Roteiro de deploy");
    accepted(execute([], { documents, epic: epic({ track: "simples" }) }));
    refused(execute([], { documents: [], epic: epic({ track: "simples" }) }), "fase_incompleta");
  });

  test("vai sozinho para conferir e guarda o hash das branches", () => {
    const heads = [{ repo: "api", branch: "x", hash: "abcdef1" }];
    const { epic: after } = accepted(
      deliver(
        at("executar", "trabalho", { documents: allDocs, epic: epic({ verdict: "nao-pode" }) }),
        A,
        heads,
      ),
    );
    expect(after).toMatchObject({
      phase: "conferir",
      phaseState: "trabalho",
      branchHeads: heads,
      verdict: null,
    });
  });
});

describe("regra 15: veredito", () => {
  const verifying = (tasks: Task[] = [], patch: Partial<EpicSnapshot> = {}) =>
    at("conferir", "trabalho", {
      tasks,
      documents: [doc("conferencia")],
      roundExecutionSessionIds: ["A"],
      ...patch,
    });

  test("sessão que executou a rodada não confere", () => {
    refused(verdict(verifying(), "pode-subir", A), "conferente_executou");
    accepted(verdict(verifying(), "pode-subir", B));
  });

  test("exige motivo e o documento da rodada", () => {
    refused(
      giveVerdict(verifying(), { verdict: "ressalvas", reason: "", currentHeads: [] }, B, NOW),
      "motivo_obrigatorio",
    );
    refused(
      verdict(verifying([], { epic: epic({ round: 2 }) }), "nao-pode"),
      "conferencia_sem_documento",
    );
  });

  test("nao-pode volta para executar e sobe a rodada, mesmo com tarefa aberta", () => {
    const { epic: after } = accepted(verdict(verifying([task(), bug()]), "nao-pode"));
    expect(after).toMatchObject({ phase: "executar", phaseState: "trabalho", round: 2 });
  });

  test("conferente da rodada 1 executa na 2 e então não confere a 2", () => {
    const { epic: second } = accepted(verdict(verifying(), "nao-pode", B));
    const executed = snapshot({
      epic: second,
      documents: allDocs,
      roundExecutionSessionIds: ["B"],
    });
    const { epic: again } = accepted(deliver(executed, B));
    const state = {
      ...executed,
      epic: again,
      documents: [doc("conferencia", { round: 2 })],
    };
    refused(verdict(state, "pode-subir", B), "conferente_executou");
    accepted(verdict(state, "pode-subir", A));
  });

  test("veredito positivo exige nada em review, doing ou blocked e nenhuma etapa em todo", () => {
    for (const value of ["pode-subir", "ressalvas"] as const) {
      for (const status of ["todo", "doing", "blocked", "review"] as const) {
        refused(verdict(verifying([task({ status })]), value), "veredito_positivo_impedido");
      }
      for (const status of ["verified", "done", "discarded"] as const) {
        accepted(verdict(verifying([task({ status })]), value));
      }
    }
  });

  test("regra 11: bug crítico ou alto aberto impede veredito positivo", () => {
    for (const criticality of ["critica", "alta"] as const) {
      refused(
        verdict(verifying([bug({ criticality })]), "ressalvas"),
        "veredito_positivo_impedido",
      );
      accepted(verdict(verifying([bug({ criticality, status: "verified" })]), "pode-subir"));
    }
  });

  test("bug baixo em todo permite ressalvas e impede pode-subir", () => {
    const state = verifying([bug({ criticality: "baixa" })]);
    refused(verdict(state, "pode-subir"), "bugs_abertos_pedem_ressalvas");
    expect(accepted(verdict(state, "ressalvas")).epic).toMatchObject({
      phaseState: "entregue",
      verdict: "ressalvas",
    });
  });

  test("regra 15a: branch alterada, sumida ou nova impede o veredito positivo", () => {
    const saved = [
      { repo: "api", branch: "x", hash: "abcdef1" },
      { repo: "web", branch: "x", hash: null },
    ];
    const state = verifying([], { epic: epic({ branchHeads: saved }) });
    accepted(verdict(state, "pode-subir", B, saved));
    const moved = refused(
      verdict(state, "pode-subir", B, [{ repo: "api", branch: "x", hash: "abcdef2" }]),
      "branch_mudou",
    );
    expect(moved.message).toContain("api:x");
    expect(moved.message).not.toContain("web:x");
    refused(verdict(state, "ressalvas", B, []), "branch_mudou");
    refused(
      verdict(state, "ressalvas", B, [...saved, { repo: "api", branch: "y", hash: "abcdef3" }]),
      "branch_mudou",
    );
    accepted(verdict(state, "nao-pode", B, []));
  });

  test("repetir o mesmo veredito não gera evento; trocar é recusado", () => {
    const delivered = at("conferir", "entregue", { epic: epic({ verdict: "ressalvas" }) });
    expect(accepted(verdict(delivered, "ressalvas")).events).toEqual([]);
    refused(verdict(delivered, "pode-subir"), "transicao_invalida");
  });
});

describe("regra 16: aprovar a conferência", () => {
  test("leva as conferidas a concluídas e o épico a publicar", () => {
    const tasks = [task({ status: "verified" }), task({ key: "T-2", status: "done" })];
    const change = accepted(
      approveVerification(at("conferir", "entregue", { tasks }), {}, you, NOW),
    );
    expect(change.epic).toMatchObject({ phase: "publicar", phaseState: "trabalho" });
    expect(change.tasks).toMatchObject([{ key: "T-1", status: "done", version: 2 }]);
    expect(change.events.map((event) => event.taskKey)).toEqual([null, "T-1"]);
  });

  test("tarefa reaberta depois do veredito impede", () => {
    refused(
      approveVerification(at("conferir", "entregue", { tasks: [task()] }), {}, you, NOW),
      "conferencia_nao_aprovavel",
    );
  });

  test("na trilha simples encerra, sem bug do épico aberto", () => {
    const simple = (tasks: Task[]) =>
      snapshot({
        epic: epic({ track: "simples", phase: "conferir", phaseState: "entregue" }),
        tasks,
      });
    const low = bug({ criticality: "baixa" });
    refused(approveVerification(simple([low]), {}, you, NOW), "conferencia_nao_aprovavel");
    const closed = accepted(
      approveVerification(simple([{ ...low, status: "discarded" }]), {}, you, NOW),
    );
    expect(closed.epic).toMatchObject({ phase: "encerrado", closedAt: NOW });
    accepted(approveVerification(at("conferir", "entregue", { tasks: [low] }), {}, you, NOW));
  });

  test("devolver exige motivo e sobe a rodada", () => {
    const state = at("conferir", "entregue");
    refused(rejectVerification(state, { reason: "" }, you, NOW), "motivo_obrigatorio");
    expect(accepted(rejectVerification(state, { reason: "x" }, you, NOW)).epic.round).toBe(2);
  });
});

describe("regra 17: entregar publicar", () => {
  const tasks = [
    task({
      status: "done",
      commits: [
        { repo: "api", hash: "abcdef1", message: "m" },
        { repo: "web", hash: "abcdef2", message: "m" },
      ],
    }),
  ];
  const publish = (patch: Partial<EpicSnapshot>) =>
    deliver(at("publicar", "trabalho", { tasks, documents: allDocs, ...patch }));
  const both = [pr(), pr({ id: "pr-2", repo: "web" })];

  test("exige um PR por repositório com commit, e PR fechado não conta", () => {
    accepted(publish({ pullRequests: both }));
    const refusal = refused(publish({ pullRequests: [pr()] }), "fase_incompleta");
    expect(refusal.message).toContain("PR de web");
    refused(
      publish({ pullRequests: [pr(), pr({ repo: "web", state: "fechado" })] }),
      "fase_incompleta",
    );
  });

  test("exige os documentos e nenhuma pendência de publicação", () => {
    refused(publish({ pullRequests: both, documents: [] }), "fase_incompleta");
    refused(
      publish({
        pullRequests: both,
        pendencies: [pendency({ blocks: { scope: "publicacao" } })],
      }),
      "fase_incompleta",
    );
  });
});

describe("regra 18: subir e encerrar", () => {
  test("pendência de subida segura o início", () => {
    const pendencies = [pendency({ blocks: { scope: "subida" } })];
    refused(
      startDeploy(at("publicar", "entregue", { pendencies }), {}, you, NOW),
      "pendencia_de_subida",
    );
  });

  test("preparo antes do primeiro passo e passos em ordem", () => {
    const prep = step(1, { kind: "preparo", title: "Avisar o time" });
    const steps = [prep, step(1), step(2)];
    const refusal = refused(
      markStepDone(at("subir", "trabalho", { steps }), { n: 1 }, you, NOW),
      "preparo_pendente",
    );
    expect(refusal.message).toContain("Avisar o time");
    const marked = accepted(
      markPrepDone(at("subir", "trabalho", { steps }), { n: 1 }, you, NOW),
    ).steps;
    expect(marked).toEqual([{ ...prep, doneAt: NOW }]);
    const ready = [...marked, step(1), step(2)];
    refused(
      markStepDone(at("subir", "trabalho", { steps: ready }), { n: 2 }, you, NOW),
      "passo_fora_de_ordem",
    );
    expect(
      accepted(markStepDone(at("subir", "trabalho", { steps: ready }), { n: 1 }, you, NOW)).steps,
    ).toEqual([step(1, doneStep)]);
  });

  test("passo só é conferido depois de feito, com evidência", () => {
    const check = (steps: EpicSnapshot["steps"], evidence = EVIDENCE, n = 1) =>
      checkStep(at("subir", "trabalho", { steps }), { n, evidence }, B, NOW);
    refused(check([step(1)]), "passo_nao_feito");
    refused(check([step(1, doneStep)], "ok"), "evidencia_insuficiente");
    refused(check([], EVIDENCE, 3), "passo_inexistente");
    refused(check([step(1, { kind: "preparo", ...doneStep })]), "passo_inexistente");
    expect(accepted(check([step(1, doneStep)])).steps).toEqual([step(1, checkedStep)]);
  });

  test("repetir preparo já marcado não gera evento e item inexistente é recusado", () => {
    const state = at("subir", "trabalho", { steps: [step(1, { kind: "preparo", ...doneStep })] });
    expect(accepted(markPrepDone(state, { n: 1 }, you, NOW)).events).toEqual([]);
    refused(markPrepDone(state, { n: 2 }, you, NOW), "passo_inexistente");
    refused(markStepDone(state, { n: 1 }, you, NOW), "passo_inexistente");
  });

  test("encerrar exige todos os passos conferidos e nenhum bug do épico aberto", () => {
    const close = (steps: EpicSnapshot["steps"], tasks: Task[] = []) =>
      closeEpic(at("subir", "trabalho", { steps, tasks }), {}, you, NOW);
    refused(close([]), "encerramento_impedido");
    const pending = refused(close([step(1, doneStep), step(2)]), "encerramento_impedido");
    expect(pending.message).toContain("passo 1; conferir o passo 2");
    refused(
      close([step(1, checkedStep)], [bug({ criticality: "baixa" })]),
      "encerramento_impedido",
    );
    const { epic: closed } = accepted(
      close([step(1, checkedStep)], [bug({ status: "done" }), bug({ status: "discarded" })]),
    );
    expect(closed).toMatchObject({ phase: "encerrado", closedAt: NOW });
  });
});

test("regra 18a: a volta para execução sobe a rodada, e PRs e passos ficam", () => {
  for (const phase of ["publicar", "subir"] as const) {
    const state = at(phase, "trabalho", { pullRequests: [pr()], steps: [step(1, checkedStep)] });
    refused(returnToExecution(state, { reason: "PR" }, A, NOW), "subida_em_andamento");
    refused(returnToExecution(state, { reason: " " }, you, NOW), "motivo_obrigatorio");
    const copy = structuredClone(state);
    const change = accepted(returnToExecution(state, { reason: "PR #1" }, you, NOW));
    expect(change.epic).toMatchObject({ phase: "executar", phaseState: "trabalho", round: 2 });
    expect(change.steps).toEqual([]);
    expect(state).toEqual(copy);
  }
});

test("regra 18a: a sessão volta sozinha até o primeiro passo da subida ser feito", () => {
  const prep = step(1, { kind: "preparo", doneAt: NOW });
  const conflict = { reason: "Conflito" };
  for (const phase of ["conferir", "publicar", "subir"] as const) {
    const state = at(phase, "trabalho", { steps: [prep, step(1)] });
    const { epic: back, events } = accepted(returnToExecution(state, conflict, A, NOW));
    expect(back).toMatchObject({ phase: "executar", round: 2, verdict: null });
    expect(events).toMatchObject([{ type: "volta_para_execucao", actor: A }]);
    refused(returnToExecution(state, conflict, system, NOW), "so_sessao");
  }
  const started = at("subir", "trabalho", { steps: [prep, step(1, { doneAt: NOW })] });
  refused(returnToExecution(started, conflict, A, NOW), "subida_em_andamento");
  accepted(returnToExecution(started, conflict, you, NOW));
  refused(returnToExecution(at("executar", "trabalho"), conflict, A, NOW), "transicao_invalida");
});

test("reabrir exige motivo e uma fase da trilha", () => {
  const closed = (track: "completa" | "simples") =>
    snapshot({
      epic: epic({
        track,
        phase: "encerrado",
        phaseState: "entregue",
        closedAt: NOW,
        verdict: "ressalvas",
      }),
    });
  const reopen = (track: "completa" | "simples", phase: Phase, reason = "voltou") =>
    reopenEpic(closed(track), { phase, reason }, you, NOW);
  refused(reopen("completa", "executar", ""), "motivo_obrigatorio");
  refused(reopen("simples", "publicar"), "fase_invalida");
  refused(reopen("completa", "encerrado"), "fase_invalida");
  expect(accepted(reopen("completa", "executar")).epic).toMatchObject({
    phase: "executar",
    phaseState: "trabalho",
    round: 2,
    verdict: null,
    closedAt: null,
  });
  expect(accepted(reopen("completa", "subir")).epic).toMatchObject({
    round: 1,
    verdict: "ressalvas",
  });
  expect(accepted(reopen("completa", "conferir")).epic).toMatchObject({ round: 1, verdict: null });
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(300));
