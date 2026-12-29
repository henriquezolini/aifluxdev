import { execFileSync } from "node:child_process";
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HistoryPage, HomeReport, RepoUsage, ToolsReport } from "@flux/core";
import { clienteDe, conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  bloco,
  conferirFase,
  EMPRESA,
  EPICOS,
  EVIDENCIA,
  expect,
  faixa,
  levarParaRevisado,
  responderTudo,
  test,
} from "./semente.ts";
import { iniciarServidorCompilado } from "./servidor.ts";

for (const [situacao, key] of Object.entries(EPICOS)) {
  test(`captura e acessibilidade: épico em ${situacao}`, async ({ page, painel }) => {
    await abrirEpico(page, painel, key);
    await expect(bloco(page, "Objetivo")).toBeVisible();
    await expect(page.getByText("Lendo o git")).toHaveCount(0);
    await conferirAcessibilidade(page);
    await capturar(page, "08", `epico-${situacao}`);
  });
}

test("3: pedir revisão leva para Revisar e mostra o atalho", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.planejar);
  await faixa(page).getByRole("button", { name: "Pedir revisão" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("O que a revisão deve olhar").fill("Olhe a cobrança");
  await conferirAcessibilidade(page);
  await dialogo.getByRole("button", { name: "Pedir revisão" }).click();
  await conferirFase(page, "revisar", "Em trabalho");
  await expect(faixa(page)).toContainText(`/flux:seguir ${EPICOS.planejar}`);
  await expect(faixa(page)).toContainText("Conversa nova");
  const { events } = await painel.voce<HistoryPage>("GET", `/epicos/${EPICOS.planejar}/eventos`);
  expect(JSON.stringify(events)).toContain("Olhe a cobrança");
});

test("4: aprovar o plano espera as pendências de início", async ({ page, painel }) => {
  await responderTudo(painel, EPICOS.planejar);
  await levarParaRevisado(painel);
  await painel.voce("POST", `/epicos/${EPICOS.planejar}/pendencias`, {
    kind: "pergunta",
    title: "O cliente pode mudar o endereço?",
    blocks: { scope: "inicio" },
  });
  await abrirEpico(page, painel, EPICOS.planejar);
  const aprovar = faixa(page).getByRole("button", { name: "Aprovar plano" });
  await expect(aprovar).toBeDisabled();
  await expect(faixa(page)).toContainText("não pode ser aprovado");
  await faixa(page).getByRole("button", { name: "Responder" }).click();
  await page.getByLabel("Sua resposta").fill("Pode, uma vez por ano");
  await page.getByRole("button", { name: "Decidir" }).click();
  await expect(aprovar).toBeEnabled();
  await aprovar.click();
  await page.getByRole("dialog").getByRole("button", { name: "Aprovar plano" }).click();
  await conferirFase(page, "executar", "Em trabalho");
});

test("5: devolver exige motivo e abre a rodada 3", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.conferir);
  await expect(faixa(page)).toContainText("Com ressalvas");
  await faixa(page).getByRole("button", { name: "Aprovar e seguir para publicação" }).click();
  await expect(page.getByRole("dialog")).toContainText("erro de acento");
  await capturar(page, "08", "aprovar-conferencia");
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await faixa(page).getByRole("button", { name: "Devolver para execução" }).click();
  const devolver = page.getByRole("dialog").getByRole("button", { name: "Devolver", exact: true });
  await devolver.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Escreva o motivo.");
  expect((await painel.epico(EPICOS.conferir)).epic.phase).toBe("conferir");
  await page.getByLabel("O que precisa mudar").fill("Corrigir o acento");
  await devolver.click();
  await conferirFase(page, "executar", "rodada 3");
  await expect(page.getByText("Voltou para Executar, rodada 3")).toBeVisible();
  await page.getByRole("button", { name: "Fechar aviso" }).click();
  await capturar(page, "08", "epico-rodada-3");
});

test("6: marcar os passos, conferir como sessão e encerrar", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.subir);
  const claude = await painel.sessao("subida-e2e", EPICOS.subir, "subir");
  await expect(bloco(page, "Subida").locator('[data-step="3"]')).toContainText("O deploy leva");
  for (const n of [3, 4, 5]) {
    const passo = bloco(page, "Subida").locator(`[data-step="${n}"]`);
    await expect(passo.getByRole("button", { name: "Marquei como feito" })).toHaveCount(0);
    await faixa(page).getByRole("button", { name: "Marquei como feito" }).click();
    await expect(passo).toContainText("Aguardando conferência do Claude");
    if (n < 5) {
      await faixa(page).getByRole("button", { name: "Outras decisões" }).click();
      const seguinte = `Marcar passo ${n + 1} como feito`;
      await expect(faixa(page).getByRole("button", { name: seguinte })).toBeEnabled();
      await page.keyboard.press("Escape");
    }
    await claude("POST", `/epicos/${EPICOS.subir}/passos/${n}/conferir`, { evidence: EVIDENCIA });
    await expect(passo).toContainText(`Conferido. ${EVIDENCIA}`);
  }
  await faixa(page).getByRole("button", { name: "Encerrar épico" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Encerrar épico" }).click();
  await expect(faixa(page)).toContainText("Encerrado em");
});

test("9: histórico filtra por autor e carrega mais ao rolar", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.executar, "?aba=historico");
  const eventos = page.getByRole("list", { name: "Eventos" }).getByRole("listitem");
  await expect(eventos).toHaveCount(40);
  await capturar(page, "08", "historico");
  await conferirAcessibilidade(page);
  await page.mouse.wheel(0, 5000);
  await expect.poll(() => eventos.count()).toBeGreaterThan(40);
  await page.getByLabel("Quem fez").selectOption("Você");
  await expect.poll(() => eventos.count()).toBeLessThan(40);
  const autores = await eventos.locator("> :nth-child(2)").allTextContents();
  expect(new Set(autores)).toEqual(new Set(["Você"]));
  await page.getByLabel("O que mudou").selectOption("Pendências e decisões");
  await expect(eventos.first()).toContainText("Qual separador usar no arquivo?");
});

test("10a: repositórios batem com o git, listam commits e copiam a branch", async ({
  page,
  painel,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await abrirEpico(page, painel, EPICOS.executar);
  const linhas = bloco(page, "Repositórios e branches").locator("[data-repo]");
  await expect(linhas).toHaveCount(2);
  const usos = await painel.voce<RepoUsage[]>("GET", `/epicos/${EPICOS.executar}/repositorios`);
  for (const { repo, branches } of usos) {
    const branch = branches[0]?.branch ?? "";
    const contar = (faixaDeCommits: string) =>
      execFileSync("git", ["rev-list", "--count", faixaDeCommits], {
        cwd: join(painel.pasta, repo),
        encoding: "utf8",
      }).trim();
    const [aFrente, atras] = [contar(`main..${branch}`), contar(`${branch}..main`)];
    const linha = linhas.filter({ has: page.getByText(repo, { exact: true }) });
    await expect(linha).toContainText(branch);
    await expect(linha).toContainText(`${aFrente} commits; ${aFrente} à frente, ${atras} atrás`);
    await linha.getByRole("button", { name: "Ver commits" }).click();
    const commits = page.getByRole("list", { name: `Commits de ${repo}` }).getByRole("listitem");
    await expect(commits).toHaveCount(Number(aFrente));
    await expect(commits.last()).toContainText(/T-\d+/);
    await linha.getByRole("button", { name: `Copiar a branch ${branch}` }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(branch);
  }
});

test("10b: PR lido do GitHub com mudança pedida volta para execução", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.subir);
  const prs = bloco(page, "Pull requests");
  const atualizar = prs.getByRole("button", { name: "Atualizar" });
  await expect(prs.locator("[data-pr]")).toHaveCount(2);
  await expect(prs.locator("[data-pr]").first()).toContainText("Atualizado à mão");
  await atualizar.click();
  await expect(prs.getByRole("status")).toContainText("Não deu para ler do GitHub");
  await expect(prs.locator("[data-pr]").first()).toContainText("Atualizado à mão");

  await writeFile(
    painel.arquivoDoGh,
    JSON.stringify({
      state: "OPEN",
      body: "Texto mudado no GitHub",
      statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }],
      reviewDecision: "CHANGES_REQUESTED",
      mergeable: "MERGEABLE",
      baseRefName: "main",
    }),
  );
  await atualizar.click();
  const primeiro = prs.locator("[data-pr]").first();
  await expect(primeiro).toContainText("Verificações: falhando");
  await expect(primeiro).toContainText("Mudanças pedidas");
  await expect(primeiro).toContainText("Lido do GitHub");
  await primeiro.getByRole("button", { name: "Enviar recibo por e-mail" }).click();
  const leitor = page.getByRole("dialog", { name: "Enviar recibo por e-mail" });
  await expect(leitor).toContainText("O registro do pedido e o aplicativo de balcão continuam");
  await leitor.getByText("A descrição no GitHub está diferente").click();
  await expect(leitor).toContainText("Texto mudado no GitHub");
  await conferirAcessibilidade(page);
  await leitor.getByRole("button", { name: "Fechar" }).click();

  await expect(faixa(page).getByRole("link", { name: "Abrir o PR" })).toBeVisible();
  await capturar(page, "08", "pr-com-mudanca-pedida");
  await faixa(page).getByRole("button", { name: "Voltar para execução" }).click();
  await expect(page.getByLabel("Motivo")).toHaveValue(/PR #41: mudanças pedidas/);
  await page.getByRole("dialog").getByRole("button", { name: "Voltar para execução" }).click();
  await conferirFase(page, "executar", "rodada 2");
  expect((await painel.epico(EPICOS.subir)).pullRequests).toHaveLength(2);
  await rm(painel.arquivoDoGh);
});

test("10b: sem o programa gh, o PR segue atualizado à mão", async ({ page, painel }) => {
  const semGh = join(painel.home, "so-git");
  await mkdir(semGh);
  const git = execFileSync("/bin/sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  await symlink(git, join(semGh, "git"));
  const servidor = await iniciarServidorCompilado({ modelo: painel.home, env: { PATH: semGh } });
  try {
    const { github } = await (await clienteDe(servidor))<ToolsReport>(
      "GET",
      `/empresas/${EMPRESA}/ferramentas`,
    );
    expect(github).toBe("ausente");
    await page.goto(`${servidor.url}/${EMPRESA}/epicos/${EPICOS.subir}`);
    const prs = bloco(page, "Pull requests");
    await prs.getByRole("button", { name: "Atualizar" }).click();
    await expect(prs.getByRole("status")).toContainText("Não deu para ler do GitHub");
    await expect(prs.locator("[data-pr]").first()).toContainText("Atualizado à mão");
    await expect(bloco(page, "Repositórios e branches")).toBeVisible();
  } finally {
    await servidor.parar();
  }
});

test("10c: quem executou não aparece trabalhando na conferência", async ({ page, painel }) => {
  const rota = `/epicos/${EPICOS.conferir}`;
  await painel.voce("POST", `${rota}/fase/devolver-conferencia`, { reason: "Corrigir o acento" });
  const claude = await painel.sessao("executor-e2e", EPICOS.conferir, "executar");
  const { tasks, documents } = await painel.epico(EPICOS.conferir);
  const bug = tasks.find(({ type }) => type === "bug")?.key;
  await claude("POST", `/tarefas/${bug}/assumir`);
  await claude("POST", `/tarefas/${bug}/criterio`, { n: 1, evidence: EVIDENCIA });
  await claude("POST", `/tarefas/${bug}/entregar`, { note: "Pronto", noCommitReason: "Só texto" });
  for (const type of ["relatorio", "roteiro-deploy"]) {
    const anterior = documents.find((documento) => documento.type === type);
    const content = await claude<string>("GET", `/documentos/${anterior?.id}/conteudo`);
    await claude("POST", `${rota}/documentos`, { type, content });
  }
  await claude("POST", `${rota}/fase/entregar`, { note: "Pronto" });
  const { activeSessions } = await painel.voce<HomeReport>("GET", `/empresas/${EMPRESA}/inicio`);
  expect(activeSessions.map(({ id }) => id)).toContain("executor-e2e");
  await abrirEpico(page, painel, EPICOS.conferir);
  await conferirFase(page, "conferir", "Em trabalho");
  await expect(faixa(page)).toHaveAttribute("data-turn", "claude_parado");
  await expect(faixa(page)).toContainText(`/flux:seguir ${EPICOS.conferir}`);
  await expect(faixa(page)).toContainText("Conversa nova");
  await expect(faixa(page)).not.toContainText("Claude trabalhando");
  await expect(faixa(page).getByRole("button", { name: "Orientar a conferência" })).toBeVisible();
});

test("10d: bug aberto segura o encerramento até ser decidido", async ({ page, painel }) => {
  const rota = `/epicos/${EPICOS.subir}`;
  const claude = await painel.sessao("subida-e2e", EPICOS.subir, "subir");
  await claude("POST", `${rota}/bugs`, {
    title: "Rodapé do recibo desalinhado",
    description: "Visto no recibo de teste.",
    criticality: "baixa",
    happensOnMain: false,
    criteria: [{ text: "O rodapé fica alinhado", howToVerify: "pnpm test" }],
  });
  for (const n of [3, 4, 5]) {
    await painel.voce("POST", `${rota}/passos/${n}/feito`);
    await claude("POST", `${rota}/passos/${n}/conferir`, { evidence: EVIDENCIA });
  }
  await abrirEpico(page, painel, EPICOS.subir);
  const encerrar = faixa(page).getByRole("button", { name: "Encerrar épico" });
  await faixa(page).getByRole("button", { name: "Decidir 1 bug aberto" }).click();
  await expect(encerrar).toHaveCount(0);
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Descartar" }).click();
  await dialogo.getByRole("button", { name: "Descartar bug" }).click();
  await expect(dialogo.getByRole("alert")).toHaveText("Escreva o motivo.");
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await dialogo.getByRole("button", { name: "Transferir para bugs globais" }).click();
  await expect(dialogo).toContainText("Todos os bugs foram decididos.");
  await dialogo.getByRole("button", { name: "Fechar" }).last().click();
  await expect(encerrar).toBeVisible();
});

test("10f: aprovar sem revisão exige motivo", async ({ page, painel }) => {
  await abrirEpico(page, painel, EPICOS.planejar);
  const menu = faixa(page).getByRole("button", { name: "Outras decisões" });
  const opcao = faixa(page).getByRole("button", { name: /^Aprovar sem revisão/ });
  await menu.click();
  await expect(opcao).toBeDisabled();
  await page.keyboard.press("Escape");
  await responderTudo(painel, EPICOS.planejar);
  await menu.click();
  await expect(opcao).toBeEnabled();
  await opcao.click();
  const dialogo = page.getByRole("dialog");
  const aprovar = dialogo.getByRole("button", { name: "Aprovar sem revisão" });
  await aprovar.click();
  await expect(dialogo.getByRole("alert")).toHaveText("Escreva o motivo.");
  expect((await painel.epico(EPICOS.planejar)).epic.phase).toBe("planejar");
  await dialogo.getByLabel("Por que dispensar a revisão").fill("Mudança pequena");
  await aprovar.click();
  await conferirFase(page, "executar", "Em trabalho");
});

test("conferência reprovada: você escolhe quais bugs entram agora", async ({ page, painel }) => {
  const { conferir: key } = EPICOS;
  const conferente = await painel.sessao("conferente-bugs", key, "conferir");
  const registrar = (title: string, criticality: string) =>
    conferente<{ bug: { key: string } }>("POST", `/epicos/${key}/bugs`, {
      title,
      criticality,
      description: "A lista volta **sem o filtro** quando o parâmetro vem no corpo.",
      happensOnMain: false,
      criteria: [{ text: "Não acontece mais", howToVerify: "pnpm test" }],
    });
  const grave = await registrar("Pagamento recusado some da tela", "alta");
  const agora = await registrar("Filtro ignorado em consulta com corpo", "media");
  const depois = await registrar("Acento antigo derruba a busca", "media");
  await registrar("Limite por endereço junta clientes diferentes", "baixa");
  await painel.voce("POST", `/epicos/${key}/fase/devolver-conferencia`, {
    reason: `${grave.bug.key} segue aberto`,
  });

  await abrirEpico(page, painel, key);
  await expect(faixa(page)).toContainText("Escolher o que corrigir agora");
  await expect(faixa(page)).toContainText(grave.bug.key);
  await capturar(page, "08", "epico-escolher-bugs");
  await faixa(page).getByRole("button", { name: "Escolher bugs" }).click();
  const dialogo = page.getByRole("dialog");
  const item = (chave: string) => dialogo.getByRole("listitem").filter({ hasText: chave });
  await item(agora.bug.key).getByText("Ver o problema").click();
  await expect(item(agora.bug.key)).toContainText("sem o filtro");
  await item(agora.bug.key).getByRole("button", { name: "Corrigir agora" }).click();
  await expect(item(agora.bug.key).getByRole("button", { name: "Corrigir agora" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await conferirAcessibilidade(page);
  await capturar(page, "08", "escolher-bugs");
  await item(depois.bug.key).getByRole("button", { name: "Deixar para depois" }).click();
  await expect(item(depois.bug.key)).toHaveCount(0);
  const resto = dialogo.getByRole("button", { name: /^Deixar os \d+ para depois/ });
  if (await resto.isVisible()) await resto.click();
  else await dialogo.getByRole("button", { name: "Deixar para depois" }).last().click();
  await expect(dialogo).toContainText("Todos os bugs foram escolhidos.");
  await dialogo.getByRole("button", { name: "Fechar" }).last().click();
  await expect(faixa(page)).toContainText(`Executar ${grave.bug.key}`);
});
