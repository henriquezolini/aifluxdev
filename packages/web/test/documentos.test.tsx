import type { DocumentMeta } from "@flux/core";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { matchesAnchor } from "../src/documents/links.ts";
import RichText from "../src/documents/RichText.tsx";
import { isUnread } from "../src/documents/read-marks.ts";
import { type Reading, ReadingProvider } from "../src/documents/reading.ts";

const image = {
  id: "img-1",
  companyId: "loja",
  epicKey: "EP-1",
  title: "tela.png",
  extension: "png",
  type: "anexo",
} as DocumentMeta;

const reading: Reading = {
  companyId: "loja",
  epicKey: "EP-1",
  documents: [image],
  keyLink: (key) => ({ to: `/chave/${key}` }),
  documentLink: ({ id }) => `/doc/${id}`,
  sectionLink: (anchor) => `/aqui#${anchor}`,
  sectionNote: () => null,
  goTo: () => {},
  enlarge: () => {},
};

const show = (text: string) =>
  render(
    <MemoryRouter>
      <ReadingProvider value={reading}>
        <RichText text={text} />
      </ReadingProvider>
    </MemoryRouter>,
  ).container;

const keysIn = (text: string) =>
  [...show(text).querySelectorAll('a[href^="/chave/"]')].map((link) => link.textContent);

afterEach(() => Reflect.deleteProperty(window, "invadido"));

test.each([
  ["script", "<script>window.invadido = 1</script>"],
  ["onerror", '<img src="x" onerror="window.invadido = 1">'],
  ["iframe", '<iframe src="https://fora.example"></iframe>'],
  ["svg", '<svg onload="window.invadido = 1"></svg>'],
  ["no meio da linha", 'texto <b onclick="window.invadido = 1">aqui</b> segue'],
])("HTML do documento não vira elemento: %s", (_name, text) => {
  const found = show(text);
  const hostile = "script, img, iframe, svg, b, [onerror], [onload], [onclick]";
  expect(found.querySelectorAll(hostile)).toHaveLength(0);
  expect(found.textContent).toContain(text);
  expect(Reflect.has(window, "invadido")).toBe(false);
});

test.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,oi", "vbscript:x"])(
  "endereço perigoso não vira link: %s",
  (href) => {
    const found = show(`[clique](${href})`);
    expect(found.querySelector("a")).toBeNull();
    expect(found.textContent).toBe("clique");
  },
);

test("comentário some, e o que está em código fica", () => {
  const found = show("antes <!-- segredo --> depois\n\n<!-- bloco\n\nlongo -->\n\n`<!-- fica -->`");
  expect(found.textContent).not.toMatch(/segredo|longo/);
  expect(found.textContent).toContain("<!-- fica -->");
});

test("caminho do painel da própria empresa vira link; o de outra, não", () => {
  const place = "/loja/bugs?bug=B-1";
  expect(show(`[bug](${place})`).querySelector("a")?.getAttribute("href")).toBe(place);
  expect(show("[bug](/outra/bugs?bug=B-1)").querySelector("a")).toBeNull();
});

test("imagem só carrega se for do épico", () => {
  const own = show("![tela](/api/documentos/img-1/conteudo)").querySelector("img");
  expect(own?.getAttribute("src")).toBe("/api/documentos/img-1/conteudo?empresa=loja&epico=EP-1");
  for (const src of ["https://fora.example/a.png", "//fora.example/a.png", "/api/outra", "a.png"]) {
    expect(show(`![medidor](${src})`).querySelector("img")).toBeNull();
  }
});

test("chave vira link no texto, na tabela e no título", () => {
  expect(keysIn("Veja T-101, (B-45) e P-7 do EP-3.")).toEqual(["T-101", "B-45", "P-7", "EP-3"]);
  expect(keysIn("## T-6: avisar\n\n| a |\n|---|\n| T-7 |")).toEqual(["T-6", "T-7"]);
});

test("chave não vira link em código, em endereço nem dentro de outra palavra", () => {
  expect(keysIn("`T-101`\n\n```sql\n-- T-101\n```\n\n[T-101](https://exemplo.com/T-101)")).toEqual(
    [],
  );
  expect(keysIn("https://exemplo.com/T-101 e feat/T-101-x, LE-104, AT-101, T-101a, T-0")).toEqual(
    [],
  );
});

test("arquivo com linha é código, sem link; hora e porta não são", () => {
  const codes = [
    ...show(
      "Em api/src/listar.ts:41 e web/Produto.tsx:88-90, às 14:22, na porta localhost:3000",
    ).querySelectorAll("code"),
  ].map((code) => code.textContent);
  expect(codes).toEqual(["api/src/listar.ts:41", "web/Produto.tsx:88-90"]);
});

test("âncora aceita acento e o corte antigo, sem confundir seções", () => {
  expect(matchesAnchor("passo-1-aplicar-a-migracao", "Passo 1: aplicar a migração")).toBe(true);
  expect(matchesAnchor("uma-secao-com-titulo-bem-comprido-mesmo", "uma-secao-com-titulo-bem")).toBe(
    true,
  );
  expect(matchesAnchor("riscos-de-rede", "riscos")).toBe(false);
});

test("não lido: versão nova do Claude, e nunca o que você gravou", () => {
  const version = (n: number, kind: string) => ({ n, actor: { kind } });
  const written = (...versions: object[]) => ({ id: "d", versions }) as unknown as DocumentMeta;
  expect(isUnread(written(version(1, "sessao")), {})).toBe(true);
  expect(isUnread(written(version(1, "sessao")), { d: 1 })).toBe(false);
  expect(isUnread(written(version(1, "sessao"), version(2, "sessao")), { d: 1 })).toBe(true);
  expect(isUnread(written(version(1, "voce")), {})).toBe(false);
});
