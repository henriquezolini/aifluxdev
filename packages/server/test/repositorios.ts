import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect } from "vitest";

const AMBIENTE = {
  FALSO_GIT_LOG: "",
  FALSO_GIT_ESPERA: "",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_AUTHOR_NAME: "Ana",
  GIT_AUTHOR_EMAIL: "ana@example.invalid",
  GIT_COMMITTER_NAME: "Ana",
  GIT_COMMITTER_EMAIL: "ana@example.invalid",
};

export const git = (pasta: string, ...args: string[]): string =>
  execFileSync("git", args, {
    cwd: pasta,
    env: { ...process.env, ...AMBIENTE },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

function fotografar(pasta: string) {
  const arquivos = readdirSync(pasta, { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => join(item.parentPath, item.name))
    .sort()
    .map((arquivo) => [arquivo, statSync(arquivo).mtimeMs, readFileSync(arquivo, "base64")]);
  return {
    status: git(pasta, "status", "--porcelain=v1", "--branch"),
    reflog: git(pasta, "reflog", "--all"),
    arquivos,
  };
}

export type Repositorio = ReturnType<typeof criarRepositorio>;

export function criarRepositorio(pasta: string) {
  mkdirSync(pasta, { recursive: true });
  let foto: ReturnType<typeof fotografar>;
  const mexer = (...args: string[]) => {
    const saida = git(pasta, ...args);
    foto = fotografar(pasta);
    return saida;
  };
  const commit = (mensagem: string): string => {
    writeFileSync(join(pasta, "arquivo.txt"), mensagem);
    git(pasta, "add", ".");
    git(pasta, "commit", "-m", mensagem);
    return mexer("rev-parse", "HEAD");
  };
  git(pasta, "init", "-b", "main");
  commit("início");
  return {
    pasta,
    nome: basename(pasta),
    commit,
    mexer,
    branch: (nome: string) => mexer("checkout", "-b", nome, "main"),
    ir: (nome: string) => mexer("checkout", nome),
    conferirIntacto: () => expect(fotografar(pasta)).toEqual(foto),
  };
}
