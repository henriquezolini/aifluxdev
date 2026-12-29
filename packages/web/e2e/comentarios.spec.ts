import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import {
  abrirEpico,
  bloco,
  conferirFase,
  EMPRESA,
  EPICOS,
  expect,
  faixa,
  test,
} from "./semente.ts";

const EPICO = EPICOS.subir;
const fala = (databaseId: number, login: string, body: string) => ({
  databaseId,
  author: { login, __typename: "User" },
  body,
  url: `https://github.com/exemplo/api/pull/41#comentario-${databaseId}`,
  createdAt: `2026-12-28T09:0${databaseId}:00Z`,
});
const linha = (path: string, line: number, item: object) => ({
  isResolved: false,
  path,
  line,
  comments: { nodes: [item] },
});

test("comentários do PR: o Claude analisa, você decide na tela e a resposta sai", async ({
  page,
  painel,
}) => {
  const comentarios = `${painel.arquivoDoGh}.comentarios`;
  const enviadas = `${painel.arquivoDoGh}.enviadas`;
  await writeFile(
    painel.arquivoDoGh,
    JSON.stringify({
      state: "OPEN",
      body: "",
      statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
      reviewDecision: "CHANGES_REQUESTED",
      mergeable: "MERGEABLE",
      baseRefName: "main",
    }),
  );
  await writeFile(
    comentarios,
    JSON.stringify({
      data: {
        viewer: { login: "trabalho" },
        resource: {
          author: { login: "trabalho" },
          comments: { nodes: [fala(3, "marina-revisora", "Ficou ótimo, obrigada!")] },
          reviews: { nodes: [] },
          reviewThreads: {
            nodes: [
              linha(
                "src/recibo/enviar.ts",
                48,
                fala(
                  1,
                  "marina-revisora",
                  "Se o e-mail falhar, o recibo se perde. Falta tentar de novo.",
                ),
              ),
              linha(
                "src/recibo/rotas.ts",
                12,
                fala(2, "marina-revisora", "Esta rota não deveria exigir login?"),
              ),
            ],
          },
        },
      },
    }),
  );

  await page.goto(`${painel.url}/${EMPRESA}/configuracao`);
  await page.getByLabel("Conta do GitHub").selectOption("trabalho");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  await page.getByLabel("Conta do GitHub").scrollIntoViewIfNeeded();
  await capturar(page, "07", "conta-do-github");

  await abrirEpico(page, painel, EPICO);
  const prs = bloco(page, "Pull requests");
  await expect(prs).toContainText("Comentários sem resposta: 3 para o Claude analisar");
  await expect(faixa(page)).toContainText(`/flux:seguir ${EPICO}`);
  await expect(faixa(page)).toContainText("analisar 3 comentários do PR");
  await expect(faixa(page).getByRole("button", { name: "Voltar para execução" })).toBeVisible();

  const claude = await painel.sessao("comentarios-e2e", EPICO, "publicar");
  const { bug } = await claude<{ bug: { key: string } }>("POST", `/epicos/${EPICO}/bugs`, {
    title: "Recibo se perde quando o e-mail falha",
    description: "O envio não tenta de novo.",
    criticality: "alta",
    happensOnMain: false,
    criteria: [{ text: "Falha no envio tenta de novo", howToVerify: "pnpm test" }],
  });
  await claude("POST", `/epicos/${EPICO}/comentarios/analise`, {
    comments: [
      {
        id: "l1",
        result: "procede",
        reason: "O envio falha sem nova tentativa, em src/recibo/enviar.ts:48.",
        reply: "Procede. Vamos incluir a nova tentativa.",
        bugKey: bug.key,
      },
      {
        id: "l2",
        result: "nao_procede",
        reason: "O login já é exigido para todas as rotas, em src/app.ts:20.",
        reply: "O login já é exigido antes desta rota, em src/app.ts:20.",
      },
      { id: "c3", result: "sem_resposta", reason: "É um elogio." },
    ],
  });

  await expect(faixa(page)).toContainText("Revisar 3 comentários do PR");
  await capturar(page, "08", "epico-revisar-comentarios");
  await faixa(page).getByRole("button", { name: "Revisar comentários" }).click();
  const tela = page.getByRole("dialog", { name: "Revisar comentários dos PRs" });
  await expect(tela.locator("[data-comment]")).toHaveCount(3);
  await tela.getByRole("button", { name: "Concluir e publicar" }).click();
  await expect(tela.getByRole("alert")).toHaveText("Escolha uma das opções.");
  await tela.getByLabel("Corrigir agora").check();
  await expect(tela).toContainText(
    "1 resposta será publicada no GitHub. O épico volta para Executar.",
  );
  await conferirAcessibilidade(page);
  await capturar(page, "08", "revisar-comentarios");
  await tela
    .locator('[data-comment="l2"]')
    .getByLabel("Resposta", { exact: true })
    .fill("O login já é exigido em src/app.ts:20.");
  expect(existsSync(enviadas)).toBe(false);
  await tela.getByRole("button", { name: "Concluir e publicar" }).click();
  await expect(tela).toBeHidden();
  expect(readFileSync(enviadas, "utf8")).toBe(
    "token-de-trabalho\trepos/loja-exemplo/api/pulls/41/comments/2/replies\tbody=O login já é exigido em src/app.ts:20.\n",
  );
  await conferirFase(page, "executar", "rodada 2");
  await expect(bloco(page, "Pull requests")).toContainText("1 à espera da correção");
});
