# Etapa 11: bugs globais

## Objetivo

Ao fim desta etapa cada empresa tem uma área fixa, Bugs globais, onde ficam os bugs e as falhas de segurança que já existem na branch principal, fora de qualquer épico. Ali você enxerga centenas de itens sem se perder, escolhe o que corrigir agora, acompanha correção, conferência e publicação de cada um, e vê de onde cada bug veio.

## Antes de começar

- Etapas 01 a 10 marcadas.
- Invocar a skill `frontend-design:frontend-design` e ler `docs/telas/07/direcao.md`.
- Ampliar o `semear.ts` para 300 bugs globais: as 4 criticidades, as 2 categorias, 15 repositórios, todos os status, alguns com dependência entre si, alguns com "o que segura", alguns com PR em cada estado, alguns achados em épico.

## Como o épico global difere de um épico comum

| | Épico comum | Bugs globais (`EP-0`) |
|---|---|---|
| Fases | Sim | Não. O fluxo é por bug |
| Branch e PR | Por repositório do épico | **Por bug** (ou por grupo de bugs que saem juntos) |
| Roteiro de deploy | Um | Um por bug, ligado à tarefa |
| Conferência | Do épico inteiro, com veredito | Por bug, em outra conversa |
| Fim | Você encerra | Nunca encerra. O bug sai da vista quando está em produção |

O fluxo de um bug global:

```
A fazer ──(você marca "corrigir agora")──> fila
fila ──/flux:bugs──> Em andamento ──> Aguardando conferência
     ──outra conversa──> Conferido ──você aprova──> Pronto para PR
Pronto para PR ──você monta um lote──> /flux:bugs publicar L-n ──> PR aberto + pedido de aprovação
          ──você inicia a subida──> passo a passo (você faz, o Claude confere) ──> Aguardando deploy ──> Concluído (só em produção)
```

### Situação

A tela e o `flux` mostram a **situação**, derivada do status, dos PRs e da publicação. Não é gravada, e a máquina de estados da etapa 02 não muda. A tarefa de épico usa a mesma lista, com os PRs do épico em conjunto (decisão 36).

| Situação | Quando | No filtro |
|---|---|---|
| A fazer | `todo` | `a_fazer` |
| Em andamento | `doing` | `em_andamento` |
| Bloqueado | `blocked` | `bloqueado` |
| Aguardando conferência | `review` | `em_conferencia` |
| Conferido | `verified` | `conferido` |
| Pronto para PR | `done`, sem PR ou só com PR fechado | `pronto_para_pr` |
| PR aberto | `done`, com algum PR aberto | `pr_aberto` |
| Aguardando deploy | `done`, com PR mesclado e fora de produção | `aguardando_deploy` |
| Concluído | `done`, com todos os PRs em produção | `concluido` |
| Descartado | `discarded` | `descartado` |

Com vários PRs vale o menos avançado. **Aberto** é tudo o que não está Concluído nem Descartado: é o que a lista padrão, os números do cabeçalho e o contador do menu contam.

## Os documentos de um bug global

| Documento | De quem é | Quando nasce | Obrigatório |
|---|---|---|---|
| Registro do bug (problema, onde, como reproduzir, correção, teste que prova) | O próprio cartão | Ao registrar | Sim |
| Execução (branch, commits, evidências, nota de entrega) | Campos do cartão | Na correção | Sim, para entregar |
| `roteiro-deploy` | Do bug, ou do grupo | Na correção | **Sim: sem ele a entrega é recusada** |
| `anexo` (capturas, chamadas antes e depois) | Do bug | Na correção e na conferência | Não |
| Conferência | Evidência no cartão, de outra conversa | Na conferência | Sim, para ficar Conferido |
| `pedido-aprovacao` | Do **lote** | Na publicação | Sim, para entregar o lote |
| Roteiro do dia | Do **lote**: os passos dos roteiros dos bugs, em ordem. Não é arquivo: é montado a partir deles | Na publicação | Sim |
| `plano` e `plano-executivo` | Do `EP-0`, uma vez | — | Não |

## O que construir

### 1. Domínio e API (complementos)

O que entra aqui no domínio e na API é só o que está nesta lista, com teste. `publicationOrder`, `Task.code`, `Task.targets`, `bugRequiresCode`, `flux bug listar` e `flux bug fila` já vêm das etapas 02 a 04:

- `situation`, **derivada** do status e dos PRs ligados à tarefa (tabela acima). Não é gravada.
- `Bug.group`: texto opcional. Bugs com o mesmo grupo saem na mesma branch, com um commit por bug (a ordem de trabalho `bugs-globais` respeita).
- Bug Concluído ou Descartado sai da lista padrão; volta pelo filtro de situação.
- Regras: `assumir` um bug global exige que ele não tenha `waitingOn` preenchido e que as dependências estejam ao menos em `review`; em empresa com `bugRequiresCode`, exige também `code` (regra já no `core`, etapa 02). PR de bug global só é registrado dentro de um lote, para bug em `done` (você aprovou antes de publicar); a recusa diz isso. A exceção é PR que já existia e resolve o bug (aberto por outra pessoa): registrado com `--existente`, sem lote.
- `POST /tarefas/:t/fila` (só você) e `POST /empresas/:c/bugs/fila` em lote. `PATCH /tarefas/:t` aceita, vindo de você, `priority`, `waitingOn`, `group`, `code` e `criticality`: no épico global, priorizar é decisão sua.
- `GET /empresas/:c/bugs`: filtros `situacao`, `criticidade`, `categoria`, `repo`, `fila`, `espera`, `achadoEm`, `q` (FTS5); ordenação; paginação por cursor. `GET /empresas/:c/bugs/resumo`: contagens por criticidade, categoria, repositório e situação.
- `nextAction` do `EP-0` e dos lotes: conforme a tabela da etapa 02 (montar lote, publicar lote, enviar pedido, passos, encerrar).
- Pedido livre (`docs/README.md`, decisão 39): "Pedir ao Claude" no alto da página, o bloco Pedidos quando houver algum, e a resposta com os descartes propostos, do mais crítico ao mais leve, todos marcados. Aprovar descarta os marcados.
- CLI: `flux bug listar` ganha os filtros novos, e `--tudo` mostra a lista sem corte. As formas do atalho `/flux:bugs` (`conferir`, `publicar L-n`, `subir L-n`) já existem desde as etapas 04 e 05.

### 2. Página (`/:empresa/bugs`)

**Topo: o que fazer agora.** A mesma faixa de próxima ação da página do épico, para o `EP-0`: "12 conferidos esperando sua aprovação"; ou "105 aguardando conferência, Claude parado", com o `CommandLine` `/flux:bugs conferir`, a marca "conversa nova" e "10 por conversa"; ou "8 na fila, Claude parado", com o `CommandLine` `/flux:bugs`; ou a sessão ativa e o bug em que ela está.

**Cabeçalho**, em um cartão só, na largura toda:

- quantos bugs estão abertos, com uma barra fina dividida por criticidade e a legenda com os números;
- até dois alertas em frase: falhas de segurança graves (crítica ou alta) sem correção, e bugs a corrigir sem reprodução;
- a faixa da próxima ação, embaixo.

Cada número é um filtro: a lista mostra a mesma quantidade, o filtro ativo fica marcado e outro clique o desfaz. Zero não aparece. O que está em cada situação fica nas colunas do quadro e nas opções do filtro de situação.

**Visões**, com seletor que fica na URL: Quadro (padrão), Lista e Publicar. A última escolha entre Quadro e Lista fica guardada no navegador.

**Quadro.** Uma coluna por situação. Coluna vazia vira uma faixa estreita. Concluído e Descartado começam recolhidos, com a contagem, e abrem com um clique. O cartão mostra chave, código, título, criticidade, segurança, repositório e PR com link. Sem arrastar (decisão 1).

**Lista.** Tabela densa, virtualizada, para centenas de linhas:

| Coluna | Conteúdo |
|---|---|
| Seleção | Caixa de marcar |
| Chave | `B-107`, e o código da tarefa ao lado, quando houver |
| Título | Em uma linha; categoria segurança com ícone |
| Criticidade | Com "a confirmar" quando `severityConfirmed` é falso |
| Comprovação | "Reproduzido" ou "a confirmar" (`reproduced` igual a `so_codigo` ou `nao_conferido`). Há filtro e número no resumo para "a confirmar", e a ordem `bugs-globais` manda reproduzir antes de corrigir: se não reproduzir, o bug volta com a recomendação de descarte |
| Prioridade | 1 a 4 |
| Repositório | Um ou mais |
| Branch | Monoespaçada, truncada no meio, com copiar. Vazia enquanto a correção não começou |
| Situação | `SituationBadge` |
| PR | Número com link, e o lote aberto |
| Fila | Marca "corrigir agora" |
| Espera | O que segura, em uma linha |
| Achado em | Épico de origem, se houver |

Ordenação padrão: na fila primeiro, depois criticidade, depois prioridade, depois chave. Clique no cabeçalho ordena.

**Filtros**, em uma barra, todos na URL: texto, criticidade, categoria, repositório (com busca, porque são dezenas), situação, fila, com espera ou sem, achado em épico. "Limpar filtros". Filtros salvos: "Segurança aberta", "Prontos para publicar", "Esperando terceiros", e os que você salvar (no `localStorage`).

**Ações em lote** (com itens selecionados, barra fixa no rodapé):

- "Corrigir agora" / "Tirar da fila";
- "Aprovar" (só os que estão em Conferido; a barra diz quantos dos selecionados podem);
- "Definir prioridade";
- "Descartar" (motivo obrigatório, um só para todos).

Depois de pôr bugs na fila, a barra mostra o `CommandLine` `/flux:bugs`. Para trabalhar bugs específicos fora da fila, "Copiar atalho com os selecionados" gera `/flux:bugs B-12 B-45 B-107`.

### 3. Painel do bug

Abre por cima da lista ou do quadro, largo, com URL própria (`?bug=B-107&aba=documentos&documento=...`). Fechar volta ao mesmo lugar.

- **Cabeçalho:** chave, código, situação, criticidade, segurança, título e a ação principal.
- **Fatos:** uma linha por repositório, com branch (copiar), commits e PR (número, estado, link). Embaixo, em grade: roteiro de deploy, lote, "sai depois de" e "sai antes de", grupo, reproduzido, achado em, e as datas quando existem.
- **Resumo:** Problema, Correção, Teste que prova (com a evidência) e os demais itens da descrição, cada um em um bloco. Texto sem estrutura aparece inteiro, em um bloco só. O registro da execução fica recolhido. Ao lado:
  - **Planejamento (você edita aqui):** criticidade, prioridade, grupo, código da tarefa e "o que segura". São os únicos campos de tarefa que a tela edita, e só no épico global.
  - **Bugs parecidos:** até 5 candidatos pela busca do servidor. "Descartar como duplicata de B-n" preenche o motivo.
- **Documentos (n):** a lista, com o roteiro de deploy primeiro (o do grupo também), e o documento aberto ao lado, no mesmo leitor da etapa 10. O endereço antigo `/bugs/documentos/:id` leva ao bug com o documento aberto; documento de lote continua em página própria.
- **Histórico.**

### 4. Ordem de publicação

Visão "Publicar" (filtro salvo "Prontos para publicar" mais uma ordenação): os bugs em `done` sem PR em produção, em **ordem topológica** das dependências e, dentro do mesmo nível, por criticidade e prioridade, agrupados por repositório. Ciclo de dependência é mostrado como erro, com os bugs envolvidos. Usa `publicationOrder(bugs)`, que já existe no `@flux/core` desde a etapa 02.

### 4a. Lote de publicação

Conferir que as regras 11a a 11d, a entidade `Release`, as rotas `/lotes` e os comandos `flux lote` das etapas 02 a 04 existem e passam nos testes; aqui entra a tela.

**Criar.** Na visão Publicar, selecionar bugs e "Montar lote de publicação" (título e janela opcionais). Se um selecionado depende de bug fora do lote que não está em produção, o diálogo mostra quais e oferece "Incluir também". Um bug só está em um lote aberto por vez.

**Página do lote (`/:empresa/bugs/lotes/:lote`)**, com a mesma estrutura da página de épico em fase de subida:

- **Faixa da próxima ação:** "Claude parado: `/flux:bugs publicar L-4`"; depois "Enviar o pedido de aprovação e iniciar a subida"; depois o próximo passo; por fim "Encerrar lote".
- **Bugs do lote:** uma linha por bug, na ordem de publicação: chave, título, repositório, PR com estado, progresso dos passos (`2 de 3`), e a situação. Clique abre o painel do bug.
- **Repositórios e branches** e **Pull requests:** os mesmos dois blocos da página do épico (etapa 08), com os dados do lote: por repositório, a branch de cada bug, commits, distância da principal e PR com estado, verificações, revisão e a descrição para ler.
- **Pedido de aprovação:** o documento do lote, com "Copiar texto".
- **Roteiro do dia:** os passos de todos os bugs, em ordem, agrupados por repositório. Cada passo mostra o bug dono, o título e o trecho do roteiro daquele bug (aberto no lugar, com os blocos de consulta e copiar), o botão "Marquei como feito" no próximo passo, e a evidência do Claude depois de conferido. "Abrir roteiro completo do B-107" leva ao documento.
- **Imprimir roteiro do dia:** uma página só, com os trechos dos roteiros na ordem, para ter aberto ao lado no dia.
- "Retirar do lote" em cada bug e "Cancelar lote", enquanto nenhum PR foi registrado.

**Lista de lotes** em Bugs globais: abertos no topo, com a próxima ação de cada um; encerrados recolhidos, com a data.

**No painel do bug,** os fatos mostram o lote (`L-4`, com link), o roteiro do bug e os passos dele com o estado.

**Entrega sem roteiro.** Bug em andamento sem `roteiro-deploy` mostra, no cartão e no painel, "falta o roteiro de deploy", para a recusa do `flux entregar` não ser surpresa para você.

### 5. Ligações

- No Início (etapa 08), o resumo dos bugs globais usa `GET /bugs/resumo`.
- Na página de um épico, o bloco "Bugs do épico" ganha a linha "N bugs globais achados neste épico", com link para o filtro `achadoEm`.

## Verificações

- **Unitários (`@flux/core`):** a situação derivada em cada status e combinação de PRs; `publicationOrder` com cadeia, diamante, grupo e ciclo; regras novas de `assumir` e de registro de PR, com aceite e recusa.
- **Servidor:** cada filtro isolado e três combinações; paginação sem repetir nem pular com 300 bugs; resumo bate com a contagem da lista; ação em lote parcial (parte pode, parte não) devolve o resultado por item.
- **CLI e ordem:** `/flux:bugs` (via `flux proximo`) lista a fila na ordem certa e deixa de fora, dizendo o motivo, os que têm espera.
- **Playwright**, com os 300 bugs:
  1. A página abre com o resumo; os números batem com `GET /bugs/resumo`.
  2. Cada número do cabeçalho filtra a mesma quantidade; a URL muda; recarregar mantém; outro clique desfaz.
  3. Combinar criticidade alta, um repositório e situação A fazer: a contagem bate com a API.
  4. Selecionar 5, "Corrigir agora": a marca aparece, e a faixa do topo passa a mostrar o `CommandLine`.
  5. Sessão de teste, por HTTP, assume, entrega; outra confere: a linha muda de status em até 2 s, sem recarregar, e sem perder a posição de rolagem.
  6. Selecionar 4 (2 conferidos, 2 não): a barra diz "2 de 4 podem ser aprovados"; aprovar muda só os 2.
  7. Painel: editar prioridade e "o que segura" grava; bug com espera não entra na fila do `flux bug fila`.
  8. Visão Publicar: a ordem respeita a dependência do `semear.ts`.
  8a. Lote: selecionar 3 bugs aprovados, um deles dependente de outro fora da seleção → o diálogo avisa e "Incluir também" resolve; o lote abre com a faixa pedindo `/flux:bugs publicar L-n`. O teste, como sessão, registra PRs, grava o pedido, define os passos e entrega. Na tela: copiar o pedido de aprovação; iniciar a subida; marcar o passo 1; a sessão confere; ao último passo de um bug ele aparece Concluído e some da lista padrão de bugs; encerrar o lote.
  8b. Roteiro do dia: os passos aparecem na ordem das dependências, cada um com o trecho do roteiro do bug certo; a impressão sai em uma página contínua.
  8c. Bug em andamento sem roteiro mostra o aviso; a entrega por HTTP é recusada; com o roteiro gravado, o aviso some.
  9. Rolar a lista inteira de 300 sem travar; a busca por texto responde em menos de 300 ms.
  10. O quadro é a visão padrão, tem uma coluna por situação e começa na metade de cima da tela a 1440 x 900.
  11. 390 px: a lista vira cartões compactos; filtros em gaveta.
- **axe**, claro e escuro: 0 violações sérias ou críticas.
- **Capturas** em `docs/telas/11/`: lista, lista filtrada com seleção, quadro, gaveta, visão Publicar, 390 px; claro e escuro.
- **Conferência visual:** com 300 bugs na tela, em quanto tempo dá para responder "quais falhas de segurança críticas ou altas ainda não têm correção?" e "o que eu posso publicar hoje?". Se cada resposta levar mais de dois cliques, ajustar.

| Comando | Esperado |
|---|---|
| `pnpm test && pnpm test:e2e` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |

## Pronto quando

- As verificações passam e as capturas existem.
- Commit `feat(etapa-11): bugs globais`.

## Fora desta etapa

Integração com Jira. Escrita no GitHub pelo painel (ele só lê o estado dos PRs).
