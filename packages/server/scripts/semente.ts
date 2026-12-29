export const EMPRESA = {
  id: "loja-exemplo",
  name: "Loja Exemplo",
  scale: "40 lojas, 2 milhões de pedidos por ano, pico às 18h.",
  overview: `A Loja Exemplo vende por um site próprio e por um aplicativo de balcão. O pedido não pode parar de entrar em horário comercial.

## Repositórios

- **api**: serviço de pedidos, em Node, com banco relacional. Atende o site, o balcão e o parceiro de entrega.
- **web**: site e área do lojista, em React. Só conversa com a api.

## Ambientes

Máquina, homologação e produção. Há uma réplica de produção só para leitura.`,
};

export const EVIDENCIA =
  "pnpm test: 118 arquivos, 956 testes, 0 falhas; GET /v1/pedidos devolveu 200 com 3 itens";

export const secoes = (textos: Record<string, string>) =>
  Object.entries(textos)
    .map(([titulo, texto]) => `## ${titulo}\n\n${texto}`)
    .join("\n\n");

export type Assunto = { titulo: string; resumo: string; motivo: string };

export const DOCUMENTOS: Record<string, (assunto: Assunto) => string> = {
  plano: ({ titulo, resumo }) =>
    secoes({
      "Resumo técnico": `${titulo}. ${resumo}`,
      "Situação atual":
        "A consulta de pedidos já filtra por loja e período em `api/src/pedidos/listar.ts`. Não há nada pronto para esta mudança.",
      Impacto: "Afeta a área do lojista e o serviço de pedidos. O aplicativo de balcão não muda.",
      Solução:
        "Uma rota nova na api, atrás de permissão, e uma tela que a consome. Migração aditiva, sem apagar coluna.",
      "Estratégia de testes":
        "Teste de unidade nas regras, teste de rota com banco temporário e teste de tela no navegador.",
      "Deploy e volta": "Sobe a api, depois o site. A volta é publicar a versão anterior do site.",
      "O que não foi conferido": "O tempo de resposta com a base completa de produção.",
    }),
  "plano-executivo": ({ resumo, motivo }) =>
    secoes({
      Resumo: resumo,
      "Descrição da mudança":
        "O lojista passa a ter a função na área dele, sem depender do suporte.",
      Justificativa: motivo,
      "Análise de impacto": "Só quem usa a área do lojista percebe. O pedido continua entrando.",
      Riscos: "Consulta pesada no horário de pico. Tratado com limite por pedido e uso da réplica.",
      "Plano de execução": "Três dias de trabalho, publicação numa terça à noite.",
      "Plano de rollback": "Publicar a versão anterior do site. Leva cinco minutos.",
    }),
  relatorio: ({ resumo }) =>
    secoes({
      "Em resumo": `Pronto para conferência. ${resumo}`,
      "O que foi feito": "- Rota nova na api, com permissão\n- Tela na área do lojista",
      "Como foi testado": "118 arquivos de teste, 956 testes, 0 falhas.",
      "O que falta": "Nada do que foi combinado.",
    }),
  conferencia: () =>
    secoes({
      Veredito: "Pode subir com ressalvas.",
      Bloqueios: "Nenhum.",
      Ressalvas: "A mensagem de saldo zerado tem um erro de acento. Não atrapalha o uso.",
      "Defeitos encontrados": "Um, de criticidade baixa, já registrado como bug do épico.",
      "O que foi conferido e passou": "Todas as tarefas da rodada, com teste e navegador.",
      "O que não foi possível conferir": "O comportamento com mais de 40 lojas ao mesmo tempo.",
      "Diferenças entre os documentos e o observado": "Nenhuma.",
    }),
  "roteiro-deploy": () =>
    [
      "## Antes de começar",
      "- Avisar o grupo de operação\n- Conferir o backup da madrugada\n- Deixar a versão anterior anotada",
      "## Passo 1: aplicar a migração",
      "Rode `pnpm migrar` no servidor da api. Deve responder `1 migração aplicada`.",
      "## Passo 2: publicar a api",
      "Publique a versão nova e espere as duas instâncias ficarem de pé.",
      "## Passo 3: publicar o site",
      "Publique o site no painel de hospedagem. O deploy leva cerca de quatro minutos.\n\nEm seguida abra a tela de recibos e confira se o botão **Enviar por e-mail** aparece.",
      "## Passo 4: ligar a função para uma loja",
      "Ligue `recibo_por_email` só para a loja Centro e peça um recibo de teste.",
      "## Passo 5: ligar para todas as lojas",
      "Ligue `recibo_por_email` para todas e acompanhe os envios por dez minutos.",
      "## Volta completa",
      "Desligue `recibo_por_email` e publique a versão anterior do site.",
    ].join("\n\n"),
  "pedido-aprovacao": ({ resumo }) =>
    secoes({
      Pedido: `Pedimos aprovação para publicar na terça, às 22h.\n\n${resumo}\n\nOs dois PRs já foram conferidos e a volta leva cinco minutos.`,
    }),
};

export const descricaoDePr = (assunto: Assunto, repo: string) =>
  secoes({
    "O que muda": assunto.resumo,
    "O que não muda": "O registro do pedido e o aplicativo de balcão continuam iguais.",
    "Como foi testado": "118 arquivos de teste, 956 testes, 0 falhas. Tela conferida no navegador.",
    "O que o deploy exige":
      repo === "api" ? "Uma migração aditiva antes de publicar." : "A api publicada antes do site.",
    "Outros PRs e ordem": repo === "api" ? "Entra primeiro." : "Entra depois do PR da api.",
  });

type BugDaSemente = [titulo: string, criticidade: string, extra?: Record<string, unknown>];

export const BUGS_GLOBAIS: BugDaSemente[] = [
  ["Total do pedido ignora o frete quando há cupom", "critica"],
  ["Pedido duplicado ao clicar duas vezes em finalizar", "critica"],
  ["Token do parceiro aparece no log de erro", "critica", { category: "seguranca" }],
  ["Relatório de vendas soma pedido cancelado", "alta"],
  ["Estoque negativo depois de devolução parcial", "alta"],
  ["Recibo sai com a data do servidor", "alta"],
  ["Lojista enxerga pedido de outra loja pelo link", "alta", { category: "seguranca" }],
  ["Entrega agendada aparece um dia antes", "alta", { waitingOn: "resposta do parceiro" }],
  ["Aviso de pagamento não chega para boleto", "alta"],
  ["Busca de produto não encontra acento", "media"],
  ["Foto do produto some depois de editar o preço", "media"],
  ["Filtro de período não aceita o mesmo dia", "media"],
  ["Tela de clientes trava com mais de mil linhas", "media"],
  ["Desconto percentual arredonda para cima", "media"],
  ["Nome longo quebra a etiqueta de envio", "media"],
  ["Cancelar pedido não devolve o cupom", "media"],
  ["Aba de histórico abre sempre na primeira página", "media"],
  ["Importação de produtos aceita preço vazio", "media", { seenOnlyInCode: true }],
  ["Horário da loja ignora feriado", "media", { waitingOn: "lista de feriados do comercial" }],
  ["Mensagem de erro mostra código em inglês", "media"],
  ["Ícone de carregamento fica preso ao voltar", "baixa"],
  ["Texto do rodapé com o ano errado", "baixa"],
  ["Ordem alfabética separa maiúsculas", "baixa"],
  ["Campo de telefone aceita letra", "baixa"],
  ["Botão de imprimir desalinhado no tablet", "baixa"],
  ["Cor do aviso igual à do sucesso", "baixa"],
  ["Link de ajuda abre na mesma aba", "baixa"],
  ["Contador do carrinho não anima", "baixa"],
  ["Rótulo cortado no filtro de lojas", "baixa"],
  ["Plural errado em 1 itens", "baixa"],
];
