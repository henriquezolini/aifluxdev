import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Database } from "./database.ts";

export const BACKUPS_KEPT = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_BACKUP = /^flux-\d{4}-\d{2}-\d{2}\.db$/;

function localDay(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function backupOfTheDay(db: Database, home: string, now: Date): string {
  const dir = join(home, "backups");
  const path = join(dir, `flux-${localDay(now)}.db`);
  if (!existsSync(path)) {
    db.copyTo(`${path}.tmp`);
    renameSync(`${path}.tmp`, path);
  }
  const old = readdirSync(dir)
    .filter((name) => DAILY_BACKUP.test(name))
    .sort()
    .slice(0, -BACKUPS_KEPT);
  for (const name of old) rmSync(join(dir, name));
  return path;
}

export function startDailyBackup(db: Database, home: string, now: () => Date): () => void {
  backupOfTheDay(db, home, now());
  const timer = setInterval(() => {
    try {
      backupOfTheDay(db, home, now());
    } catch (error) {
      console.error(`O backup do dia falhou: ${String(error)}`);
    }
  }, DAY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
