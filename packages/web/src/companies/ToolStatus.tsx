import { COMMANDS, type ToolsReport } from "@flux/core";
import { Check, CircleAlert } from "lucide-react";
import { cx } from "../lib/class-names.ts";
import { CommandLine } from "../ui/CommandLine.tsx";

const exampleOf = (name: "plugin instalar" | "plugin estado") =>
  COMMANDS.find((command) => command.name === name)?.example ?? "";

export function StatusLine({ ok, text, command }: { ok: boolean; text: string; command?: string }) {
  const Icon = ok ? Check : CircleAlert;
  return (
    <div className="flex items-start gap-2">
      <Icon aria-hidden className={cx("size-5 shrink-0", ok ? "text-success" : "text-warning")} />
      <div className="min-w-0 space-y-2">
        <p>{text}</p>
        {command && <CommandLine command={command} />}
      </div>
    </div>
  );
}

const SCOPES: Record<string, string> = {
  user: "para todas as pastas",
  project: "só para a pasta da empresa",
};

const activePlugin = ({ plugins }: ToolsReport) =>
  plugins.find((plugin) => plugin.enabled !== false);
export const hasActivePlugin = (tools: ToolsReport): boolean => activePlugin(tools) !== undefined;

export function PluginStatus({ tools }: { tools: ToolsReport }) {
  const { claude, plugins } = tools;
  const enabled = activePlugin(tools);
  const [installed] = plugins;
  if (enabled) {
    const version = enabled.version ? `, versão ${enabled.version}` : "";
    return (
      <StatusLine
        ok
        text={`Plugin do Claude Code instalado ${SCOPES[enabled.scope] ?? `no escopo ${enabled.scope}`}${version}.`}
      />
    );
  }
  if (claude === "ausente") {
    return (
      <StatusLine
        ok={false}
        text="O comando claude não foi encontrado nesta máquina. Instale o Claude Code e depois o plugin:"
        command={exampleOf("plugin instalar")}
      />
    );
  }
  if (claude === "sem_resposta") {
    return (
      <StatusLine
        ok={false}
        text="Não deu para conferir o plugin do Claude Code. Confira no terminal:"
        command={exampleOf("plugin estado")}
      />
    );
  }
  return (
    <StatusLine
      ok={false}
      text={
        installed
          ? "O plugin do Claude Code está instalado, mas desligado. Ligue em /plugin, no Claude Code, ou instale de novo:"
          : "O plugin do Claude Code não está instalado. Sem ele os atalhos não funcionam. Rode no terminal:"
      }
      command={exampleOf("plugin instalar")}
    />
  );
}
