import type { TaskCard } from "@flux/core";
import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { keys } from "../src/api/keys.ts";
import { refreshCards } from "../src/api/tasks.ts";
import { onMainText } from "../src/board/labels.ts";
import { MiddleText } from "../src/ui/MiddleText.tsx";
import { Drawer } from "../src/ui/Overlay.tsx";

const LIST = keys.tasks("loja", "EP-1");
const card = (key: string, version = 1) => ({ key, version }) as TaskCard;
const changed = (...taskKeys: (string | null)[]) =>
  taskKeys.map((taskKey) => ({ epicKey: "EP-1", taskKey }));

function scene(reply: unknown, status = 200) {
  const fetchMock = vi.fn(async (_url: string) => Response.json(reply, { status }));
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient();
  client.setQueryData(LIST, [card("T-1", 3), card("T-2")]);
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const read = () => client.getQueryData<TaskCard[]>(LIST)?.map((c) => `${c.key}v${c.version}`);
  return { client, fetchMock, invalidate, read };
}

afterEach(() => vi.unstubAllGlobals());

test("evento de tarefa lê e troca só aquele cartão", async () => {
  const { client, fetchMock, invalidate, read } = scene([card("T-1", 4)]);
  const untouched = client.getQueryData<TaskCard[]>(LIST)?.[1];
  await refreshCards(client, "loja", changed("T-1", "T-1", null));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[0]).toContain("/epicos/EP-1/tarefas?chave=T-1");
  expect(read()).toEqual(["T-1v4", "T-2v1"]);
  expect(client.getQueryData<TaskCard[]>(LIST)?.[1]).toBe(untouched);
  expect(invalidate).not.toHaveBeenCalled();
});

test("cartão novo entra, o que saiu some e resposta velha não volta atrás", async () => {
  const added = scene([card("T-3")]);
  await refreshCards(added.client, "loja", changed("T-3"));
  expect(added.read()).toEqual(["T-1v3", "T-2v1", "T-3v1"]);
  const removed = scene([]);
  await refreshCards(removed.client, "loja", changed("T-2"));
  expect(removed.read()).toEqual(["T-1v3"]);
  const late = scene([card("T-1", 2)]);
  await refreshCards(late.client, "loja", changed("T-1"));
  expect(late.read()).toEqual(["T-1v3", "T-2v1"]);
});

test("muitas mudanças ou falha de leitura renovam a lista inteira", async () => {
  const many = scene([]);
  await refreshCards(
    many.client,
    "loja",
    changed(...Array.from({ length: 11 }, (_, n) => `T-${n}`)),
  );
  expect(many.fetchMock).not.toHaveBeenCalled();
  expect(many.invalidate).toHaveBeenCalledWith({ queryKey: LIST });
  const failed = scene({ code: "x", message: "Não.", next: "repita." }, 500);
  await refreshCards(failed.client, "loja", changed("T-1"));
  expect(failed.invalidate).toHaveBeenCalledWith({ queryKey: LIST });
  const closed = scene([]);
  await refreshCards(closed.client, "outra", changed("T-1"));
  expect(closed.fetchMock).not.toHaveBeenCalled();
});

test("setas andam na gaveta, menos dentro de campo", () => {
  const onStep = vi.fn();
  render(
    <Drawer title="T-1" onClose={() => {}} onStep={onStep}>
      <input aria-label="Texto" />
    </Drawer>,
  );
  const close = screen.getByRole("button", { name: "Fechar" });
  fireEvent.keyDown(close, { key: "ArrowDown" });
  fireEvent.keyDown(close, { key: "ArrowUp" });
  fireEvent.keyDown(close, { key: "ArrowDown", ctrlKey: true });
  fireEvent.keyDown(screen.getByLabelText("Texto"), { key: "ArrowDown" });
  expect(onStep.mock.calls).toEqual([[1], [-1]]);
});

test("branch longa encolhe no meio e guarda o nome inteiro", () => {
  const { container } = render(<MiddleText text="feat/LE-107-exportar-pedidos" />);
  expect(container.textContent).toBe("feat/LE-107-exportar-pedidos");
  expect(container.querySelector(".truncate")?.textContent).toBe("feat/LE-107-exportar");
});

test("diz se o bug acontece na principal", () => {
  expect(onMainText({ reproduced: "sim", origin: "global" })).toBe("Sim");
  expect(onMainText({ reproduced: "sim", origin: "epico" })).toContain("Não");
  expect(onMainText({ reproduced: "so_codigo", origin: "global" })).toBe("Só visto no código");
  expect(onMainText({ reproduced: "nao_conferido", origin: "epico" })).toBe("Não conferido");
});
