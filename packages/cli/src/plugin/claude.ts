import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  type InstalledPlugin,
  PLUGIN_ID,
  PLUGIN_MARKETPLACE,
  readPluginInstalls,
} from "@flux/core";
import { type Environment, findProgram } from "../panel.ts";
import { oneLine } from "../render/output.ts";
import { EXIT, Stop } from "../stop.ts";

export const MARKETPLACE = PLUGIN_MARKETPLACE;
export const PLUGIN = PLUGIN_ID;
export const MARKETPLACE_FOLDER = fileURLToPath(new URL("../../../plugin", import.meta.url));
export const SCOPES = ["user", "project"] as const;
export type Scope = (typeof SCOPES)[number];

const LIMIT_MS = 120_000;

export type Outcome = { ok: boolean; text: string };
export type Claude = (args: readonly string[], cwd?: string) => Outcome;

export function findClaude(env: Environment, cwd: string): Claude {
  const program = findProgram(["claude"], env.PATH ?? "");
  if (!program) {
    throw new Stop(EXIT.refused, {
      code: "sem_claude",
      message: "O comando claude não está no PATH.",
      next: "instale o Claude Code e repita: flux plugin instalar",
    });
  }
  return (args, folder = cwd) => {
    const { status, stdout, stderr } = spawnSync(program, args, {
      cwd: folder,
      env: { ...env },
      encoding: "utf8",
      timeout: LIMIT_MS,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: status === 0, text: `${stdout ?? ""}${stderr ?? ""}`.trim() };
  };
}

export function accepted({ ok, text }: Outcome, tolerated: RegExp | null = null): string {
  if (ok || tolerated?.test(text)) return text;
  throw new Stop(EXIT.refused, {
    code: "claude_recusou",
    message: `O claude recusou: ${oneLine(text, 600) || "sem explicação"}`,
    next: "veja o que já está instalado: flux plugin estado",
  });
}

export function installedPlugins(claude: Claude): InstalledPlugin[] {
  const plugins = readPluginInstalls(accepted(claude(["plugin", "list", "--json"])));
  if (plugins) return plugins;
  throw new Stop(EXIT.refused, {
    code: "claude_desconhecido",
    message: "A lista de plugins do claude veio num formato que o flux não conhece.",
    next: "veja direto: claude plugin list",
  });
}
