import { readdirSync, readFileSync } from "node:fs";
import { SHORTCUTS, VERSION } from "@flux/core";
import { describe, expect, test } from "vitest";
import { renderSkills } from "../scripts/render-skills.ts";

const ler = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
const pastas = readdirSync(new URL("../flux/skills", import.meta.url));

test("os atalhos gravados são os do catálogo", () => {
  expect(pastas.sort()).toEqual(SHORTCUTS.map(({ name }) => name).sort());
  for (const { name, content } of renderSkills()) {
    expect(ler(`flux/skills/${name}/SKILL.md`), name).toBe(content);
  }
});

describe.each(pastas)("/flux:%s", (nome) => {
  const texto = ler(`flux/skills/${nome}/SKILL.md`);
  const [, injetado = ""] = /^!`(.+)`$/m.exec(texto) ?? [];

  test("só você chama, e a sessão vai no comando", () => {
    expect(texto).toMatch(/^---\ndescription: \S/);
    expect(texto).toContain("disable-model-invocation: true");
    expect(texto).toContain("allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)");
    expect(injetado).toMatch(
      /^FLUX_SESSION=\$\{CLAUDE_SESSION_ID\} flux [a-z-]+ .*\|\| true$|^FLUX_SESSION=\$\{CLAUDE_SESSION_ID\} flux [a-z]+ \|\| true$/,
    );
  });

  test("texto livre nunca entra na linha de comando", () => {
    const livre = ["novo", "bug", "mudar", "pedir"].includes(nome);
    expect(injetado.includes("$ARGUMENTS")).toBe(!livre);
    expect(texto.includes("## O que eu pedi\n\n$ARGUMENTS")).toBe(livre);
  });
});

test("manifestos: nomes, versão e a pasta do plugin", () => {
  expect(JSON.parse(ler("flux/.claude-plugin/plugin.json"))).toMatchObject({
    name: "flux",
    version: VERSION,
  });
  expect(JSON.parse(ler(".claude-plugin/marketplace.json"))).toMatchObject({
    name: "aiflux",
    plugins: [{ name: "flux", source: "./flux" }],
  });
});

test("cada hook chama o flux hook do seu evento", () => {
  const { hooks } = JSON.parse(ler("flux/hooks/hooks.json"));
  const lista = Object.entries(hooks).flatMap(([evento, grupos]) =>
    (grupos as { matcher?: string; hooks: { command: string }[] }[]).map(({ matcher, hooks }) => [
      evento,
      matcher ?? "",
      ...hooks.map(({ command }) => command),
    ]),
  );
  expect(lista).toEqual([
    ["SessionStart", "", "flux hook session-start"],
    ["Stop", "", "flux hook stop"],
    ["PreToolUse", "Edit|Write|NotebookEdit", "flux hook pre-edit"],
    ["PreToolUse", "Bash", "flux hook pre-bash"],
    ["SessionEnd", "", "flux hook session-end"],
  ]);
});
