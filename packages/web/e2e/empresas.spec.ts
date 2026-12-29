import type { Company, DocumentMeta, Epic } from "@flux/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { clienteDe, conferirAcessibilidade, criarPasta } from "./apoio.ts";
import { capturar } from "./captura.ts";
import { iniciarServidorCompilado, type ServidorCompilado } from "./servidor.ts";

let servidor: ServidorCompilado;
let api: Awaited<ReturnType<typeof clienteDe>>;

test.beforeEach(async () => {
  servidor = await iniciarServidorCompilado();
  api = await clienteDe(servidor);
});

test.afterEach(() => servidor?.parar());

const lateral = (page: Page) => page.getByRole("navigation", { name: "Principal" });
const cadastrar = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Cadastrar empresa" });

const criar = (name: string, rootPath: string) =>
  api<{ company: Company }>("POST", "/empresas", { name, rootPath });

test("1: das boas-vindas ao início vazio", async ({ page }) => {
  const pasta = await criarPasta("frota-azul", ["rastreamento-api", "rastreamento-web"]);
  await page.goto(servidor.url);
  await expect(page.getByRole("heading", { level: 2 })).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "07", "boas-vindas");

  await page.getByRole("main").getByRole("link", { name: "Cadastrar empresa" }).click();
  await expect(page).toHaveURL(`${servidor.url}/empresas/nova`);
  await page.getByLabel("Nome", { exact: true }).fill("Frota Azul");
  await expect(page.getByText("Identificador: frota-azul")).toBeVisible();
  await page.getByLabel("Pasta no WSL").fill(pasta);
  await expect(page.getByText("Pasta encontrada: 2 repositórios.")).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "07", "nova-empresa");
  await page.getByText("Trilha e branches").click();
  await page.getByLabel("Branch de épico").fill("{tipo}/x-{codigo}-{slug}");
  await expect(page.getByText("feat/x-TS-0000-avisos-por-central")).toBeVisible();
  await page.getByLabel("Branch de épico").fill("{tipo}/{codigo}-{slug}");
  await conferirAcessibilidade(page);
  await capturar(page, "07", "nova-empresa-ajustes");
  await cadastrar(page).click();

  await expect(page).toHaveURL(`${servidor.url}/frota-azul`);
  await expect(page.getByRole("heading", { name: "Comece o primeiro épico" })).toBeVisible();
  await expect(page.getByText(/plugin do Claude Code não está instalado/)).toBeVisible();
  await expect(lateral(page).getByRole("link", { name: /Bugs globais/ })).toBeVisible();
  await expect(page.getByText("ao vivo")).toBeVisible();
  await page.getByRole("button", { name: "Fechar aviso" }).click();
  await conferirAcessibilidade(page);
  await capturar(page, "07", "inicio-vazio");

  const documentos = await api<DocumentMeta[]>("GET", "/empresas/frota-azul/documentos");
  expect(documentos.map(({ type }) => type).sort()).toEqual([
    "guia-testes",
    "regras",
    "visao-geral",
  ]);
});

test("2: pasta inexistente vira erro no campo", async ({ page }) => {
  await page.goto(`${servidor.url}/empresas/nova`);
  await page.getByLabel("Nome", { exact: true }).fill("Frota");
  await page.getByLabel("Pasta no WSL").fill("/tmp/flux-exemplo/nao-existe");
  await cadastrar(page).click();
  const campo = page.getByLabel("Pasta no WSL");
  await expect(campo).toHaveAttribute("aria-invalid", "true");
  await expect(campo).toBeFocused();
  const recusa = await fetch(`${servidor.url}/api/pastas?caminho=/tmp/flux-exemplo/nao-existe`);
  const { message } = (await recusa.json()) as { message: string };
  await expect(page.getByRole("alert")).toContainText(message);
  await expect(page).toHaveURL(`${servidor.url}/empresas/nova`);
});

test("erro em ajuste recolhido abre a seção e leva o foco ao campo", async ({ page }) => {
  await page.goto(`${servidor.url}/empresas/nova`);
  await page.getByLabel("Nome", { exact: true }).fill("Frota");
  await page.getByLabel("Pasta no WSL").fill(await criarPasta("frota-erro", []));
  const secao = page.getByText("Trilha e branches");
  await secao.click();
  const branch = page.getByLabel("Branch principal");
  await branch.fill("");
  await secao.click();
  await expect(branch).toBeHidden();
  await cadastrar(page).click();
  await expect(branch).toBeFocused();
  await expect(branch).toHaveAttribute("aria-invalid", "true");
  await branch.fill("main");
  await expect(branch).toBeVisible();
});

test("3: a visão geral editada fica gravada", async ({ page }) => {
  await criar("Frota", await criarPasta("frota", []));
  await page.goto(`${servidor.url}/frota/documentos`);
  await conferirAcessibilidade(page);
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Texto, em markdown").fill("# Frota\n\nRastreia **caminhões**.");
  await expect(
    page.getByRole("region", { name: "Pré-visualização" }).getByText("caminhões"),
  ).toBeVisible();
  await conferirAcessibilidade(page);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Versão 2, por você")).toBeVisible();
  await capturar(page, "07", "documentos");

  const documentos = await api<DocumentMeta[]>("GET", "/empresas/frota/documentos");
  const visao = documentos.find(({ type }) => type === "visao-geral");
  expect(await api<string>("GET", `/documentos/${visao?.id}/conteudo?v=2`)).toContain(
    "Rastreia **caminhões**.",
  );
  await page.getByRole("tab", { name: "Guia de testes" }).click();
  await expect(page.getByRole("heading", { name: "Ambiente local" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
});

test("4: o seletor troca a empresa e a URL", async ({ page }) => {
  await criar("Frota", await criarPasta("frota", []));
  await criar("Loja", await criarPasta("loja", []));
  await page.goto(`${servidor.url}/frota/documentos`);
  await page.getByRole("combobox", { name: "Empresa" }).selectOption("Loja");
  await expect(page).toHaveURL(`${servidor.url}/loja/documentos`);
  await expect(page.getByRole("navigation", { name: "Caminho" })).toContainText("Loja");
  await page.goto(servidor.url);
  await expect(page).toHaveURL(`${servidor.url}/loja`);
});

test("6: mudança feita por fora aparece sem recarregar", async ({ page }) => {
  await criar("Frota", await criarPasta("frota", []));
  await page.goto(`${servidor.url}/frota`);
  await expect(page.getByText("ao vivo")).toBeVisible();
  await page.evaluate(() => {
    document.body.dataset.mesma = "sim";
  });
  const { epic } = await api<{ epic: Epic }>("POST", "/empresas/frota/epicos", {
    title: "Avisos por central",
  });
  const item = lateral(page).getByRole("link", { name: /Avisos por central/ });
  await expect(item).toBeVisible({ timeout: 2000 });
  await expect(item).toHaveCSS("animation-name", "changed");
  await expect(item).toHaveAttribute("data-changed", "true");
  await expect(item).not.toHaveAttribute("data-changed", "true", { timeout: 4000 });
  await expect(page.locator("body")).toHaveAttribute("data-mesma", "sim");
  await item.click();
  await expect(page).toHaveURL(`${servidor.url}/frota/epicos/${epic.key}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Avisos por central");
  await conferirAcessibilidade(page);
  await capturar(page, "07", "epico-moldura");
  await page.goto(`${servidor.url}/frota/bugs`);
  await expect(page.getByRole("heading", { name: "Nenhum bug global aberto" })).toBeVisible();
  await conferirAcessibilidade(page);
});

async function tabAte(page: Page, alvo: Locator): Promise<void> {
  await alvo.waitFor();
  for (let passo = 0; passo < 90; passo++) {
    if (await alvo.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("O alvo não foi alcançado com Tab.");
}

test("7: das boas-vindas à configuração salva, só com teclado", async ({ page }) => {
  const pasta = await criarPasta("frota-azul", ["rastreamento-api", "rastreamento-web"]);
  await page.goto(servidor.url);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await tabAte(page, page.getByRole("main").getByRole("link", { name: "Cadastrar empresa" }));
  await page.keyboard.press("Enter");
  await tabAte(page, page.getByLabel("Nome", { exact: true }));
  await page.keyboard.type("Frota Azul");
  await page.keyboard.press("Tab");
  await page.keyboard.type(pasta);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${servidor.url}/frota-azul`);
  await page.keyboard.press("Shift+Tab");
  await tabAte(page, lateral(page).getByRole("link", { name: "Configuração" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 repositórios encontrados")).toBeVisible();
  const porte = page.getByLabel(/Porte e escala/);
  await tabAte(page, porte);
  await page.keyboard.type("cerca de 40 clientes");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  const { scale } = await api<Company>("GET", "/empresas/frota-azul");
  expect(scale).toBe("cerca de 40 clientes");
});

test("configuração: padrão de PR, repositórios, ferramentas e arquivamento", async ({ page }) => {
  await criar(
    "Frota Azul",
    await criarPasta("frota-azul", ["rastreamento-api", "rastreamento-web"]),
  );
  await page.goto(`${servidor.url}/frota-azul/configuracao`);
  await expect(page.getByRole("rowheader", { name: "rastreamento-api" })).toBeVisible();
  await expect(page.getByText(/Atualização manual/)).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "07", "configuracao");
  await page.getByRole("heading", { name: "Commit e PR" }).evaluate((e) => e.scrollIntoView());
  await capturar(page, "07", "configuracao-pr");
  await page
    .getByRole("heading", { name: "Repositórios", exact: true })
    .evaluate((e) => e.scrollIntoView());
  await capturar(page, "07", "configuracao-fim");

  await page.getByRole("button", { name: "Acrescentar seção" }).click();
  await page.keyboard.type("Plano de volta");
  await page.getByRole("button", { name: "Subir a seção Plano de volta" }).click();
  await expect(page.getByRole("region", { name: "Pré-visualização do PR" })).toContainText(
    "## Plano de volta",
  );
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  const { prStandard } = await api<Company>("GET", "/empresas/frota-azul");
  expect(prStandard.requiredSections.at(-2)).toBe("Plano de volta");

  await page.getByRole("button", { name: "Arquivar empresa" }).click();
  const dialogo = page.getByRole("dialog", { name: "Arquivar Frota Azul?" });
  await expect(dialogo).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  await page.getByRole("button", { name: "Arquivar empresa" }).click();
  await dialogo.getByRole("button", { name: "Arquivar empresa" }).click();
  await expect(page.getByRole("heading", { name: /de quem é a vez/ })).toBeVisible();
  expect(await api<Company[]>("GET", "/empresas")).toEqual([]);

  await page.goto(`${servidor.url}/frota-azul/configuracao`);
  await page.getByRole("button", { name: "Restaurar empresa" }).click();
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toBeVisible();
  expect(await api<Company[]>("GET", "/empresas")).toHaveLength(1);
});

test("com o painel reiniciado, a tela já aberta salva sem recarregar", async ({ page }) => {
  await criar("Frota", await criarPasta("frota", []));
  await page.goto(`${servidor.url}/frota/configuracao`);
  await page.evaluate(() => Object.assign(window, { __FLUX__: { token: "0".repeat(64) } }));
  await page.getByText("Trilha e branches").click();
  await page.getByLabel("Trilha padrão").selectOption("simples");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  expect((await api<Company>("GET", "/empresas/frota")).track).toBe("simples");
});

test("barra lateral recolhe e vira gaveta em tela estreita", async ({ page }) => {
  await criar("Frota", await criarPasta("frota", []));
  await page.goto(`${servidor.url}/frota`);
  await page.getByRole("button", { name: "Recolher a barra lateral" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Abrir a barra lateral" })).toBeVisible();
  await expect(lateral(page).getByRole("link", { name: "Configuração" })).toBeVisible();
  await conferirAcessibilidade(page);

  await page.setViewportSize({ width: 800, height: 900 });
  await expect(lateral(page)).toBeHidden();
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  const gaveta = page.getByRole("dialog", { name: "Menu" });
  await gaveta.getByRole("link", { name: "Configuração" }).click();
  await expect(page).toHaveURL(`${servidor.url}/frota/configuracao`);
  await expect(gaveta).toBeHidden();
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra).toBe(0);
});

test("endereço que não existe diz para onde ir", async ({ page }) => {
  await page.goto(`${servidor.url}/nao-existe`);
  await expect(page.getByRole("heading", { name: "Empresa não encontrada" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.goto(`${servidor.url}/a/b/c`);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
});
