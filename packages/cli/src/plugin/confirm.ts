import { createInterface } from "node:readline/promises";

export const canAsk = (): boolean => Boolean(process.stdin.isTTY && process.stdout.isTTY);

export async function confirm(lines: readonly string[], question: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    process.stdout.write(`${lines.join("\n")}\n\n`);
    return /^s(?:im)?$/i.test((await terminal.question(`${question} [s/N] `)).trim());
  } finally {
    terminal.close();
  }
}
