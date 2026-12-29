import type { Company } from "@flux/core";
import { expect, test } from "@playwright/test";
import { clienteDe, conferirAcessibilidade, criarPasta } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  iniciarServidorCompilado,
  iniciarTelaDeDesenvolvimento,
  type ServidorCompilado,
} from "./servidor.ts";

let servidor: ServidorCompilado;
let tela: Awaited<ReturnType<typeof iniciarTelaDeDesenvolvimento>>;

test.beforeAll(async () => {
  servidor = await iniciarServidorCompilado();
  tela = await iniciarTelaDeDesenvolvimento(servidor.url);
});

test.afterAll(async () => {
  await tela?.parar();
  await servidor?.parar();
});

test("a tela de desenvolvimento grava pelo proxy", async ({ page }) => {
  const pasta = await criarPasta("frota-dev", []);
  await page.goto(`${tela.url}/empresas/nova`);
  await page.getByLabel("Nome", { exact: true }).fill("Frota");
  await page.getByLabel("Pasta no WSL").fill(pasta);
  await page.getByRole("main").getByRole("button", { name: "Cadastrar empresa" }).click();
  await expect(page).toHaveURL(`${tela.url}/frota`);
  await expect(page.getByText("ao vivo")).toBeVisible();
  const api = await clienteDe(servidor);
  expect(await api<Company>("GET", "/empresas/frota")).toMatchObject({ name: "Frota" });
});

test("origem de fora continua recusada, no proxy e no servidor", async () => {
  const token = /"token":"([0-9a-f]+)"/.exec(await (await fetch(servidor.url)).text())?.[1] ?? "";
  const enviar = (base: string, origin: string) =>
    fetch(`${base}/api/empresas`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Flux-Actor": "voce",
        "X-Flux-Token": token,
        Origin: origin,
      },
      body: JSON.stringify({ name: "Invasora", rootPath: "/tmp" }),
    });
  expect((await enviar(tela.url, "http://exemplo.invalid")).status).toBe(403);
  expect((await enviar(servidor.url, "http://exemplo.invalid")).status).toBe(403);
  expect((await enviar(servidor.url, tela.url)).status).toBe(403);
  const pagina = await fetch(tela.url, { headers: { Origin: "http://exemplo.invalid" } });
  expect(pagina.headers.get("access-control-allow-origin")).toBeNull();
});

test("a página de componentes existe só em desenvolvimento", async ({ page }) => {
  await page.goto(`${tela.url}/_ui`);
  await expect(page.getByRole("heading", { name: "Componentes" })).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "07", "ui");
  const { width = 1440 } = page.viewportSize() ?? {};
  const altura = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: altura });
  await capturar(page, "07", "ui-inteira");

  await page.getByRole("button", { name: "Abrir gaveta" }).click();
  const gaveta = page.getByRole("dialog", { name: "T-101" });
  await conferirAcessibilidade(page);
  await page.keyboard.press("Tab");
  await expect(gaveta.getByRole("button", { name: "Fechar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Abrir gaveta" })).toBeFocused();

  await page.goto(`${servidor.url}/_ui`);
  await expect(page.getByRole("heading", { name: "Componentes" })).toHaveCount(0);
});
