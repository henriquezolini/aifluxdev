import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { decideCommand, decideEdit, type EditPlace, type HookDecision } from "@flux/core";
import { homeOf, urlOf } from "../panel.ts";
import type { Hook } from "./index.ts";

function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(realPath(parent), basename(path));
  }
}

function contains(folder: string, path: string): boolean {
  const inside = relative(folder, path);
  return inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}

function repositoryOf(path: string, root: string): string | null {
  let folder = dirname(path);
  while (contains(root, folder)) {
    if (existsSync(join(folder, ".git"))) return basename(folder);
    if (folder === root) return null;
    folder = dirname(folder);
  }
  return null;
}

export function placeOf(path: string, home: string, rootPath: string): EditPlace {
  const [file, data, root] = [path, home, rootPath].map(realPath) as [string, string, string];
  if (contains(join(data, "rascunhos"), file)) return { kind: "rascunho" };
  if (contains(data, file)) return { kind: "dados" };
  const repo = contains(root, file) ? repositoryOf(file, root) : null;
  return repo === null ? { kind: "livre" } : { kind: "repositorio", repo };
}

function answer(made: HookDecision | null): string {
  if (!made) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: made.decision,
      permissionDecisionReason: made.reason,
    },
  });
}

export const preEdit: Hook = async ({ api, input, env }) => {
  if (!input.filePath) return "";
  const found = await api.place(input);
  if (!found) return "";
  const path = resolve(input.cwd, input.filePath);
  const place = placeOf(path, homeOf(env), found.company.rootPath);
  return answer(decideEdit(place, found.context ?? { epic: null, tasks: [] }));
};

export const preBash: Hook = async ({ api, input, env }) => {
  const home = homeOf(env);
  const short = contains(homedir(), home) ? relative(homedir(), home) : null;
  const homes = [
    ...new Set([home, realPath(home)]),
    ...(short ? [`~/${short}`, `$HOME/${short}`, `\${HOME}/${short}`] : []),
    "$FLUX_HOME",
    `\${FLUX_HOME}`,
  ];
  const { port } = new URL(urlOf(env));
  const made = decideCommand(input.command, { port: port || "80", homes });
  return made && (await api.place(input)) ? answer(made) : "";
};
