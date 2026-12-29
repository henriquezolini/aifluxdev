import { homedir } from "node:os";
import { join } from "node:path";
import type { Company } from "@flux/core";
import type { Flux } from "../flux.ts";
import { type Environment, homeOf } from "../panel.ts";
import type { Scope } from "./claude.ts";
import type { Grants } from "./settings.ts";

export function grantsOf(env: Environment): Grants {
  const home = homeOf(env);
  return {
    allow: ["Bash(flux *)", `Edit(/${home}/rascunhos/**)`, `Read(/${home}/arquivos/**)`],
    additionalDirectories: [join(home, "rascunhos")],
  };
}

export type SettingsPlace = { path: string; folder: string };

export async function settingsPlace(flux: Flux, scope: Scope): Promise<SettingsPlace> {
  if (scope === "user") {
    const folder = flux.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
    return { path: join(folder, "settings.json"), folder: flux.cwd };
  }
  const { data } = await flux.api.get<Company>(`/empresas/${await flux.api.companyId()}`);
  return { path: join(data.rootPath, ".claude", "settings.json"), folder: data.rootPath };
}
