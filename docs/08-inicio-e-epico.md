# Etapa 08: início e visão geral do épico

## Objetivo

Ao fim desta etapa, abrir o painel responde em cinco segundos: o que depende de você, o que o Claude está fazendo e o que está parado. A página do épico mostra a fase, a próxima ação, o progresso, as pendências, as decisões, os PRs e o histórico, e nela você toma todas as decisões de fase.

## Antes de começar

- Etapas 01 a 07 marcadas.
- Invocar a skill `frontend-design:frontend-design` e ler `docs/telas/07/direcao.md` e as dez regras de experiência da etapa 07.
- Preparar dados de exemplo: script `packages/server/scripts/semear.ts`, que cria por HTTP, em um `FLUX_HOME` informado, uma empresa com cinco épicos, um em cada situação (planejar entregue com 3 pendências; executar com sessão ativa e 12 tarefas espalhadas pelos status; conferir entregue com veredito "ressalvas"; subir com 3 itens de preparo marcados e 5 passos, 2 feitos; encerrado) e 30 bugs globais variados. As etapas 09 a 11 usam o mesmo script.

## O que construir

### 1. Início (`/:empresa`)

Quatro blocos, nesta ordem: Sua vez, Claude trabalhando, Parado, Esperando terceiros. Bloco vazio não aparece.

**Sua vez.** Uma linha por ação sua (`nextActions` com `actor = voce`, de todos os épicos), agrupadas por épico:

- o título da ação ("Aprovar o plano", "Responder P-7: quem grava a chave de liberação?");
- o épico e há quanto tempo espera;
- o botão que resolve ali mesmo ou leva ao lugar: pendência abre o diálogo de resposta; aprovação leva à página do épico já na ação.

**Claude trabalhando.** Uma linha por sessão ativa: épico, papel, tarefa atual com critérios marcados (`3 de 5`), último sinal ("há 2 min"). Sem sinal entre 5 e 15 minutos: aviso "sem sinal há 7 min".

**Parado, esperando o Claude.** Uma linha por épico cuja vez é do Claude e sem sessão ativa: o que falta, o `CommandLine` com o atalho e, quando for o caso, a marca "conversa nova". Se havia sessão e ela terminou com tarefa em andamento: "a conversa terminou com T-101 em andamento", com o mesmo atalho.

**Esperando terceiros.** Uma linha por pendência de dependência externa aberta: o que é, de quem depende, o que ela segura e o botão "Chegou a resposta", que abre o diálogo de resposta. Não conta como sua vez.

Abaixo, discreto: "Épicos encerrados" (lista recolhida) e o resumo dos bugs globais (abertos por criticidade), com link.

### 2. Página do épico (`/:empresa/epicos/:epico`)

**Cabeçalho fixo:**

- chave, título, código externo, trilha, janela de subida (se houver);
- o botão "Pedir ao Claude", com o épico aberto: uma caixa de texto livre, e no fim o atalho para copiar;
- **o trilho das fases:** todas as fases da trilha em linha; a atual destacada com o estado (`trabalho` ou `entregue`) e a cor de quem age; as concluídas com a data; a rodada quando for maior que 1 ("rodada 2"), com a volta de Conferir para Executar desenhada;
- **a faixa da próxima ação**, logo abaixo do trilho, sempre visível:
  - sua: o texto, e os botões da decisão (ver item 3);
  - do Claude, trabalhando: tarefa atual e último sinal;
  - do Claude, parado: o `CommandLine`.

**Abas:** Visão geral · Quadro (etapa 09) · Documentos (etapa 10) · Histórico. A aba fica na URL.

**Aba Visão geral**, em duas colunas em tela larga:

| Bloco | Conteúdo |
|---|---|
| Objetivo | O texto do épico, em markdown |
| Progresso | Barra segmentada por situação com a contagem, e a lista das tarefas em uma linha cada (chave, título, repositório, situação, critérios). Clique abre a gaveta da tarefa (etapa 09; aqui, link para a aba Quadro com `?tarefa=`) |
| Pedidos | Só aparece se houver. Sem resposta: o texto, o atalho em conversa nova (ou o último sinal de quem atende) e "Retirar". Respondido: "Ler resposta", com as propostas por tipo, todas marcadas, e um botão que aprova as marcadas. Encerrados recolhidos |
| Pendências | Em dois grupos: "Decisão sua" (botão "Responder") e "Esperando terceiros" (dependência externa; botão "Chegou a resposta"). Em cada uma: título, o que bloqueia, quem decide, recomendação. Resolvidas recolhidas, com a resposta e a data |
| Bugs do épico | Contagem por criticidade e lista dos abertos; os bloqueantes marcados |
| Decisões | Lista numerada com data e origem. Decisão registrada por sessão tem a marca "registrada pelo Claude" |
| Repositórios e branches | Uma linha por repositório mexido no épico (`GET /epicos/:e/repositorios`): repositório, branch (com copiar), base, quantidade de commits, "3 à frente, 12 atrás da principal" com a data do último `fetch`, se já foi enviada ao remoto, as tarefas que mexeram nele (chaves clicáveis) e o PR. Expandir a linha lista os commits (hash curto, mensagem, tarefa). Marcas de atenção: "não conferido no git", "branch não existe mais na máquina", "muito atrás da principal" (mais de 50 commits). Tarefa com repositório e sem branch registrada aparece como "ainda sem branch" |
| Pull requests | Ordem, repositório, título com link, estado, verificações (passando, falhando, pendente), revisão (aprovado, mudanças pedidas), conflito, o que exige antes do merge, e "lido do GitHub há 3 min" ou "atualizado à mão". Botão "Atualizar". Clicar no título abre a **descrição do PR** no leitor, como foi registrada, para você ler antes de enviar o pedido de aprovação; se a do GitHub estiver diferente da registrada, um aviso mostra a diferença. PR com mudanças pedidas, verificação falhando ou conflito vira ação sua na faixa: "Voltar para execução" (regra 18a), com o motivo já preenchido. Mostra também quantos comentários estão sem resposta e com quem estão. "Revisar comentários" abre uma tela só, com o comentário, a conclusão do Claude, o bug e a resposta editável; em cada um você responde, não responde ou pede outra análise (regra 19b) |
| Subida | Na fase `subir`: os passos, com "feito" e "conferido" (ver item 4) |
| Documentos principais | Atalhos para os documentos da fase atual |

**Aba Histórico:** os eventos do épico, do mais recente para o mais antigo, com filtro por autor (você, Claude) e por tipo, e paginação por rolagem. Cada linha: hora, autor (sessão abreviada, com o papel), frase do evento, chave do item.

### 3. Decisões de fase (botões da faixa)

Cada ação abre um diálogo de confirmação que diz, em uma frase, o que vai acontecer.

| Situação | Botão principal | Secundário |
|---|---|---|
| `planejar` entregue | "Pedir revisão" (campo opcional: comentários para a revisão) | "Ler plano executivo"; "Aprovar sem revisão" (motivo obrigatório), em menu discreto |
| `executar` em trabalho, e `conferir` em trabalho sem conversa | — | "Orientar a conferência" (texto livre; entra na ordem `conferir`) |
| `revisar` entregue | "Aprovar plano" | "Pedir ajustes" (texto obrigatório) |
| `conferir` entregue | "Aprovar e seguir para publicação" (ou "Aprovar e encerrar", na trilha simples). Mostra o veredito e as ressalvas no diálogo, e diz que aprovar não sobe nada | "Devolver para execução" (motivo obrigatório); "Ler conferência" |
| `publicar` entregue | "Iniciar subida" | "Abrir pedido de aprovação" (com copiar o texto); "Voltar para execução" (motivo obrigatório) |
| `publicar` ou `subir`, com PR com mudanças pedidas, verificação falhando ou conflito | "Voltar para execução", com o motivo já preenchido | "Abrir o PR" |
| `subir`, com item de preparo aberto | "Marquei" no próximo item de preparo | "Voltar para execução" |
| `subir`, todos conferidos, com bug do épico aberto | "Decidir os N bugs abertos": lista com "Transferir para bugs globais" e "Descartar" em cada um | — |
| `subir`, todos conferidos | "Encerrar épico" | — |
| Épico encerrado | — | "Reabrir" (fase e motivo), em menu discreto |

Botão cuja regra a API recusaria aparece desabilitado, com o motivo ao lado (por exemplo "2 pendências bloqueiam o início"). O motivo vem do servidor: acrescentar em `GET /epicos/:e` o campo `blockedActions: { [comando]: next }`, calculado com as mesmas funções do `core`.

### 4. Pendências e passos de subida

- **Responder pendência:** diálogo com o detalhe, as opções como escolhas (quando houver), a recomendação marcada como tal, um campo de texto livre e "Decidir". Gera a decisão datada.
- **Passos de subida:** antes dos passos, os itens de preparo ("Antes de começar" do roteiro), que você marca e ninguém confere; o primeiro passo só libera "Marquei como feito" com todos marcados. Cada passo mostra o título e o trecho do roteiro (link para o documento na âncora do passo). O próximo passo não feito tem o botão "Marquei como feito". Depois disso a linha mostra "aguardando conferência do Claude", com o `CommandLine`. Conferido: a evidência aparece.

### 5. Novo épico

Decidido em 28/12/2026: o épico pode nascer de dois jeitos, e os dois chegam ao mesmo lugar (épico em Planejar, vez do Claude).

**Pelo painel**, botão "Novo épico" na lista de épicos e no Início. Página própria (`/:empresa/epicos/novo`), não diálogo, porque pode levar material:

| Campo | Regra |
|---|---|
| Título | Obrigatório |
| O que você quer | Obrigatório. Texto livre, em markdown, com pré-visualização. Uma linha de ajuda: objetivo, por que agora, o que não pode quebrar, o que já foi combinado |
| Código externo | Opcional (por exemplo, o número da tarefa) |
| Trilha | Vem com a da empresa; pode trocar |
| Referências | Área de envio de arquivos: escolher, soltar arquivos do sistema ou colar imagem da área de transferência. Cada arquivo mostra miniatura (imagem) ou ícone, nome, tamanho e um campo opcional "o que é isto" (por exemplo "tela atual de cadastro", "protótipo da tela nova"). Dá para remover antes de criar |

Aceitos: `png`, `jpg`, `webp`, `gif`, `pdf`, `md`, `txt`, `csv`, `xlsx`, `json`, `sql`, até 25 MB cada. Vídeo e outros formatos são recusados com a mensagem dizendo quais são aceitos. `svg` e `html` são aceitos só como arquivo para baixar.

Ao criar: o épico nasce em `planejar`, em `trabalho`, com o texto como objetivo e os arquivos como documentos `referencia`. A página do épico abre com a faixa "Claude parado" e o `CommandLine` `/flux:seguir EP-13`. Se o envio de um arquivo falhar, o épico não é criado pela metade: o formulário mantém tudo e mostra qual arquivo falhou.

Soltar arquivo do sistema na área de envio não contraria a regra de não arrastar cartões: é envio de arquivo, e a área também funciona por clique e por teclado.

**Pelo Claude Code**, com `/flux:novo <o que você quer>`. Serve para quando é só texto, ou quando o material já está em arquivos na máquina: citar com `@caminho` ou colar a imagem na conversa. A ordem de planejamento manda o Claude guardar isso como referência do épico antes de planejar (etapa 06).

**Referências depois de criado.** Na aba Documentos, grupo Referências, o botão "Enviar referência" abre a mesma área de envio, em qualquer fase. Referência enviada depois que o Claude já leu as anteriores aparece marcada "nova" até a próxima ordem de trabalho ser entregue a uma sessão.

## Verificações

- **Playwright**, com os dados do `semear.ts`:
  1. Início mostra os quatro blocos com as contagens esperadas, na ordem certa.
  2. Responder uma pendência pelo Início: ela sai de "Sua vez" sem recarregar, e a decisão aparece na página do épico.
  3. Épico em `planejar` entregue: "Pedir revisão" com comentário → o trilho mostra Revisar em trabalho e a faixa mostra o `CommandLine`.
  4. Épico em `revisar` entregue com pendência de início aberta: "Aprovar plano" desabilitado com o motivo; resolvida a pendência, habilita; aprovado, a fase vira Executar.
  5. Épico em `conferir` entregue: "Devolver" sem motivo não envia; com motivo, o trilho mostra Executar, rodada 2.
  6. Épico em `subir`: marcar o passo 3 como feito; o teste confere o passo por HTTP como sessão; a tela mostra "conferido" sem recarregar; com todos conferidos, "Encerrar épico" aparece e funciona.
  7. Tempo real: sessão de teste assume e entrega uma tarefa por HTTP; a linha em "Claude trabalhando" e a barra de progresso mudam em até 2 s.
  8. Sessão com `lastSeenAt` há 16 min: o épico sai de "Claude trabalhando" e entra em "Parado".
  9. Histórico: filtro por autor reduz a lista; rolar carrega mais.
  10. Teclado: do Início até aprovar um plano sem usar o mouse.
  10a. Repositórios e branches: o `semear.ts` passa a criar dois repositórios git de verdade na pasta da empresa de teste, com branches e commits. A tela mostra as duas linhas com a branch, os commits e a distância certos (comparar com `git rev-list --count`); expandir lista os commits com a tarefa; copiar a branch funciona.
  10b. Pull requests: com um `gh` falso no `PATH`, "Atualizar" muda o estado e as verificações; clicar no título abre a descrição; PR com mudanças pedidas faz a faixa mostrar "Voltar para execução"; apertar leva o épico a Executar, rodada seguinte, com os PRs mantidos. Sem `gh`, aparece "atualizado à mão" e nada quebra.
  10c. Sessão executora ainda ativa e épico em Conferir: a faixa mostra o atalho com "conversa nova", não "Claude trabalhando".
  10d. Subir com todos os passos conferidos e um bug baixo aberto: "Encerrar épico" não aparece; transferir o bug faz aparecer.
  10e. Pendência de dependência externa: aparece em "Esperando terceiros" e não em "Sua vez"; "Chegou a resposta" a resolve.
  10f. Planejar entregue: "Aprovar sem revisão" sem motivo não envia; com motivo, o trilho mostra Executar.
  11. Novo épico: preencher título e texto, enviar um PNG, um PDF e um `.md`, descrever o PNG, criar. Esperado: a página do épico em Planejar com o `CommandLine`; `GET /epicos/:e/documentos` mostra as três referências com a descrição; o conteúdo de cada uma, baixado, tem o mesmo hash do arquivo enviado.
  12. Novo épico: colar uma imagem da área de transferência no formulário cria a miniatura; arquivo `.mp4` é recusado com a mensagem; arquivo de 26 MB é recusado; sem título, não envia.
  13. Enviar referência depois: em épico já planejado, enviar uma imagem pela aba Documentos; ela aparece marcada "nova"; depois que o teste pede `GET /epicos/:e/ordem` como sessão, a marca some.
- **axe** em Início e Épico, claro e escuro: 0 violações sérias ou críticas.
- **Capturas** em `docs/telas/08/`: novo épico com três referências, Início, e a página do épico em cada uma das cinco situações do `semear.ts`, claro e escuro, 1440 e 390.
- **Conferência visual** contra as dez regras de experiência, com atenção à regra 1: em cada captura, apontar onde está a resposta de "o que eu faço agora?". Se não estiver no topo, corrigir.

| Comando | Esperado |
|---|---|
| `pnpm test && pnpm test:e2e` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `grep -rn "phase ===\|status ===" packages/web/src` | Só em componentes de apresentação (escolha de rótulo ou cor). Nenhuma regra de "pode ou não pode" na tela |

## Pronto quando

- As verificações passam e as capturas existem.
- Commit `feat(etapa-08): início e visão geral do épico`.

## Fora desta etapa

Quadro kanban e gaveta da tarefa, leitor de documentos, bugs globais.
