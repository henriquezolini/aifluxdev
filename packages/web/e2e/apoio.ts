import { execFile } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import type { ServidorCompilado } from "./servidor.ts";

const run = promisify(execFile);

export async function criarPasta(nome: string, repositorios: string[]): Promise<string> {
  const pasta = join("/tmp", "flux-exemplo", nome);
  await rm(pasta, { recursive: true, force: true });
  await mkdir(pasta, { recursive: true });
  for (const repositorio of repositorios) {
    const caminho = join(pasta, repositorio);
    await run("git", ["init", "-q", "-b", "main", caminho]);
    await run("git", [
      "-C",
      caminho,
      "-c",
      "user.name=Exemplo",
      "-c",
      "user.email=exemplo@example.com",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "inicio",
    ]);
  }
  return pasta;
}

export type Api = Awaited<ReturnType<typeof clienteDe>>;

export async function clienteDe({ url }: Pick<ServidorCompilado, "url">, sessao?: string) {
  const pagina = await (await fetch(url)).text();
  const token = /"token":"([0-9a-f]+)"/.exec(pagina)?.[1] ?? "";
  return async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(sessao
          ? { "X-Flux-Actor": `sessao:${sessao}` }
          : { "X-Flux-Actor": "voce", "X-Flux-Token": token }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
    return (response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text) as T;
  };
}

export async function conferirAcessibilidade(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const graves = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => ({ id, alvos: nodes.map(({ target }) => target.join(" ")) }));
  expect(graves).toEqual([]);
}
