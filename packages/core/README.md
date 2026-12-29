# @flux/core

Regras do fluxo em funções puras: sem banco, sem rede e sem relógio escondido. Toda regra devolve `Ok` ou uma recusa com o que impediu e o que fazer.

Este arquivo é gerado do código. Não edite: rode `pnpm --filter @flux/core run docs`.

## Transições da tarefa

| Comando            | De                                               | Para        | Quem                               |
| ------------------ | ------------------------------------------------ | ----------- | ---------------------------------- |
| `createTask`       | (novo)                                           | `todo`      | sessão ou você                     |
| `claim`            | `todo`                                           | `doing`     | sessão                             |
| `checkCriterion`   | `doing`                                          | —           | sessão dona                        |
| `uncheckCriterion` | `doing`                                          | —           | sessão dona                        |
| `recordTarget`     | `doing`                                          | —           | sessão dona                        |
| `recordCommit`     | `doing`                                          | —           | sessão dona                        |
| `deliver`          | `doing`                                          | `review`    | sessão dona                        |
| `block`            | `doing`                                          | `blocked`   | sessão dona                        |
| `resume`           | `blocked`                                        | `doing`     | sessão                             |
| `release`          | `doing`, `blocked`                               | `todo`      | sessão dona                        |
| `verifyApprove`    | `review`                                         | `verified`  | sessão que não trabalhou na tarefa |
| `verifyReject`     | `review`                                         | `todo`      | sessão que não trabalhou na tarefa |
| `approve`          | `review`, `verified`                             | `done`      | você                               |
| `sendBack`         | `review`, `verified`, `done`                     | `todo`      | você                               |
| `discard`          | `todo`, `doing`, `blocked`, `review`, `verified` | `discarded` | você                               |
| `restore`          | `discarded`                                      | `todo`      | você                               |

## Transições do épico

| Comando                    | Fase / estado                                            | Leva a                                                                                 | Quem           |
| -------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------- |
| `deliverPhase`             | `planejar`, `revisar`, `executar`, `publicar` / trabalho | entregue; de `executar`, vai para `conferir` / trabalho                                | sessão         |
| `requestReview`            | `planejar` / entregue                                    | `revisar` / trabalho                                                                   | você           |
| `approvePlan`              | `revisar` / entregue                                     | `executar` / trabalho                                                                  | você           |
| `approvePlanWithoutReview` | `planejar` / entregue                                    | `executar` / trabalho                                                                  | você           |
| `askPlanChanges`           | `revisar` / entregue                                     | `revisar` / trabalho                                                                   | você           |
| `giveVerdict`              | `conferir` / trabalho                                    | entregue; com `nao-pode`, `executar` / trabalho na rodada seguinte                     | sessão         |
| `approveVerification`      | `conferir` / entregue                                    | `publicar` / trabalho; na trilha simples, `encerrado`                                  | você           |
| `rejectVerification`       | `conferir` / entregue                                    | `executar` / trabalho na rodada seguinte                                               | você           |
| `startDeploy`              | `publicar` / entregue                                    | `subir` / trabalho                                                                     | você           |
| `defineEpicSteps`          | `publicar`, `subir`                                      | passos gravados; os já feitos não mudam                                                | sessão         |
| `markPrepDone`             | `subir`                                                  | item de preparo marcado                                                                | você           |
| `markStepDone`             | `subir`                                                  | passo feito                                                                            | você           |
| `checkStep`                | `subir`                                                  | passo conferido                                                                        | sessão         |
| `returnToExecution`        | `conferir`, `publicar`, `subir`                          | `executar` / trabalho na rodada seguinte; sessão, só antes do primeiro passo da subida | sessão ou você |
| `closeEpic`                | `subir`                                                  | `encerrado`                                                                            | você           |
| `reopenEpic`               | `encerrado`                                              | fase informada / trabalho                                                              | você           |

## Transições do lote de publicação

| Comando               | De          | Para          | Quem   |
| --------------------- | ----------- | ------------- | ------ |
| `createRelease`       | (novo)      | `publicar`    | você   |
| `addToRelease`        | `publicar`  | —             | você   |
| `removeFromRelease`   | `publicar`  | —             | você   |
| `defineReleaseSteps`  | `publicar`  | —             | sessão |
| `deliverRelease`      | `publicar`  | `publicado`   | sessão |
| `cancelRelease`       | `publicar`  | lote desfeito | você   |
| `startReleaseDeploy`  | `publicado` | `subindo`     | você   |
| `markReleasePrepDone` | `subindo`   | —             | você   |
| `markReleaseStepDone` | `subindo`   | —             | você   |
| `checkReleaseStep`    | `subindo`   | —             | sessão |
| `closeRelease`        | `subindo`   | `encerrado`   | você   |

## Outras operações

| Função                | O que faz                        | Quem                              | Condição                                                                                                                                              |
| --------------------- | -------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createCompany`       | Cadastrar empresa                | sessão ou você                    | nome e pasta ainda não usados; cria o EP-0 junto                                                                                                      |
| `editCompany`         | Editar empresa                   | você                              | a chave não muda                                                                                                                                      |
| `archiveCompany`      | Arquivar ou restaurar empresa    | você                              | some das listas e da busca por pasta; os dados ficam                                                                                                  |
| `createEpic`          | Criar épico                      | sessão ou você                    | nasce em `planejar` / trabalho                                                                                                                        |
| `editEpic`            | Editar épico                     | sessão ou você                    | trilha e foco da conferência só por você; a fase atual tem de existir na trilha                                                                       |
| `editTask`            | Editar tarefa                    | sessão ou você                    | critérios e branches só em `todo`; sessão não edita tarefa de outra sessão nem entregue; prioridade, grupo e o que segura, só você e só em bug global |
| `queueBug`            | Marcar para corrigir agora       | você                              | só bug em `todo`; no bug do épico, segura a entrega como um bug alto; desmarcar vale sempre                                                           |
| `transferBug`         | Transferir para Bugs globais     | você                              | bug do épico aberto, sem outra tarefa que dependa dele; volta a `todo`                                                                                |
| `createPendency`      | Criar pendência                  | sessão ou você                    | escopo `tarefa` exige a tarefa do épico em `ref`                                                                                                      |
| `createRequest`       | Fazer pedido                     | sessão ou você                    | texto obrigatório; em épico aberto ou em Bugs globais                                                                                                 |
| `answerRequest`       | Responder pedido                 | sessão                            | propostas só para pendência aberta do épico, uma por pendência; descarte só para bug global a fazer ou bloqueado; nada muda ainda                     |
| `concludeRequest`     | Concluir pedido                  | você                              | aplica só as propostas aprovadas; a de pendência ou bug que mudou depois da resposta não é aplicada                                                   |
| `withdrawRequest`     | Retirar pedido                   | você                              | só sem resposta                                                                                                                                       |
| `addNote`             | Registrar nota                   | sessão ou você                    | texto obrigatório; só entra no histórico, sem mudar a tarefa nem o épico                                                                              |
| `recordDecision`      | Registrar decisão                | sessão ou você                    | texto obrigatório                                                                                                                                     |
| `saveDocument`        | Gravar documento                 | sessão ou você                    | conteúdo válido para o tipo; repetir o documento cria versão nova                                                                                     |
| `draftDocument`       | Abrir rascunho                   | sessão                            | parte da última versão ou do modelo; só documento de texto                                                                                            |
| `describeReference`   | Editar a descrição da referência | você                              | só referência; repetir o texto não muda nada                                                                                                          |
| `removeReference`     | Remover referência               | você                              | só referência; sai das listas e das ordens, e a remoção fica no histórico                                                                             |
| `registerPullRequest` | Registrar PR                     | sessão ou você                    | regra 4c; bug global só pelo lote, salvo PR que já existia; repetir o link atualiza                                                                   |
| `editPullRequest`     | Editar PR                        | sessão ou você                    | `em_producao` só com os passos da subida conferidos; em lote, só pela conferência                                                                     |
| `syncPullRequest`     | Atualizar PR pelo GitHub         | sessão, você ou o painel, sozinho | não muda PR `em_producao`, título nem descrição                                                                                                       |
| `analyzeComments`     | Analisar comentários de PR       | sessão                            | comentário sem resposta de PR aberto; `procede` exige o bug; nada é publicado ainda                                                                   |
| `concludeComments`    | Decidir comentários de PR        | você                              | publica as respostas aprovadas; bug marcado para agora volta o épico para `executar`, e a resposta dele espera a correção                             |
| `registerSession`     | Registrar sessão                 | sessão                            | a sessão pertence a uma empresa só                                                                                                                    |
| `endSession`          | Encerrar sessão                  | sessão                            | —                                                                                                                                                     |

## Próxima ação

As ações saem com as suas primeiro, depois as do Claude e as de terceiros. Com sessão ativa que pode fazer a ação, o atalho dá lugar a `working`.

| Fase / estado                       | Condição                                                                                           | Ações                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| qualquer                            | Pendência aberta de decisão ou pergunta que segura a fase atual ou a seguinte                      | você · `responder_pendencia`                                     |
| qualquer                            | Pendência aberta de dependência externa                                                            | terceiros · `aguardar_terceiros`                                 |
| qualquer, menos `conferir`          | Comentário de PR já analisado, à espera da sua decisão                                             | você · `revisar_comentarios`                                     |
| planejar / trabalho                 | —                                                                                                  | Claude · `planejar` · `/flux:seguir EP-n`                        |
| planejar / entregue                 | —                                                                                                  | você · `ler_plano`; você · `pedir_revisao`                       |
| planejar / entregue                 | Sem pendência de início                                                                            | você · `aprovar_sem_revisao`                                     |
| revisar / trabalho                  | —                                                                                                  | Claude · `revisar` · `/flux:seguir EP-n` · conversa nova         |
| revisar / entregue                  | Sem pendência de início                                                                            | você · `aprovar_plano`                                           |
| executar / trabalho                 | Da segunda rodada em diante, há bug a fazer que não impede a entrega e que você ainda não escolheu | você · `escolher_bugs`                                           |
| executar / trabalho                 | PR aberto com comentário sem resposta e nenhuma tarefa em andamento                                | Claude · `analisar_comentarios` · `/flux:seguir EP-n`            |
| executar / trabalho                 | Há tarefa em andamento ou que pode ser assumida                                                    | Claude · `executar` · `/flux:seguir EP-n`                        |
| executar / trabalho                 | Nenhuma tarefa pode andar e nenhuma pendência as segura                                            | Claude · `destravar` · `/flux:seguir EP-n`                       |
| executar / trabalho                 | Nada a fazer, em andamento ou bloqueado                                                            | Claude · `fechar_execucao` · `/flux:seguir EP-n`                 |
| conferir / trabalho                 | —                                                                                                  | Claude · `conferir` · `/flux:seguir EP-n` · conversa nova        |
| conferir / entregue                 | —                                                                                                  | você · `ler_conferencia`                                         |
| conferir / entregue, trilha simples | Bug do épico aberto                                                                                | você · `decidir_bugs_abertos`                                    |
| conferir / entregue                 | —                                                                                                  | você · `aprovar_conferencia`                                     |
| publicar / trabalho                 | —                                                                                                  | Claude · `publicar` · `/flux:seguir EP-n`                        |
| publicar / entregue                 | PR aberto com mudança pedida, verificação falhando ou conflito                                     | você · `voltar_para_execucao`                                    |
| subir                               | PR aberto com mudança pedida, verificação falhando ou conflito                                     | você · `voltar_para_execucao`                                    |
| publicar / entregue                 | PR aberto com comentário sem resposta                                                              | Claude · `analisar_comentarios` · `/flux:seguir EP-n`            |
| publicar / entregue                 | Sem comentário de PR a analisar ou a revisar                                                       | você · `enviar_pedido`                                           |
| publicar / entregue                 | Sem pendência de subida nem comentário de PR a analisar ou a revisar                               | você · `iniciar_subida`                                          |
| subir                               | Roteiro sem passos registrados                                                                     | Claude · `definir_passos` · `/flux:seguir EP-n`                  |
| subir                               | Há item de preparo não marcado                                                                     | você · `fazer_preparo`                                           |
| subir                               | Próximo passo não feito                                                                            | você · `fazer_passo`                                             |
| subir                               | Passo feito e não conferido                                                                        | Claude · `conferir_passo` · `/flux:seguir EP-n`                  |
| subir                               | PR aberto com comentário sem resposta                                                              | Claude · `analisar_comentarios` · `/flux:seguir EP-n`            |
| subir                               | Todos conferidos, com bug do épico aberto                                                          | você · `decidir_bugs_abertos`                                    |
| subir                               | Todos conferidos, sem bug aberto                                                                   | você · `encerrar`                                                |
| global                              | Bug em andamento, ou na fila e podendo ser assumido                                                | Claude · `corrigir_bugs` · `/flux:bugs`                          |
| global                              | Bugs aguardando conferência                                                                        | Claude · `conferir_bugs` · `/flux:bugs conferir` · conversa nova |
| global                              | Bugs conferidos                                                                                    | você · `aprovar_bugs`                                            |
| global                              | Bugs aprovados, sem lote e fora de produção                                                        | você · `montar_lote`                                             |
| qualquer                            | Pedido respondido que você ainda não concluiu, com o épico aberto                                  | você · `ler_pedido`                                              |
| lote `publicar`                     | —                                                                                                  | Claude · `publicar_lote` · `/flux:bugs publicar L-n`             |
| lote `publicado`                    | —                                                                                                  | você · `enviar_pedido`; você · `iniciar_subida`                  |
| lote `subindo`                      | Há item de preparo não marcado                                                                     | você · `fazer_preparo`                                           |
| lote `subindo`                      | Próximo passo não feito                                                                            | você · `fazer_passo`                                             |
| lote `subindo`                      | Passo feito e não conferido                                                                        | Claude · `conferir_passo` · `/flux:bugs subir L-n`               |
| lote `subindo`                      | Todos conferidos                                                                                   | você · `encerrar_lote`                                           |
