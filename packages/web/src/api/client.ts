import type { Refusal } from "@flux/core";

declare global {
  interface Window {
    __FLUX__?: { token: string };
  }
}

type Failure = Omit<Refusal, "ok">;

export class ApiError extends Error {
  readonly code: string;
  readonly next: string;

  constructor({ code, message, next }: Failure) {
    super(message);
    this.code = code;
    this.next = next;
  }
}

const OFFLINE: Failure = {
  code: "sem_servidor",
  message: "O painel não respondeu.",
  next: "confira se ele está no ar: flux painel iniciar",
};
const UNREADABLE: Failure = {
  code: "resposta_invalida",
  message: "O painel respondeu algo que a tela não entende.",
  next: "recarregue a página e repita.",
};

const isFailure = (value: unknown): value is Failure =>
  typeof value === "object" && value !== null && "code" in value && "message" in value;

type Upload = { body: BodyInit; headers?: Record<string, string> };

const TOKEN = /window\.__FLUX__=\{"token":"([^"]+)"\}/;

const currentToken = (): string => window.__FLUX__?.token ?? "";

async function hasNewToken(refused: string): Promise<boolean> {
  if (currentToken() !== refused) return true;
  const page = await fetch("/").then(
    (response) => response.text(),
    () => "",
  );
  const token = TOKEN.exec(page)?.[1];
  if (token) window.__FLUX__ = { token };
  return currentToken() !== refused;
}

async function send(
  method: string,
  path: string,
  body?: unknown,
  upload?: Upload,
  isRepeat = false,
): Promise<Response> {
  const token = currentToken();
  const headers: Record<string, string> = {
    "X-Flux-Actor": "voce",
    "X-Flux-Token": token,
    ...upload?.headers,
  };
  if (method !== "GET" && !upload) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      ...(method === "GET" ? {} : { body: upload?.body ?? JSON.stringify(body ?? {}) }),
    });
  } catch {
    throw new ApiError(OFFLINE);
  }
  if (response.ok) return response;
  const failure: unknown = await response.json().catch(() => null);
  if (!isRepeat && isFailure(failure) && failure.code === "token_invalido") {
    if (await hasNewToken(token)) return send(method, path, body, upload, true);
  }
  throw new ApiError(isFailure(failure) ? { ...UNREADABLE, ...failure } : UNREADABLE);
}

async function json<T>(method: string, path: string, body?: unknown, upload?: Upload): Promise<T> {
  const response = await send(method, path, body, upload);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(UNREADABLE);
  }
}

export const api = {
  get: <T>(path: string) => json<T>("GET", path),
  text: async (path: string) => {
    const response = await send("GET", path);
    const charset = /charset=([\w-]+)/.exec(response.headers.get("Content-Type") ?? "")?.[1];
    return new TextDecoder(charset ?? "utf-8").decode(await response.arrayBuffer());
  },
  post: <T>(path: string, body?: unknown) => json<T>("POST", path, body),
  upload: <T>(path: string, upload: Upload) => json<T>("POST", path, undefined, upload),
  patch: <T>(path: string, body: unknown) => json<T>("PATCH", path, body),
};
