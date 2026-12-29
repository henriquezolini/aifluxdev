import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMANDS, type CommandReference } from "@flux/core";
import { expect, test } from "vitest";
import { COMMON_OPTIONS, optionsOf, readInput, splitArgs } from "../src/args.ts";
import { commands } from "../src/commands/index.ts";
import { criarFlux } from "./apoio.ts";

const catalogo: readonly CommandReference[] = COMMANDS;
const flux = criarFlux({}, tmpdir());

test("todo comando da CLI está no catálogo, e o contrário", () => {
  expect(commands.map(({ name }) => name).sort()).toEqual(catalogo.map(({ name }) => name).sort());
});

test.each(commands.map((command) => [command.name, command] as const))(
  "%s: as opções são as do uso, e o exemplo é aceito",
  (nome, command) => {
    const item = catalogo.find(({ name }) => name === nome);
    const citadas = [...(item?.usage ?? "").matchAll(/--([a-z][\w-]*)/g)].map(([, opcao]) => opcao);
    const { empresa: _e, json: _j, help: _h, ...proprias } = optionsOf(command);
    if (command.args?.some((arg) => arg.orFile)) delete proprias.arquivo;
    if (nome === "criterio") delete proprias.arquivo;
    expect(Object.keys(proprias).sort()).toEqual([...new Set(citadas)].sort());
    expect(Object.keys(COMMON_OPTIONS)).toEqual(["empresa", "json", "help"]);

    const partes = [...(item?.example ?? "").matchAll(/"([^"]*)"|(\S+)/g)];
    const args = partes.map(([, entreAspas, solta]) => entreAspas ?? solta ?? "").slice(1);
    const lido = splitArgs(args, optionsOf(command));
    lido.words.splice(0, nome.split(" ").length);
    expect(() => readInput(command, lido)).not.toThrow();
  },
);

test("flux ajuda lista todos, e cada comando tem a sua tela", async () => {
  const { texto } = await flux.ok("ajuda");
  for (const { name, summary } of catalogo) expect(texto).toContain(`flux ${name}: ${summary}`);
  expect((await flux.ok()).texto).toBe(texto);
  for (const { name, usage, example } of catalogo) {
    const tela = await flux.ok("ajuda", ...name.split(" "));
    expect(tela.texto).toContain(usage);
    expect(tela.texto).toContain(example);
  }
  expect((await flux.ok("tarefa", "criar", "--help")).texto).toContain('"titulo"');
  expect((await flux.ok("--version")).texto).toMatch(/^flux \d/);
});

test("os comandos citados pelo núcleo e pelo servidor existem", () => {
  const nomes = catalogo.map(({ name }) => name);
  const conhecido = (texto: string) =>
    nomes.some((nome) => texto === nome || texto.startsWith(`${nome} `));
  const errados: string[] = [];
  for (const pacote of ["core", "server"]) {
    const pasta = fileURLToPath(new URL(`../../${pacote}/src`, import.meta.url));
    for (const arquivo of readdirSync(pasta, { recursive: true, encoding: "utf8" })) {
      if (!arquivo.endsWith(".ts")) continue;
      const texto = readFileSync(join(pasta, arquivo), "utf8");
      const citacoes = /(?<!\b(?:o|comando) )\bflux ([a-z]+(?: [a-z]+)*)( \$\{)?/g;
      for (const [citado, resto = "", variavel] of texto.matchAll(citacoes)) {
        const completa = variavel && nomes.some((nome) => nome.startsWith(`${resto} `));
        if (!conhecido(resto) && !completa) errados.push(`${arquivo}: ${citado}`);
      }
    }
  }
  expect(errados).toEqual([]);
});

test("os comandos citados nas ordens de trabalho e nos modelos existem, com as opções certas", () => {
  const nomes = catalogo.map(({ name }) => name).sort((a, b) => b.length - a.length);
  const errados: string[] = [];
  let citados = 0;
  for (const pasta of ["test/ordens", "ordens", "modelos"]) {
    const caminho = fileURLToPath(new URL(`../../server/${pasta}`, import.meta.url));
    for (const arquivo of readdirSync(caminho)) {
      const texto = readFileSync(join(caminho, arquivo), "utf8");
      const citacoes =
        /(?<!\b(?:o|do|ao|nem o|nem do|comando|comando que|um comando) )\bflux ([a-z][^\n]*)/g;
      for (const trecho of texto.matchAll(citacoes)) {
        for (const parte of (trecho[1] ?? "").split(/\bflux (?=[a-z])/)) {
          const nome = nomes.find(
            (item) => parte === item || new RegExp(`^${item}(?![\\w-])`).test(parte),
          );
          if (!nome) {
            errados.push(`${pasta}/${arquivo}: flux ${parte.slice(0, 60)}`);
            continue;
          }
          citados++;
          const comando = commands.find(({ name }) => name === nome);
          const aceitas = comando ? Object.keys(optionsOf(comando)) : [];
          const chamada = parte.split(/[.;,)](?=\s|$)|: | e (?=flux)/)[0] ?? "";
          for (const [, opcao = ""] of chamada.matchAll(/ --([a-z][\w-]*)/g)) {
            if (!aceitas.includes(opcao)) errados.push(`${pasta}/${arquivo}: ${nome} --${opcao}`);
          }
        }
      }
    }
  }
  expect(errados).toEqual([]);
  expect(citados).toBeGreaterThan(300);
});
