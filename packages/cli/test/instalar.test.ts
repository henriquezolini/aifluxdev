import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import { BINARIO } from "./apoio.ts";

const SCRIPT = fileURLToPath(new URL("../scripts/instalar.ts", import.meta.url));
let casa: string;
let link: string;

beforeEach(async () => {
  casa = await mkdtemp(join(tmpdir(), "flux-casa-"));
  link = join(casa, ".local", "bin", "flux");
});
afterEach(() => rm(casa, { recursive: true, force: true }));

const instalar = (...args: string[]) =>
  new Promise<{ codigo: number; saida: string }>((resolve) => {
    const env = { ...process.env, HOME: casa };
    execFile(process.execPath, [SCRIPT, ...args], { env }, (erro, stdout, stderr) =>
      resolve({ codigo: erro ? Number(erro.code) : 0, saida: stdout + stderr }),
    );
  });

test("cria o link, repete sem mudar, e o link roda", async () => {
  expect((await instalar()).codigo).toBe(0);
  expect(await readlink(link)).toBe(BINARIO);
  expect((await instalar()).saida).toContain("já aponta");
  const saida = await new Promise<string>((resolve) =>
    execFile(link, ["--version"], (_erro, stdout) => resolve(stdout)),
  );
  expect(saida).toContain("Próximo: flux ajuda");
});

test("link para outro lugar: para, mostra o destino e só troca com --substituir", async () => {
  await mkdir(join(casa, ".local", "bin"), { recursive: true });
  await symlink("/outro/flux.mjs", link);
  const parado = await instalar();
  expect(parado.codigo).toBe(1);
  expect(parado.saida).toContain("aponta para /outro/flux.mjs. Nada foi mudado.");
  expect(parado.saida).toContain("--substituir");
  expect(await readlink(link)).toBe("/outro/flux.mjs");
  expect((await instalar("--substituir")).codigo).toBe(0);
  expect(await readlink(link)).toBe(BINARIO);
});

test("arquivo comum nunca é trocado", async () => {
  await mkdir(join(casa, ".local", "bin"), { recursive: true });
  await writeFile(link, "meu");
  expect(await instalar("--substituir")).toMatchObject({ codigo: 1 });
  expect((await instalar("--outra")).saida).toContain("Uso:");
});
