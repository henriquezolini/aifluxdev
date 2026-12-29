import { type LiveEvent, PHASES_COMPLETA, prSections } from "@flux/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, api } from "../src/api/client.ts";
import { affectedBy, keys } from "../src/api/keys.ts";
import { useLive } from "../src/api/live.tsx";
import { applyOracleLive } from "../src/api/oracle.ts";
import { createQueryClient } from "../src/api/query-client.ts";
import { changesOf, EMPTY_DRAFT, errorOnField, problemsOf } from "../src/companies/draft.ts";
import { formatRelative } from "../src/lib/format.ts";
import { EpicPath } from "../src/pages/HowToPage.tsx";
import { toastStore } from "../src/ui/toast-store.ts";

const event = (patch: Partial<LiveEvent>) =>
  ({ epicKey: null, taskKey: null, ...patch }) as LiveEvent;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("cliente manda autor e token e transforma a recusa em erro", async () => {
  window.__FLUX__ = { token: "abc" };
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: 1 }));
  vi.stubGlobal("fetch", fetchMock);
  await api.post("/empresas", { name: "A" });
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe("/api/empresas");
  expect(init?.headers).toMatchObject({ "X-Flux-Actor": "voce", "X-Flux-Token": "abc" });

  fetchMock.mockResolvedValueOnce(
    Response.json({ code: "x", message: "Não.", next: "faça y." }, { status: 409 }),
  );
  await expect(api.get("/a")).rejects.toMatchObject({
    code: "x",
    message: "Não.",
    next: "faça y.",
  });
  fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
  await expect(api.get("/a")).rejects.toMatchObject({ code: "resposta_invalida" });
  fetchMock.mockRejectedValueOnce(new TypeError("rede"));
  await expect(api.get("/a")).rejects.toMatchObject({ code: "sem_servidor" });
});

test("painel reiniciado: a tela aberta pega o token novo e repete uma vez", async () => {
  window.__FLUX__ = { token: "a1" };
  const refusal = () =>
    Response.json(
      { code: "token_invalido", message: "Outra tela.", next: "recarregue." },
      { status: 403 },
    );
  const page = (token: string) =>
    new Response(`<head><script>window.__FLUX__={"token":"${token}"}</script></head>`);
  const sent: [string, unknown][] = [];
  const answers = [refusal(), page("b2"), Response.json({ ok: 1 })];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push([url, (init?.headers as Record<string, string> | undefined)?.["X-Flux-Token"]]);
    return answers.shift();
  });
  await expect(api.patch("/empresas/a", { track: "simples" })).resolves.toEqual({ ok: 1 });
  expect(sent).toEqual([
    ["/api/empresas/a", "a1"],
    ["/", undefined],
    ["/api/empresas/a", "b2"],
  ]);

  answers.push(refusal(), page("c3"), refusal());
  await expect(api.patch("/empresas/a", {})).rejects.toMatchObject({ code: "token_invalido" });
  answers.push(refusal(), new Response("sem token"));
  await expect(api.patch("/empresas/a", {})).rejects.toMatchObject({ code: "token_invalido" });
  expect(answers).toHaveLength(0);
});

test("erro de consulta vira aviso, salvo quando a tela trata", async () => {
  const client = createQueryClient();
  const queryFn = () =>
    Promise.reject(new ApiError({ code: "x", message: "Falhou.", next: "repita." }));
  await client.fetchQuery({ queryKey: ["a"], queryFn, meta: { silent: true } }).catch(() => {});
  expect(toastStore.read()).toHaveLength(0);
  await client.fetchQuery({ queryKey: ["b"], queryFn }).catch(() => {});
  expect(toastStore.read()).toMatchObject([{ message: "Falhou.", next: "repita." }]);
});

test("evento invalida só o que toca", () => {
  const names = (patch: Partial<LiveEvent>) =>
    affectedBy("frota", event(patch)).map(({ queryKey }) => queryKey);
  expect(names({ epicKey: "EP-1", taskKey: "T-101" })).toContainEqual(keys.task("frota", "T-101"));
  expect(names({ epicKey: "EP-1" })).toContainEqual(keys.epic("frota", "EP-1"));
  expect(names({ epicKey: "EP-1" })).not.toContainEqual(keys.companies);
  expect(names({})).toContainEqual(keys.companies);
});

test("oráculo ao vivo: o andamento entra na conversa aberta e o fim pede nova leitura", () => {
  const client = new QueryClient();
  const key = keys.oracleConversation("frota", "c1");
  const progress = { text: "Oi", activity: "Escrevendo", trail: [], filesRead: 1 };
  client.setQueryData(key, { conversation: { status: "analisando" }, progress: null });
  applyOracleLive(client, "frota", { conversationId: "c1", progress });
  expect(client.getQueryData(key)).toMatchObject({ progress });
  client.setQueryData(key, { conversation: { status: "parada" }, progress: null });
  applyOracleLive(client, "frota", { conversationId: "c1", progress });
  expect(client.getQueryData(key)).toMatchObject({ progress: null });
  applyOracleLive(client, "frota", { conversationId: "c1", progress: null });
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(affectedBy("frota", { type: "oraculo_parado", epicKey: null, taskKey: null })).toEqual([
    { queryKey: keys.oracle("frota") },
  ]);
});

class FakeEventSource {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  readyState = 1;
  onopen = () => {};
  onerror = () => {};
  onmessage = (_event: { data: string }) => {};
  close = vi.fn();
  addEventListener = vi.fn();
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeEventSource.opened.push(this);
  }
}

beforeEach(() => {
  FakeEventSource.opened = [];
});

test("useLive: uma conexão, eventos juntos, destaque de 2 s e nova leitura ao voltar", () => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => useLive("frota"), { wrapper });
  const [source] = FakeEventSource.opened;
  if (!source) throw new Error("sem conexão");
  expect(source.url).toBe("/api/eventos/stream?empresa=frota");
  act(() => source.onopen());
  expect(result.current.status).toBe("ao_vivo");
  expect(invalidate).not.toHaveBeenCalled();

  act(() => {
    for (let count = 0; count < 5; count++) {
      source.onmessage({ data: JSON.stringify(event({ epicKey: "EP-1" })) });
    }
    vi.advanceTimersByTime(100);
  });
  expect(invalidate).toHaveBeenCalledTimes(3);
  expect(result.current.changed.has("EP-1")).toBe(true);
  act(() => {
    vi.advanceTimersByTime(2000);
  });
  expect(result.current.changed.size).toBe(0);

  act(() => source.onerror());
  expect(result.current.status).toBe("reconectando");
  act(() => source.onopen());
  expect(invalidate).toHaveBeenLastCalledWith({ queryKey: keys.company("frota") });

  source.readyState = FakeEventSource.CLOSED;
  act(() => {
    source.onerror();
    vi.advanceTimersByTime(3000);
  });
  expect(FakeEventSource.opened).toHaveLength(2);
  unmount();
  expect(FakeEventSource.opened[1]?.close).toHaveBeenCalled();
});

test("formulário da empresa: problemas por campo e só o que mudou", () => {
  expect(problemsOf(EMPTY_DRAFT)).toEqual({
    name: "Preencha este campo.",
    rootPath: "Preencha este campo.",
  });
  const draft = { ...EMPTY_DRAFT, name: "Frota", rootPath: "/f" };
  expect(problemsOf(draft)).toEqual({});
  expect(problemsOf({ ...draft, branchPatternEpic: "" })).toHaveProperty("branchPatternEpic");
  expect(
    problemsOf({
      ...draft,
      prStandard: { ...draft.prStandard, requiredSections: ["Risco", "Risco"] },
    }),
  ).toHaveProperty("prStandard");
  expect(prSections(draft).sections).toHaveLength(draft.prStandard.requiredSections.length);

  const company = { ...draft, id: "frota", archivedAt: null };
  expect(changesOf(company, draft)).toEqual({});
  expect(changesOf(company, { ...draft, scale: "grande", overview: "x" })).toEqual({
    scale: "grande",
  });
});

test("recusa do servidor vai para o campo dela", () => {
  const refusal = { message: "A pasta não existe.", next: "crie a pasta." };
  expect(errorOnField({ code: "pasta_inexistente", ...refusal })).toEqual({
    rootPath: "A pasta não existe. Crie a pasta.",
  });
  expect(errorOnField({ code: "empresa_ja_existe", ...refusal })).toHaveProperty("name");
  expect(errorOnField({ code: "outro", ...refusal })).toBeNull();
});

test("tempo relativo", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const ago = (ms: number) => formatRelative(new Date(now - ms).toISOString(), now);
  expect(ago(20_000)).toBe("agora");
  expect(ago(4 * 60_000)).toBe("há 4 min");
  expect(ago(3 * 3_600_000)).toBe("há 3 h");
  expect(ago(86_400_000)).toBe("há 1 dia");
  expect(ago(40 * 86_400_000)).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/);
});

test("uma fase nova na lista aparece no caminho do épico", () => {
  render(<EpicPath phases={[...PHASES_COMPLETA, "auditar"]} />);
  const phases = screen.getByRole("list", { name: "Fases do épico" });
  expect(phases.querySelectorAll("[data-phase]")).toHaveLength(7);
  expect(phases.querySelector('[data-phase="auditar"]')?.textContent).toMatch(/auditar/i);
});
