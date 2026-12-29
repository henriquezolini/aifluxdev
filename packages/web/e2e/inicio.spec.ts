import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { HomeReport } from "@flux/core";
import type { Page } from "@playwright/test";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  abrirInicio,
  bloco,
  conferirFase,
  EMPRESA,
  EPICOS,
  EVIDENCIA,
  expect,
  levarParaRevisado,
  responderTudo,
  test,
} from "./semente.ts";

const SUA_VEZ = "Sua vez";
const TRABALHANDO = "Claude trabalhando";
const PARADO = "Parado, esperando o Claude";
const TERCEIROS = "Esperando terceiros";

test("1: os quatro blocos, na ordem, com as contagens", async ({ page, painel }) => {
  await abrirInicio(page, painel);
  const blocos = page.getByRole("main").locator("section[aria-label]");
  await expect(blocos).toHaveCount(4);
  const nomes = await blocos.evaluateAll((items) => items.map((item) => item.ariaLabel));
  expect(nomes).toEqual([SUA_VEZ, TRABALHANDO, PARADO, TERCEIROS]);
  await expect(bloco(page, SUA_VEZ).locator("[data-code]")).toHaveCount(12);
  await expect(bloco(page, TRABALHANDO).locator("[data-session]")).toHaveCount(1);
  await expect(bloco(page, TRABALHANDO)).toContainText("3 de 5 critérios");
  await expect(bloco(page, PARADO).locator("[data-epic]")).toHaveCount(1);
  await expect(bloco(page, PARADO)).toContainText("/flux:bugs");
  await expect(bloco(page, TERCEIROS).locator("[data-code]")).toHaveCount(1);
  for (const [nome, total] of [
    [SUA_VEZ, 12],
    [TRABALHANDO, 1],
    [PARADO, 1],
    [TERCEIROS, 1],
  ] as const) {
    await expect(bloco(page, nome).getByRole("heading")).toHaveText(`${nome}${total}`);
  }
  await conferirAcessibilidade(page);
  await capturar(page, "08", "inicio");
  await page.getByText("Épicos encerrados").click();
  await expect(page.getByRole("link", { name: EPICOS.encerrado })).toBeVisible();
});

test("2: responder pelo Início tira a linha e registra a decisão", async ({ page, painel }) => {
  await abrirInicio(page, painel);
  await page.evaluate(() => Object.assign(window, { semRecarregar: true }));
  const linha = bloco(page, SUA_VEZ)
    .locator("[data-code]")
    .filter({ hasText: "O que acontece quando a cobrança falha?" });
  await linha.getByRole("button", { name: "Responder" }).click();
  await page.getByRole("button", { name: "Decidir" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Escolha ou escreva");
  await page.getByRole("radio", { name: /Tentar por 3 dias e pausar/ }).check();
  await capturar(page, "08", "responder-pendencia");
  await conferirAcessibilidade(page);
  await page.getByRole("button", { name: "Decidir" }).click();
  await expect(linha).toHaveCount(0);
  expect(await page.evaluate(() => "semRecarregar" in window)).toBe(true);
  await abrirEpico(page, painel, EPICOS.planejar);
  await expect(bloco(page, "Decisões")).toContainText("Tentar por 3 dias e pausar");
});

test("7: o trabalho da sessão muda a tela em até 2 s", async ({ page, painel, context }) => {
  const [ativa] = (await painel.voce<HomeReport>("GET", `/empresas/${EMPRESA}/inicio`))
    .activeSessions;
  const claude = await painel.sessao(ativa?.id ?? "", EPICOS.executar, "executar");
  const tarefa = ativa?.tasks[0]?.key ?? "";
  const epico = await context.newPage();
  await abrirEpico(epico, painel, EPICOS.executar);
  await abrirInicio(page, painel);
  const linha = bloco(page, TRABALHANDO).locator("[data-session]");
  const contagem = (situacao: string) =>
    bloco(epico, "Progresso").locator(`li[data-situation="${situacao}"]`);
  await expect(linha).toContainText("3 de 5 critérios");
  await expect(contagem("em_conferencia")).toContainText("1");

  const rapido = { timeout: 2000 };
  await claude("POST", `/tarefas/${tarefa}/criterio`, { n: 4, evidence: EVIDENCIA });
  await expect(linha).toContainText("4 de 5 critérios", rapido);
  await claude("POST", `/tarefas/${tarefa}/criterio`, { n: 5, evidence: EVIDENCIA });
  await claude("POST", `/tarefas/${tarefa}/entregar`, {
    note: "Pronto",
    noCommitReason: "Só texto",
  });
  await expect(contagem("em_conferencia")).toContainText("2", rapido);
  await expect(contagem("em_andamento")).toHaveCount(0, rapido);
  const { tasks } = await painel.epico(EPICOS.executar);
  const proxima = tasks.find(({ title }) => title === "Texto de ajuda da exportação")?.key ?? "";
  await claude("POST", `/tarefas/${proxima}/assumir`);
  await expect(linha).toContainText(proxima, rapido);
  await expect(contagem("em_andamento")).toContainText("1", rapido);
});

test("8: 16 minutos sem sinal passam o épico para Parado", async ({ page, painel }) => {
  const recuar = (minutos: number) => {
    const banco = new DatabaseSync(join(painel.home, "flux.db"));
    const visto = new Date(Date.now() - minutos * 60_000).toISOString();
    banco.prepare("UPDATE sessions SET last_seen_at = ? WHERE ended_at IS NULL").run(visto);
    banco.close();
  };
  recuar(7.5);
  await abrirInicio(page, painel);
  await expect(bloco(page, TRABALHANDO)).toContainText("Sem sinal há 7 min");
  recuar(16);
  await page.reload();
  const parado = bloco(page, PARADO).locator(`[data-epic="${EPICOS.executar}"]`);
  await expect(parado).toContainText("A conversa parou de responder com T-15 em andamento");
  await expect(parado).toContainText(`/flux:seguir ${EPICOS.executar}`);
  await expect(bloco(page, TRABALHANDO)).toHaveCount(0);
});

async function focarComTab(page: Page, name: RegExp): Promise<void> {
  for (let n = 0; n < 60; n++) {
    await page.keyboard.press("Tab");
    const texto = await page.evaluate(() => document.activeElement?.textContent ?? "");
    if (name.test(texto)) return;
  }
  throw new Error(`Tab não chegou em ${name}`);
}

test("10: aprovar um plano só com o teclado", async ({ page, painel }) => {
  await responderTudo(painel, EPICOS.planejar);
  await levarParaRevisado(painel);
  await abrirInicio(page, painel);
  await focarComTab(page, /^Aprovar plano$/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Aprovar plano" })).toBeVisible();
  await focarComTab(page, /^Aprovar plano$/);
  await page.keyboard.press("Enter");
  await conferirFase(page, "executar", "Em trabalho");
});

test("10e: dependência externa fica em Esperando terceiros", async ({ page, painel }) => {
  await abrirInicio(page, painel);
  const titulo = "Endereço para onde enviar a planilha";
  await expect(bloco(page, SUA_VEZ)).not.toContainText(titulo);
  const terceiros = bloco(page, TERCEIROS);
  await expect(terceiros).toContainText(titulo);
  await terceiros.getByRole("button", { name: "Chegou a resposta" }).click();
  await page.getByLabel("Sua resposta").fill("envio.parceiro.example");
  await page.getByRole("button", { name: "Registrar resposta" }).click();
  await expect(terceiros).toHaveCount(0);
  const { pendencies } = await painel.epico(EPICOS.executar);
  expect(pendencies.find(({ title }) => title === titulo)?.answer).toBe("envio.parceiro.example");
});

test("todas as páginas têm a mesma largura", async ({ page, painel }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  for (const caminho of [
    `${EMPRESA}/bugs`,
    EMPRESA,
    `${EMPRESA}/oraculo`,
    `${EMPRESA}/documentos`,
    `${EMPRESA}/configuracao`,
    `${EMPRESA}/epicos/${EPICOS.executar}`,
    `${EMPRESA}/epicos/novo`,
    "empresas/nova",
    "como-usar",
  ]) {
    await page.goto(`${painel.url}/${caminho}`);
    const conteudo = page.locator("main > header + div");
    await expect
      .poll(async () => (await conteudo.boundingBox())?.width, { message: caminho })
      .toBe(1536);
  }
});
