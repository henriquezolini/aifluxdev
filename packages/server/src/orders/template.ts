import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Values = { readonly [name: string]: Value };
export type Value = string | number | boolean | null | undefined | readonly Values[];

type Block = { kind: "se" | "cada"; name: string; parts: Part[] };
type Part = { text: string } | { name: string } | Block;

const ORDERS_DIR = fileURLToPath(new URL("../../ordens", import.meta.url));
const LONE_TAG = /^[ \t]*(\{\{(?:#(?:se|cada) \w+|\/(?:se|cada))\}\})[ \t]*\n/gm;
const TAG = /\{\{(?:(#|\/)(se|cada)(?: (\w+))?|(\w+))\}\}/g;

function parse(template: string): Part[] {
  const source = template.replace(LONE_TAG, "$1");
  const root: Block = { kind: "se", name: "", parts: [] };
  const open = [root];
  const current = () => open.at(-1) as Block;
  let last = 0;
  for (const match of source.matchAll(TAG)) {
    const [tag, mark, kind, blockName = "", name] = match;
    current().parts.push({ text: source.slice(last, match.index) });
    last = match.index + tag.length;
    if (name !== undefined) {
      current().parts.push({ name });
    } else if (mark === "#") {
      const block: Block = { kind: kind as Block["kind"], name: blockName, parts: [] };
      current().parts.push(block);
      open.push(block);
    } else {
      if (open.length === 1 || current().kind !== kind) throw new Error(`Sobra ${tag} no modelo.`);
      open.pop();
    }
  }
  if (open.length > 1) throw new Error(`Falta fechar "${current().name}" no modelo.`);
  root.parts.push({ text: source.slice(last) });
  return root.parts;
}

function lookUp(name: string, scopes: readonly Values[]): Value {
  const scope = scopes.find((values) => Object.hasOwn(values, name));
  if (!scope) throw new Error(`O modelo pede "${name}", que não foi informado.`);
  return scope[name];
}

function write(parts: readonly Part[], scopes: readonly Values[]): string {
  return parts
    .map((part) => {
      if ("text" in part) return part.text;
      const value = lookUp(part.name, scopes);
      if (!("kind" in part)) {
        if (typeof value === "string" ? value.trim() !== "" : typeof value === "number") {
          return String(value);
        }
        throw new Error(`"${part.name}" está vazio no modelo.`);
      }
      if (part.kind === "se") return value ? write(part.parts, scopes) : "";
      if (!Array.isArray(value)) throw new Error(`"${part.name}" não é uma lista no modelo.`);
      return value.map((item: Values) => write(part.parts, [item, ...scopes])).join("");
    })
    .join("");
}

export function fill(template: string, values: Values): string {
  return write(parse(template), [values])
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fillFile(name: string, values: Values): string {
  return fill(readFileSync(join(ORDERS_DIR, `${name}.md`), "utf8"), values);
}
