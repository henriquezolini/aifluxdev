import { COMMANDS, type CommandReference, INPUT_FILES, type InputFileName } from "@flux/core";
import { misuse } from "../stop.ts";
import type { Answer } from "./output.ts";

const CATALOG: readonly CommandReference[] = COMMANDS;

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [i, letter] of [...a].entries()) {
    const current = [i + 1];
    for (const [j, other] of [...b].entries()) {
      const change = (row[j] ?? 0) + (letter === other ? 0 : 1);
      current.push(Math.min(change, (row[j + 1] ?? 0) + 1, (current[j] ?? 0) + 1));
    }
    row = current;
  }
  return row.at(-1) ?? 0;
}

export function closestCommand(words: string): string {
  const typed = words.toLowerCase().slice(0, 60);
  const [first = ""] = typed.split(" ");
  const scored = CATALOG.map(({ name }) => {
    const sameGroup = name === first || name.startsWith(`${first} `);
    const size = name.split(" ").length;
    const start = typed.split(" ").slice(0, size).join(" ");
    return { name, score: distance(start, name) - (sameGroup ? 100 : 0) };
  });
  return scored.reduce((best, item) => (item.score < best.score ? item : best)).name;
}

export function fileHelp(name: InputFileName): string[] {
  const { example, notes } = INPUT_FILES[name];
  const items: readonly unknown[] = Array.isArray(example) ? example : [example];
  const lines = items.map((item, index) => {
    const isLast = index === items.length - 1;
    return `${JSON.stringify(item)}${isLast ? "" : ","}`;
  });
  return [...(Array.isArray(example) ? ["[", ...lines, "]"] : lines), ...notes];
}

export function helpFor(words: string): Answer {
  if (words === "") {
    return {
      data: CATALOG,
      lines: [
        "flux: o comando do painel aifluxdev. EP é a chave do épico, T aceita T-n ou B-n, L é o lote.",
        "Em todos: --empresa chave, --json. Texto longo vai em --arquivo.",
        "",
        ...CATALOG.map(({ name, summary }) => `flux ${name}: ${summary}`),
      ],
      next: "flux ajuda <comando>, como em flux ajuda tarefa criar",
      anyLength: true,
    };
  }
  const item = CATALOG.find(({ name }) => name === words.toLowerCase());
  if (!item) throw misuse(`Não há o comando "${words}".`, closestCommand(words));
  const files = item.files ?? [];
  return {
    data: item,
    lines: [
      item.summary,
      `Uso: ${item.usage}`,
      `Quando: ${item.when}`,
      `Exemplo: ${item.example}`,
      ...files.flatMap((file) => ["", "O arquivo:", ...fileHelp(file)]),
    ],
    next: item.example,
    anyLength: true,
  };
}
