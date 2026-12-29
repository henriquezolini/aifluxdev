import type { Refusal, Result } from "@flux/core";

export const EXIT = { ok: 0, refused: 1, usage: 2, offline: 3 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export class Stop extends Error {
  readonly exitCode: ExitCode;
  readonly code: string;
  readonly next: string;

  constructor(exitCode: ExitCode, { code, message, next }: Omit<Refusal, "ok">) {
    super(message);
    this.exitCode = exitCode;
    this.code = code;
    this.next = next;
  }
}

export function misuse(message: string, command: string): Stop {
  return new Stop(EXIT.usage, {
    code: "uso_errado",
    message,
    next: `flux ajuda ${command}`.trim(),
  });
}

export function accept<T>(result: Result<T>): T {
  if (result.ok) return result.value;
  throw new Stop(EXIT.refused, result);
}
