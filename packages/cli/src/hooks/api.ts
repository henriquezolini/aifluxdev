import type { Company, Epic, Missing, Pendency, Session, Task } from "@flux/core";
import { type Environment, isListening, urlOf } from "../panel.ts";
import type { HookInput } from "./input.ts";

export type SessionContext = {
  session: Session;
  company: Company;
  epic: Epic | null;
  tasks: Task[];
  pendencies: Pendency[];
  missing: Missing[] | null;
};
export type Place = { company: Company; context: SessionContext | null };

export class HookApi {
  readonly #url: string;
  readonly #sessionId: string;
  readonly #deadline: AbortSignal;
  #isUp: Promise<boolean> | undefined;

  constructor(env: Environment, sessionId: string, limitMs: number) {
    this.#url = urlOf(env);
    this.#sessionId = sessionId;
    this.#deadline = AbortSignal.timeout(limitMs);
  }

  async #call<T>(path: string, init: RequestInit = {}): Promise<T | null> {
    this.#isUp ??= isListening(new URL(this.#url));
    if (!(await this.#isUp)) return null;
    try {
      const response = await fetch(`${this.#url}/api${path}`, { signal: this.#deadline, ...init });
      return response.ok ? ((await response.json()) as T) : null;
    } catch {
      return null;
    }
  }

  get #actor() {
    return { "X-Flux-Actor": `sessao:${this.#sessionId}` };
  }

  get<T>(path: string): Promise<T | null> {
    return this.#call<T>(path);
  }

  post<T>(path: string, body: unknown = {}): Promise<T | null> {
    return this.#call<T>(path, {
      method: "POST",
      headers: { ...this.#actor, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  context(): Promise<SessionContext | null> {
    const path = `/sessoes/${this.#sessionId}/contexto`;
    return this.#call<SessionContext>(path, { headers: this.#actor });
  }

  async place({ cwd }: HookInput): Promise<Place | null> {
    const context = await this.context();
    if (context) return { company: context.company, context };
    const company = await this.companyOf(cwd);
    return company && { company, context: null };
  }

  companyOf(cwd: string): Promise<Company | null> {
    return this.get<Company>(`/empresas/resolver?${new URLSearchParams({ cwd })}`);
  }
}
