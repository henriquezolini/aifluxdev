<!-- Preenchido a partir do modelo do plano. -->

## Resumo técnico

O balcão passa a mostrar o saldo do produto no momento da venda, sem recarregar a tela. A api avisa cada balcão da loja quando o saldo muda, por uma conexão aberta de servidor para navegador (SSE). Quando essa conexão cai, o balcão volta a perguntar o saldo a cada 15 segundos e mostra a hora do último valor conhecido.

O resumo para quem decide está no [plano executivo](plano-executivo.md). O que precisa ser feito no dia está no [roteiro de deploy](roteiro-deploy.md#passo-1-aplicar-a-migracao).

São três tarefas: T-6 cria o aviso de mudança, T-7 mantém a venda de pé sem o serviço de estoque e T-8 valida o conjunto. Não há mudança no site nem no aplicativo do parceiro.

### O que muda para cada parte

| Parte               | Hoje                                  | Depois                            | Quem percebe | Risco  |
| ------------------- | ------------------------------------- | --------------------------------- | ------------ | ------ |
| Balcão              | Mostra o saldo de quando a tela abriu | Mostra o saldo atual, com a hora  | Vendedor     | Médio  |
| api                 | Responde quando perguntam             | Avisa quando muda                 | Ninguém      | Médio  |
| Serviço de estoque  | Grava o saldo e termina               | Grava o saldo e registra o evento | Ninguém      | Baixo  |
| Site                | Consulta o saldo na página do produto | Igual                             | Ninguém      | Nenhum |
| Parceiro de entrega | Recebe o saldo uma vez por dia        | Igual                             | Ninguém      | Nenhum |

## Situação atual

O balcão carrega o saldo uma vez, quando o vendedor abre o produto. A consulta está em `api/src/estoque/saldo.ts` e é chamada pela tela em web/src/balcao/Produto.tsx:88. Depois disso o número fica parado até alguém recarregar.

### Como a venda acontece

1. O vendedor lê o código de barras.
2. A tela pede o produto e o saldo.
3. O vendedor conversa com o cliente. Isso leva de 2 a 10 minutos.
4. A venda é fechada e o serviço de estoque baixa o saldo.
5. Se o saldo já acabou, a baixa grava um número negativo.

O problema está entre os passos 3 e 4. Outra venda pode levar a última peça nesse meio tempo, e ninguém fica sabendo até a contagem da noite.

### Quantas vezes isso acontece

Os números são dos últimos 30 dias, lidos na réplica de produção com a consulta abaixo.

```sql
SELECT
  l.nome AS loja,
  count(*) AS vendas_sem_saldo,
  round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS parte_do_total
FROM vendas v
JOIN lojas l ON l.id = v.loja_id
WHERE v.criada_em >= now() - interval '30 days'
  AND v.saldo_depois < 0
GROUP BY l.nome
ORDER BY vendas_sem_saldo DESC
LIMIT 10;
```

| Loja          | Vendas sem saldo | Parte do total | Vendas no período | Balcões | Pico por minuto | Tempo médio de venda | Última contagem |
| ------------- | ---------------: | -------------: | ----------------: | ------: | --------------: | -------------------- | --------------- |
| Centro        |               42 |          23,7% |            18.204 |       9 |              14 | 4 min 10 s           | 28 de abril     |
| Praia         |               31 |          17,5% |            12.977 |       7 |              11 | 5 min 02 s           | 28 de abril     |
| Norte         |               27 |          15,3% |            11.350 |       6 |               9 | 3 min 48 s           | 27 de abril     |
| Estação       |               19 |          10,7% |             9.812 |       5 |               9 | 3 min 15 s           | 28 de abril     |
| Universitária |               14 |           7,9% |             8.440 |       5 |               8 | 2 min 56 s           | 25 de abril     |
| Jardim        |               12 |           6,8% |             7.905 |       4 |               6 | 4 min 31 s           | 28 de abril     |
| Mercado       |               11 |           6,2% |             7.120 |       4 |               6 | 3 min 40 s           | 26 de abril     |
| Sul           |                9 |           5,1% |             6.004 |       3 |               5 | 4 min 22 s           | 28 de abril     |
| Serra         |                7 |           4,0% |             4.311 |       3 |               4 | 6 min 05 s           | 24 de abril     |
| Porto         |                5 |           2,8% |             3.950 |       2 |               4 | 3 min 59 s           | 28 de abril     |

Foram 177 vendas sem saldo no mês. As três primeiras lojas somam mais da metade, e são também as que têm mais balcões abertos ao mesmo tempo.

### O que já existe e pode ser aproveitado

- O serviço de estoque já grava cada baixa em `movimentos_estoque`, com loja, produto e quantidade.
- A api já mantém conexões abertas para o painel de pedidos, em `api/src/tempo-real/canal.ts`.
- O balcão já tem um componente de aviso no rodapé, usado quando a impressora está sem papel.

O recibo por e-mail, do EP-2, usa o mesmo canal de avisos. Nada dele muda.

### O que não existe

- Nenhum lugar guarda o saldo com a hora em que foi calculado.
- A api não sabe quais produtos estão abertos em cada balcão.
- Não há teste que simule o serviço de estoque fora do ar.

## Impacto

### Repositórios e pastas

| Repositório | Pasta            | O que muda                                   |
| ----------- | ---------------- | -------------------------------------------- |
| api         | `src/estoque`    | Leitura do saldo com a hora e versão         |
| api         | `src/tempo-real` | Um tipo novo de aviso no canal que já existe |
| api         | `migracoes`      | Uma tabela nova e um índice                  |
| api         | `src/balcao`     | Rota que abre a conexão e rota de consulta   |

Todo o trabalho sai na branch `feat/LE-104-estoque-ao-vivo`, no repositório api. A tela do balcão é servida por ele.

### Quem usa o saldo hoje

- [x] Tela de venda do balcão
- [x] Página do produto no site
- [x] Relatório de reposição, às 6h
- [x] Carga diária do parceiro de entrega
- [ ] Aplicativo do gerente, que ainda não foi publicado

Os quatro primeiros continuam lendo de `saldos`. A coluna antiga não muda de nome, de tipo nem de significado.

### O que não pode quebrar

> O balcão não pode travar se o serviço de estoque cair.

Essa é a condição mais importante do épico, e é o que T-7 garante. A venda precisa fechar com o serviço de estoque fora do ar, com a conexão caída e com a api reiniciando no meio do atendimento.

## Solução

### Visão geral

O caminho de uma mudança de saldo, do início ao fim:

```
baixa no estoque
  -> movimentos_estoque (já existe)
  -> saldo_atual (nova)
  -> aviso no canal da loja
  -> balcões com o produto aberto
```

Cada passo pode falhar sem derrubar o anterior. Se o aviso não sair, o saldo continua certo no banco e o balcão o encontra na consulta seguinte.

### Tabela nova

O saldo ganha uma tabela própria, com a hora e um número de versão. A versão serve para o balcão descartar um aviso que chegou atrasado.

```sql
CREATE TABLE saldo_atual (
  loja_id     bigint      NOT NULL REFERENCES lojas (id),
  produto_id  bigint      NOT NULL REFERENCES produtos (id),
  quantidade  integer     NOT NULL,
  versao      bigint      NOT NULL DEFAULT 1,
  mudou_em    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (loja_id, produto_id)
);

CREATE INDEX saldo_atual_por_mudanca
  ON saldo_atual (loja_id, mudou_em DESC);
```

A tabela nasce vazia e é preenchida por uma carga única, descrita em [Carga inicial](#carga-inicial).

### Atualização do saldo

A baixa grava o movimento e atualiza o saldo na mesma transação. Não há fila entre os dois, então não existe momento em que um esteja certo e o outro não.

```sql
INSERT INTO saldo_atual (loja_id, produto_id, quantidade)
VALUES ($1, $2, $3)
ON CONFLICT (loja_id, produto_id) DO UPDATE
SET quantidade = saldo_atual.quantidade + EXCLUDED.quantidade,
    versao     = saldo_atual.versao + 1,
    mudou_em   = now()
RETURNING quantidade, versao, mudou_em;
```

Duas baixas ao mesmo tempo esperam uma pela outra na mesma linha. No teste com 50 baixas simultâneas do mesmo produto, a espera maior foi de 18 ms.

### Aviso para o balcão

Depois que a transação termina, a api publica um aviso no canal da loja:

```json
{
  "tipo": "saldo",
  "produto": 48213,
  "quantidade": 3,
  "versao": 912,
  "mudouEm": "2026-05-04T14:22:10Z"
}
```

O balcão assina só os produtos que estão na tela. Ao fechar a venda, a assinatura termina.

| Campo        | Tipo        | Para que serve                        | Exemplo                | Se faltar                 |
| ------------ | ----------- | ------------------------------------- | ---------------------- | ------------------------- |
| `tipo`       | texto       | Separa este aviso dos outros do canal | `saldo`                | O aviso é ignorado        |
| `produto`    | número      | Identifica a linha na tela            | `48213`                | O aviso é ignorado        |
| `quantidade` | número      | O saldo depois da baixa               | `3`                    | O aviso é ignorado        |
| `versao`     | número      | Descarta aviso fora de ordem          | `912`                  | O balcão consulta de novo |
| `mudouEm`    | data e hora | Mostra há quanto tempo mudou          | `2026-05-04T14:22:10Z` | Mostra só o número        |

### Rotas

| Método | Rota                               | Quem chama                               | Resposta                             | Limite       |
| ------ | ---------------------------------- | ---------------------------------------- | ------------------------------------ | ------------ |
| GET    | `/v1/balcao/saldos?produtos=1,2,3` | Balcão, ao abrir e na volta de uma queda | Saldo, versão e hora de cada produto | 50 produtos  |
| GET    | `/v1/balcao/saldos/ao-vivo`        | Balcão, enquanto a venda está aberta     | Conexão aberta com os avisos         | 1 por balcão |

As duas exigem o usuário do balcão e só respondem pela loja dele. Pedir produto de outra loja devolve 404, como já acontece em api/src/pedidos/listar.ts:41.

### Leitura na api

```ts
export async function lerSaldos(loja: number, produtos: number[]): Promise<Saldo[]> {
  const linhas = await banco.consultar(
    `SELECT produto_id, quantidade, versao, mudou_em
       FROM saldo_atual
      WHERE loja_id = $1 AND produto_id = ANY($2)`,
    [loja, produtos],
    { limiteMs: 300 },
  );
  return linhas.map(paraSaldo);
}
```

O limite de 300 ms é proposital. Passado esse tempo, o balcão prefere mostrar o último saldo conhecido a esperar.

### Comportamento da tela

| Situação                        | O que o vendedor vê                         | A venda fecha?       |
| ------------------------------- | ------------------------------------------- | -------------------- |
| Conexão de pé, com saldo        | `3 em estoque`                              | Sim                  |
| Conexão de pé, saldo zerado     | `Sem saldo nesta loja` em vermelho          | Sim, com confirmação |
| Conexão caída há menos de 15 s  | O último saldo, sem aviso                   | Sim                  |
| Conexão caída há mais de 15 s   | `3 em estoque às 14:22` e um aviso discreto | Sim                  |
| Serviço de estoque fora do ar   | `Saldo não confirmado`                      | Sim, com confirmação |
| Produto sem controle de estoque | Nada                                        | Sim                  |

A mudança do número não pisca nem toca som. O vendedor está atendendo, e o que ele precisa é encontrar o número certo quando olhar.

O desenho aprovado:

![Tela do balcão com o saldo ao lado do preço](tela-do-balcao.png)

### Quando a conexão cai

O navegador tenta abrir de novo sozinho. Enquanto não consegue, o balcão pergunta o saldo dos produtos abertos a cada 15 segundos.

```ts
const PRIMEIRA_ESPERA_MS = 1_000;
const MAIOR_ESPERA_MS = 30_000;

export function proximaEspera(tentativa: number): number {
  const base = Math.min(PRIMEIRA_ESPERA_MS * 2 ** tentativa, MAIOR_ESPERA_MS);
  return base / 2 + Math.random() * (base / 2);
}
```

A parte sorteada evita que os 40 balcões da maior loja voltem todos no mesmo instante depois de uma queda da api.

### Venda sem saldo

Nada impede a venda de um produto com saldo zerado, porque a peça pode estar na mão do cliente. O que muda é que o vendedor precisa confirmar:

1. A tela mostra `Sem saldo nesta loja. A peça está com você?`
2. Ao confirmar, a venda segue e fica marcada para contagem.
3. A contagem da noite lista primeiro os produtos marcados.

A pergunta foi escolhida com três gerentes. A alternativa, bloquear a venda, foi recusada por eles.

### O que foi considerado e recusado

#### Consultar a cada segundo

Seria mais simples, sem conexão aberta. Com 212 balcões e em média 4 produtos por tela, daria perto de 850 consultas por segundo no pico, contra as 120 de hoje.

#### Usar uma fila externa

Resolve a entrega entre várias instâncias, mas traz um serviço novo para manter. As duas instâncias da api já conversam pelo banco, e o volume cabe nisso com folga.

#### Bloquear a venda sem saldo

Recusado pelos gerentes. O saldo do sistema erra mais do que o olho do vendedor.

## Carga inicial

A tabela nova precisa começar com o saldo certo de cada loja. A carga roda uma vez, depois da migração e antes de publicar a api.

### Consulta da carga

```sql
INSERT INTO saldo_atual (loja_id, produto_id, quantidade, mudou_em)
SELECT
  m.loja_id,
  m.produto_id,
  sum(m.quantidade),
  max(m.criado_em)
FROM movimentos_estoque m
GROUP BY m.loja_id, m.produto_id
ON CONFLICT (loja_id, produto_id) DO NOTHING;
```

São 1,9 milhão de linhas em `movimentos_estoque` e 214 mil pares de loja e produto. Na homologação, com metade do volume, levou 21 segundos.

### Conferência da carga

A soma da tabela nova precisa bater com a tabela antiga, loja por loja. A consulta completa está em [consultas-de-conferencia.sql](consultas-de-conferencia.sql), e a última contagem de cada loja está em [contagem-por-loja.csv](contagem-por-loja.csv).

```sql
SELECT s.loja_id, count(*) AS diferentes
FROM saldos s
JOIN saldo_atual a USING (loja_id, produto_id)
WHERE s.quantidade <> a.quantidade
GROUP BY s.loja_id
ORDER BY diferentes DESC;
```

O resultado esperado é nenhuma linha. Qualquer diferença para a subida, porque quer dizer que há um movimento sendo gravado fora do caminho conhecido.

### Durante a carga

As vendas continuam. Uma baixa feita durante a carga encontra a linha ainda vazia, grava a própria quantidade e deixa o saldo errado. Para evitar isso:

- a carga roda por loja, em ordem de menor movimento;
- cada loja é travada por no máximo 400 ms;
- a conferência roda duas vezes, com um minuto de intervalo.

## Desempenho

### Carga esperada

| Medida                                  |         Hoje | Depois | Limite combinado | Folga | Onde foi medido     | Observação                              |
| --------------------------------------- | -----------: | -----: | ---------------: | ----: | ------------------- | --------------------------------------- |
| Consultas de saldo por segundo, no pico |          120 |     35 |              300 |   88% | Réplica de produção | Cai porque o aviso substitui a consulta |
| Conexões abertas por instância          |           60 |    270 |            1.000 |   73% | Homologação         | Um balcão por conexão                   |
| Avisos por segundo, no pico             |            0 |     90 |              500 |   82% | Estimado            | 14 vendas por minuto na maior loja      |
| Tempo até o balcão atualizar            | não atualiza |  0,6 s |              2 s |   70% | Homologação         | Medido com 50 balcões                   |
| Memória da api                          |       410 MB | 455 MB |             1 GB |   55% | Homologação         | 40 KB por conexão                       |
| Tamanho da tabela nova                  |            0 |  31 MB |           200 MB |   85% | Homologação         | Cresce com produtos, não com vendas     |

### Plano da consulta

A leitura usa a chave primária e não depende do tamanho da tabela:

```
Index Scan using saldo_atual_pkey on saldo_atual
  Index Cond: ((loja_id = 12) AND (produto_id = ANY ('{48213,48214,50117}')))
  Buffers: shared hit=9
Execution Time: 0.071 ms
```

### O que acontece no pior caso

Se as duas instâncias da api reiniciarem ao mesmo tempo, os 212 balcões tentam voltar juntos. Com a espera sorteada, a maior rajada medida foi de 31 conexões por segundo, por 9 segundos.

## Segurança

### Quem pode ler

- O balcão só recebe avisos da própria loja. A loja vem do usuário, nunca do endereço.
- O canal não leva preço, cliente nem vendedor.
- A conexão cai em até um minuto depois que o usuário perde o acesso.

### Entrada de dados

Os códigos de produto são convertidos para número antes de chegar ao banco. Mais de 50 códigos no mesmo pedido devolve 400, com a mensagem `Peça até 50 produtos por vez`.

### Registro

A abertura e a queda de cada conexão ficam no log, com loja e balcão. O saldo em si não é registrado, porque já está em `movimentos_estoque`.

## Estratégia de testes

### O que cada camada confere

| Camada  | O que confere                                                              | Onde fica              | Quantos casos |
| ------- | -------------------------------------------------------------------------- | ---------------------- | ------------: |
| Unidade | Espera entre tentativas, descarte de versão antiga, texto de cada situação | `api/src/**/*.test.ts` |            34 |
| Banco   | Baixas simultâneas, carga inicial, volta da migração                       | `api/test/banco`       |            11 |
| Rota    | Permissão, limite de produtos, loja errada                                 | `api/test/rotas`       |            16 |
| Tela    | Mudança ao vivo, queda, volta e venda sem saldo                            | `api/test/navegador`   |             9 |

### Casos que não podem faltar

- [ ] Duas vendas da última peça no mesmo segundo
- [ ] Aviso que chega depois de um mais novo
- [ ] Serviço de estoque fora do ar durante a venda inteira
- [ ] api reiniciada com a venda aberta
- [ ] Usuário que troca de loja sem sair do sistema
- [ ] Produto sem controle de estoque

### Simulação de queda

O teste sobe a api com um serviço de estoque falso, que pode ser parado no meio:

```bash
pnpm test:navegador --grep "sem o serviço de estoque"
```

A venda precisa fechar em menos de 3 segundos com o serviço parado. Esse é o critério de T-7.

### Teste com volume

Um programa abre 250 conexões e grava 100 baixas por segundo durante 10 minutos. O resultado fica em [saida-do-teste-de-carga.txt](saida-do-teste-de-carga.txt).

## Tarefas

### Ordem do trabalho

| Tarefa | Depende de | Entrega                                                             | Como saber que ficou pronto                           |
| ------ | ---------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| T-6    | Nada       | Tabela, carga, aviso e rotas                                        | O saldo muda em até 2 segundos em outro balcão        |
| T-7    | T-6        | Volta da conexão, consulta de 15 s e venda sem confirmação de saldo | A venda fecha com o serviço de estoque parado         |
| T-8    | T-6 e T-7  | Validação no navegador, com volume                                  | Todos os testes passam e o fluxo foi usado de verdade |

### T-6: avisar o balcão quando o saldo muda

1. Migração da tabela `saldo_atual`.
2. Baixa e saldo na mesma transação.
3. Carga inicial, com a conferência.
4. Aviso no canal da loja.
5. Rotas de consulta e de conexão.

### T-7: funcionar sem o serviço de estoque

1. Espera crescente para reabrir a conexão.
2. Consulta a cada 15 segundos enquanto ela não volta.
3. Texto de saldo não confirmado.
4. Confirmação da venda sem saldo.

### T-8: validação final

1. Rodar todos os testes.
2. Usar dois navegadores com a mesma loja.
3. Derrubar e subir a api com a venda aberta.
4. Rodar o teste com volume.

## Deploy e volta

### Ordem

1. Migração, que só cria a tabela.
2. Carga inicial e conferência.
3. api, uma instância por vez.
4. Ligar `saldo_ao_vivo` para a loja Centro.
5. Ligar para as outras lojas no dia seguinte.

O passo a passo, com o que conferir em cada um, está no [roteiro de deploy](roteiro-deploy.md).

### Volta

Desligar `saldo_ao_vivo` devolve o comportamento antigo em até um minuto, sem publicar nada. A tabela nova pode ficar: ninguém mais a lê.

```sql
UPDATE configuracoes
SET valor = 'false'
WHERE chave = 'saldo_ao_vivo';
```

Se for preciso apagar a tabela, isso fica para outro dia:

```sql
DROP TABLE IF EXISTS saldo_atual;
```

### O que acompanhar depois

| Sinal                         | Normal         | Preocupa             | O que fazer                           |
| ----------------------------- | -------------- | -------------------- | ------------------------------------- |
| Conexões abertas              | 180 a 270      | Acima de 600         | Ver se há balcão abrindo mais de uma  |
| Tempo do aviso                | Até 1 s        | Acima de 3 s         | Desligar `saldo_ao_vivo` e investigar |
| Erros na rota de saldos       | Até 5 por hora | Acima de 50 por hora | Desligar `saldo_ao_vivo`              |
| Vendas marcadas para contagem | 5 a 10 por dia | Acima de 40 por dia  | Conferir a carga da loja              |

## Riscos

### Saldo do sistema diferente da prateleira

O vendedor vai confiar mais no número, e o número pode estar errado. A contagem da noite continua sendo a verdade, e a venda sem saldo entra nela primeiro.

### Rede instável na loja

Três lojas têm quedas de rede toda semana. Para elas, o balcão vai passar parte do dia no modo de consulta a cada 15 segundos. O resultado ainda é melhor do que o de hoje.

### Movimento gravado fora do caminho conhecido

Se algum programa grava em `saldos` sem passar pelo serviço de estoque, a tabela nova não fica sabendo. Foram procurados todos os lugares que gravam nela:

| Quem grava               | Onde                             | Passa pelo serviço? |
| ------------------------ | -------------------------------- | ------------------- |
| Venda no balcão          | api/src/balcao/fechar.ts:132     | Sim                 |
| Venda no site            | api/src/pedidos/confirmar.ts:77  | Sim                 |
| Devolução                | api/src/devolucoes/receber.ts:54 | Sim                 |
| Contagem da noite        | api/src/estoque/contagem.ts:29   | Sim                 |
| Acerto manual do suporte | Direto no banco                  | Não                 |

O acerto manual passa a ter um comando próprio, que usa o mesmo caminho.

### Navegador antigo no balcão

Dois balcões da loja Serra usam um navegador de 2021. A conexão aberta funciona nele, e isso foi conferido numa máquina igual.

## Textos da tela

Os textos foram lidos em voz alta com dois vendedores. Os que geraram dúvida foram trocados.

| Situação           | Texto escolhido         | Texto recusado         | Por quê                                   |
| ------------------ | ----------------------- | ---------------------- | ----------------------------------------- |
| Saldo normal       | `3 em estoque`          | `Qtd. disp.: 3`        | Abreviação confunde quem acabou de entrar |
| Saldo zerado       | `Sem saldo nesta loja`  | `Produto indisponível` | O produto pode estar na mão do cliente    |
| Conexão caída      | `3 em estoque às 14:22` | `Dados desatualizados` | A hora diz mais do que o aviso            |
| Serviço fora do ar | `Saldo não confirmado`  | `Erro ao consultar`    | Não é um erro que o vendedor resolva      |
| Confirmação        | `A peça está com você?` | `Deseja continuar?`    | Pergunta o que importa                    |

### Onde o texto aparece

O saldo fica ao lado do preço, na mesma linha e com o mesmo tamanho. O aviso de conexão fica no rodapé, junto do aviso da impressora, e some sozinho quando a conexão volta.

### Leitura por programa de voz

O número é anunciado quando muda, uma vez, sem interromper o que está sendo falado. A cor vermelha nunca é a única pista: o texto muda junto.

## Contagem da noite

A contagem é feita por uma pessoa, das 21h às 23h, com o relatório impresso. O que muda é a ordem da lista.

### Ordem nova da lista

1. Produtos vendidos com a confirmação de saldo zerado.
2. Produtos com mais de três baixas no dia.
3. O resto, pela posição na prateleira.

```sql
SELECT p.codigo, p.nome, a.quantidade, count(v.id) FILTER (WHERE v.sem_saldo) AS confirmadas
FROM saldo_atual a
JOIN produtos p ON p.id = a.produto_id
LEFT JOIN vendas_itens v
  ON v.produto_id = a.produto_id
 AND v.loja_id = a.loja_id
 AND v.criado_em >= current_date
WHERE a.loja_id = $1
GROUP BY p.codigo, p.nome, a.quantidade, p.posicao
ORDER BY confirmadas DESC, count(v.id) > 3 DESC, p.posicao;
```

### Acerto depois da contagem

Quando a contagem corrige um saldo, o balcão recebe o aviso como em qualquer outra mudança. Não há caminho especial, e por isso não há teste separado para ele.

## Convivência com o que já existe

### Chave desligada

Com `saldo_ao_vivo` desligada, a tela pede o saldo uma vez, ao abrir o produto, como hoje. As duas rotas novas respondem, mas ninguém as chama.

### Chave ligada em parte das lojas

| Loja com a chave         | Loja sem a chave  | O que pode confundir                                |
| ------------------------ | ----------------- | --------------------------------------------------- |
| Vê o saldo mudar         | Vê o saldo parado | Vendedor que trabalha nas duas estranha a diferença |
| Confirma venda sem saldo | Vende direto      | A contagem das duas fica diferente por alguns dias  |

Por isso o intervalo entre a primeira loja e as outras é de um dia, e não de uma semana.

### Versões diferentes da api

Durante a publicação, uma instância fica na versão nova e a outra na antiga por cerca de três minutos. A antiga grava a baixa sem atualizar `saldo_atual`. Para cobrir esse intervalo, a conferência da carga roda de novo no fim, e corrige só as linhas diferentes.

## Prazo

| Dia | Trabalho                                | Quem            |
| --- | --------------------------------------- | --------------- |
| 1   | T-6: migração, carga e aviso            | Claude          |
| 2   | T-7: queda da conexão e venda sem saldo | Claude          |
| 3   | T-8: validação e teste com volume       | Claude          |
| 4   | Conferência e publicação dos PRs        | Você e o Claude |
| 5   | Subida na loja Centro, às 22h           | Você            |

## Decisões tomadas

1. O balcão não bloqueia venda sem saldo. Pede confirmação.
2. O aviso leva o saldo pronto, não a diferença. Perder um aviso não deixa o número errado.
3. A consulta de reserva é de 15 segundos. Menos do que isso não muda a experiência e dobra as consultas.
4. A chave `saldo_ao_vivo` liga por loja.
5. O texto de saldo zerado é `Sem saldo nesta loja`, sem ponto de exclamação e sem som.

## O que não foi conferido

- O comportamento com mais de 40 balcões abertos na mesma loja. Nenhuma loja tem isso hoje.
- O tempo da carga com a base completa. A estimativa, a partir da homologação, é de 45 segundos.
- A rede das lojas Serra e Porto no horário de pico.

## Palavras usadas neste plano

- **Baixa:** a saída de uma peça do estoque, por venda, perda ou troca.
- **Saldo:** quantas peças a loja tem, segundo o sistema.
- **Contagem:** quantas peças a loja tem, segundo quem contou.
- **Balcão:** um computador de venda. Uma loja tem de 2 a 9.
- **Conexão aberta:** o canal por onde a api avisa o balcão, sem ele perguntar.
- **Chave:** a configuração que liga ou desliga a função em cada loja.
- **Réplica:** a cópia do banco de produção usada só para leitura.
- **Rodada:** cada vez que o épico passa pela conferência.

## O que fica para depois

1. Mostrar o saldo das lojas vizinhas, pedido pela loja Praia.
2. Avisar o gerente quando um produto zera antes da reposição.
3. Levar o saldo ao vivo para o site. Depende de medir o resultado do balcão por um mês.

Nenhum dos três bloqueia este épico. Se forem aprovados, cada um vira um épico próprio.

## Referências externas

- [Eventos enviados pelo servidor, na MDN](https://developer.mozilla.org/pt-BR/docs/Web/API/Server-sent_events)
- [Inserir ou atualizar, na documentação do PostgreSQL](https://www.postgresql.org/docs/current/sql-insert.html)
