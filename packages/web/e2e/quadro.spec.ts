import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PullRequest, Task, TaskCard } from "@flux/core";
import type { Locator, Page } from "@playwright/test";
import { type Api, conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import { abrirEpico, EPICOS, EVIDENCIA, expect, faixa, type Painel, test } from "./semente.ts";

const EPICO = EPICOS.executar;
const A_FAZER = ["T-17", "T-18", "B-2", "B-3"];
const CONFERIDAS = ["T-12", "T-13"];

const coluna = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const cartao = (dentro: Page | Locator, key: string) => dentro.locator(`[data-task="${key}"]`);
const gaveta = (page: Page) => page.getByRole("dialog").first();
const chaves = (dentro: Page | Locator) =>
  dentro.locator("[data-task]").evaluateAll((all) => all.map((one) => one.dataset.task));
const abrirQuadro = async (page: Page, painel: Painel, busca = "") => {
  await abrirEpico(page, painel, EPICO, `?aba=quadro${busca}`);
  await expect(coluna(page, "A fazer")).toBeVisible();
};
const tarefa = ({ voce }: Painel, key: string) => voce<Task>("GET", `/tarefas/${key}`);

async function concluir(sessao: Api, key: string): Promise<void> {
  const { task } = await sessao<{ task: Task }>("POST", `/tarefas/${key}/assumir`, {});
  for (const { n } of task.criteria) {
    await sessao("POST", `/tarefas/${key}/criterio`, { n, evidence: EVIDENCIA });
  }
  await sessao("POST", `/tarefas/${key}/entregar`, {
    note: "Nome do cliente na primeira coluna, com teste.",
    noCommitReason: "Só configuração",
  });
}

const conferir = (sessao: Api, key: string) =>
  sessao("POST", `/tarefas/${key}/conferir`, { result: "aprovar", evidence: EVIDENCIA });

test("1: as 12 tarefas nas colunas certas, com as contagens", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  const esperado = {
    "A fazer": A_FAZER,
    "Em andamento": ["T-15"],
    Bloqueado: ["T-16"],
    "Aguardando conferência": ["T-14"],
    Conferido: CONFERIDAS.toReversed(),
    "Pronto para PR": ["T-11", "T-10", "T-9"],
  };
  for (const [nome, lista] of Object.entries(esperado)) {
    expect(await chaves(coluna(page, nome)), nome).toEqual(lista);
    await expect(coluna(page, nome).locator("[data-count]")).toHaveText(String(lista.length));
  }
  for (const vazia of ["PR aberto", "Aguardando deploy", "Concluído"]) {
    await expect(coluna(page, vazia).locator("[data-count]")).toHaveText("0");
    expect((await coluna(page, vazia).boundingBox())?.width).toBeLessThan(50);
  }
  await expect(cartao(page, "T-17")).toContainText("Próxima do Claude");
  await expect(cartao(page, "T-15")).toContainText("Claude 9d1f4c2e");
  await expect(cartao(page, "T-16")).toContainText("P-2 espera terceiros");
  await expect(cartao(page, "T-14")).toContainText("Falta outra conversa conferir");
  await expect(cartao(page, "B-2")).toContainText("Impede a entrega");
  await conferirAcessibilidade(page);
  await capturar(page, "09", "quadro");
});

test("2: o trabalho das sessões move o cartão em até 2 s", async ({ page, painel }) => {
  const executora = await painel.sessao("executora-e2e", EPICO, "executar");
  await abrirQuadro(page, painel);
  const pedidos: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(`/epicos/${EPICO}/tarefas`)) pedidos.push(request.url());
  });
  const criterio = (text: string) => ({ text, howToVerify: "pnpm test" });
  const { tasks } = await executora<{ tasks: Task[] }>("POST", `/epicos/${EPICO}/tarefas`, {
    tasks: [
      {
        type: "etapa",
        title: "Avisar por e-mail quando a planilha ficar pronta",
        criteria: ["Envia o aviso", "Leva o link", "Não repete"].map(criterio),
        dependsOn: ["T-15"],
      },
    ],
  });
  const nova = tasks[0]?.key ?? "";
  await expect(cartao(coluna(page, "A fazer"), nova)).toContainText("Depois de T-15");
  await executora("POST", "/tarefas/T-17/assumir", {});
  await expect(cartao(coluna(page, "Em andamento"), "T-17")).toBeVisible({ timeout: 2000 });
  await expect(cartao(page, "T-17")).toHaveAttribute("data-changed");
  await expect(page.getByText("T-17 foi para Em andamento")).toBeAttached();
  await executora("POST", "/tarefas/T-17/soltar", { reason: "Outra vem antes" });
  await expect(cartao(coluna(page, "A fazer"), "T-17")).toContainText("Outra vem antes");

  const { version } = await tarefa(painel, nova);
  await painel.voce("PATCH", `/tarefas/${nova}`, { dependsOn: [], version });
  await executora("POST", `/tarefas/${nova}/assumir`, {});
  await expect(cartao(coluna(page, "Em andamento"), nova)).toBeVisible({ timeout: 2000 });
  for (const n of [1, 2]) {
    await executora("POST", `/tarefas/${nova}/criterio`, { n, evidence: EVIDENCIA });
  }
  await expect(cartao(page, nova)).toContainText("2 de 3", { timeout: 2000 });
  await executora("POST", `/tarefas/${nova}/criterio`, { n: 3, evidence: EVIDENCIA });
  await executora("POST", `/tarefas/${nova}/entregar`, {
    note: "Aviso com o link",
    noCommitReason: "Só configuração",
  });
  const aguardando = cartao(coluna(page, "Aguardando conferência"), nova);
  await expect(aguardando).toContainText("Aviso com o link", { timeout: 2000 });
  await conferir(await painel.sessao("conferente-e2e", EPICO, "conferir"), nova);
  await expect(cartao(coluna(page, "Conferido"), nova)).toBeVisible({ timeout: 2000 });
  expect(pedidos.length).toBeGreaterThan(0);
  expect(pedidos.filter((url) => !/chave=T-\d+/.test(url))).toEqual([]);
});

test("três agentes em paralelo são três cartões, com o agente e quem o lançou", async ({
  page,
  painel,
}) => {
  const principal = await painel.sessao("coordena-e2e", EPICO, "executar");
  const agentes = { "T-17": "ajuda", "B-2": "saldo", "B-3": "cabecalho-da-planilha" };
  for (const [key, agent] of Object.entries(agentes)) {
    await principal("POST", `/tarefas/${key}/assumir`, { agent });
  }
  await abrirQuadro(page, painel);
  const andamento = coluna(page, "Em andamento");
  await expect(andamento.locator("[data-task]")).toHaveCount(4);
  for (const [key, agent] of Object.entries(agentes)) {
    await expect(cartao(andamento, key)).toContainText(`Agente ${agent}`);
    await expect(cartao(andamento, key)).toContainText("lançado por Claude coordena");
  }
  await expect(cartao(andamento, "T-15")).not.toContainText("Agente");
  await conferirAcessibilidade(page);
  await cartao(page, "B-2").getByRole("button").first().click();
  await expect(gaveta(page)).toContainText("Agente saldo");
  await expect(gaveta(page)).toContainText("lançado por Claude coordena");
  await page.goto(`${painel.url}/loja-exemplo`);
  const conversa = page.locator('[data-session="coordena-e2e"]');
  await expect(conversa).toContainText("3 tarefas em andamento");
  for (const [key, agent] of Object.entries(agentes)) {
    await expect(conversa).toContainText(`${key} Agente ${agent}:`);
  }
  await principal("POST", "/sessoes/coordena-e2e/fim");
  await abrirQuadro(page, painel);
  await expect(cartao(page, "B-2")).toContainText("Agente saldo");
  await expect(cartao(page, "B-2")).toContainText("Sem conversa");
});

test("3: aprovar e devolver no cartão", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  await page.getByRole("button", { name: "Aprovar T-12" }).click();
  await expect(cartao(coluna(page, "Pronto para PR"), "T-12")).toBeVisible();
  await page.getByRole("button", { name: "Devolver T-13" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Devolver" }).click();
  await expect(dialogo).toContainText("Escreva o motivo.");
  expect((await tarefa(painel, "T-13")).status).toBe("verified");
  await dialogo.getByLabel("O que precisa mudar").fill("O botão some no celular");
  await dialogo.getByRole("button", { name: "Devolver" }).click();
  await expect(cartao(coluna(page, "A fazer"), "T-13")).toContainText("O botão some no celular");
  await cartao(page, "T-13").getByRole("button").click();
  await expect(gaveta(page).getByRole("region", { name: "Histórico" })).toContainText(
    "T-13 devolvida: O botão some no celular",
  );
});

test("3: com o épico em Subir, devolver tarefa concluída aparece bloqueado", async ({
  page,
  painel,
}) => {
  const { tasks } = await painel.epico(EPICOS.subir);
  const concluida = tasks.find(({ status }) => status === "done")?.key;
  await abrirEpico(page, painel, EPICOS.subir, `?aba=quadro&tarefa=${concluida}`);
  await gaveta(page).getByRole("button", { name: "Outras decisões" }).click();
  const devolver = gaveta(page).getByRole("button", { name: /^Devolver/ });
  await expect(devolver).toBeDisabled();
  await expect(devolver).toContainText("EP-2 está em Subir");
});

test("com o épico em Subir, restaurar tarefa descartada aparece bloqueado", async ({
  page,
  painel,
}) => {
  const { version } = await tarefa(painel, "T-17");
  await painel.voce("POST", "/tarefas/T-17/descartar", { reason: "A tela já explica", version });
  const banco = new DatabaseSync(join(painel.home, "flux.db"));
  banco.prepare("UPDATE epics SET phase = 'subir' WHERE key = ?").run(EPICO);
  banco.close();
  await abrirEpico(page, painel, EPICO, "?aba=quadro&tarefa=T-17");
  await expect(gaveta(page).getByRole("button", { name: "Restaurar" })).toBeDisabled();
  await expect(gaveta(page)).toContainText("EP-4 está em Subir");
});

test("4: aprovar todas as conferidas de uma vez", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  await page.getByRole("button", { name: "Aprovar as 2" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toContainText("vão para Pronto para PR, e nada sobe agora");
  await expect(dialogo).toContainText("aprovar a conferência do épico já aprova todas");
  await conferirAcessibilidade(page);
  await dialogo.getByRole("button", { name: "Aprovar as 2" }).click();
  await expect(coluna(page, "Conferido").locator("[data-count]")).toHaveText("0");
  await expect(dialogo).toHaveCount(0);
  for (const key of CONFERIDAS) expect((await tarefa(painel, key)).status).toBe("done");
});

const situacoes = async ({ voce }: Painel, epico: string) =>
  (await voce<TaskCard[]>("GET", `/epicos/${epico}/tarefas`)).map(({ situation }) => situation);

test("aprovar a conferência leva a Pronto para PR, e os PRs movem o conjunto ao vivo", async ({
  page,
  painel,
}) => {
  const epico = EPICOS.conferir;
  await abrirEpico(page, painel, epico);
  const effect =
    "Aprovar não sobe nada: as tarefas vão para Pronto para PR e o épico segue para Publicar.";
  await expect(faixa(page)).toContainText(effect);
  await faixa(page).getByRole("button", { name: "Aprovar e seguir para publicação" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toContainText(effect);
  await dialogo.getByRole("button", { name: "Aprovar" }).click();
  await expect(dialogo).toHaveCount(0);
  await abrirEpico(page, painel, epico, "?aba=quadro");
  const aprovadas = coluna(page, "Pronto para PR");
  await expect(aprovadas.locator("[data-task]")).toHaveCount(3);
  await expect(coluna(page, "Concluído").locator("[data-count]")).toHaveText("0");
  const { tasks } = await painel.epico(epico);
  expect(tasks.filter(({ status }) => status === "done")).toHaveLength(3);
  await capturar(page, "09", "quadro-publicar");

  const { pullRequests } = await painel.epico(EPICOS.subir);
  const sessao = await painel.sessao("publicacao-e2e", epico, "publicar");
  const { pullRequest } = await sessao<{ pullRequest: PullRequest }>(
    "POST",
    `/epicos/${epico}/prs`,
    {
      ...tasks.find(({ targets }) => targets.length > 0)?.targets[0],
      title: "Mostrar o estoque ao vivo",
      url: "https://github.com/loja-exemplo/api/pull/88",
      description: pullRequests[0]?.description,
    },
  );
  await expect(coluna(page, "PR aberto").locator("[data-task]")).toHaveCount(3);
  await expect(page.getByText("foi para PR aberto")).toBeAttached();
  await coluna(page, "PR aberto").locator("[data-task] button").first().click();
  await expect(gaveta(page).locator('[data-situation="pr_aberto"]')).toBeVisible();
  await sessao("PATCH", `/prs/${pullRequest.id}`, { state: "mergeado" });
  await expect(gaveta(page).locator('[data-situation="aguardando_deploy"]')).toBeVisible();
  await expect(coluna(page, "Aguardando deploy").locator("[data-task]")).toHaveCount(3);
  await expect(coluna(page, "Concluído").locator("[data-count]")).toHaveText("0");
  expect(new Set(await situacoes(painel, epico))).toEqual(
    new Set(["a_fazer", "aguardando_deploy"]),
  );
});

test("trilha simples: sem colunas de PR, e aprovar leva a Concluído", async ({ page, painel }) => {
  const epico = EPICOS.conferir;
  await painel.voce("PATCH", `/epicos/${epico}`, { track: "simples" });
  await abrirEpico(page, painel, epico, "?aba=quadro");
  await expect(coluna(page, "Conferido").locator("[data-task]")).toHaveCount(3);
  for (const nome of ["Pronto para PR", "PR aberto", "Aguardando deploy"]) {
    await expect(coluna(page, nome)).toHaveCount(0);
  }
  const { tasks } = await painel.epico(epico);
  for (const { key, status } of tasks.filter(({ type }) => type === "bug")) {
    if (status !== "todo") continue;
    await painel.voce("POST", `/tarefas/${key}/descartar`, { reason: "Não vale a pena" });
  }
  await expect(faixa(page)).toContainText("as tarefas vão para Concluído e o épico é encerrado");
  await faixa(page).getByRole("button", { name: "Aprovar e encerrar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Aprovar" }).click();
  await expect(coluna(page, "Concluído").locator("[data-task]")).toHaveCount(3);
  await capturar(page, "09", "quadro-simples");
});

test("5: a gaveta abre, anda pela coluna e devolve o foco", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  await cartao(page, "T-17").getByRole("button").click();
  await expect(page).toHaveURL(/tarefa=T-17/);
  await expect(gaveta(page)).toContainText("Texto de ajuda da exportação");
  await page.keyboard.press("ArrowDown");
  await expect(page).toHaveURL(/tarefa=T-18/);
  await expect(gaveta(page)).toContainText("Validação final");
  await page.keyboard.press("ArrowUp");
  await expect(gaveta(page)).toContainText("Texto de ajuda da exportação");
  await page.keyboard.press("ArrowDown");
  await expect(gaveta(page)).toContainText("Validação final");
  await gaveta(page).getByRole("button", { name: "Outras decisões" }).click();
  await page.keyboard.press("Escape");
  await expect(gaveta(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gaveta(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/tarefa=/);
  await expect(cartao(page, "T-18").getByRole("button")).toBeFocused();

  await abrirQuadro(page, painel, "&tarefa=T-15");
  await expect(gaveta(page).locator("[data-criterion]")).toHaveCount(5);
  await expect(gaveta(page)).toContainText("/flux:mudar EP-4");
  await conferirAcessibilidade(page);
  await capturar(page, "09", "gaveta-etapa");
  await page.keyboard.press("Escape");
  await expect(cartao(page, "T-15").getByRole("button")).toBeFocused();

  await abrirQuadro(page, painel, "&tarefa=T-999");
  await expect(gaveta(page)).toContainText("T-999");
  await expect(gaveta(page)).toContainText("Próximo:");
});

test("6: responder pela gaveta resolve a pendência da tarefa bloqueada", async ({
  page,
  painel,
}) => {
  await abrirQuadro(page, painel, "&tarefa=T-16");
  const bloqueio = gaveta(page).getByRole("region", { name: "Bloqueio" });
  await expect(bloqueio).toContainText("Falta o endereço do parceiro.");
  await capturar(page, "09", "gaveta-bloqueada");
  await bloqueio.getByRole("button", { name: "Chegou a resposta" }).click();
  const resposta = page.getByRole("dialog").last();
  await resposta.getByLabel("Sua resposta").fill("sftp.parceiro.example");
  await resposta.getByRole("button", { name: "Registrar resposta" }).click();
  await expect(bloqueio).toContainText("falta o Claude retomar");
  const { pendencies } = await painel.epico(EPICO);
  expect(pendencies.find(({ key }) => key === "P-2")).toMatchObject({
    status: "resolvida",
    answer: "sftp.parceiro.example",
  });
});

test("7: bug do épico vai para os globais e sai do quadro", async ({ page, painel }) => {
  await abrirQuadro(page, painel, "&tarefa=B-2");
  await gaveta(page).getByRole("button", { name: "Transferir para bugs globais" }).click();
  const dialogo = page.getByRole("dialog").last();
  await expect(dialogo).toContainText("Deixa de segurar a entrega do épico");
  await dialogo.getByRole("button", { name: "Transferir" }).click();
  await expect(gaveta(page)).toHaveCount(0);
  await expect(cartao(page, "B-2")).toHaveCount(0);
  const globais = await painel.voce<TaskCard[]>("GET", "/epicos/EP-0/tarefas");
  expect(globais.map(({ key }) => key)).toContain("B-2");
});

test("8: os filtros ficam na URL e sobrevivem à recarga", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  await page.getByLabel("Repositório").selectOption("api");
  await page.getByLabel("Tipo").selectOption("bug");
  await expect.poll(() => chaves(page)).toEqual(["B-2", "B-3"]);
  await expect(page).toHaveURL(/repo=api/);
  await page.reload();
  await expect.poll(() => chaves(page)).toEqual(["B-2", "B-3"]);
  await expect(page.getByLabel("Tipo")).toHaveValue("bug");
  await expect(page.getByText("Mostrando 2 de 12")).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "09", "quadro-filtros");
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByLabel("Só o que é meu").click();
  await expect.poll(() => chaves(page)).toEqual(["T-16", "T-13", "T-12"]);
  await page.getByLabel("Criticidade").selectOption("critica");
  await expect(page.getByText("Nenhum cartão com esses filtros.")).toBeVisible();
});

test("10: arrastar um cartão não muda nada", async ({ page, painel }) => {
  await abrirQuadro(page, painel);
  await cartao(page, "T-17").dragTo(coluna(page, "Pronto para PR"));
  await cartao(page, "T-17").hover({ position: { x: 20, y: 60 } });
  await page.mouse.down();
  await page.mouse.move(1300, 600, { steps: 8 });
  await page.mouse.up();
  await expect(cartao(coluna(page, "A fazer"), "T-17")).toBeVisible();
  const { status, version } = await tarefa(painel, "T-17");
  expect({ status, version }).toEqual({ status: "todo", version: 1 });
  await expect(page.locator('[draggable="true"]')).toHaveCount(0);
});

test("11: a tarefa muda enquanto você decide", async ({ page, painel }) => {
  await page.route("**/api/eventos/stream**", (route) => route.abort());
  await page.goto(`${painel.url}/loja-exemplo/epicos/${EPICO}?aba=quadro&tarefa=T-12`);
  const aprovar = gaveta(page).getByRole("button", { name: "Aprovar", exact: true });
  await expect(gaveta(page).getByRole("region", { name: "Entrega" })).toBeVisible();
  const { version } = await tarefa(painel, "T-12");
  await painel.voce("PATCH", "/tarefas/T-12", { title: "Limite de 60 dias por arquivo", version });
  await aprovar.click();
  await expect(gaveta(page).getByRole("alert")).toContainText(
    "A tarefa mudou enquanto você decidia",
  );
  await expect(gaveta(page).getByRole("heading", { level: 2 })).toHaveText(
    "Limite de 60 dias por arquivo",
  );
  expect((await tarefa(painel, "T-12")).status).toBe("verified");
  await aprovar.click();
  await expect(gaveta(page)).toContainText("Pronto para PR");
  await expect(gaveta(page).getByRole("alert")).toHaveCount(0);
});

test("descartar, ver as descartadas e restaurar", async ({ page, painel }) => {
  await abrirQuadro(page, painel, "&tarefa=T-17");
  await gaveta(page).getByRole("button", { name: "Outras decisões" }).click();
  await gaveta(page).getByRole("button", { name: "Descartar" }).click();
  const dialogo = page.getByRole("dialog").last();
  await dialogo.getByLabel("Por que descartar").fill("A tela já explica");
  await dialogo.getByRole("button", { name: "Descartar" }).click();
  await expect(gaveta(page)).toContainText("Descartada: A tela já explica");
  await page.keyboard.press("Escape");
  await expect(cartao(page, "T-17")).toHaveCount(0);
  await page.getByRole("button", { name: "1 descartada" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "T-17" }).click();
  await gaveta(page).getByRole("button", { name: "Restaurar" }).click();
  await expect(cartao(coluna(page, "A fazer"), "T-17")).toBeAttached();
});

test("gaveta do bug conferido e quem entregou parado", async ({ page, painel }) => {
  const executora = await painel.sessao("corretora-e2e", EPICO, "executar");
  await concluir(executora, "B-2");
  await conferir(await painel.sessao("conferente-e2e", EPICO, "conferir"), "B-2");
  await executora("POST", "/tarefas/T-17/assumir", {});
  await executora("POST", "/sessoes/corretora-e2e/fim");
  await abrirQuadro(page, painel, "&tarefa=B-2");
  await expect(gaveta(page).getByRole("region", { name: "Entrega" })).toContainText(
    "Conferida por outra conversa",
  );
  await expect(gaveta(page)).toContainText("Na rodada 1");
  await expect(gaveta(page)).toContainText("Não, só com o código do épico");
  await conferirAcessibilidade(page);
  await capturar(page, "09", "gaveta-bug");
  await page.keyboard.press("Escape");
  await expect(cartao(page, "T-17")).toContainText("Sem conversa");
});

const DESCRICAO = `## O que muda

A exportação passa a levar o **nome do cliente**, como pedido em T-9.

| Arquivo | Hoje | Como fica | Quem percebe |
|---|---|---|---|
| \`api/src/pedidos/exportar-pedidos-com-cliente.ts\` | escreve só o número do pedido | escreve o número e o nome do cliente na primeira coluna | quem abre a planilha |
| \`api/src/pedidos/colunas.ts\` | 5 colunas | 6 colunas | ninguém |

### Passos

1. Ler o cliente
   - pelo número do pedido
   - sem repetir a consulta
2. Escrever a coluna

- [x] Coluna combinada
- [ ] Teste com acento

\`\`\`sql
SELECT p.numero, c.nome FROM pedidos p JOIN clientes c ON c.id = p.cliente_id WHERE p.criado_em > now() - interval '30 days';
\`\`\`

| A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|
${"| dado de teste ".repeat(8)}|
`;

async function criarTarefa({ voce }: Painel, description: string): Promise<string> {
  const { tasks } = await voce<{ tasks: Task[] }>("POST", `/epicos/${EPICO}/tarefas`, {
    tasks: [
      {
        type: "etapa",
        title: "Levar o nome do cliente para a planilha",
        description,
        criteria: [{ text: "Funciona como pedido", howToVerify: "pnpm test" }],
        targets: [{ repo: "api", branch: "feat/LE-107-exportar-pedidos" }],
      },
    ],
  });
  return tasks[0]?.key ?? "";
}

test("a descrição da tarefa é formatada como documento e a tabela rola nela mesma", async ({
  page,
  painel,
}) => {
  const key = await criarTarefa(painel, DESCRICAO);
  await abrirQuadro(page, painel, `&tarefa=${key}`);
  const descricao = gaveta(page).getByRole("region", { name: "Descrição" });
  const [primeira, larga] = [0, 1].map((n) =>
    descricao.getByRole("region", { name: "Tabela" }).nth(n),
  );
  if (!primeira || !larga) throw new Error("sem tabela");
  await expect(primeira.getByRole("columnheader", { name: "Como fica" })).toBeVisible();
  await expect(descricao.locator("li li")).toHaveCount(2);
  const largura = (alvo: Locator) => alvo.evaluate((um) => um.getBoundingClientRect().width);
  expect(await largura(primeira)).toBeCloseTo(await largura(descricao), 0);
  expect(await larga.evaluate((um) => um.scrollWidth > um.clientWidth)).toBe(true);
  const rolagens = await gaveta(page).evaluate((dialogo) =>
    [dialogo, ...dialogo.querySelectorAll("*")]
      .filter((um) => /auto|scroll/.test(getComputedStyle(um).overflowX))
      .filter((um) => um.scrollWidth > um.clientWidth)
      .map((um) => um.getAttribute("aria-label") ?? um.tagName),
  );
  expect(rolagens.filter((nome) => nome !== "Tabela" && nome !== "PRE")).toEqual([]);
  await conferirAcessibilidade(page);
  await descricao.evaluate((um) => um.scrollIntoView());
  await capturar(page, "09", "gaveta-descricao");
  await descricao.getByRole("link", { name: "T-9" }).click();
  await expect(gaveta(page)).toContainText("T-9");
});

test("texto curto não muda de altura quando a formatação chega", async ({ page, painel }) => {
  const key = await criarTarefa(painel, "Levar o nome do cliente.\n\nSem mudar o resto.");
  let liberar = () => {};
  const espera = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  await page.route("**/assets/RichText-*.js", async (route) => {
    await espera;
    await route.continue();
  });
  await abrirQuadro(page, painel, `&tarefa=${key}`);
  const descricao = gaveta(page).getByRole("region", { name: "Descrição" });
  await expect(descricao).toContainText("Sem mudar o resto.");
  await expect(descricao.locator("[data-compact]")).toHaveCount(0);
  const antes = await descricao.evaluate((um) => um.getBoundingClientRect().height);
  liberar();
  await expect(descricao.locator("[data-compact]")).toHaveCount(1);
  expect(await descricao.evaluate((um) => um.getBoundingClientRect().height)).toBe(antes);
});

test("em tela estreita o quadro rola sozinho, sem alargar a página", async ({ page, painel }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirQuadro(page, painel);
  const sobra = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await sobra()).toBe(0);
  await cartao(page, "T-9").scrollIntoViewIfNeeded();
  await expect(cartao(page, "T-9")).toBeInViewport();
  expect(await sobra()).toBe(0);
});

test("carga: 300 tarefas abrem em menos de 1,5 s e rolam sem travar", async ({ page, painel }) => {
  const criterio = { text: "Funciona como pedido", howToVerify: "pnpm test" };
  const { tasks } = await painel.voce<{ tasks: Task[] }>("POST", `/epicos/${EPICO}/tarefas`, {
    tasks: Array.from({ length: 288 }, (_, index) => ({
      type: "etapa",
      title: `Etapa de carga ${index + 1}, com um título que ocupa duas linhas no cartão`,
      description: "Texto longo da descrição. ".repeat(80),
      criteria: [criterio, criterio, criterio],
      targets: [{ repo: "api", branch: "feat/LE-107-exportar-pedidos" }],
    })),
  });
  const executora = await painel.sessao("carga-e2e", EPICO, "executar");
  for (const { key } of tasks.slice(0, 30)) await concluir(executora, key);
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector("[data-task]")) return;
      observer.disconnect();
      requestAnimationFrame(() => {
        document.documentElement.dataset.pintura = String(Math.round(performance.now()));
      });
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await abrirQuadro(page, painel);
  await expect(coluna(page, "A fazer").locator("[data-count]")).toHaveText("262");
  const pintura = Number(await page.locator("html").getAttribute("data-pintura"));
  expect(pintura).toBeGreaterThan(0);
  expect(pintura).toBeLessThan(1500);
  const noDocumento = await coluna(page, "A fazer").locator("[data-task]").count();
  expect(noDocumento).toBeLessThan(40);

  const maiorPausa = await coluna(page, "A fazer").evaluate(async (column) => {
    const lista = column.querySelector("ul")?.parentElement;
    if (!lista) throw new Error("sem lista");
    let anterior = performance.now();
    let pausa = 0;
    for (let quadro = 0; quadro < 90; quadro++) {
      lista.scrollTop += 500;
      const agora = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
      pausa = Math.max(pausa, agora - anterior);
      anterior = agora;
    }
    lista.scrollTop = lista.scrollHeight;
    return Math.round(pausa);
  });
  expect(maiorPausa).toBeLessThan(200);
  await expect(cartao(page, tasks.at(-1)?.key ?? "")).toBeVisible();
  console.log(
    `carga: 300 tarefas, primeiro cartão em ${pintura} ms, maior pausa ao rolar ${maiorPausa} ms, ${noDocumento} cartões no documento`,
  );
});
