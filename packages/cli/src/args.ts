import { AGENT_NAME, type CommandName } from "@flux/core";
import type { Flux } from "./flux.ts";
import type { Answer, RawAnswer } from "./render/output.ts";
import { misuse } from "./stop.ts";

export type Arg = {
  name: string;
  label: string;
  pattern?: RegExp;
  values?: readonly string[];
  optional?: true;
  rest?: true;
  orFile?: true;
};
export type Option = {
  kind: "texto" | "marca";
  required?: true;
  values?: readonly string[];
  pattern?: RegExp;
  label?: string;
};
export type Command = {
  name: CommandName;
  args?: readonly Arg[];
  options?: Readonly<Record<string, Option>>;
  anyLength?: true;
  run: (flux: Flux, input: Input) => Answer | RawAnswer | Promise<Answer | RawAnswer>;
};

const key = (name: string, label: string, prefix: string): Arg => ({
  name,
  label,
  pattern: new RegExp(`^(?:${prefix})-\\d+$`),
});
export const EPIC = key("epico", "a chave do épico (EP-n)", "EP");
export const TASK = key("tarefa", "a chave da tarefa (T-n ou B-n)", "[TB]");
export const RELEASE = key("lote", "a chave do lote (L-n)", "L");
export const PLACE = key("lugar", "a chave do épico (EP-n) ou do lote (L-n)", "EP|L");
export const PENDENCY = key("pendencia", "a chave da pendência (P-n)", "P");
export const REQUEST = key("pedido", "a chave do pedido (S-n)", "S");
export const NUMBER: Arg = { name: "n", label: "o número", pattern: /^[1-9]\d{0,8}$/ };
export const TEXT: Arg = { name: "texto", label: "o texto entre aspas", orFile: true };

export const text: Option = { kind: "texto" };
export const required: Option = { kind: "texto", required: true };
export const flag: Option = { kind: "marca" };
export const keyOption = ({ pattern, label }: Arg): Option => ({
  kind: "texto",
  ...(pattern ? { pattern } : {}),
  label,
});
export const matching = (pattern: RegExp, label: string): Option => ({
  kind: "texto",
  pattern,
  label,
});
export const AGENT = matching(AGENT_NAME, "o nome do agente, até 40 letras e números");
export const oneOf = (values: readonly string[]): Option => ({ kind: "texto", values });

export const COMMON_OPTIONS: Readonly<Record<string, Option>> = {
  empresa: text,
  json: flag,
  help: flag,
};

export function optionsOf({ args = [], options = {} }: Command): Record<string, Option> {
  const takesText = args.some((arg) => arg.orFile);
  return { ...(takesText ? { arquivo: text } : {}), ...options, ...COMMON_OPTIONS };
}

export class Input {
  readonly #texts: ReadonlyMap<string, string>;
  readonly #flags: ReadonlySet<string>;
  readonly rest: readonly string[];

  constructor(
    texts: ReadonlyMap<string, string>,
    flags: ReadonlySet<string>,
    rest: readonly string[] = [],
  ) {
    this.#texts = texts;
    this.#flags = flags;
    this.rest = rest;
  }

  find(name: string): string | undefined {
    return this.#texts.get(name);
  }

  get(name: string): string {
    return this.#texts.get(name) ?? "";
  }

  has(name: string): boolean {
    return this.#flags.has(name);
  }
}

const KEY = /^(?:ep|t|b|l|p|s)-\d+$/i;
const normalized = (value: string): string => (KEY.test(value) ? value.toUpperCase() : value);

function checkValue(typed: string, what: string, spec: Arg | Option, command: string): string {
  const { values, pattern, label = what } = spec;
  const value = pattern ? normalized(typed) : typed;
  if (values && !values.includes(value)) {
    throw misuse(`${what} aceita ${values.join(", ")}, e veio "${value}".`, command);
  }
  if (pattern && !pattern.test(value)) {
    throw misuse(`${what}: esperava ${label}, e veio "${value}".`, command);
  }
  return value;
}

export type RawInput = { words: string[]; options: Map<string, string | true> };

const OPTION = /^--?([a-z][\w-]*)(?:=([\s\S]*))?$/i;
const LONG_OPTION = /^--[a-z][\w-]*(?:=|$)/i;

export function splitArgs(argv: readonly string[], known: Record<string, Option>): RawInput {
  const raw: RawInput = { words: [], options: new Map() };
  const queue = [...argv];
  for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
    if (item === "--") {
      raw.words.push(...queue);
      break;
    }
    const [, name, inline] = OPTION.exec(item) ?? [];
    if (name === undefined) {
      raw.words.push(item);
      continue;
    }
    const option = Object.hasOwn(known, name) ? known[name] : undefined;
    const takesNext =
      option?.kind === "texto" &&
      inline === undefined &&
      queue[0] !== undefined &&
      !LONG_OPTION.test(queue[0]);
    raw.options.set(
      name === "h" ? "help" : name,
      inline ?? (takesNext ? queue.shift() : null) ?? true,
    );
  }
  return raw;
}

function readOptions(
  command: Command,
  raw: RawInput,
): { texts: Map<string, string>; flags: Set<string> } {
  const known = optionsOf(command);
  const texts = new Map<string, string>();
  const flags = new Set<string>();
  for (const [name, value] of raw.options) {
    const option = Object.hasOwn(known, name) ? known[name] : undefined;
    if (!option)
      throw misuse(`Opção desconhecida: ${name.length > 1 ? "--" : "-"}${name}.`, command.name);
    if (option.kind === "marca") {
      if (value !== true) throw misuse(`--${name} não leva valor.`, command.name);
      flags.add(name);
      continue;
    }
    if (value === true) {
      throw misuse(`Falta o valor de --${name}.`, command.name);
    }
    texts.set(name, checkValue(value, `--${name}`, option, command.name));
  }
  for (const [name, option] of Object.entries(known)) {
    if (option.required && !texts.get(name)?.trim()) {
      throw misuse(`Falta --${name}.`, command.name);
    }
  }
  return { texts, flags };
}

export function readInput(command: Command, raw: RawInput): Input {
  const { texts, flags } = readOptions(command, raw);
  const words = [...raw.words];
  const args = command.args ?? [];
  if (args.some((arg) => arg.rest)) return new Input(texts, flags, words.map(normalized));
  for (const arg of args) {
    if (arg.orFile && texts.has("arquivo")) continue;
    const word = words.shift();
    if (word === undefined) {
      if (arg.optional) continue;
      throw misuse(`Falta ${arg.label}.`, command.name);
    }
    texts.set(arg.name, checkValue(word, arg.name, arg, command.name));
  }
  if (words.length > 0) {
    throw misuse(`Sobrou "${words.join(" ")}". Texto com espaço vai entre aspas.`, command.name);
  }
  return new Input(texts, flags);
}
