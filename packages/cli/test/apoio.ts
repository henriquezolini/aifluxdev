import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

export const BINARIO = fileURLToPath(new URL("../bin/flux.js", import.meta.url));

export type Ambiente = Record<string, string | undefined>;
export type Saida = { codigo: number; texto: string; proximo: string };
export type Comando = (...args: string[]) => Promise<Saida>;

const LIVRES = [
  /^plugin (instalar|remover)\b/,
  /^proximo\b/,
  /^pr padrao\b/,
  /^tarefa ver\b/,
  /^bug listar --tudo\b/,
  /^ajuda\b/,
  /^$/,
  /--help/,
];

export function executar(
  args: string[],
  ambiente: Ambiente,
  cwd: string,
): Promise<{ codigo: number; stdout: string; stderr: string }> {
  const { FLUX_SESSION: _a, CLAUDE_CODE_SESSION_ID: _b, FLUX_EMPRESA: _c, ...base } = process.env;
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BINARIO, ...args],
      { cwd, env: { ...base, ...ambiente } },
      (erro, stdout, stderr) =>
        resolve({ codigo: erro ? Number(erro.code ?? -1) : 0, stdout, stderr }),
    );
  });
}

export function conferirSaida(args: string[], stdout: string): string {
  const linhas = stdout.trimEnd().split("\n");
  const ultima = linhas.at(-1) ?? "";
  const pedido = args.join(" ");
  expect(ultima, `${pedido}\n${stdout}`).toMatch(/^Próximo: \S/);
  if (!LIVRES.some((livre) => livre.test(pedido))) {
    expect(linhas.length, `${pedido}\n${stdout}`).toBeLessThanOrEqual(15);
  }
  return ultima.slice("Próximo: ".length);
}

export function criarFlux(ambiente: Ambiente, cwd: string) {
  const rodar = async (args: string[]): Promise<Saida> => {
    const { codigo, stdout, stderr } = await executar(args, ambiente, cwd);
    expect(stderr, args.join(" ")).toBe("");
    return { codigo, texto: stdout, proximo: conferirSaida(args, stdout) };
  };
  const saindoCom =
    (codigo: number, comeco: string): Comando =>
    async (...args) => {
      const saida = await rodar(args);
      expect(saida.codigo, `flux ${args.join(" ")}\n${saida.texto}`).toBe(codigo);
      if (comeco) expect(saida.texto.startsWith(comeco), saida.texto).toBe(true);
      return saida;
    };
  return {
    rodar,
    ok: saindoCom(0, ""),
    recusado: saindoCom(1, "Recusado: "),
    errado: saindoCom(2, "Uso errado: "),
    foraDoAr: saindoCom(3, "Painel fora do ar: "),
    json: async <T>(...args: string[]): Promise<T> => {
      const { codigo, stdout } = await executar([...args, "--json"], ambiente, cwd);
      expect(codigo, stdout).toBe(0);
      return JSON.parse(stdout) as T;
    },
  };
}
export type Flux = ReturnType<typeof criarFlux>;

export async function pastaDeArquivos() {
  const pasta = await mkdtemp(join(tmpdir(), "flux-arquivos-"));
  return {
    pasta,
    gravar: async (nome: string, conteudo: unknown): Promise<string> => {
      const caminho = join(pasta, nome);
      await writeFile(
        caminho,
        typeof conteudo === "string" || conteudo instanceof Uint8Array
          ? conteudo
          : JSON.stringify(conteudo),
      );
      return caminho;
    },
    apagar: () => rm(pasta, { recursive: true, force: true }),
  };
}
