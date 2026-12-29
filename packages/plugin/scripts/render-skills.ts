import { PHASES_COMPLETA, type ReferenceItem, SHORTCUTS } from "@flux/core";

type Skill = { command: string; freeText?: true; ending?: string };

const FOLLOW =
  "Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.";
const ONLY_TELL = "Apenas informe a situação acima, em poucas linhas. Não mude nada.";

const SKILLS: Readonly<Record<string, Skill>> = {
  seguir: { command: "proximo $ARGUMENTS" },
  novo: { command: "proximo --ordem novo", freeText: true },
  situacao: { command: "situacao $ARGUMENTS", ending: ONLY_TELL },
  bug: { command: "proximo --ordem bug", freeText: true },
  bugs: { command: "proximo --ordem bugs $ARGUMENTS" },
  mudar: { command: "proximo --ordem mudar", freeText: true },
  pedir: { command: "proximo --ordem pedir", freeText: true },
  ...Object.fromEntries(
    PHASES_COMPLETA.filter((phase) => phase !== "encerrado").map((phase) => [
      phase,
      { command: `proximo --fase ${phase} $ARGUMENTS` },
    ]),
  ),
};

function render({ name, usage, summary }: ReferenceItem): string {
  const skill = SKILLS[name];
  if (!skill) throw new Error(`O atalho ${name} não tem comando em render-skills.ts.`);
  const hint = usage.slice(`/flux:${name} `.length);
  return `---
description: ${summary.replace(/\.$/, "")}
argument-hint: ${JSON.stringify(hint)}
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!\`FLUX_SESSION=\${CLAUDE_SESSION_ID} flux ${skill.command} || true\`

${skill.ending ?? FOLLOW}
${skill.freeText ? "\n## O que eu pedi\n\n$ARGUMENTS\n" : ""}`;
}

export const renderSkills = (): { name: string; content: string }[] =>
  SHORTCUTS.map((item) => ({ name: item.name, content: render(item) }));
