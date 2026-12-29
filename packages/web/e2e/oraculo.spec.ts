import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { OracleSummary } from "@flux/core";
import type { Page } from "@playwright/test";
import { conferirAcessibilidade } from "./apoio.ts";
import { capturar } from "./captura.ts";
import { EMPRESA, expect, type Painel, test } from "./semente.ts";

const RESPOSTA = `**Parecer:** Viável com ajustes

Vale fazer a reserva de estoque no fechamento do pedido, mas dentro da \`api\` e com prazo para expirar. O maior risco é a reserva presa quando o pagamento não termina. Parte disso já está no EP-4: junte os dois antes de começar.

## O que já existe

- O pedido já confere o saldo antes de gravar, em \`api/src/pedidos/fechar.ts:48\`, sem travar a linha. **Conferido.**
- O site mostra o saldo da última carga da página, em \`web/src/carrinho/Resumo.tsx:31\`. **Conferido.**
- Dois pedidos ao mesmo tempo podem vender a última peça. **Deduzido** da falta de trava na consulta acima.

## Alternativas

| Alternativa | A favor | Contra | Custo |
| --- | --- | --- | --- |
| Não fazer | Nada a manter | A venda sem saldo continua e o atendimento resolve na mão | Nenhum agora |
| Baixar o saldo na mesma transação do pedido | Simples, usa a tabela atual | O saldo fica preso se o pagamento falhar | Pequeno |
| Reserva com prazo, na \`api\` | Resolve a disputa e devolve o saldo sozinha | Exige uma rotina para expirar | Médio |
| Serviço próprio de estoque | Isola a regra | Mais uma publicação e consistência entre dois bancos | Grande |

## Recomendação

Reserva com prazo, na \`api\`. É a menor mudança que resolve a disputa e o abandono. Eu mudaria de ideia se outro canal, além do site, passasse a baixar o mesmo saldo.

## Impacto por projeto

| Projeto | O que muda | Evidência |
| --- | --- | --- |
| \`api\` | Tabela de reservas, trava na linha do produto e rotina de expiração | \`api/src/pedidos/fechar.ts:48\` |
| \`web\` | Mensagem quando a peça acaba durante a compra | \`web/src/carrinho/Resumo.tsx:31\` |

## Riscos

1. Reserva presa. Prazo curto e um alerta quando houver reserva vencida.
2. Trava longa em produto muito vendido. Atualização única, sem ler antes.

## Plano em etapas

1. Criar a tabela de reservas, sem uso. Volta: apagar a tabela.
2. Gravar a reserva junto do pedido, desligada por loja. Volta: desligar.
3. Ligar para uma loja e acompanhar por uma semana.

## Perguntas em aberto

- Quanto tempo o cliente tem para pagar? Com menos de 15 minutos, o prazo cabe na sessão do carrinho.
`;

const PERGUNTA =
  "Quero validar esta ideia: reservar o estoque quando o cliente fecha o pedido\n\nO problema que ela resolve: hoje vendemos a última peça duas vezes\nO que não pode quebrar: o pedido por telefone";

const planejar = ({ pasta }: Painel, plano: object) =>
  writeFileSync(join(pasta, ".oraculo-falso.json"), JSON.stringify(plano));

const abrir = async (page: Page, { url }: Painel) => {
  await page.goto(`${url}/${EMPRESA}/oraculo`);
  await expect(page.getByText("ao vivo", { exact: true })).toBeVisible();
};
const perguntar = async (page: Page, texto: string) => {
  await page.getByRole("textbox", { name: "Pergunta" }).fill(texto);
  await page.getByRole("button", { name: "Analisar" }).click();
  await expect(page).toHaveURL(/\/oraculo\/[0-9a-f-]{36}$/);
};
const resposta = (page: Page) => page.getByRole("article", { name: "Resposta do Oráculo" });

test("oráculo: da sugestão ao parecer, e do parecer ao épico", async ({ page, painel }) => {
  planejar(painel, { resposta: "**Parecer:** Viável\n\nPode seguir." });
  await abrir(page, painel);
  await perguntar(page, "Vale trocar o aviso por e-mail por mensagem no celular?");
  await expect(resposta(page)).toContainText("Pode seguir.");

  planejar(painel, { resposta: RESPOSTA });
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Oráculo" })
    .click();
  await expect(page.getByRole("listitem").filter({ hasText: "Vale trocar o aviso" })).toContainText(
    "Viável",
  );
  await conferirAcessibilidade(page);
  await capturar(page, "14", "inicio");
  await page.getByRole("button", { name: "Validar uma ideia" }).click();
  await expect(page.getByRole("textbox", { name: "Pergunta" })).toHaveValue(/^Quero validar/);

  await page.getByLabel("Anexos", { exact: true }).setInputFiles([
    { name: "combinado.md", mimeType: "text/markdown", buffer: Buffer.from("# Combinado\n") },
    { name: ".env", mimeType: "text/plain", buffer: Buffer.from("SENHA=1") },
  ]);
  await expect(page.getByRole("alert")).toContainText("não lê segredos");
  await expect(
    page.getByRole("list", { name: "Anexos escolhidos" }).getByRole("listitem"),
  ).toHaveCount(1);
  await perguntar(page, PERGUNTA);

  await expect(resposta(page)).toContainText("Viável com ajustes");
  await expect(page.getByRole("link", { name: "combinado.md" })).toBeVisible();
  await expect(resposta(page).getByRole("link", { name: "EP-4" })).toHaveAttribute(
    "href",
    `/${EMPRESA}/epicos/EP-4`,
  );
  await conferirAcessibilidade(page);
  await capturar(page, "14", "resposta");
  await page
    .getByRole("navigation", { name: "Seções da resposta" })
    .getByRole("link", { name: "Alternativas" })
    .click();
  await expect(page.getByRole("heading", { name: "Alternativas" })).toBeInViewport();
  await capturar(page, "14", "resposta-tabela");

  const conversa = new URL(page.url()).pathname;
  await page.getByRole("link", { name: "Virar épico" }).click();
  await expect(page).toHaveURL(/\/epicos\/novo$/);
  await expect(page.getByLabel("O que você quer")).toHaveValue(
    new RegExp(`Reserva com prazo[\\s\\S]+\\(${conversa}\\)$`),
  );
  await expect(page.getByLabel("Título")).not.toHaveValue("");
});

test("oráculo: mostra o que está lendo, para e continua a conversa", async ({ page, painel }) => {
  planejar(painel, {
    modo: "pendura",
    partes: 9,
    resposta: RESPOSTA,
    leituras: [
      "api/src/pedidos/fechar.ts",
      "api/src/pedidos/estoque.ts",
      "web/src/carrinho/Resumo.tsx",
    ],
    busca: "saldo",
  });
  await abrir(page, painel);
  await perguntar(page, PERGUNTA);
  const andamento = page.getByRole("region", { name: "Análise em andamento" });
  await expect(andamento).toContainText("Escrevendo");
  await expect(andamento).toContainText("3 arquivos lidos");
  await expect(andamento).toContainText("Lendo web/src/carrinho/Resumo.tsx");
  await expect(andamento).toContainText("O maior risco");
  await conferirAcessibilidade(page);
  await capturar(page, "14", "analisando");
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText("Você parou esta análise.")).toBeVisible();

  planejar(painel, { resposta: "Agora foi." });
  const campo = page.getByRole("textbox", { name: "Continuar a conversa" });
  await campo.fill("Continue");
  await campo.press("Enter");
  await expect(resposta(page)).toContainText("Agora foi.");
  await expect(campo).toHaveValue("");
  await page.reload();
  await expect(resposta(page)).toContainText("Agora foi.");
  await expect(page.getByRole("region", { name: "Sua mensagem" }).last()).toBeInViewport();

  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("button", { name: "Renomear" }).click();
  await page.getByRole("textbox", { name: "Nome" }).fill("Reserva de estoque");
  await page.getByRole("dialog").getByRole("button", { name: "Renomear" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reserva de estoque");
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("button", { name: "Excluir" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page).toHaveURL(/\/oraculo$/);
  expect(await painel.voce<OracleSummary[]>("GET", `/empresas/${EMPRESA}/oraculo`)).toEqual([]);
});

test("oráculo: a falha diz o motivo e deixa repetir", async ({ page, painel }) => {
  planejar(painel, { modo: "limite" });
  await abrir(page, painel);
  await perguntar(page, PERGUNTA);
  await expect(page.getByRole("alert")).toContainText("Volta em 3:45pm");
  await conferirAcessibilidade(page);
  await capturar(page, "14", "falha");
  planejar(painel, { resposta: "Pronto." });
  await page.getByRole("button", { name: "Enviar de novo" }).click();
  await expect(resposta(page)).toContainText("Pronto.");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
