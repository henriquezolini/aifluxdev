import {
  type Company,
  type Refusal,
  type Session,
  START_SESSION_STEP,
  sessionIdSchema,
} from "@flux/core";
import { type Environment, homeOf, isListening, startPanel, urlOf } from "./panel.ts";
import { EXIT, Stop } from "./stop.ts";

export type Reply<T> = { data: T; next: string };
export type Query = Record<string, string | undefined>;
type Method = "GET" | "POST" | "PATCH" | "PUT";
type Call = { method: Method; path: string; query?: Query; body?: unknown; actor: string | null };

const NEXT_HEADER = "x-flux-proximo";
const REQUEST_LIMIT_MS = 60_000;

export class Client {
  readonly url: string;
  readonly #env: Environment;
  readonly #cwd: string;
  readonly #wantedCompany: string | undefined;
  #companyId: Promise<string> | undefined;

  constructor(env: Environment, cwd: string, company: string | undefined) {
    this.#env = env;
    this.#cwd = cwd;
    this.#wantedCompany = company || env.FLUX_EMPRESA || undefined;
    this.url = urlOf(env);
    if (!URL.canParse(this.url)) {
      throw new Stop(EXIT.usage, {
        code: "uso_errado",
        message: `FLUX_URL não é um endereço: "${this.url}".`,
        next: "flux ajuda painel estado",
      });
    }
  }

  get sessionId(): string | null {
    return this.#env.FLUX_SESSION || this.#env.CLAUDE_CODE_SESSION_ID || null;
  }

  requireSession(): string {
    const id = this.sessionId;
    if (id !== null && sessionIdSchema.safeParse(id).success) return id;
    throw new Stop(EXIT.refused, {
      code: "sem_sessao",
      message: "Este comando só funciona dentro de uma conversa do Claude Code.",
      next: START_SESSION_STEP,
    });
  }

  async #send({ method, path, query = {}, body, actor }: Call): Promise<Response> {
    const url = new URL(`${this.url}/api${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, value);
    }
    const send = () =>
      fetch(url, {
        method,
        signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
        headers: {
          ...(actor === null ? {} : { "X-Flux-Actor": `sessao:${actor}` }),
          ...(method === "GET" ? {} : { "Content-Type": "application/json" }),
        },
        ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
      });
    const offline = (message: string) =>
      new Stop(EXIT.offline, {
        code: "painel_fora_do_ar",
        message,
        next: `veja a causa em ${homeOf(this.#env)}/painel.log e rode: flux painel iniciar`,
      });
    if (await isListening(url)) {
      try {
        const response = await send();
        if (response.status !== 503) return response;
      } catch {
        throw offline(`${this.url} não respondeu.`);
      }
    }
    if (!(await startPanel(this.url, this.#env))) {
      throw offline(`${this.url} não responde, e não foi possível ligar o painel.`);
    }
    try {
      return await send();
    } catch {
      throw offline(`${this.url} parou de responder.`);
    }
  }

  async #read(
    call: Call,
  ): Promise<{ ok: true; reply: Reply<unknown> } | { ok: false; refusal: Refusal }> {
    const response = await this.#send(call);
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      if (!response.ok) {
        if (typeof data.message !== "string") throw new Error(text);
        return { ok: false, refusal: { ok: false, ...data } };
      }
      const next = response.headers.get(NEXT_HEADER);
      if (next === null) throw new Error(text);
      return { ok: true, reply: { data, next: decodeURIComponent(next) } };
    } catch {
      throw new Stop(EXIT.offline, {
        code: "resposta_inesperada",
        message: `Quem respondeu em ${this.url} não é o painel desta versão.`,
        next: "confira o endereço e a porta: flux painel estado",
      });
    }
  }

  async #call<T>(call: Call): Promise<Reply<T>> {
    let read = await this.#read(call);
    if (!read.ok && read.refusal.code === "sessao_nao_registrada" && call.actor !== null) {
      if (call.method === "GET") {
        read = await this.#read({ ...call, actor: null });
      } else {
        await this.#register(call.actor);
        read = await this.#read(call);
      }
    }
    if (!read.ok) throw new Stop(EXIT.refused, read.refusal);
    return read.reply as Reply<T>;
  }

  async #register(id: string): Promise<void> {
    const companyId = await this.companyId();
    await this.#call({
      method: "POST",
      path: "/sessoes",
      body: { id, cwd: this.#cwd, companyId },
      actor: id,
    });
  }

  companyId(): Promise<string> {
    this.#companyId ??= this.#wantedCompany
      ? Promise.resolve(this.#wantedCompany)
      : this.#findCompany();
    return this.#companyId;
  }

  async #findCompany(): Promise<string> {
    const query = { cwd: this.#cwd };
    const actor = null;
    const byFolder = await this.#read({ method: "GET", path: "/empresas/resolver", query, actor });
    if (byFolder.ok) return (byFolder.reply.data as Company).id;
    const session = await this.session();
    if (session) return session.companyId;
    const { data, next } = await this.get<Company[]>("/empresas");
    const names = data.map(({ id }) => id).join(", ");
    throw new Stop(EXIT.refused, {
      code: "sem_empresa",
      message: names
        ? `Esta pasta não é de nenhuma empresa. As cadastradas são: ${names}.`
        : "Nenhuma empresa cadastrada.",
      next: names ? "entre na pasta da empresa, ou repita com --empresa chave" : next,
    });
  }

  async session(): Promise<Session | null> {
    const id = this.sessionId;
    if (id === null) return null;
    const path = `/sessoes/${encodeURIComponent(id)}`;
    const found = await this.#read({ method: "GET", path, actor: null });
    return found.ok ? (found.reply.data as Session) : null;
  }

  get<T>(path: string, query: Query = {}): Promise<Reply<T>> {
    return this.#call<T>({ method: "GET", path, query, actor: this.sessionId });
  }

  async read<T>(path: string, query: Query = {}): Promise<Reply<T>> {
    return this.get<T>(path, { ...query, empresa: await this.companyId() });
  }

  async follow<T>(path: string, query: Query = {}): Promise<Reply<T>> {
    const id = this.sessionId;
    if (id !== null && sessionIdSchema.safeParse(id).success && !(await this.session())) {
      await this.#register(id);
    }
    return this.read<T>(path, query);
  }

  async write<T>(
    path: string,
    body?: unknown,
    method: Exclude<Method, "GET"> = "POST",
  ): Promise<Reply<T>> {
    const actor = this.requireSession();
    const query = { empresa: await this.companyId() };
    return this.#call<T>({ method, path, query, body, actor });
  }

  async createCompany<T>(body: unknown): Promise<Reply<T>> {
    const actor = this.requireSession();
    return this.#call<T>({ method: "POST", path: "/empresas", body, actor });
  }
}
