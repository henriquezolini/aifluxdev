import type { DocumentMeta, EpicDetail } from "@flux/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";
import { DocumentIndex } from "../src/documents/DocumentIndex.tsx";

const document = (id: string, patch: Partial<DocumentMeta>) =>
  ({
    id,
    companyId: "loja",
    epicKey: "EP-1",
    taskKey: null,
    round: null,
    extension: "md",
    versions: [{ n: 1, actor: { kind: "sistema" }, createdAt: "", bytes: 1 }],
    ...patch,
  }) as DocumentMeta;

const imported = (path: string) =>
  document(path, {
    type: "anexo",
    title: path.split("/").slice(1).join("/"),
    description: `Origem: ${path}`,
  });

const detail = {
  epic: { key: "EP-1", companyId: "loja", track: "completa" },
  documents: [
    document("plano", {
      type: "plano",
      title: "Pedidos: plano completo",
      description: "Fora do padrão. Falta o título.\nOrigem: pedidos/plano.md",
    }),
    imported("pedidos/consultas/por-dia.sql"),
    imported("pedidos/telas/antigas/lista.png"),
  ],
} as unknown as EpicDetail;

const index = (currentId: string) => (
  <MemoryRouter>
    <DocumentIndex detail={detail} currentId={currentId} />
  </MemoryRouter>
);
const rows = () => screen.queryAllByRole("treeitem").map((row) => row.title);

test("principal mostra só o nome do tipo, sem título importado, aviso nem origem", () => {
  render(index("plano"));
  const main = within(screen.getByRole("region", { name: "Principais" }));
  expect(main.getAllByRole("listitem")[1]?.textContent).toBe("PlanoNão lido");
  expect(screen.getByRole("navigation").textContent).not.toMatch(/Origem|Fora do padrão|completo/);
});

test("pastas começam fechadas, o documento aberto revela o ramo e o filtro abre o que achou", () => {
  const { rerender } = render(index("plano"));
  expect(rows()).toEqual(["consultas", "telas"]);
  rerender(index("pedidos/telas/antigas/lista.png"));
  expect(rows()).toEqual(["consultas", "telas", "antigas", "lista.png"]);
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "dia" } });
  expect(rows()).toEqual(["consultas", "por-dia.sql"]);
  fireEvent.click(screen.getByRole("treeitem", { name: /consultas/ }));
  expect(rows()).toEqual(["consultas"]);
  fireEvent.change(search, { target: { value: "" } });
  expect(rows()).toEqual(["consultas", "telas", "antigas", "lista.png"]);
});
