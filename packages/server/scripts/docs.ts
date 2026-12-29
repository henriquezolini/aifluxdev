import { writeFileSync } from "node:fs";
import { renderReadme } from "./render-readme.ts";

const readme = new URL("../README.md", import.meta.url);
writeFileSync(readme, renderReadme());
process.stdout.write(`README gerado: ${readme.pathname}\n`);
