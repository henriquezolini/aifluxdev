import { existsSync, type Stats } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

export const COPIES_FOLDER = ".worktrees";
export type Repository = { name: string; path: string; isCopy: boolean };

async function foldersIn(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort()
    .map((name) => join(path, name));
}

const isVisible = (path: string) => !/^(?:\.|node_modules$)/.test(basename(path));

async function inside(folders: string[]): Promise<string[]> {
  return (await Promise.all(folders.map(foldersIn))).flat();
}

export async function findRepositories(rootPath: string): Promise<Repository[]> {
  const first = (await foldersIn(rootPath)).filter(isVisible);
  const second = (await inside(first)).filter(isVisible);
  const copies = await foldersIn(join(rootPath, COPIES_FOLDER));
  const nested = await inside(copies);
  const list = (paths: string[], isCopy: boolean) =>
    paths
      .filter((path) => existsSync(join(path, ".git")))
      .map((path) => ({ name: basename(path), path, isCopy }));
  return [...list([...first, ...second, rootPath], false), ...list([...copies, ...nested], true)];
}

async function commonFolderOf(path: string): Promise<string> {
  const dotGit = join(path, ".git");
  if ((await stat(dotGit)).isDirectory()) return dotGit;
  const own = resolve(path, (await readFile(dotGit, "utf8")).replace(/^gitdir: /, "").trim());
  const common = await readFile(join(own, "commondir"), "utf8").catch(() => ".");
  return resolve(own, common.trim());
}

export async function lastFetchOf(path: string): Promise<string | null> {
  try {
    const common = await commonFolderOf(path);
    const folders = [common, ...(await foldersIn(join(common, "worktrees")))];
    const found = await Promise.all(
      folders.map((folder) => stat(join(folder, "FETCH_HEAD")).catch(() => null)),
    );
    const times = found.filter((item): item is Stats => item !== null).map((item) => item.mtimeMs);
    return times.length > 0 ? new Date(Math.max(...times)).toISOString() : null;
  } catch {
    return null;
  }
}
