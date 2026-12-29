import {
  type Actor,
  type InputOf,
  type InputSchema,
  MAX_FILE_BYTES,
  ok,
  parseInput,
  type Refusal,
  type Result,
  refuse,
} from "@flux/core";
import type { Context as HonoContext } from "hono";
import type { Context, Scope, WriteScope } from "../services/context.ts";
import { MAX_JSON_BYTES, readBounded, readForm } from "./body.ts";
import type { Env } from "./env.ts";
import { nextOfReply } from "./next-step.ts";

export interface ApiRequest {
  ctx: Context;
  scope: Scope;
  param: (name: string) => string;
  query: (name: string) => string | undefined;
  queries: () => Record<string, string | undefined>;
  signal: AbortSignal;
}

export interface WriteRequest extends ApiRequest {
  scope: WriteScope;
  header: (name: string) => string | undefined;
  file: () => Promise<Result<Buffer>>;
  form: () => Promise<Result<FormData>>;
  json: () => Promise<Result<unknown>>;
  body: <Schema extends InputSchema>(schema: Schema) => Promise<Result<InputOf<Schema>>>;
}

type RouteText = { path: string; summary: string };
export type ReadRoute = RouteText & {
  method: "GET";
  handle: (request: ApiRequest) => Promise<Response>;
};
export type WriteRoute = RouteText & {
  method: "POST" | "PATCH" | "PUT";
  binary?: true;
  handle: (request: WriteRequest) => Promise<Response>;
};
export type Route = ReadRoute | WriteRoute;

type Answer<T> = Result<T> | Response;
type Handler<Request, T> = (request: Request) => Answer<T> | Promise<Answer<T>>;
type NextStep<T> = (value: T, request: ApiRequest) => string;

export const NEXT_HEADER = "X-Flux-Proximo";

const answering =
  <Request extends ApiRequest, T>(
    handle: Handler<Request, T>,
    next: NextStep<T> | undefined,
    status: 200 | 201,
  ) =>
  async (request: Request): Promise<Response> => {
    const answer = await handle(request);
    if (answer instanceof Response) return answer;
    if (!answer.ok) return refusalResponse(answer);
    const step = next?.(answer.value, request) ?? nextOfReply(answer.value, request);
    return Response.json(answer.value, {
      status,
      headers: { [NEXT_HEADER]: encodeURIComponent(step) },
    });
  };

const read = <T>(
  path: string,
  summary: string,
  handle: Handler<ApiRequest, T>,
  next?: NextStep<T>,
): ReadRoute => ({ method: "GET", path, summary, handle: answering(handle, next, 200) });

const write =
  (method: WriteRoute["method"], status: 200 | 201 = 200) =>
  <T>(
    path: string,
    summary: string,
    handle: Handler<WriteRequest, T>,
    next?: NextStep<T>,
  ): WriteRoute => ({ method, path, summary, handle: answering(handle, next, status) });

export const route = {
  get: read,
  post: write("POST"),
  create: write("POST", 201),
  patch: write("PATCH"),
  put: write("PUT"),
  upload: <T>(path: string, summary: string, handle: Handler<WriteRequest, T>): WriteRoute => ({
    ...write("POST", 201)(path, summary, handle),
    binary: true,
  }),
};

const STATUS_BY_CODE: Record<string, 400 | 403 | 404 | 413> = {
  dados_invalidos: 400,
  json_invalido: 400,
  empresa_ambigua: 400,
  so_voce: 403,
  sessao_de_outra_empresa: 403,
  sessao_de_outro: 403,
  rascunho_fora_da_sessao: 403,
  nao_encontrado: 404,
  rascunho_inexistente: 404,
  arquivo_grande: 413,
};

function refusalResponse({ code, message, next }: Refusal): Response {
  return Response.json({ code, message, next }, { status: STATUS_BY_CODE[code] ?? 409 });
}

async function readJson(sending: Promise<Result<Buffer>>): Promise<Result<unknown>> {
  const sent = await sending;
  if (!sent.ok) return sent;
  const text = new TextDecoder().decode(sent.value);
  if (!text.trim()) return ok({});
  try {
    return ok(JSON.parse(text));
  } catch {
    return refuse(
      "json_invalido",
      "O corpo da requisição não é um JSON válido.",
      "corrija o arquivo enviado e repita. Os formatos estão em: flux ajuda",
    );
  }
}

export function requestOf(ctx: Context, c: HonoContext<Env>): ApiRequest {
  return {
    ctx,
    scope: { actor: c.get("actor"), companyId: c.req.query("empresa") },
    param: (name) => c.req.param(name) ?? "",
    query: (name) => c.req.query(name),
    queries: () => c.req.query(),
    signal: c.req.raw.signal,
  };
}

export function writeRequestOf(ctx: Context, c: HonoContext<Env>, actor: Actor): WriteRequest {
  const request = requestOf(ctx, c);
  const json = () => readJson(readBounded(c.req.raw, MAX_JSON_BYTES));
  return {
    ...request,
    scope: { ...request.scope, actor },
    header: (name) => c.req.header(name),
    file: () => readBounded(c.req.raw, MAX_FILE_BYTES),
    form: () => readForm(c.req.raw),
    json,
    body: async (schema) => {
      const data = await json();
      return data.ok ? parseInput(schema, data.value) : data;
    },
  };
}
