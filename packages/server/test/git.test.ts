import { mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RepositoryInfo, RepoUsage } from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CACHE_MS, createGitReader } from "../src/git/git.ts";
import { CLAUDE_COMMANDS, COMMAND_TIMEOUT_MS, GH_COMMANDS, GIT_COMMANDS } from "../src/git/run.ts";
import {
  type Cena,
  conferirTarefa,
  criarEpico,
  documento,
  EVIDENCIA,
  entregarExecucao,
  etapa,
  levarParaExecucao,
  montarCena,
  registrarPr,
} from "./apoio.ts";
import { criarRepositorio, type Repositorio } from "./repositorios.ts";

const BRANCH = "feat/TS-1-exportar";
const OUTRA = "feat/TS-1-outra";
const alvo = (repo: string, branch = BRANCH) => ({ repo, branch });

let cena: Cena;
let api: Repositorio;
let repositorios: Repositorio[];
let registro: string;
let relogio: number;

const criar = (...partes: string[]): Repositorio => {
  const criado = criarRepositorio(join(cena.pasta, ...partes));
  repositorios.push(criado);
  return criado;
};
const executados = (): string[] => {
  try {
    return readFileSync(registro, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

async function preparar(timeout?: number): Promise<void> {
  relogio = 0;
  cena = await montarCena({
    git: createGitReader({
      clock: () => relogio,
      ...(timeout === undefined ? {} : { timeout }),
    }),
  });
  repositorios = [];
  registro = join(cena.servidor.home, "git-executado.log");
  api = criar("api");
  vi.stubEnv("FALSO_GIT_LOG", registro);
}

beforeEach(() => preparar());

afterEach(async () => {
  vi.unstubAllEnvs();
  try {
    for (const repositorio of repositorios) repositorio.conferirIntacto();
  } finally {
    await cena.servidor.parar();
  }
});

async function assumirFinal(targets: object[] = []): Promise<void> {
  await levarParaExecucao(cena, [etapa("Final", { isFinalValidation: true, targets })]);
  await cena.a.criar("/tarefas/T-1/assumir");
}

const fim = () => cena.voce.ler("/tarefas/T-1/eventos?limite=200");

test("regra 4b: branch e commit que o git não confirma são recusados; o certo é aceito", async () => {
  api.branch(OUTRA);
  const deOutra = api.commit("outra coisa");
  await assumirFinal();
  const { a } = cena;
  const rota = "/tarefas/T-1/commit";

  const ausente = await a.recusado("git_nao_confere", "POST", rota, alvo("api"));
  expect(ausente.message).toContain(`a branch ${BRANCH} não existe em api`);
  api.branch(BRANCH);
  const certo = api.commit("exporta");
  api.mexer("branch", "minha-branch");
  await a.recusado("branch_fora_do_padrao", "POST", rota, alvo("api", "minha-branch"));
  const trocado = await a.recusado("git_nao_confere", "POST", rota, {
    ...alvo("api"),
    hash: deOutra,
  });
  expect(trocado.message).toContain("não está na branch");
  const inventado = await a.recusado("git_nao_confere", "POST", rota, {
    ...alvo("api"),
    hash: "abcdef1",
  });
  expect(inventado.message).toContain("não existe em api");
  const { task } = await a.criar(rota, { ...alvo("api"), hash: certo.slice(0, 10) });
  expect(task).toMatchObject({ targets: [alvo("api")], commits: [{ repo: "api" }] });
  const { events } = await fim();
  expect(events.map(({ summary }) => summary).join()).not.toContain("não conferido");

  await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  api.ir("main");
  api.mexer("branch", "-m", BRANCH, "feat/TS-1-renomeada");
  await a.recusado("git_nao_confere", "POST", "/tarefas/T-1/entregar", { note: "Pronto" });
  api.mexer("branch", "-m", "feat/TS-1-renomeada", BRANCH);
  await a.criar("/tarefas/T-1/entregar", { note: "Pronto" });
});

test("regra 4b: repositório fora da pasta é aceito como não conferido no git", async () => {
  await assumirFinal();
  await cena.a.criar("/tarefas/T-1/commit", { ...alvo("sumido"), hash: "abcdef1" });
  const { events } = await fim();
  expect(events[0]?.summary).toContain("não conferido no git");
  const [uso] = await cena.a.ler<RepoUsage[]>("/epicos/EP-1/repositorios");
  expect(uso).toMatchObject({
    repo: "sumido",
    verifiedInGit: false,
    fetchedAt: null,
    branches: [{ existsLocally: false, ahead: null, commits: [{ hash: "abcdef1" }] }],
  });
});

test("regra 4: tarefa com dois repositórios exige commit nos dois", async () => {
  const web = criar("telas", "web");
  api.branch(BRANCH);
  web.branch(BRANCH);
  const [naApi, naWeb] = [api.commit("api"), web.commit("web")];
  await assumirFinal([alvo("api"), alvo("web")]);
  const { a } = cena;
  await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  await a.criar("/tarefas/T-1/commit", { repo: "api", hash: naApi });
  const entregar = ["POST", "/tarefas/T-1/entregar", { note: "Pronto" }] as const;
  expect((await a.recusado("commit_pendente", ...entregar)).message).toContain("web");
  await a.recusado("git_nao_confere", "POST", "/tarefas/T-1/commit", { repo: "web", hash: naApi });
  await a.criar("/tarefas/T-1/commit", { repo: "web", hash: naWeb });
  await a.criar("/tarefas/T-1/entregar", { note: "Pronto" });
});

test("repositórios do épico: branch, commits com autor, distância, envio, fetch, tarefas e PR", async () => {
  api.branch(BRANCH);
  const primeiro = api.commit("um");
  const segundo = api.commit("dois | com barra");
  api.ir("main");
  api.commit("andou");
  api.mexer("update-ref", `refs/remotes/origin/${BRANCH}`, primeiro);
  const fetch = join(api.pasta, ".git", "FETCH_HEAD");
  writeFileSync(fetch, "");
  utimesSync(fetch, new Date("2026-05-04T10:00:00Z"), new Date("2026-05-04T10:00:00Z"));
  api.mexer("status");
  await assumirFinal([alvo("api")]);
  const { pullRequest } = await registrarPr(cena.a, "EP-1");

  const ler = async () => (await cena.voce.ler<RepoUsage[]>("/epicos/EP-1/repositorios"))[0];
  expect(await ler()).toEqual({
    repo: "api",
    verifiedInGit: true,
    fetchedAt: "2026-05-04T10:00:00.000Z",
    taskKeys: ["T-1"],
    pr: pullRequest,
    branches: [
      {
        branch: BRANCH,
        base: "main",
        ahead: 2,
        behind: 1,
        existsLocally: true,
        pushed: true,
        commits: [
          { hash: segundo, author: "Ana", message: "dois | com barra" },
          { hash: primeiro, author: "Ana", message: "um" },
        ],
      },
    ],
  });

  const antes = executados().length;
  api.commit("andou de novo");
  relogio = CACHE_MS - 1;
  expect((await ler())?.branches[0]?.behind).toBe(1);
  expect(executados()).toHaveLength(antes);
  relogio = CACHE_MS;
  expect((await ler())?.branches[0]?.behind).toBe(2);
});

test("repositórios da empresa: até 2 níveis, com a branch atual; cópias só para conferir", async () => {
  api.branch(OUTRA);
  criar("telas", "web");
  criar("a", "b", "fundo");
  mkdirSync(join(cena.pasta, "sem-git"));
  const copia = join(cena.pasta, ".worktrees", "TS-1", "api");
  api.mexer("worktree", "add", copia, "-b", BRANCH, "main");
  const lista = await cena.voce.ler<RepositoryInfo[]>("/empresas/exemplo/repositorios");
  expect(lista).toEqual([
    { name: "api", path: "api", currentBranch: OUTRA },
    { name: "web", path: "telas/web", currentBranch: "main" },
  ]);
  await assumirFinal();
  await cena.a.criar("/tarefas/T-1/commit", alvo("api"));

  const solto = criarRepositorio(join(cena.pasta, ".worktrees", "TS-2", "solto"));
  repositorios.push(solto);
  solto.branch(BRANCH);
  const { task } = await cena.a.criar("/tarefas/T-1/commit", {
    ...alvo("solto"),
    hash: solto.commit("na cópia"),
  });
  expect(task.targets).toHaveLength(2);
  expect((await fim()).events[0]?.summary).not.toContain("não conferido");
});

test("valor que viraria opção ou caminho é recusado sem executar o git", async () => {
  const epico = await criarEpico(cena);
  await assumirFinal();
  const { a } = cena;
  for (const corpo of [
    alvo("api", "--output=/tmp/x"),
    alvo("api", "-x"),
    alvo("api", "a..b"),
    alvo("../api"),
    alvo("a/b"),
    alvo("a\\b"),
    alvo("-api"),
    { repo: "api", hash: "--output=/tmp/x" },
    { ...alvo("api"), hash: "-abcdef1" },
  ]) {
    await a.recusado("dados_invalidos", "POST", "/tarefas/T-1/commit", corpo, 400);
    if (!("branch" in corpo) || "hash" in corpo) continue;
    const { repo, branch } = corpo as { repo: string; branch: string };
    const targets = [{ repo, branch }];
    await a.recusado(
      "dados_invalidos",
      "POST",
      `/epicos/${epico}/tarefas`,
      { tasks: [etapa("x", { targets })] },
      400,
    );
    await a.recusado("dados_invalidos", "PATCH", "/tarefas/T-1", { targets }, 400);
  }
  await cena.voce.recusado(
    "dados_invalidos",
    "PATCH",
    "/empresas/exemplo",
    { mainBranch: "--all" },
    400,
  );
  expect(executados()).toEqual([]);
});

test("lista fechada: só estes subcomandos, sem travas e com --end-of-options", async () => {
  expect(COMMAND_TIMEOUT_MS).toBe(5000);
  expect(GH_COMMANDS).toEqual({
    view: ["pr", "view"],
    auth: ["auth", "status"],
    token: ["auth", "token", "--hostname", "github.com", "--user"],
    comments: ["api", "--hostname", "github.com", "graphql"],
    reply: ["api", "--hostname", "github.com", "--method", "POST"],
  });
  expect(CLAUDE_COMMANDS).toEqual({ plugins: ["plugin", "list", "--json"] });
  expect(Object.values(GIT_COMMANDS).map(([comando, opcao]) => `${comando} ${opcao}`)).toEqual([
    "for-each-ref --format=%(HEAD)%00%(objectname)%00%(refname)",
    "rev-parse --verify",
    "merge-base --is-ancestor",
    "rev-list --left-right",
    "log --no-show-signature",
    "log --no-show-signature",
  ]);
  const fonte = join(import.meta.dirname, "../src");
  const quemExecuta = readdirSync(fonte, { recursive: true, encoding: "utf8" })
    .filter((nome) => nome.endsWith(".ts"))
    .filter((nome) => readFileSync(join(fonte, nome), "utf8").includes("child_process"));
  expect(quemExecuta.sort()).toEqual([join("git", "run.ts"), join("oracle", "process.ts")]);
  expect(readFileSync(join(fonte, "git", "run.ts"), "utf8")).not.toMatch(/\bexec\(|spawn|shell:/);

  api.branch(BRANCH);
  const hash = api.commit("um");
  vi.stubEnv("GIT_DIR", "/nao/existe");
  await assumirFinal();
  await cena.a.criar("/tarefas/T-1/commit", { ...alvo("api"), hash });
  await cena.a.ler("/epicos/EP-1/repositorios");
  await cena.a.ler("/empresas/exemplo/repositorios");
  const linhas = executados();
  expect([...new Set(linhas.map((linha) => linha.split("|")[2]?.split(" ")[0]))].sort()).toEqual([
    "for-each-ref",
    "log",
    "merge-base",
    "rev-list",
    "rev-parse",
  ]);
  for (const linha of linhas) expect(linha).toMatch(/^0\|\|.* --end-of-options /);
  vi.stubEnv("GIT_DIR", undefined);
});

test("regra 15a: branch alterada depois da entrega impede o veredito positivo", async () => {
  api.branch(BRANCH);
  const hash = api.commit("um");
  await assumirFinal([alvo("api")]);
  const { a, b, voce } = cena;
  await a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
  await a.criar("/tarefas/T-1/commit", { hash });
  await a.criar("/tarefas/T-1/entregar", { note: "Pronto" });
  const { epic } = await entregarExecucao(a, "EP-1");
  expect(epic.branchHeads).toEqual([{ ...alvo("api"), hash }]);
  await conferirTarefa(b, "T-1");
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  api.commit("por fora");
  const rota = "/epicos/EP-1/fase/veredito";
  const positivo = { verdict: "pode-subir", reason: "Certo" };
  const recusa = await b.recusado("branch_mudou", "POST", rota, positivo);
  expect(recusa.message).toContain(BRANCH);
  api.mexer("reset", "--hard", hash);
  await b.criar(rota, positivo);
  expect((await voce.ler("/epicos/EP-1")).epic.verdict).toBe("pode-subir");
});

test("git que não responde a tempo recusa a regra e não derruba a tela", async () => {
  await cena.servidor.parar();
  await preparar(1000);
  api.branch(BRANCH);
  await assumirFinal([alvo("api")]);
  vi.stubEnv("FALSO_GIT_ESPERA", "30");
  const { a } = cena;
  await a.recusado("git_nao_lido", "POST", "/tarefas/T-1/commit", alvo("api", OUTRA));
  await a.recusado("git_nao_lido", "POST", "/epicos/EP-1/fase/entregar");
  expect(await a.ler("/epicos/EP-1/repositorios")).toMatchObject([{ verifiedInGit: false }]);
  expect(await a.ler("/empresas/exemplo/repositorios")).toMatchObject([{ currentBranch: null }]);
});

test("objeto que falta em clone parcial não é buscado na rede", async () => {
  api.branch(BRANCH);
  api.mexer("config", "remote.origin.url", "https://example.invalid/api.git");
  api.mexer("config", "remote.origin.promisor", "true");
  api.mexer("config", "remote.origin.partialclonefilter", "blob:none");
  api.mexer("config", "extensions.partialClone", "origin");
  await assumirFinal();
  await cena.a.recusado("git_nao_confere", "POST", "/tarefas/T-1/commit", {
    ...alvo("api"),
    hash: "a".repeat(40),
  });
});
