import { expect, test } from "vitest";
import {
  companyInputSchema,
  createCompany,
  createEpic,
  createPendency,
  DEFAULT_PR_STANDARD,
  type DocumentInput,
  type DocumentMeta,
  decisionOf,
  editCompany,
  editEpic,
  endSession,
  epicInputSchema,
  isWaitingForClaude,
  parseInput,
  pendencyInputSchema,
  recordDecision,
  registerSession,
  requireOwnCompany,
  type Session,
  saveDocument,
  verifySchema,
  workOrderQuerySchema,
} from "../src/index.ts";
import {
  accepted,
  bug,
  company,
  doc,
  epic,
  expectActionableRefusals,
  globalEpic,
  NOW,
  pendency,
  refused,
  session,
  system,
  task,
  you,
} from "./support.ts";

const A = session("A");
const LATER = "2026-12-28T13:00:00.000Z";

test("empresa nasce com chave do nome, padrão de PR e o épico global", () => {
  const input = companyInputSchema.parse({ name: "Loja São Paulo", rootPath: "/tmp/g" });
  const created = accepted(createCompany([company()], input, you, NOW));
  expect(created.company).toMatchObject({
    id: "loja-sao-paulo",
    prStandard: DEFAULT_PR_STANDARD,
    track: "completa",
  });
  expect(created.globalEpic).toMatchObject({ key: "EP-0", kind: "global", title: "Bugs globais" });
});

test("empresa repetida, com pasta usada ou chave reservada é recusada", () => {
  const create = (patch: object, actor = you) =>
    createCompany(
      [company()],
      companyInputSchema.parse({ name: "Outra", rootPath: "/tmp/outra", ...patch }),
      actor,
      NOW,
    );
  refused(create({ name: "Exemplo" }), "empresa_ja_existe");
  refused(create({ rootPath: "/tmp/exemplo" }), "pasta_ja_usada");
  refused(create({ id: "resolver" }), "chave_invalida");
  refused(create({ name: "???" }), "chave_invalida");
  refused(create({}, system), "autor_nao_permitido");
});

test("editar empresa é decisão sua", () => {
  const other = company({ id: "outra", name: "Outra", rootPath: "/tmp/outra" });
  const edit = (patch: object, actor = you) => editCompany(company(), [other], patch, actor, NOW);
  expect(accepted(edit({ scale: "Mil", name: "Exemplo" })).events[0]).toMatchObject({
    before: { scale: "" },
    after: { scale: "Mil" },
  });
  expect(accepted(edit({ name: "Exemplo" })).events).toEqual([]);
  accepted(edit({ rootPath: "/tmp/nova" }));
  refused(edit({ rootPath: "/tmp/outra" }), "pasta_ja_usada");
  refused(edit({ scale: "x" }, A), "so_voce");
});

test("épico nasce em planejar com a trilha da empresa, ou a pedida", () => {
  const state = { company: company({ track: "simples" }), key: "EP-1" };
  const input = epicInputSchema.parse({ title: "Exportar" });
  expect(accepted(createEpic(state, input, you, NOW)).epic).toMatchObject({
    phase: "planejar",
    phaseState: "trabalho",
    track: "simples",
    round: 1,
  });
  expect(accepted(createEpic(state, { ...input, track: "completa" }, A, NOW)).epic.track).toBe(
    "completa",
  );
  refused(createEpic(state, input, system, NOW), "autor_nao_permitido");
});

test("editar épico: trilha e foco são seus, e a fase tem de existir na trilha", () => {
  expect(accepted(editEpic(epic(), { title: "Novo" }, A, NOW)).epic.title).toBe("Novo");
  expect(accepted(editEpic(epic(), { title: "Épico" }, A, NOW)).events).toEqual([]);
  refused(editEpic(epic(), { track: "simples" }, A, NOW), "so_voce");
  refused(editEpic(epic(), { verificationFocus: "custo" }, A, NOW), "so_voce");
  accepted(editEpic(epic(), { track: "simples" }, you, NOW));
  refused(
    editEpic(epic({ phase: "publicar" }), { track: "simples" }, you, NOW),
    "trilha_sem_a_fase",
  );
  refused(editEpic(globalEpic(), { title: "x" }, you, NOW), "epico_global_fixo");
  refused(editEpic(epic(), { title: "x" }, system, NOW), "autor_nao_permitido");
});

test("pendência de tarefa exige a tarefa do épico", () => {
  const create = (blocks: object, actor = A) =>
    createPendency(
      { epic: epic(), tasks: [task()], key: "P-1" },
      pendencyInputSchema.parse({ kind: "decisao", title: "Qual formato?", blocks }),
      actor,
      NOW,
    );
  expect(accepted(create({ scope: "tarefa", ref: "T-1" })).events[0]?.taskKey).toBe("T-1");
  expect(accepted(create({ scope: "inicio" })).pendency.status).toBe("aberta");
  refused(create({ scope: "tarefa" }), "pendencia_sem_tarefa");
  refused(create({ scope: "tarefa", ref: "T-9" }), "pendencia_sem_tarefa");
  refused(create({ scope: "inicio" }, system), "autor_nao_permitido");
});

test("decisão guarda de onde veio", () => {
  const state = { epicKey: "EP-1", key: "D-1" };
  expect(accepted(recordDecision(state, { text: "CSV" }, A, NOW)).decision.source).toBe("sessao");
  expect(accepted(recordDecision(state, { text: "CSV" }, you, NOW)).decision.source).toBe("voce");
  refused(recordDecision(state, { text: " " }, A, NOW), "texto_obrigatorio");
  refused(recordDecision(state, { text: "CSV" }, system, NOW), "autor_nao_permitido");
  expect(decisionOf(pendency({ answer: "CSV" }), "D-2", you, NOW).decision).toMatchObject({
    text: "Qual formato? CSV",
    source: "pendencia",
    pendencyKey: "P-1",
  });
});

const save = (
  { content = "texto", ...input }: Partial<DocumentInput> & { content?: string },
  documents: DocumentMeta[] = [],
  state: { epic?: ReturnType<typeof epic>; actor?: typeof A } = {},
) =>
  saveDocument(
    {
      owner: { kind: "epico", epic: state.epic ?? epic(), tasks: [task(), bug()] },
      documents,
      id: "novo",
    },
    { type: "anexo", ...input, body: { kind: "texto", text: content, bytes: 5 } },
    state.actor ?? A,
    NOW,
  );

test("documento repetido vira versão nova, e conferência é uma por rodada", () => {
  const first = accepted(save({ type: "anexo", title: "Medição" }));
  expect(first).toMatchObject({ version: 1, document: { id: "novo", title: "Medição" } });
  const second = accepted(save({ type: "anexo", title: "Medição" }, [first.document]));
  expect(second.document.versions.map(({ n }) => n)).toEqual([1, 2]);
  expect(accepted(save({ title: "Outra" }, [first.document])).version).toBe(1);

  const report = [
    "Veredito",
    "Bloqueios",
    "Ressalvas",
    "Defeitos encontrados",
    "O que foi conferido e passou",
    "O que não foi possível conferir",
    "Diferenças entre os documentos e o observado",
  ]
    .map((heading) => `## ${heading}\n\ntexto\n`)
    .join("\n");
  const saved = [doc("conferencia", { round: 1 })];
  const input = { type: "conferencia" as const, content: report };
  expect(accepted(save(input, saved)).version).toBe(2);
  expect(accepted(save(input, saved, { epic: epic({ round: 2 }) }))).toMatchObject({
    version: 1,
    document: { round: 2 },
  });
});

test("documento inválido, da empresa, de outra tarefa ou de autor errado é recusado", () => {
  refused(save({ type: "plano" }), "documento_invalido");
  refused(save({ content: " " }), "documento_vazio");
  refused(save({ type: "regras" }), "documento_da_empresa");
  refused(save({ taskKey: "T-9" }), "tarefa_de_outro_epico");
  refused(save({ type: "roteiro-deploy" }, [], { epic: globalEpic() }), "tarefa_obrigatoria");
  refused(save({}, [], { actor: system as typeof A }), "autor_nao_permitido");
});

const saved = (patch: Partial<Session> = {}): Session => ({
  id: "A",
  companyId: "exemplo",
  cwd: "/tmp/exemplo",
  epicKey: null,
  role: "livre",
  startedAt: NOW,
  lastSeenAt: NOW,
  endedAt: null,
  ...patch,
});
const input = { id: "A", companyId: "exemplo", cwd: "/tmp/exemplo" };

test("sessão é registrada, ligada, retomada e encerrada", () => {
  expect(accepted(registerSession(null, input, A, NOW)).session).toEqual(saved());
  const again = accepted(registerSession(saved(), input, A, LATER));
  expect(again.session.lastSeenAt).toBe(LATER);
  expect(again.events).toEqual([]);
  const linked = accepted(
    registerSession(saved(), { ...input, epicKey: "EP-1", role: "executar" }, A, LATER),
  );
  expect(linked.events[0]?.type).toBe("sessao_ligada");
  const resumed = accepted(registerSession(saved({ endedAt: NOW }), input, A, LATER));
  expect(resumed.session.endedAt).toBeNull();
  expect(resumed.events[0]?.type).toBe("sessao_retomada");

  expect(accepted(endSession(saved(), [], A, LATER)).session.endedAt).toBe(LATER);
  expect(accepted(endSession(saved({ endedAt: NOW }), [], A, LATER)).events).toEqual([]);
  const running = task({ status: "doing", ownerSessionId: "A" });
  expect(accepted(endSession(saved(), [running], A, LATER)).events[0]).toMatchObject({
    taskKey: "T-1",
    summary: "Sessão encerrada com T-1 em andamento",
  });
});

test("sessão é só dela mesma e de uma empresa", () => {
  refused(registerSession(null, input, you, NOW), "so_sessao");
  refused(endSession(saved(), [], you, NOW), "so_sessao");
  refused(registerSession(saved({ companyId: "outra" }), input, A, NOW), "sessao_de_outra_empresa");
  accepted(requireOwnCompany(saved(), "exemplo"));
});

test("dados inválidos são recusados em português, com o campo", () => {
  const wrong = refused(parseInput(epicInputSchema, { objective: 3 }), "dados_invalidos");
  expect(wrong.message).toMatch(/title: .*objective: /);
  expect(wrong.message).not.toMatch(/Invalid|expected/);
  refused(parseInput(verifySchema, { result: "talvez", reason: "x" }), "dados_invalidos");
  refused(parseInput(epicInputSchema, null), "dados_invalidos");
  refused(parseInput(workOrderQuerySchema, { nome: "bugs-subir" }), "dados_invalidos");
  accepted(parseInput(workOrderQuerySchema, { nome: "mudar" }));
});

test("esperando o Claude: há ação dele e nenhuma sessão trabalhando", () => {
  const action = { actor: "claude", code: "executar", title: "", detail: "" } as const;
  const working = { sessionId: "A", taskKeys: [], lastSeenAt: NOW };
  expect(isWaitingForClaude([action])).toBe(true);
  expect(isWaitingForClaude([{ ...action, working }])).toBe(false);
  expect(isWaitingForClaude([{ ...action, actor: "voce" }])).toBe(false);
});

test("toda recusa diz o que fazer", () => expectActionableRefusals(25));
