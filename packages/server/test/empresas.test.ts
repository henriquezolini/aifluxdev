import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Company, EpicSummary, FolderReport, ToolsReport } from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bug, type Cena, criarCliente, montarCena } from "./apoio.ts";
import { criarRepositorio } from "./repositorios.ts";

let cena: Cena;

beforeEach(async () => {
  cena = await montarCena();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await cena.servidor.parar();
});

const chaves = async () => (await cena.voce.ler<Company[]>("/empresas")).map(({ id }) => id);

test("arquivar tira das listas e da busca por pasta; restaurar traz de volta", async () => {
  const { voce, a, pasta } = cena;
  await a.recusado("so_voce", "POST", "/empresas/exemplo/arquivar", {}, 403);
  expect(await voce.criar("/empresas/exemplo/arquivar")).toMatchObject({
    changed: true,
    company: { archivedAt: expect.any(String) },
  });
  expect((await voce.criar("/empresas/exemplo/arquivar")).changed).toBe(false);
  expect(await chaves()).toEqual([]);
  const resolver = `/empresas/resolver?cwd=${encodeURIComponent(pasta)}`;
  await voce.recusado("nao_encontrado", "GET", resolver, undefined, 404);
  expect(await voce.ler("/empresas/exemplo")).toMatchObject({ id: "exemplo" });
  expect(await voce.ler<unknown[]>("/empresas/exemplo/documentos")).toHaveLength(3);
  const repetida = { name: "De novo", rootPath: pasta };
  const recusa = await voce.recusado("pasta_ja_usada", "POST", "/empresas", repetida);
  expect(recusa.next).toContain("/exemplo/configuracao");
  await voce.recusado("dados_invalidos", "PATCH", "/empresas/exemplo", { archivedAt: null }, 400);

  await voce.criar("/empresas/exemplo/restaurar");
  expect(await chaves()).toEqual(["exemplo"]);
  expect(await voce.ler(resolver)).toMatchObject({ id: "exemplo", archivedAt: null });
});

test("a pasta é descrita antes do cadastro", async () => {
  const { voce, servidor } = cena;
  const ver = (caminho: string) =>
    voce.ler<FolderReport>(`/pastas?caminho=${encodeURIComponent(caminho)}`);
  const pasta = join(servidor.home, "nova");
  await mkdir(pasta);
  expect(await ver(pasta)).toEqual({ path: pasta, isEmpty: true, repositories: 0 });
  await writeFile(join(pasta, "leia.txt"), "x");
  expect(await ver(pasta)).toMatchObject({ isEmpty: false, repositories: 0 });
  criarRepositorio(join(pasta, "api"));
  criarRepositorio(join(pasta, "grupo", "web"));
  criarRepositorio(join(pasta, ".worktrees", "ep-1", "api"));
  expect(await ver(` ${pasta} `)).toMatchObject({ repositories: 2 });
  vi.stubEnv("HOME", servidor.home);
  expect(await ver("~/nova")).toMatchObject({ path: pasta });
  for (const caminho of ["", "nova", join(pasta, "leia.txt"), join(pasta, "nada")]) {
    await voce.recusado(
      "pasta_inexistente",
      "GET",
      `/pastas?caminho=${encodeURIComponent(caminho)}`,
    );
  }
});

test("ferramentas: gh e plugin, em cada situação", async () => {
  const { voce, servidor, pasta } = cena;
  const ver = () => voce.ler<ToolsReport>("/empresas/exemplo/ferramentas");
  const [gh, claude] = ["gh", "claude"].map((nome) => join(servidor.home, `${nome}.log`));
  vi.stubEnv("FALSO_GH_LOG", gh);
  vi.stubEnv("FALSO_CLAUDE_LOG", claude);
  expect(await ver()).toEqual({
    githubAccounts: [],
    github: "sem_login",
    claude: "pronto",
    plugins: [],
  });
  expect(await readFile(gh ?? "", "utf8")).toBe("auth status\n");
  expect(await readFile(claude ?? "", "utf8")).toBe(`${pasta}|plugin list --json\n`);

  const plugin = { id: "flux@aiflux", scope: "user", version: "0.1.0", enabled: true };
  vi.stubEnv("FALSO_GH_JSON", "ok");
  vi.stubEnv("FALSO_CLAUDE_JSON", JSON.stringify([{ id: "x@y", scope: "user" }, plugin]));
  expect(await ver()).toEqual({
    githubAccounts: [],
    github: "pronto",
    claude: "pronto",
    plugins: [plugin],
  });
  vi.stubEnv("FALSO_CLAUDE_JSON", "outra coisa");
  expect(await ver()).toMatchObject({ claude: "sem_resposta", plugins: [] });
  vi.stubEnv("FALSO_GH_CONTAS", "pessoal trabalho-1");
  expect(await ver()).toMatchObject({
    github: "pronto",
    githubAccounts: ["pessoal", "trabalho-1"],
  });
  vi.stubEnv("PATH", "/nada");
  expect(await ver()).toEqual({
    githubAccounts: [],
    github: "ausente",
    claude: "ausente",
    plugins: [],
  });
});

test("a lista de épicos traz os bugs abertos", async () => {
  const { voce, servidor } = cena;
  await criarCliente(servidor, "sessao:A").criar(
    "/epicos/EP-0/bugs",
    bug("Falha antiga", { happensOnMain: true }),
  );
  expect(await voce.ler<EpicSummary[]>("/empresas/exemplo/epicos")).toMatchObject([
    { key: "EP-0", openBugs: 1 },
  ]);
});
