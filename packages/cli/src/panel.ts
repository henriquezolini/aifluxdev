import { type ChildProcess, spawn } from "node:child_process";
import { accessSync, closeSync, constants, mkdirSync, openSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export type Environment = Readonly<Record<string, string | undefined>>;
export type Health = { painel: string; versao: string; dados: string };

const DEFAULT_URL = "http://127.0.0.1:27420";
const PANEL_ID = "aifluxdev-v2";
const SERVER = fileURLToPath(new URL("../../server/dist/main.js", import.meta.url));
const START_LIMIT_MS = 8000;
const STOP_LIMIT_MS = 5000;
const LOCAL_CONNECT_MS = 300;
const REMOTE_CONNECT_MS = 3000;

export const homeOf = (env: Environment): string =>
  env.FLUX_HOME ? resolve(env.FLUX_HOME) : join(homedir(), ".aiflux");

const isLocal = ({ protocol, hostname }: URL): boolean =>
  protocol === "http:" && (hostname === "127.0.0.1" || hostname === "localhost");

export function urlOf({ FLUX_URL, FLUX_PORT }: Environment): string {
  const url = FLUX_URL || (FLUX_PORT ? `http://127.0.0.1:${FLUX_PORT}` : DEFAULT_URL);
  return url.replace(/\/+$/, "");
}

export function isListening(address: URL): Promise<boolean> {
  const { hostname, port, protocol } = address;
  return new Promise((resolve) => {
    const socket = connect({
      host: hostname,
      port: Number(port || (protocol === "https:" ? 443 : 80)),
      timeout: isLocal(address) ? LOCAL_CONNECT_MS : REMOTE_CONNECT_MS,
    });
    const finish = (isOpen: boolean) => () => {
      socket.destroy();
      resolve(isOpen);
    };
    socket.once("connect", finish(true));
    socket.once("timeout", finish(false));
    socket.once("error", finish(false));
  });
}

export async function readHealth(url: string): Promise<Health | null> {
  if (!(await isListening(new URL(url)))) return null;
  try {
    const response = await fetch(`${url}/api/saude`, { signal: AbortSignal.timeout(2000) });
    const health = (await response.json()) as Health;
    return response.ok && health.painel === PANEL_ID ? health : null;
  } catch {
    return null;
  }
}

async function until<T>(limit: number, read: () => T | Promise<T>): Promise<T> {
  const end = Date.now() + limit;
  let value = await read();
  while (!value && Date.now() < end) {
    await sleep(60);
    value = await read();
  }
  return value;
}

function launch(url: URL, env: Environment): ChildProcess {
  const home = homeOf(env);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const log = openSync(join(home, "painel.log"), "a", 0o600);
  try {
    const child = spawn(process.execPath, [SERVER], {
      cwd: home,
      detached: true,
      env: { ...env, FLUX_HOME: home, FLUX_PORT: url.port || "80" },
      stdio: ["ignore", log, log],
    });
    child.on("error", () => {});
    child.unref();
    return child;
  } finally {
    closeSync(log);
  }
}

export async function startPanel(url: string, env: Environment): Promise<Health | null> {
  const address = new URL(url);
  if (!isLocal(address)) return null;
  let child: ChildProcess;
  try {
    child = launch(address, env);
  } catch {
    return null;
  }
  const hasEnded = () => child.exitCode !== null || child.signalCode !== null;
  let health: Health | null = null;
  await until(START_LIMIT_MS, async () => {
    const ended = hasEnded();
    health = await readHealth(url);
    return health !== null || ended;
  });
  return health;
}

export type StopResult = "parado" | "ja_parado" | "nao_e_o_painel" | "nao_parou";

function readInfo(home: string): { url: string; pid: number } | null {
  try {
    return JSON.parse(readFileSync(join(home, "painel.json"), "utf8"));
  } catch {
    return null;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function stopPanel(env: Environment): Promise<StopResult> {
  const home = homeOf(env);
  const info = readInfo(home);
  if (!info || !isRunning(info.pid)) return "ja_parado";
  const health = await readHealth(info.url);
  if (health?.dados !== home) return "nao_e_o_painel";
  process.kill(info.pid, "SIGTERM");
  return (await until(STOP_LIMIT_MS, () => !isRunning(info.pid))) ? "parado" : "nao_parou";
}

export function findProgram(names: readonly string[], path: string): string | null {
  for (const name of names) {
    for (const folder of path.split(delimiter)) {
      if (!folder) continue;
      try {
        accessSync(join(folder, name), constants.X_OK);
        return join(folder, name);
      } catch {}
    }
  }
  return null;
}

export function openInBrowser(url: string, env: Environment): boolean {
  const program = findProgram(["wslview", "xdg-open"], env.PATH ?? "");
  if (!program) return false;
  const child = spawn(program, [url], { detached: true, env: { ...env }, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
  return true;
}
