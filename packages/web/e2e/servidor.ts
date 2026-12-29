import { type ChildProcess, type ChildProcessByStdio, execFile, spawn } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify, stripVTControlCharacters } from "node:util";

const run = promisify(execFile);

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const entry = local("../../server/dist/main.js");
const PATH = [local("../../server/test/falsos"), process.env.PATH].join(delimiter);
const WAIT_MS = 15_000;

function esperarUrl(child: ChildProcessByStdio<null, Readable, Readable>): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = "";
    const read = (chunk: Buffer) => {
      output += stripVTControlCharacters(chunk.toString());
      const found = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (found) resolve(found[0]);
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", () => reject(new Error(`O processo não subiu: ${output}`)));
    setTimeout(() => reject(new Error(`O processo não respondeu: ${output}`)), WAIT_MS).unref();
  });
}

function encerrar(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  child.kill("SIGTERM");
  return exited;
}

export interface ServidorCompilado {
  url: string;
  home: string;
  parar: () => Promise<void>;
}

export async function semear(): Promise<{ home: string; apagar: () => Promise<void> }> {
  const base = await mkdtemp(join(tmpdir(), "flux-semente-e2e-"));
  const home = join(base, "home");
  await run(
    process.execPath,
    ["--conditions=flux-source", local("../../server/scripts/semear.ts")],
    { env: { ...process.env, PATH, FLUX_HOME: home, TMPDIR: base } },
  );
  return { home, apagar: () => rm(base, { recursive: true, force: true }) };
}

export async function iniciarServidorCompilado({
  modelo,
  env = {},
}: {
  modelo?: string;
  env?: Record<string, string>;
} = {}): Promise<ServidorCompilado> {
  const home = await mkdtemp(join(tmpdir(), "flux-e2e-"));
  if (modelo) await cp(modelo, home, { recursive: true });
  const child = spawn(process.execPath, [entry], {
    env: { ...process.env, PATH, ...env, FLUX_HOME: home, FLUX_PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const url = await esperarUrl(child);
  return {
    url,
    home,
    parar: async () => {
      await encerrar(child);
      await rm(home, { recursive: true, force: true });
    },
  };
}

export async function iniciarTelaDeDesenvolvimento(
  apiUrl: string,
): Promise<{ url: string; parar: () => Promise<void> }> {
  const child = spawn(
    process.execPath,
    [local("../node_modules/vite/bin/vite.js"), "--port", "0"],
    {
      cwd: local(".."),
      env: { ...process.env, FLUX_PORT: new URL(apiUrl).port },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  return { url: await esperarUrl(child), parar: () => encerrar(child) };
}
