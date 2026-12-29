# 00: visão geral, conceitos e regras de toda etapa

Leia este arquivo inteiro antes de executar qualquer etapa. Ele é a especificação comum. Onde uma etapa contradisser este arquivo, pare e pergunte.

## 1. O problema

O fluxo manual de hoje funciona: cria-se um épico, o Claude planeja as etapas, executa com teste, uma conversa nova confere, os defeitos viram bugs, e o épico é publicado. O que falha é o controle:

- a situação fica espalhada em documentos (`acompanhamento.md`, `historico.md`, planos, relatórios);
- nada cobra o Claude de atualizar a situação, então ela fica errada;
- não fica claro de quem é a vez nem qual é o próximo passo.

A tentativa anterior (`~/projetos/aifluxdev`, só leitura) tinha um painel e um comando `flux`, mas o quadro só andava se o Claude lembrasse de rodar comandos listados no fim de um prompt colado, e havia duas fontes de verdade (banco e `.md`).

## 2. A solução em uma página

```
Claude Code ── atalho /flux:seguir ──> CLI flux ──> API (regras) ──> SQLite + arquivos
     ▲                                                  ▲
     └── hooks (SessionStart, Stop, PreToolUse)         └── Tela (React), as mesmas regras
```

1. **A API é dona das regras.** Toda mudança passa por ela, venha do Claude ou da tela. Ela valida transições, gera identificadores e grava o histórico com o autor.
2. **A CLI `flux` são as mãos do Claude.** Saída curta, e toda resposta termina com `Próximo: ...`. Toda recusa diz o que fazer.
3. **A ordem de trabalho mora no servidor.** `flux proximo EP-3` devolve o texto completo do que fazer agora (fase, tarefa, critérios, regras da empresa, documentos a ler). O Claude não depende de prompt colado nem de lembrar.
4. **O plugin do Claude Code dá os atalhos.** `/flux:seguir EP-3` roda `flux proximo` e segue a ordem.
5. **Os hooks cobram.** Sessão começa já sabendo o que está aberto; ao tentar terminar com tarefa em andamento, dela ou de agente dela, é cobrada uma vez a dizer por quê; não edita código, pelas ferramentas de edição, sem tarefa assumida. Os limites disso estão na seção 7.
6. **A tela mostra e decide.** Você vê a situação em tempo real e só faz o que é seu: aprovar, devolver, responder pendências, priorizar bugs.
7. **O Oráculo responde perguntas.** Você pergunta na tela, e o servidor abre o Claude Code só para ler os projetos e analisar. É a única vez em que o painel abre o Claude, sempre por ação sua (seção 7).
8. **O quadro é a única fonte da situação.** Não existe documento de acompanhamento. Documentos guardam conteúdo (plano, relatório, roteiro); o quadro guarda o estado.

## 3. Conceitos

| Termo | O que é | Chave |
|---|---|---|
| Empresa | Onde se trabalha: uma pasta no WSL com os repositórios, mais visão geral, porte, regras e guia de testes | `loja` |
| Épico | Um projeto com começo e fim. Tem fases | `EP-12` |
| Bugs globais | Épico fixo, um por empresa, sem fases: bugs e falhas de segurança que já existem na branch principal | `EP-0` |
| Tarefa | Uma entrega validável do épico (uma "etapa" do plano). Tem critérios | `T-101` |
| Bug | Tarefa de tipo bug. É **do épico** (nasceu nele) ou **global** | `B-45` |
| Critério | Condição verificável de uma tarefa, marcada com evidência | `T-101 #2` |
| Pendência | Algo que depende de você ou de terceiros: decisão, dependência externa ou pergunta | `P-7` |
| Pedido | Um texto livre seu sobre um épico ou sobre Bugs globais, atendido fora do trabalho da fase, com a resposta guardada | `S-1` |
| Decisão | Registro datado do que foi decidido | `D-3` |
| Documento | Conteúdo produzido: tipo fixo, ligado ao épico, à fase e, se couber, à tarefa | `EP-12/plano` |
| PR | Pull request de um repositório do épico ou de um bug | — |
| Passo de subida | Um passo do roteiro de deploy: você faz, o Claude confere | `EP-12 passo 3` |
| Lote de publicação | Conjunto de bugs globais aprovados que sobem juntos: um pedido de aprovação e um roteiro do dia | `L-4` |
| Sessão | Uma conversa do Claude Code, identificada pelo `session_id` | — |
| Agente | Uma conversa lançada por outra. Tem a própria tarefa, registrada por quem o lançou, com um nome | — |
| Evento | Uma linha do histórico: quem, quando, o quê | — |

As chaves são sequenciais por empresa e nunca reaproveitadas. `T-` e `B-` têm contadores separados.

### Fase é do épico, status é da tarefa

Nunca se misturam, na tela nem no banco.

**Fases** (trilha completa): `planejar → revisar → executar → conferir → publicar → subir → encerrado`.
**Trilha simples** (empresa sem PR nem deploy, por exemplo um projeto novo local): `planejar → revisar → executar → conferir → encerrado`. A trilha é escolhida na empresa e pode ser trocada por épico.

Cada fase tem um estado: `trabalho` (é do Claude) ou `entregue` (espera você).

**Status da tarefa**, o que fica gravado:

| Status | Situação na tela | Quem leva para ele |
|---|---|---|
| `todo` | A fazer | Claude, ao criar; Claude, ao soltar ou reprovar; você, ao devolver |
| `doing` | Em andamento | Claude (`flux assumir`) |
| `blocked` | Bloqueado | Claude (`flux bloquear`, com motivo) |
| `review` | Aguardando conferência | Claude (`flux entregar`) |
| `verified` | Conferido | Claude, **em outra sessão** (`flux conferir ... aprovar`) |
| `done` | Pronto para PR, PR aberto, Aguardando deploy ou Concluído | **Só você** (aprovação na tela) |
| `discarded` | Descartado | **Só você** (com motivo). Fora das colunas do quadro do épico |

**Situação**, o que a tela, o `flux` e as ordens mostram. É derivada, nunca gravada, e é a mesma lista para tarefa de épico e bug global (decisão 36). Aprovar não sobe nada: `done` só vira Concluído em produção.

| Situação de uma tarefa `done` | No épico, em conjunto | No bug global |
|---|---|---|
| Pronto para PR | Sem PR, ou falta o PR de um repositório com commit (regra 17) | Sem PR |
| PR aberto | Algum PR aberto | Algum PR aberto |
| Aguardando deploy | Todos os PRs mesclados, ou parte em produção | PR mesclado e fora de produção |
| Concluído | Todos os PRs em produção, ou épico encerrado | Todos os PRs em produção |

PR fechado não conta. As tarefas de um épico sobem juntas, por isso todas as `done` têm a mesma situação. Se o épico volta para `executar` (regra 18a) ou é reaberto com os PRs já em produção, elas mostram Aguardando deploy até a próxima subida. Na trilha simples não há PR nem deploy: `done` é Concluído.

## 4. Regras que a API garante

Estas regras ficam no código (`packages/core`), com teste. Não dependem de prompt. As exceções estão ditas na própria regra: a 9a é instrução, a 10 é da CLI e do servidor, a 19 é hook, a 20 é do servidor. Onde cada regra é testada está na etapa 02.

**Tarefas**

1. Tarefa criada por sessão exige ao menos um critério, e cada critério diz como será verificado.
2. `assumir` exige: épico na fase `executar` (ou tarefa do épico global), dependências em `review`, `verified` ou `done`, e a sessão sem outra tarefa em `doing`. Uma sessão tem no máximo uma tarefa em andamento. **Agente é conversa:** cada agente que uma sessão lança também tem no máximo uma, e a sessão que o lançou continua com a dela. Agente não usa o `flux`: a sessão registra a tarefa em nome dele (`flux assumir T --agente nome`, decisão 37). Depois de `conferir`, trabalho novo só entra com o épico de volta em `executar` (regra 18a). Em empresa que exige código por bug, bug global só é assumido com o código da tarefa preenchido.
3. Uma tarefa em `doing` pertence a uma sessão. A tarefa de um agente pertence à sessão que o lançou: é ela que registra branch e commit, marca critério, bloqueia, solta e entrega. Outra sessão só assume com `--forcar "motivo"`, e isso fica no histórico.
4. `entregar` exige todos os critérios marcados, cada um com evidência, uma nota e, ao menos um commit registrado em cada repositório da tarefa (ou `--sem-commit "motivo"`). Uma tarefa pode ter mais de um repositório, e mais de uma branch no mesmo repositório.
4a. Evidência de critério tem conteúdo mínimo: ao menos 40 caracteres e não pode ser só uma expressão genérica ("ok", "testado", "funciona", "conforme esperado", "passou"). A recusa pede o que foi executado e o que apareceu. Isso barra a evidência vazia, mas não prova que o teste foi feito: a garantia continua sendo a conferência em outra conversa (regra 6).
4b. Branch e commit são conferidos no repositório local, só em leitura: `registrar` e `entregar` recusam branch que não existe, branch fora do padrão da empresa, e commit que não existe ou não está na branch informada. Se o repositório não for encontrado na pasta da empresa, o registro é aceito com a marca "não conferido no git".
4c. PR só é registrado com título, link, repositório, branch já registrada em alguma tarefa do épico (ou bug do lote) e a descrição. A descrição tem de ter as seções do padrão de PR da empresa e não pode conter termo proibido (coautoria, assinatura de ferramenta, link de sessão e, se a empresa pedir, menção ao painel). A recusa lista o que falta.
5. `bloquear` exige o motivo. Se o bloqueio depende de você, exige a pendência ligada.
6. `conferir` exige que a sessão **não** seja a que entregou a tarefa nem qualquer sessão que trabalhou nela ou lançou o agente que trabalhou. Aprovar exige evidência; reprovar exige motivo e, se houver defeito, o bug registrado.
7. Sessão nunca leva tarefa a `done` nem a `discarded`. Sessão nunca resolve nem edita pendência: na resposta de um pedido ela propõe, e só você aplica, uma a uma ou em lote. Em pedido sobre Bugs globais ela propõe descartes, do mesmo jeito. Proposta de pendência ou bug que mudou depois da resposta não é aplicada.
8. Repetir o status atual é aceito e não faz nada.

**Bugs**

9. A pergunta que classifica: *a falha acontece na branch principal, sem o código do épico?* Sim: global. Não: do épico. Não deu para conferir: do épico, com `reproduzido = nao_conferido`.
9a. Defeito notado em qualquer fase, e também em conversa sem épico, é registrado na hora, mesmo sem relação com a tarefa, e não é corrigido junto. Isso é instrução (ordens de trabalho e contexto do início da conversa), não regra da API: depende de o Claude notar. Bug visto só no código, sem reprodução, nasce com `reproduzido = so_codigo` e aparece na tela com a marca "a confirmar", separado do bug comprovado.
10. Antes de criar, a CLI busca bug parecido e mostra os candidatos. Criar mesmo assim exige `--novo`.
11. Bug do épico com criticidade `critica` ou `alta` aberto impede veredito positivo.

**Documentos e publicação de bugs globais**

11a. Bug global só é entregue (`doing` → `review`) com o documento `roteiro-deploy` ligado a ele, ou a outro bug do mesmo grupo. Bug do épico não exige: o roteiro é o do épico.
11b. Lote de publicação é criado só por você, só com bugs globais em `done` que não estejam em outro lote aberto. É recusado se um bug depende de outro que não está em produção nem no mesmo lote; a recusa lista quais.
11c. O lote só é entregue pela sessão com um PR registrado por bug (ou por grupo) e o documento `pedido-aprovacao` do lote.
11d. Os passos do lote vêm dos roteiros dos bugs, na ordem das dependências. Cada passo é feito por você e conferido por uma sessão. Com todos os passos de um bug conferidos, os PRs dele passam a `em_producao`. O lote só é encerrado por você.

**Fases**

12. `planejar` só é entregue com: documento `plano` válido, documento `plano-executivo` válido, ao menos uma tarefa, toda tarefa com critério, e uma tarefa final de validação do conjunto.
13. `revisar` só é entregue sem pendência aberta de escopo `inicio`. O plano só é aprovado por você. Você pode aprovar direto de `planejar` entregue, sem a conversa de revisão ("aprovar sem revisão", com motivo), sob a mesma condição.
14. `executar` só é entregue com: nenhuma tarefa em `doing` ou `blocked`, nenhuma etapa (`type = etapa`) nem bug bloqueante (regra 11) em `todo`, e os documentos `relatorio` e, na trilha completa, `roteiro-deploy`. Ao entregar, o épico vai sozinho para `conferir`.
15. `conferir` só aceita sessão que não trabalhou na execução desta rodada. Termina com veredito: `pode-subir`, `ressalvas` ou `nao-pode`, e o documento `conferencia`.
    - `nao-pode`: o épico volta para `executar`, rodada seguinte. As tarefas reprovadas e os bugs novos estão em `todo`.
    - `pode-subir` ou `ressalvas`: exige nada em `review`, `doing` ou `blocked`, nenhuma etapa em `todo` e nenhum bug bloqueante aberto. Bug não bloqueante aberto permite `ressalvas`, nunca `pode-subir`. Fica `entregue`, esperando você.
15a. Ao entregar `executar`, o servidor guarda o hash de cada branch do épico. No veredito ele lê de novo: se alguma branch mudou durante a conferência, o veredito positivo é recusado, com a lista. Isso cobre código alterado por fora do hook de edição.
16. Sua aprovação da conferência leva as tarefas `verified` a `done` e o épico a `publicar` (ou a `encerrado`, na trilha simples, com a mesma condição de bugs abertos da regra 18).
17. `publicar` só é entregue com um PR registrado por repositório que tem commit no épico, e os documentos `roteiro-deploy` e `pedido-aprovacao`, e sem pendência aberta de escopo `publicacao`.
18. `subir`: o roteiro tem itens de preparo (o "Antes de começar"), que só você marca, e passos, que você marca como feitos e uma sessão confere. A subida só começa sem pendência aberta de escopo `subida`. O épico só é encerrado por você, com todos os passos conferidos e nenhum bug do épico aberto: cada um foi corrigido, transferido para Bugs globais ou descartado por você.
18a. De `publicar` e de `subir`, você ou uma sessão, e de `conferir`, uma sessão, devolve o épico para `executar` ("Voltar para execução" ou `flux fase voltar`, motivo obrigatório). A sessão só pode antes do primeiro passo da subida ser marcado como feito: depois disso, parte pode estar em produção, e a decisão é sua. A rodada aumenta, os PRs e os passos já registrados ficam, e o caminho de volta é o normal: executar, conferir, sua aprovação, publicar. É o caminho para mudança pedida em PR, verificação falhando, conflito com a principal e passo de subida que mostrou defeito.
19. Em `planejar`, `revisar` e `conferir`, a sessão não edita código dos repositórios (o hook bloqueia as ferramentas de edição; os limites estão na seção 7). Em `publicar` e `subir` também não: correção de código, nelas e em `conferir`, exige a volta da regra 18a.
19a. Da segunda rodada em diante, bug do épico que não é crítico nem alto e que ninguém começou espera a sua escolha: "Corrigir agora" (passa a segurar a entrega) ou "Deixar para depois" (vai para Bugs globais). O Claude segue com o que impede a entrega e com o que você escolheu.
19b. Comentário sem resposta em PR aberto de um épico é analisado pelo Claude e decidido por você. Ele confere no código, registra bug do que procede e propõe a resposta; nada é publicado sem a sua aprovação na tela. "Corrigir agora" volta o épico para `executar`, e a resposta espera a correção estar no PR, com nova aprovação sua. "Deixar para depois" leva o bug para Bugs globais e responde já. Não vale para PR de lote de bugs globais.

**Histórico**

20. Toda mudança gera um evento com autor (`voce` ou a sessão), hora e o antes e depois. Eventos não são apagados.

## 5. A próxima ação

Uma função pura, `nextAction(épico)`, decide o que a tela e o `flux proximo` mostram. A tabela completa está na [etapa 02](02-dominio.md). Resumo:

| Situação | De quem é a vez | O que aparece |
|---|---|---|
| Fase em `trabalho`, sem sessão ativa | Claude, parado | "Abra o Claude Code na pasta da empresa e digite `/flux:seguir EP-12`" |
| Fase em `trabalho`, com sessão ativa | Claude, trabalhando | Tarefa atual e há quanto tempo deu sinal |
| Pendência de decisão ou de pergunta que segura a fase atual ou a seguinte | Você | "Responder P-7", com as opções e a recomendação |
| Pendência de dependência externa | Terceiros | Aparece em "Esperando terceiros", com o botão "Chegou a resposta". Não entra em "Sua vez" |
| Pedido respondido | Você | "Ler a resposta de S-1". O pedido sem resposta não muda a vez da fase: o Início mostra o atalho dele em "Parado, esperando o Claude" |
| Fase `entregue` | Você | O que ler e o botão: aprovar ou devolver |
| `conferir` em `trabalho` | Claude, **conversa nova** | "Abra uma conversa nova e digite `/flux:seguir EP-12`" |
| `subir` | Você e Claude, alternando | Próximo passo do roteiro |
| `publicar` ou `subir`, com PR com mudança pedida, verificação falhando ou conflito | Você | "Voltar para execução" (regra 18a) |
| Qualquer fase menos `conferir`, com comentário de PR analisado | Você | "Revisar comentários" (regra 19b) |
| `publicar` entregue, `subir`, ou `executar` sem tarefa em andamento, com comentário de PR sem resposta | Claude | Analisar os comentários, com `/flux:seguir EP-n` |
| `subir`, tudo conferido, com bug do épico aberto | Você | Decidir cada bug: transferir ou descartar |

"Com sessão ativa" só conta a sessão que pode fazer a ação. A sessão que acabou de entregar a execução não faz a conferência aparecer como "Claude trabalhando".

## 6. Documentos

Conjunto fixo de tipos. Um documento por tipo por épico, salvo onde indicado. Todo documento tem versões; a tela mostra a última.

| Tipo | Para quem | Fase que produz | Observação |
|---|---|---|---|
| `plano` | Quem implementa | planejar | O contexto comum: situação atual, solução, contratos, escala, estratégia de testes, deploy e volta. **O detalhe de cada etapa fica na descrição da tarefa**, não aqui |
| `plano-executivo` | Diretoria | planejar | Sem termos técnicos |
| `relatorio` | Você | executar | O que foi feito, como foi testado, o que falta |
| `conferencia` | Você | conferir | Um por rodada |
| `roteiro-deploy` | Você, no dia | executar e publicar | Nos bugs globais: **um por bug** (ou por grupo), obrigatório para entregar a correção |
| `pedido-aprovacao` | Grupo de tecnologia | publicar | Mensagem curta com os PRs. Nos bugs globais: **um por lote de publicação** |
| `referencia` | Claude | qualquer | Material de entrada que você fornece. Vários |
| `anexo` | Quem precisar | qualquer | Evidência, consulta, captura, registro técnico. Vários |

**Documentos de um bug global.** O cartão do bug é o registro dele: a descrição guarda o problema, onde, como reproduzir, a correção e o teste que prova; a execução fica em campos (branch, commits, evidências, nota de entrega, PR). Ligados ao cartão: o `roteiro-deploy` e os `anexo`. A conferência do bug não é documento: é a evidência registrada pela conversa que conferiu. `plano` e `plano-executivo` existem uma vez, no `EP-0`. O `pedido-aprovacao` e o roteiro do dia são do lote de publicação.

Documentos da empresa (fora de épico): `visao-geral`, `regras`, `guia-testes`.

O Claude nunca edita o arquivo guardado. Ele pede um rascunho (`flux doc editar`), edita o rascunho e grava (`flux doc gravar`). O servidor valida as seções obrigatórias do tipo e recusa marcador de modelo não preenchido (`<...>`).

Deixam de existir, porque viram estado no quadro: acompanhamento, histórico, ordem de publicação, prompt de execução.

## 7. Arquitetura

- **Linguagem:** TypeScript em tudo, Node 24, módulos ES. Monorepo pnpm.
- **Pacotes:**

```
packages/core              regras puras: tipos, esquemas zod, máquinas de estado, nextAction, validação de documentos
packages/server            Hono + node:sqlite + SSE; guarda documentos; monta as ordens de trabalho
packages/cli               o comando flux (cliente fino da API) e os manipuladores dos hooks
packages/plugin            plugin do Claude Code: atalhos (skills) e hooks
packages/web               React 19 + Vite + Tailwind CSS 4
```

- **Dados:** em `~/.aiflux/` (variável `FLUX_HOME`): `flux.db`, `arquivos/<empresa>/` (documentos e anexos), `oraculo/<empresa>/` (anexos das conversas com o Oráculo), `rascunhos/`, `backups/`, `painel.log`. Nada é gravado nos repositórios da empresa, fora a instalação do plugin na etapa 05.
- **Endereço:** `http://127.0.0.1:27420` (variável `FLUX_URL`). Só local, sem login.
- **Um processo:** o servidor serve a API, o SSE e a tela já compilada. Só ele grava no banco.
- **Autor:** a CLI envia a sessão; a tela envia `voce`. Operações que são só suas (aprovar, descartar, resolver pendência) são recusadas quando vêm de sessão.
- **Arquivos de entrada:** todo arquivo que um comando `flux` recebe (`tarefas.json`, `bug.json`, corpo de PR, rascunho de documento) fica em `$FLUX_HOME/rascunhos/<sessao>/`. A CLI lê o arquivo e envia o conteúdo; o servidor não abre caminho recebido do cliente.
- **Limites conhecidos e aceitos** (o painel é local e de um usuário só; o risco tratado é o modelo esquecer, não o modelo atacar): a identidade da sessão não é autenticada, então uma sessão que troque `FLUX_SESSION` passa por outra; o hook de parada cobra uma vez e libera; edição de arquivo por comando Bash não passa pelo hook de edição (a regra 15a cobre a conferência); um processo local decidido lê o token da tela. A página Como usar diz isso em uma linha.
- **Git, só leitura; GitHub, leitura e uma escrita só:** o servidor lê os repositórios da empresa com `git` (branches, commits, distância da principal) e, se o `gh` estiver instalado e autenticado, lê o estado e os comentários dos PRs, também sozinho, a cada 5 minutos. A única escrita é a resposta a comentário de PR que você aprovou na tela (regra 19b). Fora isso não escreve: sem `fetch`, `checkout`, `commit`, `push` nem edição de PR. A conta do `gh` pode ser escolhida por empresa; o painel guarda o nome dela, nunca o token. Quem escreve no git e abre PR é o Claude, na conversa.
- **Claude Code, só leitura e só a seu pedido:** o Oráculo é o único executor. O servidor abre `claude --print` na pasta da empresa com as ferramentas `Read`, `Grep` e `Glob`, sem terminal, edição, internet, MCP, hooks nem plugins, e encerra o processo ao terminar, parar ou desligar. Detalhes e limites em `docs/14-oraculo.md`.
- **Idioma:** código e identificadores em inglês; tudo que você ou o Claude leem (tela, CLI, ordens, erros) em português, com frases curtas.
- **Código** sem comentário explicativo; nomes claros no lugar.

A tentativa anterior usa `~/.aifluxdev`, a porta 27413 e um `flux` em `~/.local/bin`. A v2 usa outros caminhos e outra porta, e não toca nos da anterior. A troca do `flux` no `PATH` é pedida na etapa 04, com confirmação.

## 8. Regras para toda etapa deste plano

1. **Teste é a única garantia.** Nada fica pronto sem o teste executado e o resultado observado. Não escrever "deve funcionar".
2. **Fecho de etapa:** `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passam, com os números na resposta final.
3. **Tela é aberta no navegador e conferida**, com captura em `docs/telas/<etapa>/`. A captura é feita por Playwright, em 1440×900, no tema claro.
4. **Interface:** antes de criar ou alterar tela, invocar a skill `frontend-design:frontend-design` e seguir a direção definida na etapa 07. Todo estilo é Tailwind; nenhuma biblioteca de componentes visuais pronta.
5. **Leitura apenas:** `~/projetos/aifluxdev`, a tentativa anterior, nunca é alterado.
6. **Testes usam `FLUX_HOME` e porta temporários.** Nunca os dados reais.
7. **Biblioteca nova** só se a etapa pedir. Antes de usar uma API de biblioteca ou do Claude Code, conferir na documentação da versão instalada; se ela contradisser este plano, vale a documentação, e a diferença entra na resposta final.
8. **Git:** um commit local por etapa, ao fim dela, com mensagem `feat(etapa-NN): <assunto>`. Sem push.
9. **Dúvida que não bloqueia não para o trabalho:** escolher a opção mais conservadora, registrar na resposta final e seguir.
10. **Ao final:** marcar a etapa em `docs/README.md` e responder com o que ficou pronto, o que os testes acharam e o que não foi verificado, com o motivo.

## 9. Adiado para depois da primeira versão

Decidido em 28/12/2026. Nada disto é construído nem testado agora. **Se uma etapa ainda citar um destes itens, não é contradição com este arquivo: pule o item e diga na resposta final.**

- Tema escuro e o seletor de tema. Só o tema claro, com as cores em tokens.
- Telas em 390 px: capturas, testes e desenhos de tela estreita. A tela não pode quebrar abaixo de 1024 px, e só.
- Diagramas do fluxo desenhados em SVG (`FlowDiagram`) e o link "ver no fluxo". No lugar, listas ordenadas geradas dos mesmos dados.
- Busca rápida (`Ctrl+K`).
- Nos documentos: comparação de versões, busca dentro do texto (`/documentos/buscar`), visualizador de CSV em tabela e realce de código com `shiki` (bloco de código fica monoespaçado, com copiar).
- Nos bugs globais: filtros salvos, quadro com raias por repositório e impressão do roteiro do dia.
- O aviso de diferença entre a descrição de PR registrada e a que está no GitHub.
