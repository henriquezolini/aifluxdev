import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Command, flag, type Input, oneOf } from "../args.ts";
import type { Flux } from "../flux.ts";
import { type Environment, findProgram } from "../panel.ts";
import {
  accepted,
  findClaude,
  installedPlugins,
  MARKETPLACE,
  MARKETPLACE_FOLDER,
  PLUGIN,
  SCOPES,
  type Scope,
} from "../plugin/claude.ts";
import { canAsk, confirm } from "../plugin/confirm.ts";
import { changeSettings, type Edit, exclude, include } from "../plugin/settings.ts";
import { grantsOf, settingsPlace } from "../plugin/settings-place.ts";
import type { Answer } from "../render/output.ts";

const OPTIONS = { escopo: oneOf(SCOPES), sim: flag };
const OWN_PROGRAM = fileURLToPath(new URL("../../bin/flux.js", import.meta.url));

const CLAUDE_MD = [
  "Opcional, para colar no CLAUDE.md da empresa:",
  "",
  "## Quadro",
  "- O trabalho é acompanhado no painel, pelo comando flux.",
  "- Antes de continuar um épico, rode: flux proximo EP-n",
  "- Uma tarefa por vez: flux assumir T-n antes de editar código.",
  "- Defeito notado é registrado com flux bug criar e não é corrigido junto.",
  "- Situação e histórico ficam no quadro, não em arquivos .md.",
];

const scopeOf = (input: Input): Scope => (input.find("escopo") ?? "user") as Scope;

function programWarning(env: Environment): string[] {
  const found = findProgram(["flux"], env.PATH ?? "");
  if (found && realpathSync(found) === realpathSync(OWN_PROGRAM)) return [];
  return [
    `Atenção: ${found ? `o flux do PATH é outro (${found})` : "o flux não está no PATH"}. Sem ele, os atalhos e os hooks não funcionam. Rode: pnpm instalar-cli`,
  ];
}

async function agreed(
  input: Input,
  command: string,
  lines: readonly string[],
): Promise<Answer | null> {
  if (input.has("sim")) return null;
  if (canAsk() && (await confirm(lines, "Confirma?"))) return null;
  return {
    data: { changed: false },
    lines: [...(canAsk() ? [] : lines), "Nada foi mudado."],
    next: `para confirmar, rode: flux ${command} --escopo ${scopeOf(input)} --sim`,
    anyLength: true,
  };
}

function settingsLine(path: string, grants: ReturnType<typeof grantsOf>, edit: Edit): string {
  const change = changeSettings(path, grants, edit);
  if (change === "gravado") return `Permissões gravadas em ${path}`;
  if (change === "igual") return `As permissões já estavam assim em ${path}`;
  return `Atenção: ${path} não é um JSON que eu entenda. Nada foi gravado nele: ajuste as permissões à mão.`;
}

async function install(flux: Flux, input: Input): Promise<Answer> {
  const scope = scopeOf(input);
  const claude = findClaude(flux.env, flux.cwd);
  const grants = grantsOf(flux.env);
  const { path, folder } = await settingsPlace(flux, scope);
  const preview = [
    `O plugin ${PLUGIN} será instalado no escopo ${scope}, a partir de ${MARKETPLACE_FOLDER}`,
    `Em ${path}${scope === "project" ? ", dentro da pasta da empresa," : ""} serão acrescentadas:`,
    ...JSON.stringify({ permissions: grants }, null, 2).split("\n"),
    ...programWarning(flux.env),
  ];
  const refused = await agreed(input, "plugin instalar", preview);
  if (refused) return refused;
  accepted(claude(["plugin", "marketplace", "add", MARKETPLACE_FOLDER]), /already|já existe/i);
  accepted(claude(["plugin", "install", PLUGIN, "--scope", scope], folder));
  const saved = settingsLine(path, grants, include);
  const validation = claude(["plugin", "validate", join(MARKETPLACE_FOLDER, "flux")]);
  return {
    data: { changed: true, scope, settings: path, isValid: validation.ok },
    lines: [
      `Plugin instalado no escopo ${scope}.`,
      saved,
      ...(validation.ok ? validation.text.split("\n").slice(-1) : validation.text.split("\n")),
      ...programWarning(flux.env),
      "",
      ...CLAUDE_MD,
    ],
    next: "abra uma conversa nova do Claude Code na pasta da empresa e digite /flux:situacao",
    anyLength: true,
  };
}

async function remove(flux: Flux, input: Input): Promise<Answer> {
  const scope = scopeOf(input);
  const claude = findClaude(flux.env, flux.cwd);
  const grants = grantsOf(flux.env);
  const { path, folder } = await settingsPlace(flux, scope);
  const refused = await agreed(input, "plugin remover", [
    `O plugin ${PLUGIN} será removido do escopo ${scope}. De ${path} sairão:`,
    ...JSON.stringify({ permissions: grants }, null, 2).split("\n"),
  ]);
  if (refused) return refused;
  const absent = /not (?:installed|found)|no marketplace/i;
  accepted(claude(["plugin", "uninstall", PLUGIN, "--scope", scope], folder), absent);
  const saved = settingsLine(path, grants, exclude);
  const others = installedPlugins(claude);
  if (others.length === 0) {
    accepted(claude(["plugin", "marketplace", "remove", MARKETPLACE]), absent);
  }
  return {
    data: { changed: true, scope, settings: path },
    lines: [`Plugin removido do escopo ${scope}.`, saved],
    next: "para instalar de novo: flux plugin instalar",
  };
}

function state(flux: Flux): Answer {
  const plugins = installedPlugins(findClaude(flux.env, flux.cwd));
  const lines = plugins.map(
    ({ scope, version, enabled }) =>
      `Instalado no escopo ${scope}, versão ${version ?? "desconhecida"}${enabled === false ? ", desligado" : ""}.`,
  );
  return {
    data: plugins,
    lines: [
      ...(lines.length > 0 ? lines : ["O plugin não está instalado."]),
      ...programWarning(flux.env),
    ],
    next: lines.length > 0 ? "digite /flux:situacao no Claude Code" : "flux plugin instalar",
  };
}

export const pluginCommands: readonly Command[] = [
  { name: "plugin instalar", options: OPTIONS, run: install },
  { name: "plugin estado", run: state },
  { name: "plugin remover", options: OPTIONS, run: remove },
];
