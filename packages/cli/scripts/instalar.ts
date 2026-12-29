import { existsSync, lstatSync, mkdirSync, readlinkSync, renameSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TARGET = fileURLToPath(new URL("../bin/flux.js", import.meta.url));
const BUILT = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const LINK = join(homedir(), ".local", "bin", "flux");

function stop(...lines: string[]): never {
  console.error(lines.join("\n"));
  process.exit(1);
}

const [option, ...extra] = process.argv.slice(2);
if (extra.length > 0 || (option !== undefined && option !== "--substituir")) {
  stop("Uso: pnpm instalar-cli [--substituir]");
}
if (!existsSync(BUILT)) stop("O flux ainda não foi compilado.", "Próximo: pnpm build");

const found = lstatSync(LINK, { throwIfNoEntry: false });
if (found && !found.isSymbolicLink()) {
  stop(`${LINK} é um arquivo, não um link. Nada foi mudado.`, "Próximo: mova esse arquivo");
}
const current = found ? resolve(dirname(LINK), readlinkSync(LINK)) : null;
if (current === TARGET) {
  console.log(`${LINK} já aponta para ${TARGET}`);
} else {
  if (current !== null && option !== "--substituir") {
    stop(
      `${LINK} aponta para ${current}. Nada foi mudado.`,
      "Próximo: para trocar, rode pnpm instalar-cli --substituir",
    );
  }
  mkdirSync(dirname(LINK), { recursive: true });
  const temporary = `${LINK}.${process.pid}`;
  symlinkSync(TARGET, temporary);
  renameSync(temporary, LINK);
  console.log(`${LINK} aponta para ${TARGET}`);
}
if (!(process.env.PATH ?? "").split(delimiter).includes(dirname(LINK))) {
  console.log(`${dirname(LINK)} não está no PATH. Inclua-a para usar o comando flux.`);
}
