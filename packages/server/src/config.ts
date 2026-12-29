import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = "127.0.0.1";
const DEFAULT_PORT = 27420;

export interface Config {
  home: string;
  host: typeof HOST;
  port: number;
  webDir: string;
}

function readPort(value: string | undefined): number {
  if (!value) return DEFAULT_PORT;
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) {
    throw new Error(`FLUX_PORT inválida: "${value}". Use um número de 0 a 65535.`);
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    home: env.FLUX_HOME ? resolve(env.FLUX_HOME) : join(homedir(), ".aiflux"),
    host: HOST,
    port: readPort(env.FLUX_PORT),
    webDir: fileURLToPath(new URL("../../web/dist", import.meta.url)),
  };
}
