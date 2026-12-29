import { appendFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

export const MAX_LOG_BYTES = 5 * 1024 * 1024;

export type Log = (line: string) => void;

function sizeOf(path: string): number {
  return statSync(path, { throwIfNoEntry: false })?.size ?? 0;
}

export function createLog(home: string, now: () => string): Log {
  const path = join(home, "painel.log");
  return (line) => {
    try {
      if (sizeOf(path) >= MAX_LOG_BYTES) renameSync(path, `${path}.1`);
      appendFileSync(path, `${now()} ${line.replace(/[\r\n]+/g, " ")}\n`, { mode: 0o600 });
    } catch (error) {
      console.error(`Não foi possível gravar o log: ${String(error)}`);
    }
  };
}
