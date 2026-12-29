import { CRITICALITIES, CRITICALITY_LABELS, SITUATION_LABELS, SITUATIONS } from "@flux/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { FormattedText } from "../src/documents/FormattedText.tsx";
import { ActorBadge, Badge, CriticalityBadge, SituationBadge, TurnMark } from "../src/ui/Badge.tsx";
import { Button, IconButton } from "../src/ui/Button.tsx";
import { CommandLine } from "../src/ui/CommandLine.tsx";
import { Field, Input, Select, Switch, Textarea } from "../src/ui/Field.tsx";
import { Key } from "../src/ui/Key.tsx";
import { Dialog, Drawer } from "../src/ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../src/ui/Placeholder.tsx";
import { RelativeTime } from "../src/ui/RelativeTime.tsx";
import { Tabs } from "../src/ui/Tabs.tsx";
import { Toaster } from "../src/ui/Toast.tsx";
import { Tooltip } from "../src/ui/Tooltip.tsx";
import { dismissToast, showToast, toastStore } from "../src/ui/toast-store.ts";

const show = (ui: ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

function OverlayCase({ Overlay }: { Overlay: typeof Dialog }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      {isOpen && (
        <Overlay
          title="Aprovar?"
          onClose={() => setOpen(false)}
          footer={<button type="button">Ok</button>}
        >
          Texto
        </Overlay>
      )}
    </>
  );
}

function TabsCase() {
  const [current, setCurrent] = useState("a");
  return (
    <Tabs
      label="Áreas"
      current={current}
      onChange={setCurrent}
      tabs={[
        { id: "a", label: "A", content: "painel a" },
        { id: "b", label: "B", content: "painel b", disabled: true },
        { id: "c", label: "C", content: "painel c" },
      ]}
    />
  );
}

afterEach(() => {
  vi.useRealTimers();
  act(() => {
    for (const { id } of toastStore.read()) dismissToast(id);
  });
});

test("Button: aciona, desabilita e não repete enquanto carrega", () => {
  const onClick = vi.fn();
  const { rerender } = show(<Button onClick={onClick}>Salvar</Button>);
  button("Salvar").focus();
  expect(document.activeElement).toBe(button("Salvar"));
  fireEvent.click(button("Salvar"));
  expect(onClick).toHaveBeenCalledTimes(1);

  rerender(
    <Button loading onClick={onClick}>
      Salvar
    </Button>,
  );
  expect(button("Salvar").getAttribute("aria-busy")).toBe("true");
  fireEvent.click(button("Salvar"));
  expect(onClick).toHaveBeenCalledTimes(1);

  rerender(<Button disabled>Salvar</Button>);
  expect(button("Salvar").disabled).toBe(true);
});

test("IconButton e Tooltip: nome acessível e dica no foco, que Esc fecha", () => {
  show(<IconButton icon={Plus} label="Acrescentar" tooltip />);
  fireEvent.focus(button("Acrescentar"));
  expect(screen.getByRole("tooltip").textContent).toBe("Acrescentar");
  fireEvent.keyDown(button("Acrescentar"), { key: "Escape" });
  expect(screen.queryByRole("tooltip")).toBeNull();
});

test("Tooltip descreve o alvo pelo teclado", () => {
  show(
    <Tooltip text="Explica">
      <button type="button">Alvo</button>
    </Tooltip>,
  );
  fireEvent.focus(button("Alvo"));
  expect(screen.getByRole("tooltip").textContent).toBe("Explica");
  fireEvent.blur(button("Alvo"));
  expect(screen.queryByRole("tooltip")).toBeNull();
});

test("marcas de vez, situação e criticidade sempre têm texto e ícone", () => {
  const { container } = show(
    <>
      <Badge>conversa nova</Badge>
      <ActorBadge turn="voce" />
      <TurnMark turn="claude_parado" />
      {SITUATIONS.map((situation) => (
        <SituationBadge key={situation} situation={situation} />
      ))}
      {CRITICALITIES.map((criticality) => (
        <CriticalityBadge key={criticality} criticality={criticality} />
      ))}
    </>,
  );
  for (const text of [
    "conversa nova",
    "Sua vez",
    "Claude parado",
    ...Object.values(SITUATION_LABELS),
    ...Object.values(CRITICALITY_LABELS),
  ]) {
    expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
  }
  expect(container.querySelectorAll("svg")).toHaveLength(2 + SITUATIONS.length + 1);
  expect(container.querySelectorAll("[data-level]")).toHaveLength(CRITICALITIES.length - 1);
});

test("Key: link, botão ou texto", () => {
  const onClick = vi.fn();
  show(
    <>
      <Key to="/frota/epicos/EP-1">EP-1</Key>
      <Key onClick={onClick}>T-101</Key>
      <Key>P-7</Key>
    </>,
  );
  expect(screen.getByRole("link", { name: "EP-1" }).getAttribute("href")).toBe(
    "/frota/epicos/EP-1",
  );
  fireEvent.click(button("T-101"));
  expect(onClick).toHaveBeenCalled();
  expect(screen.getByText("P-7").tagName).toBe("SPAN");
});

test.each([
  ["Dialog", Dialog],
  ["Drawer", Drawer],
] as const)("%s: prende o foco, fecha com Esc e devolve o foco", (_name, Overlay) => {
  show(<OverlayCase Overlay={Overlay} />);
  button("Abrir").focus();
  fireEvent.click(button("Abrir"));
  const dialog = screen.getByRole("dialog", { name: "Aprovar?" });
  button("Ok").focus();
  fireEvent.keyDown(button("Ok"), { key: "Tab" });
  expect(document.activeElement).toBe(button("Fechar"));
  fireEvent.keyDown(button("Fechar"), { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(button("Ok"));
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(button("Abrir"));
});

test("Tabs: setas, Home e End pulam a desligada", () => {
  show(<TabsCase />);
  const press = (key: string) => {
    if (document.activeElement) fireEvent.keyDown(document.activeElement, { key });
  };
  const selected = () => screen.getByRole("tab", { selected: true }).textContent;
  screen.getByRole("tab", { name: "A" }).focus();
  press("ArrowRight");
  expect(selected()).toBe("C");
  expect(document.activeElement?.textContent).toBe("C");
  press("ArrowRight");
  expect(selected()).toBe("A");
  press("End");
  expect(screen.getByRole("tabpanel", { name: "C" }).textContent).toBe("painel c");
  press("Home");
  expect(selected()).toBe("A");
});

test("Field liga rótulo, ajuda e erro ao controle", () => {
  show(
    <>
      <Field label="Pasta" hint="Caminho completo." error="A pasta não existe.">
        <Input defaultValue="/nada" />
      </Field>
      <Field label="Regras">
        <Textarea disabled />
      </Field>
      <Field label="Trilha">
        <Select>
          <option>Completa</option>
        </Select>
      </Field>
    </>,
  );
  const input = screen.getByLabelText("Pasta");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const described = (input.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  expect(described).toEqual(["Caminho completo.", "A pasta não existe."]);
  expect(screen.getByLabelText<HTMLTextAreaElement>("Regras").disabled).toBe(true);
  expect(screen.getByRole("combobox", { name: "Trilha" })).toBeTruthy();
});

test("Switch liga e desliga", () => {
  const onChange = vi.fn();
  show(<Switch label="Exigir código" hint="Explica" checked={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Exigir código" }));
  expect(onChange).toHaveBeenCalledWith(true);
});

test("CommandLine copia a linha e diz que é conversa nova", async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  show(<CommandLine command="/flux:seguir EP-3" newConversation />);
  expect(screen.getByText("Conversa nova")).toBeTruthy();
  await act(async () => {
    fireEvent.click(button("Copiar /flux:seguir EP-3"));
  });
  expect(writeText).toHaveBeenCalledWith("/flux:seguir EP-3");
  expect(screen.getByText("Copiado")).toBeTruthy();
});

test("Toast: erro fica com o próximo passo; sucesso some sozinho", () => {
  vi.useFakeTimers();
  show(<Toaster />);
  act(() => {
    showToast({ kind: "error", message: "Não pode.", next: "responda P-7." });
    showToast({ kind: "error", message: "Não pode.", next: "responda P-7." });
    showToast({ kind: "success", message: "Salvo" });
  });
  expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([
    "Não pode.Próximo: responda P-7.",
  ]);
  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(screen.queryByText("Salvo")).toBeNull();
  fireEvent.click(button("Fechar aviso"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("RelativeTime atualiza sozinho e guarda a data inteira", () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 14, 34) });
  show(<RelativeTime at={new Date(2026, 11, 28, 14, 30).toISOString()} />);
  expect(screen.getByText("há 4 min").title).toBe("28/12/2026 14:30");
  act(() => {
    vi.advanceTimersByTime(60_000);
  });
  expect(screen.getByText("há 5 min")).toBeTruthy();
});

test("EmptyState e Skeleton", () => {
  show(
    <>
      <EmptyState title="Nada aqui" action={<Button>Criar</Button>}>
        Explica
      </EmptyState>
      <Skeleton label="Lendo" />
    </>,
  );
  expect(screen.getByRole("heading", { name: "Nada aqui" })).toBeTruthy();
  expect(button("Criar")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("Lendo");
});

test("texto formatado: a citação guarda as linhas escritas", async () => {
  const { container } = show(
    <FormattedText text={"Pedido:\n> Criar a **API**\n> com testes\n\nFim"} keepsLines />,
  );
  await screen.findByText("API");
  expect(container.querySelector("blockquote")?.textContent?.trim()).toBe(
    "Criar a API\ncom testes",
  );
  expect(container.querySelector("[data-lines]")).toBeTruthy();
});

test("texto formatado: tabela e lista aninhada, sem comentário, html ou link perigoso", async () => {
  const { container } = show(
    <FormattedText
      text={[
        "# Título",
        "",
        "<!-- modelo -->",
        "",
        "- a",
        "  - b",
        "",
        "| Campo | Muda |",
        "|---|---|",
        "| `nome` | sim |",
        "",
        "```",
        "<b>1</b>",
        "```",
        "",
        "<img src=x onerror=alert(1)> [ruim](javascript:alert(1)) [bom](https://example.com)",
      ].join("\n")}
    />,
  );
  expect(await screen.findByRole("heading", { name: "Título" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Copiar o link/ })).toBeNull();
  expect(container.querySelector("li li")?.textContent).toBe("b");
  expect(screen.getByRole("columnheader", { name: "Muda" })).toBeTruthy();
  expect(container.querySelector("pre")?.textContent).toBe("<b>1</b>");
  expect(container.querySelector("img, b")).toBeNull();
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://example.com",
  ]);
  expect(container.textContent).not.toContain("modelo");
});
