import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));

let raiz: string;
let processos: ChildProcess[];

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "flux-partida-"));
  processos = [];
});

afterEach(async () => {
  for (const processo of processos) if (processo.exitCode === null) processo.kill("SIGKILL");
  await rm(raiz, { recursive: true, force: true });
});

function iniciar(home: string, porta: number) {
  const processo = spawn(process.execPath, ["--conditions=flux-source", MAIN], {
    env: { ...process.env, FLUX_HOME: home, FLUX_PORT: String(porta) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  processos.push(processo);
  let saida = "";
  const fim = new Promise<{ codigo: number | null; saida: string }>((resolve) =>
    processo.once("close", (codigo) => resolve({ codigo, saida })),
  );
  const pronto = new Promise<string>((resolve, reject) => {
    const ler = (parte: Buffer) => {
      saida += parte.toString();
      const url = /Painel em (\S+)/.exec(saida)?.[1];
      if (url) resolve(url);
    };
    processo.stdout.on("data", ler);
    processo.stderr.on("data", ler);
    void fim.then(() => reject(new Error(saida)));
  });
  pronto.catch(() => {});
  return { processo, pronto, fim };
}

test("cria a pasta com 700, grava pid e json e os remove na saída", async () => {
  const home = join(raiz, "dados");
  const { processo, pronto, fim } = iniciar(home, 0);
  const url = await pronto;
  expect((await stat(home)).mode & 0o777).toBe(0o700);
  await expect.poll(() => existsSync(join(home, "painel.json"))).toBe(true);
  expect(readFileSync(join(home, "painel.pid"), "utf8").trim()).toBe(String(processo.pid));
  expect(JSON.parse(readFileSync(join(home, "painel.json"), "utf8"))).toMatchObject({
    url,
    pid: processo.pid,
    versao: expect.any(String),
    iniciadoEm: expect.any(String),
  });

  const segundo = iniciar(join(raiz, "outros"), Number(new URL(url).port));
  const resultado = await segundo.fim;
  expect(resultado).toMatchObject({ codigo: 0 });
  expect(resultado.saida).toContain("já está no ar");
  expect(resultado.saida).not.toContain("ExperimentalWarning");
  expect(existsSync(join(raiz, "outros"))).toBe(false);

  processo.kill("SIGTERM");
  expect((await fim).codigo).toBe(0);
  expect(existsSync(join(home, "painel.pid"))).toBe(false);
  expect(existsSync(join(home, "painel.json"))).toBe(false);
});

test("porta ocupada por outra coisa: erro claro e código 1", async () => {
  const outro = createServer((socket) => socket.end("nada"));
  await new Promise<void>((resolve) => outro.listen(0, "127.0.0.1", resolve));
  const { port } = outro.address() as { port: number };
  try {
    const { codigo, saida } = await iniciar(join(raiz, "dados"), port).fim;
    expect(codigo).toBe(1);
    expect(saida).toContain(`A porta ${port} está em uso por outro programa`);
  } finally {
    outro.close();
  }
});
