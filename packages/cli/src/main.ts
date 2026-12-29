import { VERSION } from "@flux/core";
import { COMMON_OPTIONS, type Command, optionsOf, readInput, splitArgs } from "./args.ts";
import { commands } from "./commands/index.ts";
import { Flux } from "./flux.ts";
import type { Environment } from "./panel.ts";
import { closestCommand, helpFor } from "./render/help.ts";
import {
  type Answer,
  type Output,
  oneLine,
  type RawAnswer,
  showAnswer,
  showStop,
} from "./render/output.ts";
import { misuse, Stop } from "./stop.ts";

export { optionsOf } from "./args.ts";
export { commands } from "./commands/index.ts";

function findCommand(words: readonly string[]): Command | undefined {
  for (let size = Math.min(words.length, 3); size > 0; size -= 1) {
    const name = words.slice(0, size).join(" ").toLowerCase();
    const command = commands.find((item) => item.name === name);
    if (command) return command;
  }
  return undefined;
}

async function execute(
  argv: readonly string[],
  env: Environment,
  cwd: string,
): Promise<Answer | RawAnswer> {
  const { words, options } = splitArgs(argv, COMMON_OPTIONS);
  if (words.length === 0) {
    if (options.has("version") || options.has("v")) {
      return { data: { version: VERSION }, lines: [`flux ${VERSION}`], next: "flux ajuda" };
    }
    const [unknown] = [...options.keys()].filter((name) => !Object.hasOwn(COMMON_OPTIONS, name));
    if (unknown !== undefined) throw misuse(`Opção desconhecida: ${unknown}.`, "");
    return helpFor("");
  }
  const command = findCommand(words);
  if (!command) {
    const typed = words.join(" ");
    throw misuse(`Comando desconhecido: ${oneLine(typed, 60)}.`, closestCommand(typed));
  }
  if (options.has("help")) return helpFor(command.name);
  const raw = splitArgs(argv, optionsOf(command));
  raw.words.splice(0, command.name.split(" ").length);
  const input = readInput(command, raw);
  return command.run(new Flux(env, cwd, command.name, input.find("empresa")), input);
}

export async function run(argv: readonly string[], env: Environment, cwd: string): Promise<Output> {
  const isJson = argv.includes("--json");
  try {
    return showAnswer(await execute(argv, env, cwd), isJson);
  } catch (error) {
    if (error instanceof Stop) return showStop(error, isJson);
    throw error;
  }
}
