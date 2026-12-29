import {
  BUG_NUMBERS,
  type BugCandidate,
  type BugCard,
  type BugNumber,
  type BugPage,
  type BugSummary,
  type ReleaseDetail,
  type TaskDetail,
} from "@flux/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  bug,
  type Cena,
  conferirTarefa,
  dadosDoPr,
  documento,
  EVIDENCIA,
  entregarBugGlobal,
  etapa,
  levarParaExecucao,
  montarCena,
  registrarPr,
} from "./apoio.ts";

const EMPRESA = "/empresas/exemplo";
const TOTAL = 300;
const CRITICIDADES = ["critica", "alta", "media", "baixa"];
const REPOS = ["api", "web", "balcao", "fiscal", "busca"];
const branchDe = (n: number) => `hotfix/caso-${n}`;

let cena: Cena;
let epico: string;

const listar = (busca = "") => cena.voce.ler<BugPage>(`${EMPRESA}/bugs?limite=500&${busca}`);
const chaves = async (busca = "") => (await listar(busca)).bugs.map(({ key }) => key);

beforeAll(async () => {
  cena = await montarCena();
  const { a, b, voce } = cena;
  ({ epico } = await levarParaExecucao(cena, [etapa("Fim", { isFinalValidation: true })]));
  for (let n = 1; n <= TOTAL; n++) {
    const repo = REPOS[n % REPOS.length];
    await a.criar(
      `/epicos/${n % 30 === 0 ? epico : "EP-0"}/bugs`,
      bug(n % 50 === 0 ? `Exportação sem ação ${n}` : `Caso ${n}`, {
        description: n % 60 === 0 ? "Falta o cabeçalho no boleto." : "Texto.",
        happensOnMain: true,
        criticality: CRITICIDADES[n % 4],
        category: n % 6 === 0 ? "seguranca" : "bug",
        seenOnlyInCode: n % 10 === 0,
        targets: n % 9 === 0 ? [] : [{ repo, branch: branchDe(n) }],
        waitingOn: n % 25 === 0 ? "o parceiro" : null,
        code: n === 7 ? "LE-4521" : null,
      }),
    );
  }
  for (const n of [1, 2, 3, 4]) {
    const repo = REPOS[n % REPOS.length] as string;
    await entregarBugGlobal(a, `B-${n}`, repo, branchDe(n));
    await conferirTarefa(b, `B-${n}`);
  }
  for (const n of [1, 2, 3]) await voce.criar(`/tarefas/B-${n}/aprovar`);
  await voce.criar(`${EMPRESA}/lotes`, { taskKeys: ["B-1"] });
  for (const [n, state] of [
    [1, "mergeado"],
    [5, "aberto"],
    [2, "em_producao"],
  ] as const) {
    const repo = REPOS[n % REPOS.length];
    const url = `https://github.com/exemplo/${repo}/pull/${n}`;
    const { pullRequest } = await registrarPr(a, n === 1 ? "L-1" : "EP-0", {
      ...{ repo, url, branch: branchDe(n), taskKeys: [`B-${n}`] },
      ...(n === 1 ? {} : { existing: true }),
    });
    if (state !== "aberto") await voce.editar(`/prs/${pullRequest.id}`, { state });
  }
  await voce.criar("/tarefas/B-6/descartar", { reason: "Repetido" });
  await voce.criar(`${EMPRESA}/bugs/fila`, { taskKeys: ["B-10", "B-25", "B-11"] });
}, 60_000);

afterAll(() => cena.servidor.parar());

describe("GET /bugs", () => {
  test("cada filtro sozinho dá o mesmo que conferir bug a bug", async () => {
    const { bugs, total } = await listar();
    expect(total).toBe(TOTAL - 2);
    expect(bugs.map(({ key }) => key)).not.toContain("B-2");
    const casos: [string, (bug: BugCard) => boolean][] = [
      ["situacao=a_fazer", ({ status }) => status === "todo"],
      ["situacao=conferido", ({ key }) => key === "B-4"],
      ["situacao=pronto_para_pr,aguardando_deploy", ({ status }) => status === "done"],
      ["criticidade=alta", ({ criticality }) => criticality === "alta"],
      ["categoria=seguranca", ({ category }) => category === "seguranca"],
      ["comprovacao=a_confirmar", ({ reproduced }) => reproduced === "so_codigo"],
      ["repo=fiscal", ({ targets }) => targets[0]?.repo === "fiscal"],
      ["situacao=aguardando_deploy", ({ key }) => key === "B-1"],
      ["fila=1", ({ queued }) => queued],
      ["espera=1", ({ waitingOn }) => waitingOn !== null],
      ["lote=1", ({ key }) => key === "B-1"],
      [`achadoEm=${epico}`, ({ foundInEpicKey }) => foundInEpicKey === epico],
    ];
    for (const [busca, vale] of casos) {
      const filtrados = await chaves(busca);
      expect(filtrados.length, busca).toBeGreaterThan(0);
      expect(filtrados, busca).toEqual(bugs.filter(vale).map(({ key }) => key));
    }
    expect(await chaves("situacao=concluido")).toEqual(["B-2"]);
    expect(await chaves("situacao=descartado")).toEqual(["B-6"]);
  });

  test("filtros combinados", async () => {
    const { bugs } = await listar();
    const conferir = async (busca: string, vale: (bug: BugCard) => boolean) => {
      const filtrados = await chaves(busca);
      expect(filtrados.length, busca).toBeGreaterThan(0);
      expect(filtrados, busca).toEqual(bugs.filter(vale).map(({ key }) => key));
    };
    await conferir(
      "criticidade=alta&repo=api&situacao=a_fazer",
      ({ criticality, targets, status }) =>
        criticality === "alta" && targets[0]?.repo === "api" && status === "todo",
    );
    await conferir(
      "categoria=seguranca&criticidade=critica,alta&espera=0",
      ({ category, criticality, waitingOn }) =>
        category === "seguranca" &&
        (criticality === "critica" || criticality === "alta") &&
        waitingOn === null,
    );
    await conferir(
      `achadoEm=${epico}&comprovacao=a_confirmar&q=caso`,
      ({ foundInEpicKey, title }) => foundInEpicKey === epico && title.startsWith("Caso"),
    );
  });

  test("texto procura no título, na descrição, na chave e no código, sem acento", async () => {
    expect(await chaves("q=EXPORTACAO")).toHaveLength(6);
    expect(await chaves("q=exporta acao 150")).toEqual(["B-150"]);
    expect(await chaves("q=cabecalho boleto")).toHaveLength(5);
    expect(await chaves("q=le-4521")).toEqual(["B-7"]);
    expect(await chaves("q=b-299")).toEqual(["B-299"]);
    expect(await chaves("q=inexistente")).toEqual([]);
    expect((await listar("q=%22*(")).total).toBe(0);
  });

  test("com 300 bugs, as páginas não repetem nem pulam, em qualquer ordem", async () => {
    for (const ordem of ["", "&ordem=-chave", "&ordem=repositorio", "&ordem=-prioridade"]) {
      const lidas: string[] = [];
      let cursor: string | null = "";
      while (cursor !== null) {
        const depois: string = cursor ? `&cursor=${cursor}` : "";
        const pagina: BugPage = await cena.voce.ler(`${EMPRESA}/bugs?limite=37${ordem}${depois}`);
        expect(pagina.total).toBe(TOTAL - 2);
        lidas.push(...pagina.bugs.map(({ key }) => key));
        cursor = pagina.next;
      }
      expect(new Set(lidas).size).toBe(TOTAL - 2);
      expect(lidas).toEqual(await chaves(ordem));
    }
  });

  test("filtro que não existe é recusado com o nome do campo", async () => {
    for (const busca of ["situacao=feito", "ordem=cor", "limite=0", "achadoEm=9", "cursor=B-999"]) {
      await cena.voce.recusado("dados_invalidos", "GET", `${EMPRESA}/bugs?${busca}`, null, 400);
    }
    await cena.voce.recusado("nao_encontrado", "GET", "/empresas/outra/bugs", null, 404);
  });

  test("a lista responde em menos de 300 ms", async () => {
    const inicio = performance.now();
    await listar("q=caso");
    expect(performance.now() - inicio).toBeLessThan(300);
  });
});

test("o resumo bate com a contagem da lista", async () => {
  const resumo = await cena.voce.ler<BugSummary>(`${EMPRESA}/bugs/resumo`);
  const total = async (busca: string) => (await listar(busca)).total;
  const grupos = {
    criticidade: resumo.criticality,
    categoria: resumo.category,
    situacao: resumo.situation,
  };
  for (const [filtro, contagens] of Object.entries(grupos)) {
    for (const [valor, quantos] of Object.entries(contagens)) {
      expect(await total(`${filtro}=${valor}`), `${filtro}=${valor}`).toBe(quantos);
    }
  }
  expect(resumo.repositories.map(({ repo }) => repo)).toEqual([...REPOS].sort());
  for (const { repo, bugs } of resumo.repositories) expect(await total(`repo=${repo}`)).toBe(bugs);
  for (const [nome, { filter }] of Object.entries(BUG_NUMBERS)) {
    const quantos = await total(`${new URLSearchParams(filter)}`);
    expect(quantos, nome).toBe(resumo.numbers[nome as BugNumber]);
  }
  const epicos = await cena.voce.ler<{ key: string; openBugs: number }[]>(`${EMPRESA}/epicos`);
  expect(epicos.find(({ key }) => key === "EP-0")?.openBugs).toBe(resumo.numbers.abertos);
});

test("fila em lote: cada bug tem o seu resultado, e só você marca", async () => {
  const { voce, a } = cena;
  const corpo = { taskKeys: ["B-12", "B-1", "T-1", "B-999", "B-12", "B-10"] };
  const { results } = await voce.criar<{ results: Record<string, unknown>[] }>(
    `${EMPRESA}/bugs/fila`,
    corpo,
  );
  expect(results).toMatchObject([
    { key: "B-12", ok: true, changed: true },
    { key: "B-1", ok: false, message: 'B-1 está em "Aprovado" e não entra na fila.' },
    { key: "T-1", ok: false },
    { key: "B-999", ok: false },
    { key: "B-10", ok: true, changed: false },
  ]);
  expect(await chaves("fila=1&espera=0")).toEqual(["B-12", "B-11", "B-10"].sort(ordemDaFila));
  await a.recusado("so_voce", "POST", `${EMPRESA}/bugs/fila`, corpo, 403);
  await voce.criar(`${EMPRESA}/bugs/fila`, { taskKeys: ["B-12"], queued: false });
  expect(await chaves("fila=1&espera=0")).not.toContain("B-12");
  await voce.recusado("dados_invalidos", "POST", `${EMPRESA}/bugs/fila`, { taskKeys: [] }, 400);
});

const ordemDaFila = (x: string, y: string) =>
  (Number(x.slice(2)) % 4) - (Number(y.slice(2)) % 4) || Number(x.slice(2)) - Number(y.slice(2));

test("bug com espera fica fora da fila, e a ordem de trabalho diz o motivo", async () => {
  const { voce, a } = cena;
  const fila = await voce.ler<BugCard[]>("/epicos/EP-0/tarefas?fila=1");
  expect(fila.map(({ key }) => key)).toEqual(["B-11", "B-10"].sort(ordemDaFila));
  const { text } = await a.ler<{ text: string }>(`${EMPRESA}/ordem?nome=bugs-globais`);
  expect(text.indexOf("B-10")).toBeLessThan(text.indexOf("B-11"));
  expect(text).toContain("B-25");
  expect(text).toContain("espera: o parceiro");
});

test("planejar pela edição é seu, só em bug global, e PR do lote pede bug aprovado", async () => {
  const { voce, a } = cena;
  const plano = { priority: 1, waitingOn: "a loja", group: "envio", code: "TS-9" };
  const { task } = await voce.editar("/tarefas/B-13", { ...plano, criticality: "alta" });
  expect(task).toMatchObject({ ...plano, criticality: "alta", severityConfirmed: true });
  expect(await chaves("q=ts-9")).toEqual(["B-13"]);
  await a.recusado("so_voce", "PATCH", "/tarefas/B-13", { priority: 2 }, 403);
  await voce.recusado("planejamento_so_bug_global", "PATCH", "/tarefas/T-1", { priority: 2 });
  await voce.recusado("dados_invalidos", "PATCH", "/tarefas/B-13", { priority: 5 }, 400);

  await voce.criar(`${EMPRESA}/lotes`, { taskKeys: ["B-3"] });
  await voce.criar("/tarefas/B-3/devolver", { reason: "Falta um caso" });
  const recusa = await a.recusado(
    "bug_nao_aprovado",
    "POST",
    "/lotes/L-2/prs",
    dadosDoPr({ repo: "fiscal", branch: branchDe(3), taskKeys: ["B-3"] }),
  );
  expect(recusa.message).toContain("depois de você aprovar");
  await voce.criar("/lotes/L-2/cancelar");
});

test("sem roteiro o bug em andamento avisa; com roteiro, não", async () => {
  const { a } = cena;
  await a.criar("/tarefas/B-14/assumir");
  const ler = async () => (await listar("situacao=em_andamento")).bugs[0];
  expect(await ler()).toMatchObject({ key: "B-14", lacksGuide: true });
  await a.criar("/epicos/EP-0/documentos", { ...documento("roteiro-deploy"), taskKey: "B-14" });
  expect(await ler()).toMatchObject({ lacksGuide: false });
  await a.criar("/tarefas/B-14/criterio", { n: 1, evidence: EVIDENCIA });
});

test("o lote diz o progresso, o que dá para decidir e o roteiro de cada bug", async () => {
  const { voce } = cena;
  const lote = await voce.ler<ReleaseDetail>("/lotes/L-1");
  expect(lote.progress).toMatchObject([
    { key: "B-1", checked: 0, total: 0, situation: "aguardando_deploy" },
  ]);
  expect(lote.progress[0]?.removal?.blocked).toContain("Já há PR registrado");
  expect(lote.decisions).toMatchObject([{ name: "cancelar" }]);
  expect(lote.guides).toMatchObject([{ type: "roteiro-deploy", taskKey: "B-1" }]);
  expect(lote.nextActions[0]).toMatchObject({ releaseKey: "L-1" });
});

test("o bug diz quem o registrou, e a busca de parecidos o deixa de fora", async () => {
  const { voce } = cena;
  const bug = await voce.ler<TaskDetail>("/tarefas/B-50");
  expect(bug.registered?.sessionId).toBeTruthy();
  expect(bug.registered?.at).toBeTruthy();
  const busca = `${EMPRESA}/bugs/buscar?q=${encodeURIComponent("Exportação sem ação")}`;
  const todos = await voce.ler<BugCandidate[]>(busca);
  const chave = todos[0]?.key as string;
  const outros = await voce.ler<BugCandidate[]>(`${busca}&exceto=${chave}`);
  expect(outros.length).toBeGreaterThan(0);
  expect(outros.map(({ key }) => key)).not.toContain(chave);
});
