import {
  BUG_NUMBERS,
  type BugCard,
  type BugNumber,
  type BugPage,
  type BugSummary,
  type DeployStep,
  type ReleaseDetail,
  type TaskCard,
} from "@flux/core";
import type { Locator, Page } from "@playwright/test";
import { type Api, conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  abrirInicio,
  bloco,
  EMPRESA,
  EVIDENCIA,
  expect,
  faixa,
  type Painel,
  test,
} from "./semente.ts";

const RAPIDO = { timeout: 2000 };
const NO_RESUMO = [
  "critica",
  "alta",
  "media",
  "baixa",
  "segurancaSemCorrecao",
  "semReproducao",
] as const satisfies readonly BugNumber[];
const DOIS_CONFERIDOS = ["B-145", "B-133"];

const abrir = async (page: Page, { url }: Painel, caminho = "?visao=lista") => {
  await page.goto(`${url}/${EMPRESA}/bugs${caminho}`);
  await expect(page.getByText("ao vivo", { exact: true })).toBeVisible();
};
const linha = (page: Page, key: string) => page.locator(`[data-bug="${key}"]`);
const total = (page: Page) => page.locator("[data-total]");
const numero = (page: Page, nome: BugNumber) => page.locator(`[data-number="${nome}"]`);
const barra = (page: Page) => page.getByRole("region", { name: "Ações com os selecionados" });
const gaveta = (page: Page) => page.getByRole("dialog").first();
const selecionar = (page: Page, key: string) =>
  page.getByLabel(`Selecionar ${key}`, { exact: true }).check();
const listar = async ({ voce }: Painel, busca = "") =>
  voce<BugPage>("GET", `/empresas/${EMPRESA}/bugs?limite=500&${busca}`);
const resumo = ({ voce }: Painel) => voce<BugSummary>("GET", `/empresas/${EMPRESA}/bugs/resumo`);
const bug = async ({ voce }: Painel, key: string) => voce<BugCard>("GET", `/tarefas/${key}`);
const semBarraLateral = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const roteiro = async ({ voce }: Painel, key = "B-34") => {
  const { documents } = await voce<{
    documents: { id: string; type: string; taskKey: string | null }[];
  }>("GET", "/epicos/EP-0");
  const id = documents.find((item) => item.type === "roteiro-deploy" && item.taskKey === key)?.id;
  return voce<string>("GET", `/documentos/${id}/conteudo?empresa=${EMPRESA}&epico=EP-0`);
};

async function corrigir(sessao: Api, painel: Painel, key: string): Promise<void> {
  const { targets, criteria } = await bug(painel, key);
  const [alvo] = targets;
  await sessao("POST", `/tarefas/${key}/commit`, { ...alvo, hash: "abcdef1", message: "fix: x" });
  for (const { n } of criteria) {
    await sessao("POST", `/tarefas/${key}/criterio`, { n, evidence: EVIDENCIA });
  }
}

test("1: a página abre com o resumo, e os números batem com a API", async ({ page, painel }) => {
  await abrir(page, painel);
  const { numbers } = await resumo(painel);
  const cabecalho = page.getByRole("navigation", { name: "Resumo dos bugs" });
  await expect(cabecalho).toContainText(`${numbers.abertos} abertos`);
  for (const nome of NO_RESUMO) {
    if (numbers[nome] === 0) {
      await expect(numero(page, nome), nome).toHaveCount(0);
      continue;
    }
    const [um, varios] = BUG_NUMBERS[nome].label;
    await expect(numero(page, nome), nome).toHaveText(
      `${numbers[nome]} ${numbers[nome] === 1 ? um : varios}`,
    );
  }
  const { total: todos } = await listar(painel);
  await expect(total(page)).toHaveText(`${todos} bugs`);
  await expect(faixa(page)).toContainText("Aprovar 8 bugs conferidos");
  await expect(faixa(page)).toContainText("/flux:bugs conferir");
  await expect(faixa(page)).toContainText("Conversa nova");
  await expect(faixa(page)).toContainText("Até 10 por conversa");
  const titulos = page.locator("tr[data-bug] .line-clamp-2");
  const cortados = await titulos.evaluateAll(
    (all) => all.filter((one) => one.scrollHeight > one.clientHeight + 1).length,
  );
  expect(cortados).toBe(0);
  await conferirAcessibilidade(page);
  await capturar(page, "11", "lista");
});

test("2: cada número filtra o que conta, e outro clique desfaz", async ({ page, painel }) => {
  await abrir(page, painel);
  const { numbers } = await resumo(painel);
  for (const nome of NO_RESUMO.filter((name) => numbers[name] > 0)) {
    await numero(page, nome).click();
    await expect(numero(page, nome)).toHaveAttribute("aria-current", "true");
    await expect(total(page), nome).toHaveText(
      numbers[nome] === 1 ? "1 bug" : `${numbers[nome]} bugs`,
    );
  }
  await page.reload();
  await expect(numero(page, "semReproducao")).toHaveAttribute("aria-current", "true");
  await numero(page, "semReproducao").click();
  await expect(page).toHaveURL(/bugs\?visao=lista$/);
  await expect(total(page)).toHaveText(`${numbers.abertos} bugs`);
  await numero(page, "alta").click();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page).not.toHaveURL(/criticidade/);
});

test("3: criticidade, repositório e situação juntos batem com a API", async ({ page, painel }) => {
  await page.route("**/bugs/resumo", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await abrir(page, painel);
  await page.getByLabel("Criticidade").selectOption("alta");
  await page.getByLabel("Repositório", { exact: true }).fill("pagamentos");
  await page.getByLabel("Situação").selectOption("a_fazer");
  const { bugs, total: esperado } = await listar(
    painel,
    "criticidade=alta&repo=pagamentos&situacao=a_fazer",
  );
  expect(esperado).toBeGreaterThan(0);
  await expect(total(page)).toHaveText(esperado === 1 ? "1 bug" : `${esperado} bugs`);
  await expect(page.locator("tr[data-bug]")).toHaveCount(esperado);
  await expect(linha(page, bugs[0]?.key ?? "")).toContainText("pagamentos");
  await page.getByLabel("Repositório", { exact: true }).fill("nada-assim");
  await page.getByRole("button", { name: /título/i }).click();
  await expect(page.getByLabel("Repositório", { exact: true })).toHaveValue("pagamentos");
  const chaves = () =>
    page.locator("tr[data-bug]").evaluateAll((all) => all.map((one) => one.dataset.bug));
  const { bugs: porTitulo } = await listar(
    painel,
    "criticidade=alta&repo=pagamentos&situacao=a_fazer&ordem=titulo",
  );
  await expect.poll(chaves).toEqual(porTitulo.map(({ key }) => key));
});

test("4: marcar 5 para corrigir agora", async ({ page, painel, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const filtro = "situacao=a_fazer&fila=0&espera=0&criticidade=critica,alta";
  const { bugs } = await listar(painel, filtro);
  const cinco = bugs.slice(0, 5).map(({ key }) => key);
  await abrir(page, painel, "?visao=lista&situacao=a_fazer&criticidade=critica,alta");
  await expect(faixa(page)).toContainText("8 bugs na fila");
  for (const key of cinco) await selecionar(page, key);
  await expect(barra(page)).toContainText("5 selecionados");
  await barra(page).getByRole("button", { name: "Copiar atalho com os selecionados" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `/flux:bugs ${cinco.join(" ")}`,
  );
  await conferirAcessibilidade(page);
  await capturar(page, "11", "lista-filtrada-selecao");
  await barra(page).getByRole("button", { name: "Corrigir agora" }).click();
  await expect(barra(page)).toContainText("/flux:bugs");
  for (const key of cinco)
    await expect(linha(page, key).locator("[data-queued]")).toHaveText("Na fila");
  await expect(faixa(page)).toContainText("13 bugs na fila");
  await expect(faixa(page).locator('[data-code="corrigir_bugs"] code')).toHaveText("/flux:bugs");
  await barra(page).getByRole("button", { name: "Tirar da fila" }).click();
  await expect(faixa(page)).toContainText("8 bugs na fila");
});

test("5: correção e conferência mudam a linha em até 2 s, sem perder a rolagem", async ({
  page,
  painel,
}) => {
  const { bugs } = await listar(painel);
  const alvo = bugs.findIndex(
    ({ status, dependsOn, waitingOn, targets }, indice) =>
      indice > 140 && status === "todo" && !dependsOn.length && !waitingOn && targets.length === 1,
  );
  const key = bugs[alvo]?.key ?? "";
  await abrir(page, painel);
  await page.evaluate(() => Object.assign(window, { semRecarregar: true }));
  const rolo = page.locator("[data-scroller]");
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
  await rolo.evaluate((item, topo) => item.scrollTo(0, topo), (alvo - 3) * 72);
  await expect(linha(page, key)).toHaveAttribute("data-status", "todo");
  const posicao = () => rolo.evaluate((item) => item.scrollTop);
  const antes = await posicao();

  const correcao = await painel.sessao("correcao-e2e", "EP-0", "executar");
  await correcao("POST", `/tarefas/${key}/assumir`);
  await expect(linha(page, key)).toHaveAttribute("data-status", "doing", RAPIDO);
  await expect(linha(page, key)).toContainText("Falta o roteiro de deploy", RAPIDO);
  await corrigir(correcao, painel, key);
  await correcao("POST", "/epicos/EP-0/documentos", {
    type: "roteiro-deploy",
    taskKey: key,
    content: await roteiro(painel),
  });
  await correcao("POST", `/tarefas/${key}/entregar`, { note: "Corrigido, com teste." });
  await expect(linha(page, key)).toHaveAttribute("data-status", "review", RAPIDO);
  const conferencia = await painel.sessao("conferencia-e2e", "EP-0", "conferir");
  await conferencia("POST", `/tarefas/${key}/conferir`, { result: "aprovar", evidence: EVIDENCIA });
  await expect(linha(page, key)).toHaveAttribute("data-status", "verified", RAPIDO);
  expect(await posicao()).toBe(antes);
  expect(await page.evaluate(() => "semRecarregar" in window)).toBe(true);
});

test("6: aprovar em lote muda só os conferidos", async ({ page, painel }) => {
  await abrir(page, painel, "?visao=lista&situacao=aguardando_voce,em_conferencia");
  const outros = ["B-169", "B-153"];
  for (const key of [...DOIS_CONFERIDOS, ...outros]) await selecionar(page, key);
  await expect(barra(page)).toContainText("2 de 4 podem ser aprovados");
  await barra(page).getByRole("button", { name: "Aprovar" }).click();
  await expect(page.getByText("2 bugs aprovados")).toBeVisible();
  for (const key of DOIS_CONFERIDOS) expect((await bug(painel, key)).status).toBe("done");
  for (const key of outros) expect((await bug(painel, key)).status).toBe("review");
  await expect(linha(page, "B-145")).toHaveCount(0);
});

test("6b: prioridade e descarte em lote, com um motivo só", async ({ page, painel }) => {
  await abrir(page, painel);
  const dois = ["B-4", "B-5"];
  for (const key of dois) await selecionar(page, key);
  await barra(page).getByLabel("Definir prioridade").selectOption("2");
  await expect(page.getByText("2 bugs com prioridade 2")).toBeVisible();
  for (const key of dois) expect((await bug(painel, key)).priority).toBe(2);
  await barra(page).getByRole("button", { name: "Descartar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Descartar 2 bugs" });
  await dialogo.getByRole("button", { name: "Descartar 2 bugs" }).click();
  await expect(dialogo.getByRole("alert")).toContainText("Escreva o motivo.");
  await dialogo.getByLabel("Por que descartar").fill("Não acontece mais");
  await dialogo.getByRole("button", { name: "Descartar 2 bugs" }).click();
  await expect(dialogo).toHaveCount(0);
  for (const key of dois) await expect(linha(page, key)).toHaveCount(0);
  await page.getByLabel("Situação").selectOption("descartado");
  for (const key of dois) await expect(linha(page, key)).toBeVisible();
});

test("7: planejar na gaveta grava, e bug com espera sai da fila", async ({ page, painel }) => {
  const naFila = () => painel.voce<TaskCard[]>("GET", "/epicos/EP-0/tarefas?fila=1");
  const alvo = (await naFila()).find(({ targets }) => targets.length > 0)?.key ?? "";
  await abrir(page, painel);
  await linha(page, alvo).getByRole("button").first().click();
  await expect(page).toHaveURL(new RegExp(`bug=${alvo}`));
  await gaveta(page).getByLabel("Prioridade").selectOption("1");
  await gaveta(page).getByLabel("O que segura").fill("acesso ao parceiro");
  await conferirAcessibilidade(page);
  await gaveta(page).getByRole("button", { name: "Salvar planejamento" }).click();
  await expect(gaveta(page).getByRole("button", { name: "Salvar planejamento" })).toHaveCount(0);
  expect(await bug(painel, alvo)).toMatchObject({ priority: 1, waitingOn: "acesso ao parceiro" });
  expect((await naFila()).map(({ key }) => key)).not.toContain(alvo);
  await page.keyboard.press("Escape");
  await expect(linha(page, alvo)).toContainText("Espera: acesso ao parceiro");
  await expect(linha(page, alvo).getByRole("button").first()).toBeFocused();
  await linha(page, alvo).getByRole("button").first().click();
  await expect(gaveta(page).getByLabel("O que segura")).toHaveValue("acesso ao parceiro");
});

test("7b: os fatos, o roteiro e as dependências dentro do bug", async ({ page, painel }) => {
  await abrir(page, painel, "?visao=lista&bug=B-35");
  const fatos = bloco(page, "Publicação");
  await expect(fatos).toContainText("B-34");
  await expect(fatos).toContainText("B-37");
  await expect(fatos).toContainText("pelo Claude a3f15c02");
  await expect(fatos.getByRole("table", { name: "Repositórios do bug" })).toContainText("hotfix/");
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "11", "gaveta");

  await fatos.getByRole("button", { name: "Abrir roteiro" }).click();
  await expect(page).toHaveURL(/visao=lista&bug=B-35&aba=documentos&documento=/);
  await expect(gaveta(page).getByRole("heading", { name: /Passo 1/ })).toBeVisible();
  await expect(fatos).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "11", "documentos-do-bug");
  await page.reload();
  await expect(gaveta(page).getByRole("heading", { name: /Passo 1/ })).toBeVisible();
  await page.getByRole("tab", { name: "Histórico" }).click();
  await expect(page).toHaveURL(/bug=B-35&aba=historico$/);
  await page.getByRole("tab", { name: "Resumo" }).click();
  await fatos.getByRole("button", { name: "B-34" }).click();
  await expect(page).toHaveURL(/bug=B-34/);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/bugs\?visao=lista$/);
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
});

test("7c: o endereço antigo do documento abre o bug com ele", async ({ page, painel }) => {
  const { documents } = await painel.voce<{
    documents: { id: string; type: string; taskKey: string | null }[];
  }>("GET", "/epicos/EP-0");
  const id = documents.find((one) => one.type === "roteiro-deploy" && one.taskKey === "B-34")?.id;
  for (const antigo of [`bugs/documentos/${id}`, `documentos/${id}`]) {
    await page.goto(`${painel.url}/${EMPRESA}/${antigo}`);
    await expect(page).toHaveURL(new RegExp(`bugs\\?bug=B-34&aba=documentos&documento=${id}`));
    await expect(gaveta(page).getByRole("heading", { name: /Passo 1/ })).toBeVisible();
  }
  await page.emulateMedia({ media: "print" });
  await expect(gaveta(page).getByRole("heading", { name: /Passo 1/ })).toBeVisible();
  await expect(gaveta(page).getByRole("button")).toHaveCount(0);
  await expect(page.locator("[data-column]").first()).toBeHidden();
  const cortado = await gaveta(page).evaluate((one) => one.scrollHeight - one.clientHeight);
  expect(cortado).toBeLessThanOrEqual(1);
});

test("7d: duplicata na gaveta", async ({ page, painel }) => {
  const { bugs } = await listar(painel, "situacao=a_fazer&q=acento trocado");
  const repetido = bugs[0]?.key ?? "";
  await abrir(page, painel, `?bug=${repetido}`);
  const parecidos = bloco(page, "Bugs parecidos");
  await expect(parecidos.getByRole("listitem").first()).toBeVisible();
  const quantos = await parecidos.getByRole("listitem").count();
  expect(quantos).toBeLessThanOrEqual(5);
  const botao = parecidos.getByRole("button", { name: /Descartar como duplicata de/ }).first();
  const original = /B-\d+/.exec((await botao.textContent()) ?? "")?.[0];
  await botao.click();
  const dialogo = page.getByRole("dialog").last();
  await expect(dialogo.getByLabel("Por que descartar")).toHaveValue(`Duplicata de ${original}`);
  await dialogo.getByRole("button", { name: "Descartar" }).click();
  await expect(gaveta(page).locator('[data-situation="descartado"]')).toBeVisible();
  expect((await bug(painel, repetido)).status).toBe("discarded");
});

test("8: a visão Publicar respeita as dependências", async ({ page, painel }) => {
  await abrir(page, painel);
  await page.getByRole("link", { name: "Publicar", exact: true }).click();
  await expect(page).toHaveURL(/visao=publicar/);
  const ordem = page.getByRole("list", { name: "Ordem de publicação" });
  await expect(ordem.locator("[data-bug]")).toHaveCount((await resumo(painel)).numbers.prontos);
  const chaves = await ordem
    .locator("[data-bug]")
    .evaluateAll((all) => (all as HTMLElement[]).map((one) => one.dataset.bug ?? ""));
  const posicao = (key: string) => chaves.indexOf(key);
  expect(posicao("B-34")).toBeGreaterThanOrEqual(0);
  for (const meio of ["B-35", "B-36"]) {
    expect(posicao(meio)).toBeGreaterThan(posicao("B-34"));
    expect(posicao("B-37")).toBeGreaterThan(posicao(meio));
  }
  await expect(linha(page, "B-37")).toContainText("Sai depois de B-35, B-36");
  const lotes = bloco(page, "Lotes");
  await expect(lotes.locator('[data-release="L-2"]')).toContainText("Enviar o pedido de aprovação");
  await lotes.getByText("Encerrados").click();
  await expect(lotes.getByRole("link", { name: "L-1" })).toBeVisible();
  await conferirAcessibilidade(page);
  await capturar(page, "11", "publicar");
});

async function publicar(sessao: Api, painel: Painel, lote: string): Promise<DeployStep[]> {
  const modelo = await painel.voce<ReleaseDetail>("GET", "/lotes/L-2");
  const { bugs } = await painel.voce<ReleaseDetail>("GET", `/lotes/${lote}`);
  const pedido = await painel.voce<string>(
    "GET",
    `/documentos/${modelo.documents[0]?.id}/conteudo?empresa=${EMPRESA}`,
  );
  for (const [indice, { key, title, targets }] of bugs.entries()) {
    await sessao("POST", `/lotes/${lote}/prs`, {
      ...targets[0],
      title: `fix: ${title.toLowerCase()}`,
      url: `https://github.com/loja-exemplo/${targets[0]?.repo}/pull/${401 + indice}`,
      description: modelo.pullRequests[0]?.description,
      taskKeys: [key],
    });
  }
  await sessao("POST", `/lotes/${lote}/documentos`, { type: "pedido-aprovacao", content: pedido });
  const { steps } = await sessao<{ steps: DeployStep[] }>("PUT", `/lotes/${lote}/passos`, {
    steps: bugs.flatMap(({ key, targets }) => [
      { taskKey: key, kind: "passo", title: `Publicar ${targets[0]?.repo}` },
      { taskKey: key, kind: "passo", title: "Conferir o caso relatado" },
    ]),
  });
  await sessao("POST", `/lotes/${lote}/entregar`, { note: "PRs abertos" });
  return steps;
}

test("8a e 8b: o lote, da montagem ao encerramento", async ({ page, painel, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await abrir(page, painel, "?visao=publicar");
  for (const key of ["B-97", "B-89", "B-35"]) await selecionar(page, key);
  await page.getByRole("button", { name: "Montar lote de publicação (3)" }).click();
  const montagem = page.getByRole("dialog", { name: "Montar lote de publicação" });
  await expect(montagem.getByRole("alert")).toContainText("B-35 depende de B-34");
  await expect(montagem.getByRole("button", { name: "Montar lote" })).toBeDisabled();
  await conferirAcessibilidade(page);
  await capturar(page, "11", "montar-lote");
  await montagem.getByRole("button", { name: "Incluir também B-34" }).click();
  await montagem.getByLabel("Janela").fill("Quinta, das 20h às 22h");
  await montagem.getByRole("button", { name: "Montar lote" }).click();

  await expect(page).toHaveURL(/bugs\/lotes\/L-3$/);
  await expect(faixa(page)).toContainText("Claude parado");
  await expect(faixa(page).locator("code")).toHaveText("/flux:bugs publicar L-3");
  await expect(bloco(page, "Bugs do lote").locator("[data-bug]")).toHaveCount(4);

  const sessao = await painel.sessao("publicacao-e2e", "EP-0", "publicar");
  const passos = await publicar(sessao, painel, "L-3");
  await expect(faixa(page)).toContainText("Enviar o pedido de aprovação de L-3", RAPIDO);
  await expect(bloco(page, "Pull requests").locator("[data-pr]")).toHaveCount(4);
  await bloco(page, "Pedido de aprovação").getByRole("button", { name: "Copiar texto" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("Pedimos aprovação");
  await conferirAcessibilidade(page);

  await faixa(page).getByRole("button", { name: "Iniciar subida" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Iniciar subida" }).click();
  const dia = bloco(page, "Roteiro do dia");
  await expect(dia.locator("[data-step]")).toHaveCount(8);
  const donos = passos.map(({ taskKey }) => taskKey ?? "");
  expect(donos.indexOf("B-34")).toBeLessThan(donos.indexOf("B-35"));
  for (const { n, taskKey, title } of passos) {
    const passo = dia.locator(`[data-step="${n}"]`);
    const { title: assunto } = await bug(painel, taskKey ?? "");
    await expect(passo).toContainText(`Passo ${n}: ${title}`);
    await expect(passo).toContainText(taskKey ?? "");
    await expect(passo.locator("details")).toContainText(
      title.startsWith("Publicar")
        ? `Publique a versão com "${assunto}"`
        : `O caso "${assunto.toLowerCase()}" deixa de acontecer.`,
    );
  }
  await dia.getByRole("button", { name: "Copiar", exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("pnpm publicar ");
  await conferirAcessibilidade(page);
  await capturar(page, "11", "lote");

  const primeiro = donos[0] ?? "";
  const doPrimeiro = passos.filter(({ taskKey }) => taskKey === primeiro).map(({ n }) => n);
  await expect(bloco(page, "Bugs do lote").locator(`[data-bug="${primeiro}"]`)).toContainText(
    "0 de 2",
  );
  for (const n of doPrimeiro) {
    const passo = dia.locator(`[data-step="${n}"]`);
    await expect(passo.getByRole("button", { name: "Marquei como feito" })).toHaveCount(0);
    await faixa(page).getByRole("button", { name: "Marquei como feito" }).click();
    await expect(passo).toContainText("Aguardando conferência do Claude");
    await expect(passo.locator("code").first()).toHaveText("/flux:bugs subir L-3");
    await sessao("POST", `/lotes/L-3/passos/${n}/conferir`, { evidence: EVIDENCIA });
    await expect(passo).toContainText(`Conferido. ${EVIDENCIA}`, RAPIDO);
  }
  const noLote = bloco(page, "Bugs do lote").locator(`[data-bug="${primeiro}"]`);
  await expect(noLote).toContainText("Concluído");
  await expect(noLote).toContainText("2 de 2");
  const { bugs: padrao } = await listar(painel);
  expect(padrao.map(({ key }) => key)).not.toContain(primeiro);
  await noLote.getByRole("button", { name: primeiro }).click();
  await expect(bloco(page, "Publicação")).toContainText("Conferido em produção");
  await expect(bloco(page, "Publicação").getByRole("link", { name: "L-3" })).toBeVisible();
  await page.keyboard.press("Escape");

  for (const { n } of passos.filter(({ n }) => !doPrimeiro.includes(n))) {
    await painel.voce("POST", `/lotes/L-3/passos/${n}/feito`, { kind: "passo" });
    await sessao("POST", `/lotes/L-3/passos/${n}/conferir`, { evidence: EVIDENCIA });
  }
  await faixa(page).getByRole("button", { name: "Encerrar lote" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Encerrar lote" }).click();
  await expect(faixa(page)).toContainText("Encerrado em");
  await abrir(page, painel);
  await page.getByLabel("Buscar", { exact: true }).fill(primeiro);
  await expect(page.getByText("Nenhum bug com esses filtros")).toBeVisible();
  await page.getByLabel("Situação").selectOption("concluido");
  await expect(linha(page, primeiro)).toBeVisible();
});

test("8d: retirar do lote e cancelar, enquanto não há PR", async ({ page, painel }) => {
  await painel.voce("POST", `/empresas/${EMPRESA}/lotes`, { taskKeys: ["B-97", "B-34", "B-35"] });
  await page.goto(`${painel.url}/${EMPRESA}/bugs/lotes/L-3`);
  const bugs = bloco(page, "Bugs do lote");
  await expect(bugs.getByRole("button", { name: "Retirar B-34 do lote" })).toBeDisabled();
  await bugs.getByRole("button", { name: "Retirar B-97 do lote" }).click();
  await expect(bugs.locator("[data-bug]")).toHaveCount(2);
  await faixa(page).getByRole("button", { name: "Outras decisões" }).click();
  await page.getByRole("button", { name: "Cancelar lote" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar lote" }).click();
  await expect(page).toHaveURL(/visao=publicar/);
  await expect(linha(page, "B-34")).toBeVisible();
  await expect(bloco(page, "Lotes").locator('[data-release="L-3"]')).toHaveCount(0);
});

test("8c: sem roteiro há aviso e a entrega é recusada; com ele, não", async ({ page, painel }) => {
  const { bugs } = await listar(painel, "situacao=a_fazer&espera=0");
  const key = bugs.find((item) => item.targets.length === 1 && !item.dependsOn.length)?.key ?? "";
  const sessao = await painel.sessao("sem-roteiro-e2e", "EP-0", "executar");
  await sessao("POST", `/tarefas/${key}/assumir`);
  await corrigir(sessao, painel, key);
  await abrir(page, painel, `?visao=quadro&bug=${key}`);
  const aviso = gaveta(page).getByText("Falta o roteiro de deploy");
  await expect(aviso).toBeVisible();
  await expect(page.locator(`[data-task="${key}"]`)).toContainText("Falta o roteiro de deploy");
  await expect(sessao("POST", `/tarefas/${key}/entregar`, { note: "Pronto" })).rejects.toThrow(
    /roteiro/i,
  );
  await sessao("POST", "/epicos/EP-0/documentos", {
    type: "roteiro-deploy",
    taskKey: key,
    content: await roteiro(painel),
  });
  await expect(aviso).toHaveCount(0, RAPIDO);
  await expect(page.locator(`[data-task="${key}"]`)).not.toContainText("Falta o roteiro");
  await sessao("POST", `/tarefas/${key}/entregar`, { note: "Pronto" });
});

test("9: rolar 300 linhas sem travar e buscar em menos de 300 ms", async ({ page, painel }) => {
  await abrir(page, painel);
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
  const { total: todos, bugs } = await listar(painel);
  const quadros = await page.locator("[data-scroller]").evaluate(async (item) => {
    const tempos: number[] = [];
    let anterior = performance.now();
    while (item.scrollTop + item.clientHeight < item.scrollHeight - 1) {
      item.scrollBy(0, 200);
      await new Promise(requestAnimationFrame);
      const agora = performance.now();
      tempos.push(agora - anterior);
      anterior = agora;
    }
    return tempos;
  });
  const ultimo = bugs.at(-1)?.key ?? "";
  await linha(page, ultimo).scrollIntoViewIfNeeded();
  await expect(linha(page, ultimo)).toBeInViewport();
  expect(await page.locator("tr[data-bug]").count()).toBeLessThan(60);
  const ordenados = quadros.toSorted((a, b) => a - b);
  const mediana = ordenados[Math.floor(ordenados.length / 2)] ?? 0;
  const maior = ordenados.at(-1) ?? 0;
  expect(mediana).toBeLessThan(34);
  expect(maior).toBeLessThan(200);

  const { total: achados } = await listar(painel, "q=acento");
  const espera = await page.evaluate(async (texto) => {
    const campo = document.querySelector<HTMLInputElement>('input[aria-label="Buscar"]');
    const total = document.querySelector("[data-total]");
    if (!campo || !total) throw new Error("A busca não está na tela");
    const inicio = performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      campo,
      "acento",
    );
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    while (total.textContent !== texto) await new Promise(requestAnimationFrame);
    return performance.now() - inicio;
  }, `${achados} bugs`);
  expect(espera).toBeLessThan(300);
  console.log(
    `${todos} linhas em ${quadros.length} quadros: mediana ${mediana.toFixed(0)} ms, maior ${maior.toFixed(0)} ms; busca ${espera.toFixed(0)} ms`,
  );
});

test("10: o quadro é a visão padrão, com uma coluna por situação", async ({ page, painel }) => {
  await abrir(page, painel, "");
  const coluna = (nome: string) => page.locator(`[data-column="${nome}"]`);
  const { situation } = await resumo(painel);
  for (const [nome, esperado] of Object.entries(situation)) {
    await expect(coluna(nome).locator("[data-count]"), nome).toHaveText(String(esperado));
  }
  await expect(coluna("aguardando_deploy").locator('[data-task="B-65"]')).toBeVisible();
  await expect(coluna("descartado").locator("[data-task]")).toHaveCount(0);
  const vazia = Object.entries(situation).find(([, quantos]) => quantos === 0)?.[0];
  if (vazia) expect((await coluna(vazia).boundingBox())?.width).toBeLessThan(50);
  const topo = await coluna("a_fazer").boundingBox();
  expect(topo?.y).toBeLessThan((page.viewportSize()?.height ?? 0) / 2);
  await conferirAcessibilidade(page);
  await capturar(page, "11", "quadro");

  await coluna("concluido").getByRole("button").click();
  await expect(coluna("concluido").locator("[data-task]").first()).toBeVisible();
  await page.getByRole("button", { name: "Recolher Concluído" }).click();
  await expect(coluna("concluido").locator("[data-task]")).toHaveCount(0);

  await page.locator('[data-task="B-13"]').getByRole("button", { name: "Aprovar B-13" }).click();
  await expect(coluna("conferido").locator('[data-task="B-13"]')).toHaveCount(0);
  const { situation: nova } = await bug(painel, "B-13");
  await expect(coluna(nova).locator('[data-task="B-13"]')).toBeVisible();
  expect(nova).not.toBe("concluido");
});

test("10b: a última visão escolhida volta; Publicar não conta", async ({ page, painel }) => {
  await abrir(page, painel, "");
  await expect(page.locator("[data-column]").first()).toBeVisible();
  await page.getByRole("link", { name: "Lista", exact: true }).click();
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
  await page.getByRole("link", { name: "Publicar", exact: true }).click();
  await expect(page).toHaveURL(/visao=publicar/);
  await abrir(page, painel, "");
  await expect(page.locator("tr[data-bug]").first()).toBeVisible();
  await page.getByRole("link", { name: "Quadro", exact: true }).click();
  await abrir(page, painel, "");
  await expect(page.locator("[data-column]").first()).toBeVisible();
});

test("as duas perguntas em poucos cliques a partir do Início", async ({ page, painel }) => {
  await abrirInicio(page, painel);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: /^Bugs globais/ })
    .click();
  await numero(page, "segurancaSemCorrecao").click();
  await page.getByRole("link", { name: "Lista", exact: true }).click();
  const graves = await listar(
    painel,
    "categoria=seguranca&criticidade=critica,alta&situacao=a_fazer,em_andamento,bloqueado",
  );
  await expect(total(page)).toHaveText(`${graves.total} bugs`);
  await expect(linha(page, graves.bugs[0]?.key ?? "")).toBeVisible();

  await abrirInicio(page, painel);
  await page.getByRole("link", { name: "Montar lote" }).click();
  await expect(page.getByRole("heading", { name: "13 bugs prontos para publicar" })).toBeVisible();
});

test("ligações: épico, Início, documento e chave antiga", async ({ page, painel }) => {
  const { bugs } = await listar(painel, "achadoEm=EP-4");
  expect(bugs.length).toBeGreaterThan(0);
  await abrirEpico(page, painel, "EP-4");
  await bloco(page, "Bugs do épico")
    .getByRole("link", { name: /achados? neste épico/ })
    .click();
  await expect(page).toHaveURL(/bugs\?achadoEm=EP-4/);
  await expect(total(page)).toHaveText(bugs.length === 1 ? "1 bug" : `${bugs.length} bugs`);

  await abrirInicio(page, painel);
  const { criticality } = await resumo(painel);
  await expect(page.getByText(`Abertos: Crítica`)).toBeVisible();
  expect(criticality.critica).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Ver e aprovar" }).click();
  await expect(total(page)).toHaveText("8 bugs");
  await abrirInicio(page, painel);
  await page.getByRole("link", { name: "Abrir pedido de aprovação" }).first().click();

  const { documents } = await painel.voce<ReleaseDetail>("GET", "/lotes/L-2");
  await page.goto(`${painel.url}/${EMPRESA}/documentos/${documents[0]?.id}`);
  await expect(page).toHaveURL(/bugs\/documentos\//);
  await page.getByRole("link", { name: "Voltar para o lote L-2" }).click();
  await expect(page).toHaveURL(/bugs\/lotes\/L-2/);
});

test("1024 px: nada passa da largura da tela", async ({ page, painel }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const confere = async (marca: Locator) => {
    await expect(marca).toBeVisible();
    expect(await semBarraLateral(page)).toBeLessThanOrEqual(0);
  };
  await abrir(page, painel);
  await selecionar(page, "B-4");
  await confere(barra(page));
  await abrir(page, painel, "?visao=quadro");
  await confere(bloco(page, "A fazer"));
  await abrir(page, painel, "?visao=publicar");
  await confere(bloco(page, "Lotes"));
  await abrir(page, painel, "/lotes/L-2");
  await confere(bloco(page, "Bugs do lote"));
  await abrir(page, painel, "?bug=B-35");
  await confere(bloco(page, "Publicação"));
});
