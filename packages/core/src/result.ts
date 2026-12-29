export type Ok<T> = { ok: true; value: T };
export type Refusal = { ok: false; code: string; message: string; next: string };
export type Result<T> = Ok<T> | Refusal;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function refuse(code: string, message: string, next: string): Refusal {
  return { ok: false, code, message, next };
}

export type Missing = { what: string; next: string };

export function refuseMissing(code: string, message: string, missing: Missing[]): Refusal {
  const steps = [...new Set(missing.map((item) => item.next))];
  return refuse(
    code,
    `${message} Falta: ${missing.map((item) => item.what).join("; ")}.`,
    steps.join("; "),
  );
}
