import { epicPath, PHASES_COMPLETA, PHASES_SIMPLES } from "@flux/core";
import { expect, type Page, test } from "@playwright/test";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import { iniciarServidorCompilado, type ServidorCompilado } from "./servidor.ts";

let servidor: ServidorCompilado;

test.beforeAll(async () => {
  servidor = await iniciarServidorCompilado();
});

test.afterAll(() => servidor?.parar());

const ACTORS = { voce: "Você", claude: "Claude", terceiros: "Terceiros" };

test("8: abre pela barra e pela tecla, copia e busca", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(servidor.url);
  await page.getByRole("link", { name: "Como usar" }).click();
  await expect(page).toHaveURL(`${servidor.url}/como-usar`);
  await page.goto(`${servidor.url}/empresas/nova`);
  await page.getByLabel("Nome", { exact: true }).press("?");
  await expect(page).toHaveURL(`${servidor.url}/empresas/nova`);
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("?");
  await expect(page).toHaveURL(`${servidor.url}/como-usar`);

  await conferirAcessibilidade(page);
  await capturar(page, "07", "como-usar");
  const cards = page.getByRole("list", { name: "Atalhos" }).locator("> li");
  await expect(cards).toHaveCount(7);
  await page.locator("#atalhos").evaluate((element) => element.scrollIntoView());
  await capturar(page, "07", "como-usar-atalhos");
  await page
    .locator("#atalho-seguir")
    .getByRole("button", { name: /^Copiar/ })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\/flux:seguir/);

  const search = page.getByRole("searchbox", { name: "Buscar comando" });
  await expect(search).toBeHidden();
  await page.getByText("Comandos flux, para consulta").click();
  await search.fill("entregar");
  await expect(page.locator("#comandos dt").filter({ hasText: "flux entregar" })).toBeVisible();
  await conferirAcessibilidade(page);
});

async function shownPath(page: Page) {
  return page
    .getByRole("list", { name: "Fases do épico" })
    .locator("[data-phase]")
    .evaluateAll((phases) =>
      phases.map((phase) => ({
        phase: phase.getAttribute("data-phase"),
        steps: [...phase.querySelectorAll("[data-code]")].map((step) => ({
          code: step.getAttribute("data-code"),
          actor: step.firstElementChild?.textContent,
        })),
      })),
    );
}

const expectedPath = (phases: readonly string[]) =>
  epicPath(phases).map(({ phase, steps }) => ({
    phase,
    steps: steps.map(({ code, actor }) => ({ code, actor: ACTORS[actor] })),
  }));

test("9: o caminho de um épico nas duas trilhas", async ({ page }) => {
  await page.goto(`${servidor.url}/como-usar`);
  expect(expectedPath(PHASES_COMPLETA)).toHaveLength(6);
  expect(await shownPath(page)).toEqual(expectedPath(PHASES_COMPLETA));
  await expect(page.getByRole("list", { name: "Voltas" }).locator("> li")).toHaveCount(2);
  await page.getByRole("radio", { name: "Trilha simples" }).check();
  expect(expectedPath(PHASES_SIMPLES)).toHaveLength(4);
  expect(await shownPath(page)).toEqual(expectedPath(PHASES_SIMPLES));
});
