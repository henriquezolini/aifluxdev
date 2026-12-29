import { createHash } from "node:crypto";
import type { DocumentMeta } from "@flux/core";
import type { Page } from "@playwright/test";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  abrirInicio,
  conferirFase,
  EMPRESA,
  EPICOS,
  expect,
  faixa,
  test,
} from "./semente.ts";

const resumo = (dados: Uint8Array) => createHash("sha256").update(dados).digest("hex");
const arquivos = (page: Page) => page.getByLabel("Arquivos de referência");
const escolhidos = (page: Page) =>
  page.getByRole("list", { name: "Arquivos escolhidos" }).getByRole("listitem");
const criar = (page: Page) => page.getByRole("button", { name: "Criar épico" });

test("11: criar um épico com três referências", async ({ page, painel }) => {
  await abrirInicio(page, painel);
  const png = await page.screenshot({ clip: { x: 288, y: 100, width: 640, height: 480 } });
  const enviados = [
    { name: "tela-atual.png", mimeType: "image/png", buffer: png },
    { name: "contrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nfim\n") },
    { name: "combinado.md", mimeType: "text/markdown", buffer: Buffer.from("# Já combinado\n") },
  ];
  await page.getByRole("main").getByRole("link", { name: "Novo épico" }).click();
  await expect(page).toHaveURL(`${painel.url}/${EMPRESA}/epicos/novo`);
  await page.getByLabel("Título").fill("Vale-presente");
  await page.getByLabel("O que você quer").fill("Vender vale-presente no site.\n\n- só pelo site");
  await page.getByRole("button", { name: "Ver como fica" }).click();
  await expect(page.getByRole("region", { name: "Como vai ficar" }).locator("li")).toHaveText(
    "só pelo site",
  );
  await page.getByRole("button", { name: "Voltar a escrever" }).click();
  await arquivos(page).setInputFiles(enviados);
  await expect(escolhidos(page)).toHaveCount(3);
  await page.getByLabel("O que é tela-atual.png").fill("Tela atual de vendas");
  await conferirAcessibilidade(page);
  await capturar(page, "08", "novo-epico");
  await escolhidos(page)
    .last()
    .evaluate((item) => item.scrollIntoView({ block: "center" }));
  await capturar(page, "08", "novo-epico-referencias");
  await criar(page).click();
  await expect(page).toHaveURL(/\/epicos\/EP-6$/);
  await conferirFase(page, "planejar", "Em trabalho");
  await expect(faixa(page)).toHaveAttribute("data-turn", "claude_parado");
  await expect(faixa(page)).toContainText("/flux:seguir EP-6");

  const documentos = await painel.voce<DocumentMeta[]>("GET", "/epicos/EP-6/documentos");
  expect(documentos.map(({ type }) => type)).toEqual(["referencia", "referencia", "referencia"]);
  for (const { name, buffer } of enviados) {
    const documento = documentos.find(({ title }) => title === name);
    expect(documento?.description).toBe(name === "tela-atual.png" ? "Tela atual de vendas" : "");
    const resposta = await fetch(`${painel.url}/api/documentos/${documento?.id}/conteudo`);
    expect(resumo(new Uint8Array(await resposta.arrayBuffer()))).toBe(resumo(buffer));
  }
});

test("12: colar imagem, recusar formato e tamanho, exigir título", async ({
  page,
  painel,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${painel.url}/${EMPRESA}/epicos/novo`);
  await page.getByLabel("O que você quer").fill("Qualquer coisa");
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 200, height: 200 } });
  await page.evaluate(async (dados) => {
    const blob = await (await fetch(`data:image/png;base64,${dados}`)).blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  }, png.toString("base64"));
  await page.keyboard.press("Control+V");
  await expect(page.getByAltText("Miniatura de imagem-colada-1.png")).toBeVisible();

  const recusa = page.getByRole("alert");
  await arquivos(page).setInputFiles({
    name: "demo.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("video"),
  });
  await expect(recusa).toContainText("demo.mp4 não pode ser referência. Formatos aceitos: png");
  await arquivos(page).setInputFiles({
    name: "grande.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(26 * 1024 * 1024),
  });
  await expect(recusa).toContainText("grande.png passa do limite de 25 MB");
  await expect(escolhidos(page)).toHaveCount(1);

  await criar(page).click();
  await expect(page.getByLabel("Título")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(`${painel.url}/${EMPRESA}/epicos/novo`);

  await arquivos(page).setInputFiles({
    name: "falsa.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("não é pdf"),
  });
  await page.getByLabel("Título").fill("Vale-presente");
  await criar(page).click();
  await expect(page.getByText("O conteúdo de falsa.pdf não é")).toBeVisible();
  await expect(escolhidos(page).filter({ hasText: "falsa.pdf" })).toContainText("Este falhou");
  await expect(page.getByLabel("O que você quer")).toHaveValue("Qualquer coisa");
  expect(await painel.voce<unknown[]>("GET", `/empresas/${EMPRESA}/epicos`)).toHaveLength(6);
  await page.getByRole("button", { name: "Remover falsa.pdf" }).click();
  await criar(page).click();
  await expect(page).toHaveURL(/\/epicos\/EP-6$/);
});

test("13: referência nova perde a marca quando a ordem é entregue", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.planejar);
  await page.getByRole("tab", { name: "Documentos" }).click();
  await expect(page).toHaveURL(/aba=documentos/);
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 200, height: 200 } });
  await page.getByRole("button", { name: "Enviar referência" }).click();
  await arquivos(page).setInputFiles({
    name: "prototipo.png",
    mimeType: "image/png",
    buffer: png,
  });
  await page.getByLabel("O que é prototipo.png").fill("Protótipo da tela");
  await conferirAcessibilidade(page);
  await page.getByRole("dialog").getByRole("button", { name: "Enviar", exact: true }).click();
  await page.getByRole("treeitem", { name: /^Referências/ }).click();
  await page.getByRole("treeitem", { name: /^prototipo/ }).click();
  const imagem = page.getByRole("article", { name: "prototipo.png" });
  await expect(imagem).toContainText("Protótipo da tela");
  await expect(imagem.getByText("nova", { exact: true })).toBeVisible();
  await painel.voce("POST", `/epicos/${EPICOS.planejar}/fase/pedir-revisao`);
  const claude = await painel.sessao("leitor-e2e", EPICOS.planejar, "planejar");
  await claude("GET", `/epicos/${EPICOS.planejar}/ordem`);
  await page.reload();
  await expect(imagem).toContainText("Protótipo da tela");
  await expect(imagem.getByText("nova", { exact: true })).toHaveCount(0);
});
