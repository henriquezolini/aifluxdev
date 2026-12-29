import { readFile } from "node:fs/promises";
import type { DocType, DocumentMeta } from "@flux/core";
import type { Page } from "@playwright/test";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  bloco,
  EMPRESA,
  EPICOS,
  EVIDENCIA,
  expect,
  faixa,
  type Painel,
  test,
} from "./semente.ts";

const EPICO = EPICOS.conferir;
const PLANO = new URL("../../server/scripts/exemplos/plano.md", import.meta.url);

test.use({
  viewport: { width: 1440, height: 900 },
  permissions: ["clipboard-read", "clipboard-write"],
});

const indice = (page: Page) => page.getByRole("navigation", { name: "Documentos do épico" });
const principais = (page: Page) => indice(page).getByRole("region", { name: "Principais" });
const arvore = (page: Page) => indice(page).getByRole("tree", { name: "Arquivos do épico" });
const item = (page: Page, name: RegExp) => arvore(page).getByRole("treeitem", { name });
const leitor = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
const sumario = (page: Page) => page.getByRole("navigation", { name: "Sumário" }).last();
const aviso = (page: Page) =>
  leitor(page, "Plano").getByRole("status").filter({ hasText: "versão" });
const colado = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const semRolagemLateral = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth <= clientWidth;
  });

async function achar(painel: Painel, epico: string, type: DocType, title?: string) {
  const { documents } = await painel.epico(epico);
  const found = documents.findLast(
    (documento) => documento.type === type && (!title || documento.title === title),
  );
  if (!found) throw new Error(`${epico} não tem ${title ?? type}`);
  return found;
}

const enderecoDe = ({ id }: DocumentMeta) => `?aba=documentos&documento=${id}`;

async function abrirPlano(page: Page, painel: Painel, ancora = "") {
  await abrirEpico(
    page,
    painel,
    EPICO,
    `${enderecoDe(await achar(painel, EPICO, "plano"))}${ancora}`,
  );
  await expect(
    leitor(page, "Plano").getByRole("heading", { name: "Resumo técnico" }),
  ).toBeAttached();
}

test("1: principais fixos e em ordem, e o resto em árvore fechada", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  await expect(principais(page).getByRole("listitem")).toHaveText([
    /^Plano executivo(Não lido)?$/,
    /^Plano(Não lido)?$/,
    /^Conferência(Não lido)?$/,
    /^Relatório(Não lido)?$/,
    /^Pedido de aprovação não escrito$/,
    /^Roteiro de deploy(Não lido)?$/,
  ]);
  await expect(leitor(page, "Plano executivo")).toContainText("Para a diretoria");
  await expect(principais(page).locator('[aria-current="page"]')).toHaveText("Plano executivo");
  await expect(arvore(page).getByRole("treeitem")).toHaveText([
    "Anexos3",
    "Referências4",
    "Tarefas2",
  ]);
  await expect(indice(page).getByRole("img")).toHaveCount(0);
  await conferirAcessibilidade(page);
  await capturar(page, "10", "ao-abrir");

  await principais(page).getByRole("link", { name: "Conferência" }).click();
  await expect(leitor(page, "Conferência, rodada 2")).toContainText("Pode subir com ressalvas");
  const rodadas = page.getByRole("list", { name: "Rodadas da conferência" });
  await expect(rodadas.getByRole("link")).toHaveText(["Rodada 2", "Rodada 1"]);
  await capturar(page, "10", "conferencia");
  await rodadas.getByRole("link", { name: "Rodada 1" }).click();
  await expect(leitor(page, "Conferência, rodada 1")).toBeVisible();
  await expect(principais(page).locator('[aria-current="page"]')).toContainText("Conferência");

  await abrirEpico(page, painel, EPICOS.executar, "?aba=documentos");
  await expect(
    principais(page).getByRole("listitem").filter({ hasText: "não escrito" }),
  ).toHaveText([/^Conferência/, /^Relatório/, /^Pedido de aprovação/, /^Roteiro de deploy/]);
  await expect(page.getByRole("heading", { name: "Justificativa" })).toBeVisible();
  await capturar(page, "10", "ainda-nao-escrito");
});

test("árvore: teclado abre, percorre e fecha, e a URL revela o ramo", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  const anexos = item(page, /^Anexos/);
  await anexos.focus();
  await page.keyboard.press("ArrowRight");
  await expect(anexos).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  const primeiro = item(page, /^contagem-por-loja/);
  await expect(primeiro).toBeFocused();
  await expect(primeiro).toHaveAttribute("aria-level", "2");
  await page.keyboard.press("Enter");
  await expect(leitor(page, "contagem-por-loja.csv")).toBeVisible();
  await expect(primeiro).toHaveAttribute("aria-selected", "true");
  await primeiro.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(anexos).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(primeiro).toHaveCount(0);
  await page.keyboard.press("End");
  await expect(item(page, /^Tarefas/)).toBeFocused();

  const consulta = await achar(painel, EPICO, "anexo", "consultas-de-conferencia.sql");
  await abrirEpico(page, painel, EPICO, enderecoDe(consulta));
  await expect(item(page, /^Tarefas/)).toHaveAttribute("aria-expanded", "true");
  await expect(item(page, /^consultas-de-conferencia/)).toBeInViewport();
  await expect(anexos).toHaveAttribute("aria-expanded", "false");
  await conferirAcessibilidade(page);
});

test("2: o plano de 600 linhas tem sumário que acompanha e âncora na URL", async ({
  page,
  painel,
}) => {
  await abrirPlano(page, painel);
  await capturar(page, "10", "indice-e-plano");
  await page.setViewportSize({ width: 1920, height: 900 });
  const atual = sumario(page).locator('[aria-current="location"]');
  await expect(atual).toHaveText("Resumo técnico");
  await sumario(page).getByRole("link", { name: "Carga inicial" }).click();
  await expect(page).toHaveURL(/#carga-inicial$/);
  const titulo = page.getByRole("heading", { name: "Carga inicial", exact: true });
  await expect(titulo).toBeInViewport();
  await expect(titulo).toBeFocused();
  await expect(atual).toHaveText("Carga inicial");
  await titulo.hover();
  await page.getByRole("button", { name: "Copiar o link de Carga inicial", exact: true }).click();
  await expect.poll(() => colado(page)).toBe(page.url());
  await conferirAcessibilidade(page);

  await page
    .getByRole("heading", { name: "O que acontece no pior caso" })
    .evaluate((alvo) => alvo.scrollIntoView());
  await expect(atual).toHaveText("O que acontece no pior caso");
  await expect(atual).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .getByRole("heading", { name: "O que acontece no pior caso" })
    .evaluate((alvo) => alvo.scrollIntoView());
  await expect(page.getByRole("button", { name: /^Neste documento/ })).toContainText(
    "O que acontece no pior caso",
  );
  await capturar(page, "10", "plano-no-meio");
  await page.setViewportSize({ width: 1920, height: 900 });

  await page.goto("about:blank");
  await abrirPlano(page, painel, "#navegador-antigo-no-balcao");
  await expect(page.getByRole("heading", { name: "Navegador antigo no balcão" })).toBeInViewport();
  await expect(atual).toHaveText("Navegador antigo no balcão");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(atual).toHaveText("Referências externas");
});

for (const largura of [1920, 1440, 1280]) {
  test(`linha do tempo e documento ocupam o container, a ${largura} px`, async ({
    page,
    painel,
  }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await abrirPlano(page, painel);
    const sobras = await leitor(page, "Plano").evaluate((artigo) => {
      const direita = (alvo: Element | null | undefined) =>
        alvo?.getBoundingClientRect().right ?? Number.NaN;
      const container = document.querySelector('[role="tabpanel"]:not([hidden])');
      const lateral = [...document.querySelectorAll('nav[aria-label="Sumário"]')].at(-1);
      const conteudo = artigo.querySelector("[data-section]")?.parentElement?.parentElement;
      const blocos = [...(conteudo?.children ?? [])].filter((bloco) =>
        bloco.matches("p, ul, ol, section"),
      );
      return {
        linhaDoTempo:
          direita(container) -
          direita(document.querySelector("[data-phase]:last-child > :last-child")),
        documento: direita(container) - Math.max(direita(artigo), direita(lateral)),
        blocos: Math.max(...blocos.map((bloco) => direita(conteudo) - direita(bloco))),
        estouradas: [...artigo.querySelectorAll("th, td")].filter(
          (celula) => celula.scrollWidth > celula.clientWidth + 1,
        ).length,
      };
    });
    expect.soft(Math.abs(sobras.linhaDoTempo)).toBeLessThan(2);
    expect.soft(Math.abs(sobras.documento)).toBeLessThan(2);
    expect.soft(Math.abs(sobras.blocos)).toBeLessThan(2);
    expect.soft(sobras.estouradas).toBe(0);
    expect(await semRolagemLateral(page)).toBe(true);
  });
}

test("documento sem sumário não reserva espaço ao lado", async ({ page, painel }) => {
  await page.goto(`${painel.url}/${EMPRESA}/documentos`);
  const artigo = page.getByRole("article");
  await expect(artigo.locator("[data-section]").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sumário" })).toHaveCount(0);
  const sobra = await artigo.evaluate((alvo) => {
    const container = alvo.closest('[role="tabpanel"]');
    return (container?.clientWidth ?? 0) - alvo.getBoundingClientRect().width;
  });
  expect(Math.abs(sobra)).toBeLessThan(2);
});

for (const largura of [1440, 1024]) {
  test(`3: tabela larga rola no próprio bloco, a ${largura} px`, async ({ page, painel }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await abrirPlano(page, painel, "#quantas-vezes-isso-acontece");
    const tabela = page
      .getByRole("region", { name: "Tabela" })
      .filter({ hasText: "Universitária" });
    const medidas = await tabela.evaluate((bloco) => {
      const primeira = bloco.querySelector("tbody td");
      const antes = primeira?.getBoundingClientRect().left;
      bloco.scrollLeft = 200;
      return {
        rola: bloco.scrollWidth > bloco.clientWidth,
        rolou: bloco.scrollLeft,
        fixa: primeira?.getBoundingClientRect().left === antes,
      };
    });
    expect(medidas).toEqual({ rola: true, rolou: expect.any(Number), fixa: true });
    expect(medidas.rolou).toBeGreaterThan(0);
    expect(await semRolagemLateral(page)).toBe(true);
  });
}

test("4: copiar o bloco de SQL e o documento entrega o texto exato", async ({ page, painel }) => {
  await abrirPlano(page, painel);
  const texto = await readFile(PLANO, "utf8");
  const blocos = [...texto.matchAll(/```sql\n([\s\S]*?)\n```/g)].map(([, sql]) => sql);
  const figuras = page.getByRole("figure", { name: "Código sql" });
  await expect(figuras).toHaveCount(blocos.length);
  await figuras.nth(1).getByRole("button", { name: "Copiar", exact: true }).click();
  await expect(figuras.nth(1).getByRole("button", { name: "Copiado" })).toBeVisible();
  expect(await colado(page)).toBe(blocos[1]);
  await figuras.nth(1).getByRole("button", { name: "Quebrar linhas" }).click();
  await expect(figuras.nth(1).locator("pre")).toHaveCSS("white-space", "pre-wrap");
  await leitor(page, "Plano").getByRole("button", { name: "Copiar texto" }).click();
  await expect.poll(() => colado(page)).toBe(texto);
});

test("5: link abre outro documento no leitor e a chave abre a gaveta", async ({ page, painel }) => {
  await abrirPlano(page, painel);
  const plano = leitor(page, "Plano");
  await plano.getByRole("link", { name: "roteiro de deploy" }).first().click();
  await expect(leitor(page, "Roteiro de deploy")).toBeVisible();
  await expect(page).toHaveURL(/#passo-1-aplicar-a-migracao$/);
  await expect(page.getByRole("heading", { name: "Passo 1: aplicar a migração" })).toBeInViewport();
  await page.goBack();
  await expect(plano).toBeVisible();
  const externo = plano.getByRole("link", { name: /MDN/ });
  await expect(externo).toHaveAttribute("rel", "noopener noreferrer");
  await expect(externo).toHaveAttribute("target", "_blank");
  await expect(plano.getByRole("link", { name: "api/src/pedidos/listar.ts:41" })).toHaveCount(0);
  await expect(plano.locator("code", { hasText: "api/src/pedidos/listar.ts:41" })).toBeVisible();
  await plano.getByRole("link", { name: "T-6", exact: true }).first().click();
  await expect(
    page.getByRole("dialog", { name: "Avisar o balcão quando o saldo muda" }),
  ).toBeVisible();
});

test("6: a versão 1 mostra o aviso e volta para a última", async ({ page, painel }) => {
  await abrirPlano(page, painel);
  const plano = leitor(page, "Plano");
  await plano.getByLabel("Versão", { exact: true }).selectOption("1");
  await expect(aviso(page)).toContainText("Você está lendo a versão 1 de 2.");
  await expect(plano.getByRole("heading", { name: "Desempenho" })).toHaveCount(0);
  await expect(page).toHaveURL(/v=1/);
  await capturar(page, "10", "versao-antiga");
  await plano.getByRole("button", { name: "Ler a versão 2" }).click();
  await expect(plano.getByRole("heading", { name: "Desempenho" })).toBeAttached();
  await expect(aviso(page)).toHaveCount(0);
});

test("7: imagem abre e amplia, csv e sql abrem como texto", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  await item(page, /^Anexos/).click();
  await item(page, /^tela-do-balcao/).click();
  const imagem = leitor(page, "tela-do-balcao.png");
  await imagem.getByTitle("Ampliar").click();
  const ampliada = page.getByRole("dialog", { name: "tela-do-balcao.png" });
  await ampliada.getByRole("button", { name: "Ver no tamanho real" }).click();
  await expect(ampliada.getByRole("img")).toHaveJSProperty("width", 1200);
  await page.keyboard.press("Escape");
  await expect(ampliada).toHaveCount(0);
  await item(page, /^contagem-por-loja/).click();
  await expect(leitor(page, "contagem-por-loja.csv").locator("pre")).toContainText(
    "Estação;5211;12;2026-04-28",
  );
  await capturar(page, "10", "anexo-csv");
  await indice(page).getByRole("searchbox").fill("consultas");
  await item(page, /^consultas-de-conferencia/).click();
  await expect(leitor(page, "consultas-de-conferencia.sql").locator("pre")).toContainText(
    "JOIN saldo_atual a USING (loja_id, produto_id)",
  );
});

test("8: o filtro procura nos dois grupos e abre as pastas", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  const busca = indice(page).getByRole("searchbox", { name: "Filtrar documentos" });
  await busca.fill("conferencia");
  await expect(principais(page).getByRole("listitem")).toHaveText([/^Conferência/]);
  await expect(item(page, /^consultas-de-conferencia/)).toBeVisible();
  await expect(arvore(page).getByRole("treeitem", { expanded: false })).toHaveCount(0);
  await capturar(page, "10", "filtro");
  await busca.fill("não existe");
  await expect(indice(page)).toContainText("Nenhum documento com esse nome.");
  await busca.fill("");
  await expect(arvore(page).getByRole("treeitem", { expanded: true })).toHaveCount(0);
});

test("9: versão nova acende o ponto e avisa quem está lendo", async ({ page, painel }) => {
  await abrirPlano(page, painel);
  const linha = indice(page).getByRole("link", { name: /^Plano(?! executivo)/ });
  await expect(linha.getByText("Não lido")).toHaveCount(0);
  await expect(
    indice(page)
      .getByRole("link", { name: /^Relatório/ })
      .getByText("Não lido"),
  ).toBeAttached();
  const claude = await painel.sessao("escritor-e2e", EPICO, "conferir");
  const content = `${await readFile(PLANO, "utf8")}\n## Seção da versão nova\n\nTexto.\n`;
  await claude("POST", `/epicos/${EPICO}/documentos`, { type: "plano", content });
  const plano = leitor(page, "Plano");
  await expect(aviso(page)).toContainText("Há uma versão mais nova", {
    timeout: 2000,
  });
  await expect(linha.getByText("Não lido")).toBeAttached();
  await expect(plano.getByRole("heading", { name: "Seção da versão nova" })).toHaveCount(0);
  await plano.getByRole("button", { name: "Ler a versão 3" }).click();
  await expect(plano.getByRole("heading", { name: "Seção da versão nova" })).toBeAttached();
  await expect(linha.getByText("Não lido")).toHaveCount(0);
  await page.reload();
  await expect(plano).toBeVisible();
  await expect(linha.getByText("Não lido")).toHaveCount(0);
});

test("11: a impressão leva só o texto", async ({ page, painel }) => {
  await abrirPlano(page, painel);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "Plano", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("button").filter({ hasNot: page.getByRole("img") })).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  const largura = await leitor(page, "Plano").evaluate((texto) => texto.clientWidth);
  expect(largura).toBeGreaterThan(1200);
  await page.emulateMedia({ media: null });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: "print" });
  expect(await semRolagemLateral(page)).toBe(true);
  await capturar(page, "10", "impressao");
});

test("conteúdo não confiável vira texto e nada de fora carrega", async ({ page, painel }) => {
  const claude = await painel.sessao("hostil-e2e", EPICO, "conferir");
  const content = `## Em resumo

<script>window.invadido = 1</script>

<img src="x" onerror="window.invadido = 2">

<iframe src="https://fora.example/quadro"></iframe>

[armadilha](javascript:window.invadido=3) e [dados](data:text/html,oi)

![medidor](https://fora.example/medidor.png)

<!-- comentário secreto --> linha com <b onclick="window.invadido=4">negrito</b> e T-6 e LE-104

## O que foi feito

[fim](#window)

## Como foi testado

Sim.

## O que falta

Nada.
`;
  const { document } = await claude<{ document: DocumentMeta }>(
    "POST",
    `/epicos/${EPICO}/documentos`,
    {
      type: "anexo",
      fileName: "de-fora.md",
      contentBase64: Buffer.from(content).toString("base64"),
    },
  );
  const pedidos: string[] = [];
  page.on("request", (pedido) => pedidos.push(pedido.url()));
  await abrirEpico(page, painel, EPICO, enderecoDe(document));
  const texto = leitor(page, "de-fora.md");
  await expect(texto.getByRole("heading", { name: "O que falta" })).toBeVisible();
  await expect(texto).toContainText("<script>window.invadido = 1</script>");
  await expect(texto).not.toContainText("comentário secreto");
  await expect(texto.locator("script, iframe, img, [onerror], [onclick]")).toHaveCount(0);
  await expect(texto.locator('a[href^="javascript:"], a[href^="data:"]')).toHaveCount(0);
  await expect(texto.getByRole("link", { name: /Imagem externa, não carregada/ })).toHaveAttribute(
    "href",
    "https://fora.example/medidor.png",
  );
  await expect(texto.getByRole("link", { name: "T-6" })).toBeVisible();
  await expect(texto.getByRole("link", { name: /104/ })).toHaveCount(0);
  await texto.getByText("armadilha").click();
  expect(await page.evaluate(() => Reflect.get(window, "invadido"))).toBeUndefined();
  expect(pedidos.filter((url) => !url.startsWith(painel.url))).toEqual([]);
});

test("documento de outro épico não abre aqui", async ({ page, painel }) => {
  const alheio = await achar(painel, EPICOS.subir, "plano");
  await abrirEpico(page, painel, EPICO, enderecoDe(alheio));
  await expect(page.getByText("Documento não encontrado")).toBeVisible();
  await page.goto(`${painel.url}/${EMPRESA}/documentos/${alheio.id}#impacto`);
  await expect(page).toHaveURL(new RegExp(`${EPICOS.subir}\\?aba=documentos&documento=.*#impacto`));
  await expect(page.getByRole("heading", { name: "Impacto", exact: true })).toBeVisible();
});

test("referências: abrir no leitor, ampliar com as setas, editar e remover", async ({
  page,
  painel,
}) => {
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  await item(page, /^Referências/).click();
  await item(page, /^balcao-hoje/).click();
  await leitor(page, "balcao-hoje.png").getByTitle("Ampliar").click();
  await expect(page.getByRole("dialog", { name: "balcao-hoje.png" })).toBeVisible();
  await capturar(page, "10", "referencia-ampliada");
  await page.keyboard.press("ArrowRight");
  const segunda = page.getByRole("dialog", { name: "balcao-pedido.png", exact: true });
  await expect(segunda).toContainText("2 de 2");
  await conferirAcessibilidade(page);
  await page.keyboard.press("Escape");
  await item(page, /^balcao-pedido/).click();
  const pedido = leitor(page, "balcao-pedido.png");
  await capturar(page, "10", "referencia");
  await pedido.getByRole("button", { name: "Editar descrição" }).click();
  await page.getByLabel("O que é isto").fill("O desenho que elas escolheram");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(pedido).toContainText("O desenho que elas escolheram");
  await pedido.getByRole("button", { name: "Remover" }).click();
  await page
    .getByRole("dialog", { name: "Remover balcao-pedido.png?" })
    .getByRole("button", { name: "Remover" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(item(page, /^Referências/)).toHaveText("Referências3");
  await page.getByRole("tab", { name: "Histórico" }).click();
  await expect(page.getByText("balcao-pedido.png removida das referências")).toBeVisible();
});

test("PDF não abre dentro da página", async ({ page, painel }) => {
  const pdf = await achar(painel, EPICO, "referencia", "manual-do-leitor.pdf");
  await abrirEpico(page, painel, EPICO, enderecoDe(pdf));
  const texto = leitor(page, "manual-do-leitor.pdf");
  await expect(texto.getByRole("link", { name: "Abrir em outra aba" })).toBeVisible();
  await expect(page.locator("iframe, embed, object")).toHaveCount(0);
});

test("roteiro em Subir mostra o estado de cada passo", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.subir);
  await bloco(page, "Subida")
    .getByRole("link", { name: /roteiro/i })
    .or(bloco(page, "Subida").getByRole("button", { name: /roteiro/i }))
    .first()
    .click();
  await expect(leitor(page, "Roteiro de deploy")).toBeVisible();
  const passo = (n: number) =>
    page
      .getByRole("heading", { name: new RegExp(`^Passo ${n}:`) })
      .locator("xpath=following-sibling::*[@data-step-state]");
  await expect(passo(1)).toHaveText("Conferido");
  await expect(passo(3)).toHaveText("Por fazer");
  await capturar(page, "10", "roteiro-na-subida");
  await painel.voce("POST", `/epicos/${EPICOS.subir}/passos/3/feito`);
  await expect(passo(3)).toHaveText("Feito, falta o Claude conferir");
  const claude = await painel.sessao("subida-doc", EPICOS.subir, "subir");
  await claude("POST", `/epicos/${EPICOS.subir}/passos/3/conferir`, { evidence: EVIDENCIA });
  await expect(passo(3)).toHaveText("Conferido");
});

test("a faixa e a gaveta da tarefa abrem o leitor", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICO);
  await faixa(page).getByRole("button", { name: "Ler conferência" }).click();
  await expect(leitor(page, "Conferência, rodada 2")).toBeVisible();
  await page.goto(`${painel.url}/${EMPRESA}/epicos/${EPICO}?aba=quadro&tarefa=B-1`);
  await page.getByRole("dialog").getByRole("link", { name: "Roteiro de deploy" }).click();
  await expect(leitor(page, "Roteiro de deploy")).toContainText("Não há migração.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a 1024 px o índice vira a página e o leitor abre por cima", async ({ page, painel }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await abrirEpico(page, painel, EPICO, "?aba=documentos");
  await expect(indice(page)).toBeVisible();
  await expect(page.getByRole("article")).toBeHidden();
  expect(await semRolagemLateral(page)).toBe(true);
  await capturar(page, "10", "indice");
  await indice(page)
    .getByRole("link", { name: /^Plano(?! executivo)/ })
    .click();
  await expect(leitor(page, "Plano")).toBeVisible();
  await expect(indice(page)).toBeHidden();
  await page.getByRole("button", { name: /^Neste documento/ }).click();
  await page
    .getByRole("navigation", { name: "Sumário" })
    .getByRole("link", { name: "Riscos" })
    .click();
  await expect(page.getByRole("heading", { name: "Riscos", exact: true })).toBeInViewport();
  expect(await semRolagemLateral(page)).toBe(true);
  await conferirAcessibilidade(page);
  await capturar(page, "10", "leitor");
  await page.getByRole("link", { name: "Todos os documentos" }).click();
  await expect(indice(page)).toBeVisible();
});
