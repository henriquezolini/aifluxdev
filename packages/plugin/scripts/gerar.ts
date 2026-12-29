import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { renderSkills } from "./render-skills.ts";

const folder = new URL("../flux/skills/", import.meta.url);
rmSync(folder, { recursive: true, force: true });
const skills = renderSkills();
for (const { name, content } of skills) {
  mkdirSync(new URL(`${name}/`, folder), { recursive: true });
  writeFileSync(new URL(`${name}/SKILL.md`, folder), content);
}
process.stdout.write(`${skills.length} atalhos gerados em ${folder.pathname}\n`);
