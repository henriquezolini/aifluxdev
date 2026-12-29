import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { VERSION } from "@flux/core";

export function writeProcessFiles(home: string, url: string): () => void {
  const pidPath = join(home, "painel.pid");
  const infoPath = join(home, "painel.json");
  const info = { url, pid: process.pid, versao: VERSION, iniciadoEm: new Date().toISOString() };
  writeFileSync(pidPath, `${process.pid}\n`, { mode: 0o600 });
  writeFileSync(infoPath, `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 });
  return () => {
    for (const path of [pidPath, infoPath]) rmSync(path, { force: true });
  };
}
