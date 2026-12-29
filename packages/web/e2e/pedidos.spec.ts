import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import { abrirEpico, abrirInicio, bloco, EMPRESA, EPICOS, expect, faixa, test } from "./semente.ts";

const EPICO = EPICOS.planejar;
const reason = "Conferido no plano e na decisão D-1.";

test("pedir pela tela, ler a resposta e aprovar as propostas em lote", async ({ page, painel }) => {
  for (const [title, detail] of [
    ["O recibo leva o telefone?", "O contrato não diz."],
    ["Qual cor do botão?", "A tela do botão saiu do plano."],
    ["Quem avisa o parceiro?", ""],
  ]) {
    await painel.voce("POST", `/epicos/${EPICO}/pendencias`, {
      kind: "pergunta",
      title,
      detail,
      blocks: { scope: "nada" },
    });
  }
  const antes = (await painel.epico(EPICO)).pendencies;
  const [recibo, cor, aviso] = antes.slice(-3).map(({ key }) => key);

  await abrirEpico(page, painel, EPICO);
  await page.getByRole("button", { name: "Pedir ao Claude" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Registrar pedido" }).click();
  await expect(dialogo.getByRole("alert")).toHaveText("Escreva o pedido.");
  await dialogo.getByLabel("O que você quer").fill("Revise as pendências e diga quais ficam.");
  await conferirAcessibilidade(page);
  await capturar(page, "08", "pedir");
  await dialogo.getByRole("button", { name: "Registrar pedido" }).click();
  await expect(dialogo).toContainText("/flux:pedir S-1");
  await capturar(page, "08", "pedido-registrado");
  await dialogo.getByRole("button", { name: "Fechar" }).last().click();
  await expect(bloco(page, "Pedidos")).toContainText("/flux:pedir S-1");

  await abrirInicio(page, painel);
  await expect(bloco(page, "Parado, esperando o Claude")).toContainText("/flux:pedir S-1");

  const claude = await painel.sessao("pedido-e2e", EPICO, "livre");
  await claude("GET", "/empresas/loja-exemplo/ordem?nome=pedir&pedido=S-1");
  await abrirInicio(page, painel);
  await expect(bloco(page, "Claude trabalhando")).toContainText("Revise as pendências");
  await claude("POST", "/pedidos/S-1/responder", {
    answer: "## Conclusão\n\nDas pendências abertas, uma perdeu o sentido e uma já tem resposta.",
    proposals: [
      { pendencyKey: cor, action: "encerrar", reason },
      { pendencyKey: aviso, action: "responder", answer: "O suporte avisa.", reason },
      {
        pendencyKey: recibo,
        action: "reescrever",
        changes: { title: "O recibo mostra o telefone do cliente?", blocks: { scope: "inicio" } },
        reason,
      },
    ],
  });

  const linha = bloco(page, "Sua vez").locator('[data-code="ler_pedido"]');
  await linha.getByRole("link", { name: "Ler resposta" }).click();
  await expect(dialogo).toContainText("uma perdeu o sentido");
  await expect(dialogo.getByRole("button", { name: "Aprovar 3 propostas" })).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "08", "resposta-do-pedido");
  await dialogo.getByRole("checkbox", { name: /Quem avisa o parceiro/ }).uncheck();
  await dialogo.getByRole("button", { name: "Aprovar 2 propostas" }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByText("S-1 concluído", { exact: true })).toBeVisible();

  const depois = (await painel.epico(EPICO)).pendencies;
  const de = (key?: string) => depois.find((item) => item.key === key);
  expect(de(cor)).toMatchObject({ status: "resolvida" });
  expect(de(aviso)).toMatchObject({ status: "aberta" });
  expect(de(recibo)).toMatchObject({ status: "aberta", blocks: { scope: "inicio" } });
  await bloco(page, "Pedidos").getByRole("button", { name: "Reler" }).click();
  await expect(dialogo).toContainText("Não aprovada.");
});

test("resposta sem propostas, e pedido retirado", async ({ page, painel }) => {
  await painel.voce("POST", `/epicos/${EPICO}/pedidos`, { text: "Explique o plano" });
  await painel.voce("POST", `/epicos/${EPICO}/pedidos`, { text: "Outro" });
  const claude = await painel.sessao("pedido-e2e", EPICO, "livre");
  await claude("POST", "/pedidos/S-1/responder", { answer: "O plano tem três partes." });
  await abrirEpico(page, painel, EPICO);
  await expect(faixa(page)).toBeVisible();
  await capturar(page, "08", "epico-com-pedidos");
  await bloco(page, "Pedidos").getByRole("button", { name: "Retirar" }).click();
  await expect(bloco(page, "Pedidos")).toContainText("1 encerrado");
  await bloco(page, "Pedidos").getByRole("button", { name: "Ler resposta" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Concluir pedido" }).click();
  await expect(bloco(page, "Pedidos")).toContainText("2 encerrados");
});

test("épico encerrado não recebe pedido", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.encerrado);
  await expect(page.getByRole("button", { name: "Pedir ao Claude" })).toHaveCount(0);
});

test("bugs globais: pedir, ler os descartes e aprovar em lote", async ({ page, painel }) => {
  const { bugs } = await painel.voce<{ bugs: { key: string; criticality: string }[] }>(
    "GET",
    `/empresas/${EMPRESA}/bugs?limite=500&situacao=a_fazer`,
  );
  const alvo = ["critica", "alta", "media", "baixa"].flatMap((nivel) =>
    bugs.filter(({ criticality }) => criticality === nivel).slice(-3),
  );
  const [primeiro, segundo] = alvo.map(({ key }) => key) as [string, string];
  const situacao = async (key: string) =>
    (await painel.voce<{ status: string }>("GET", `/tarefas/${key}`)).status;

  await page.goto(`${painel.url}/${EMPRESA}/bugs?visao=lista`);
  await page.getByRole("button", { name: "Pedir ao Claude" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("O que você quer").fill("Descarte os bugs do sistema antigo.");
  await conferirAcessibilidade(page);
  await capturar(page, "11", "pedir");
  await dialogo.getByRole("button", { name: "Registrar pedido" }).click();
  await expect(dialogo).toContainText("/flux:pedir S-1");
  await dialogo.getByRole("button", { name: "Fechar" }).last().click();
  await expect(bloco(page, "Pedidos")).toContainText("/flux:pedir S-1");

  const claude = await painel.sessao("pedido-e2e", "EP-0", "livre");
  await claude("GET", `/empresas/${EMPRESA}/ordem?nome=pedir&pedido=S-1`);
  await claude("POST", "/pedidos/S-1/responder", {
    answer: `## Conclusão\n\n${alvo.length} bugs só acontecem no sistema antigo.`,
    discards: alvo.map(({ key }) => ({
      bugKey: key,
      reason: "Só acontece no sistema antigo: a tela não existe no novo.",
    })),
  });
  await expect(bloco(page, "Pedidos")).toContainText("esperando a sua leitura");
  await capturar(page, "11", "com-pedido");

  await abrirInicio(page, painel);
  const linha = bloco(page, "Sua vez").locator('[data-code="ler_pedido"]');
  await linha.getByRole("link", { name: "Ler resposta" }).click();
  await expect(
    dialogo.getByRole("button", { name: `Aprovar ${alvo.length} propostas` }),
  ).toBeVisible();
  await expect(dialogo.locator("[data-proposal]").first()).toHaveAttribute(
    "data-proposal",
    primeiro,
  );
  await conferirAcessibilidade(page);
  await capturar(page, "11", "descartes-do-pedido");
  await dialogo.getByRole("button", { name: "Desmarcar todas" }).click();
  await expect(dialogo.getByRole("button", { name: "Concluir sem aprovar" })).toBeVisible();
  await dialogo.getByRole("button", { name: "Marcar todas" }).click();
  await dialogo.locator(`[data-proposal="${segundo}"]`).getByRole("checkbox").uncheck();
  await dialogo.getByRole("button", { name: `Aprovar ${alvo.length - 1} propostas` }).click();
  await expect(dialogo).toHaveCount(0);
  expect(await situacao(primeiro)).toBe("discarded");
  expect(await situacao(segundo)).toBe("todo");
  await expect(page.locator(`[data-bug="${primeiro}"], [data-task="${primeiro}"]`)).toHaveCount(0);
  await bloco(page, "Pedidos").getByRole("button", { name: "Reler" }).click();
  await expect(dialogo.locator(`[data-proposal="${segundo}"]`)).toContainText("Não aprovada.");
});
