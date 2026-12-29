# Etapa 02: domínio

## Objetivo

Ao fim desta etapa, `packages/core` contém todas as regras do fluxo como funções puras, com teste: tipos, esquemas de entrada, máquinas de estado de tarefa e de épico, a função `nextAction` e a validação de documentos. Sem banco, sem rede, sem relógio escondido.

## Antes de começar

- Etapa 01 marcada em `docs/README.md`. `pnpm test` passa.
- Ler as seções 3 a 6 de `docs/00-visao-geral.md`: são a especificação desta etapa.
- **Esta etapa é feita em duas conversas.** Parte A: seções 1 a 4 e 7 (modelos, resultado, máquina da tarefa, máquina do épico, classificação de bug), com os testes delas. Parte B: seções 4a, 5, 6 e 6a (lote e ordem de publicação, `nextAction`, documentos, branches e PRs), a cobertura de 95% e o README gerado. Cada parte fecha com lint, tipos, testes e build passando e um commit próprio.

## O que construir

Dependência nova: `zod`. Nenhuma outra. `packages/core` não importa nada de `node:*`.

### 1. Tipos e esquemas (`src/model/`)

Um arquivo por entidade, exportando o esquema zod e o tipo inferido.

| Entidade | Campos |
|---|---|
| `Company` | `id` (slug), `name`, `rootPath`, `overview` (markdown), `scale` (texto livre: porte e volume), `rules` (markdown), `track` (`completa`\|`simples`), `mainBranch` (padrão `main`), `hideToolInArtifacts` (boolean: não citar o painel nem o `flux` em código, commit e PR), `branchPatternEpic` e `branchPatternBug` (modelos com `{tipo}`, `{codigo}`, `{slug}`; padrão `{tipo}/{codigo}-{slug}` e `hotfix/{slug}`), `commitPattern` (texto: formato e tipos aceitos), `prStandard` (`{ requiredSections: string[], guidance: markdown, forbiddenTerms: string[] }`), `bugRequiresCode` (boolean: bug global só é assumido com `code` preenchido; padrão desligado), `githubAccount` (conta do `gh` usada nos PRs; nulo = a ativa) |
| `Epic` | `key`, `companyId`, `kind` (`normal`\|`global`), `title`, `code` (código externo, opcional), `objective`, `track`, `phase`, `phaseState` (`trabalho`\|`entregue`), `round` (inteiro, começa em 1), `verdict` (opcional), `verificationFocus` (texto seu, opcional: o que mais preocupa na conferência; entra na ordem `conferir`), `branchHeads` (o hash de cada branch ao entregar `executar`, para a regra 15a), `window` (janela de subida, opcional), `createdAt`, `closedAt` |
| `Task` | `key`, `epicKey`, `type` (`etapa`\|`bug`), `title`, `description` (markdown), `code` (código externo da tarefa, opcional: o número dela no Jira; quando existe, é ele que entra em `{codigo}` na branch e no commit, no lugar do código do épico), `targets` (lista de `{ repo, branch }`: uma tarefa pode ter mais de um repositório, e mais de uma branch no mesmo repositório; vazia em tarefa sem código), `criticality` (`critica`\|`alta`\|`media`\|`baixa`), `priority` (1 a 4, opcional), `status`, `order`, `dependsOn` (chaves), `criteria`, `commits` (`{ repo, hash, message }`), `blockedReason`, `ownerSessionId`, `workedSessionIds`, `deliveredBySessionId`, `deliveryNote`, `isFinalValidation`, `version` (inteiro, para concorrência) |
| `Criterion` | `n`, `text`, `howToVerify`, `checked`, `evidence`, `checkedBySessionId`, `checkedAt` |
| `Bug` (campos extras de `Task` quando `type = bug`) | `origin` (`epico`\|`global`), `category` (`bug`\|`seguranca`), `foundInEpicKey`, `foundInTaskKey`, `reproduced` (`sim`\|`so_codigo`\|`nao_conferido`), `severityConfirmed`, `queued` (você marcou para corrigir agora), `waitingOn` (texto: o que segura), `group` (texto opcional: bugs do mesmo grupo saem na mesma branch e dividem o roteiro) |
| `Pendency` | `key`, `epicKey`, `kind` (`decisao`\|`dependencia`\|`pergunta`), `title`, `detail`, `options`, `recommendation`, `whoDecides`, `blocks` (`{ scope: inicio\|tarefa\|publicacao\|subida\|nada, ref?, note? }`: `inicio` segura a aprovação do plano, `tarefa` segura a tarefa de `ref`, `publicacao` segura a entrega de `publicar`, `subida` segura o início da subida; `note` guarda o texto original quando ele diz mais que o escopo), `status` (`aberta`\|`resolvida`), `answer`, `resolvedAt` |
| `Decision` | `key`, `epicKey`, `text`, `decidedAt`, `source` (`voce`\|`sessao`\|`pendencia`), `pendencyKey` |
| `DocumentMeta` | `id`, `companyId`, `epicKey` (nulo para documento da empresa), `releaseKey` (documento de um lote), `taskKey`, `type`, `title`, `description` (o que é, dito por quem enviou), `deliveredToSessionAt` (quando uma ordem de trabalho listou o documento pela primeira vez; nulo = "nova"), `phase`, `round`, `versions` (`{ n, createdAt, actor, bytes }`), `mime` |
| `PullRequest` | `id`, `epicKey`, `releaseKey`, `taskKeys`, `repo`, `branch`, `baseBranch`, `url`, `number`, `title`, `description` (markdown, o corpo do PR), `state` (`aberto`\|`mergeado`\|`em_producao`\|`fechado`), `checks` (`passando`\|`falhando`\|`pendente`\|`desconhecido`), `reviewState` (`aprovado`\|`mudancas_pedidas`\|`sem_revisao`\|`desconhecido`), `hasConflict`, `syncedAt` (última leitura pelo `gh`; nulo = manual), `order`, `requires`, `comments` (os sem resposta: `id`, `source`, autor, texto, arquivo e linha, `note` e `analysis` com `result`, `reason`, `reply`, `bugKey` e `status` `proposta`\|`espera_correcao`\|`publicar`\|`encerrada`) |
| `RepoUsage` (derivado, não gravado) | Por épico ou lote e repositório: `repo`, `branches` (cada uma com `base`, `commits`, `ahead`, `behind`, `existsLocally`, `pushed`), `taskKeys`, `pr`, `verifiedInGit` |
| `DeployStep` | `epicKey`, `releaseKey` (quando é de lote), `taskKey` (o bug dono do passo, em lote), `kind` (`preparo`\|`passo`: item de preparo vem do "Antes de começar" do roteiro; só você marca, e ninguém confere), `n`, `title`, `doneAt`, `checkedAt`, `checkedBySessionId`, `evidence` |
| `Release` (lote de publicação) | `key` (`L-n`), `companyId`, `title`, `taskKeys`, `status` (`publicar`\|`publicado`\|`subindo`\|`encerrado`), `window`, `createdAt`, `closedAt`. O documento `pedido-aprovacao` do lote usa `DocumentMeta.releaseKey` |
| `Session` | `id`, `companyId`, `cwd`, `epicKey`, `role` (`planejar`\|`executar`\|`conferir`\|`publicar`\|`subir`\|`livre`), `startedAt`, `lastSeenAt`, `endedAt` |
| `Actor` | `{ kind: "voce" }` \| `{ kind: "sessao", sessionId }` \| `{ kind: "sistema", name }` |
| `Event` | `id`, `at`, `actor`, `companyId`, `epicKey`, `taskKey`, `type`, `summary` (frase em português), `before`, `after` |

Onde outra etapa deste plano disser "o repositório" ou "a branch" da tarefa, leia "os de `targets`": as regras 4, 4b e 4c valem para cada item.

Constantes exportadas: `PHASES_COMPLETA`, `PHASES_SIMPLES`, `TASK_STATUSES`, `SITUATIONS`, `DOC_TYPES`, e os rótulos em português de cada valor (`labels.ts`).

### 2. Resultado das regras (`src/result.ts`)

Toda regra devolve `Ok<T>` ou `Refusal`:

```ts
type Refusal = { ok: false; code: string; message: string; next: string };
```

`message` diz o que impediu; `next` diz o que fazer, com o comando pronto. Exemplo: `{ code: "criterios_pendentes", message: "T-101 tem 2 critérios sem marcar: #2 e #4.", next: "Valide cada um e rode: flux criterio T-101 2 --evidencia \"...\"" }`. Nenhuma regra lança exceção para caso previsto.

### 3. Máquina da tarefa (`src/task-machine.ts`)

Funções puras `(estado, comando, ator, agora) => Result<{ task, events }>`. Uma por comando:

| Comando | De → para | Quem | Regras (seção 4 do 00) |
|---|---|---|---|
| `createTask` | → `todo` | sessão ou você | 1 |
| `claim` | `todo` → `doing` | sessão | 2, 3 |
| `checkCriterion` / `uncheckCriterion` | — | sessão dona | Evidência obrigatória, com o conteúdo mínimo da regra 4a (`isMeaningfulEvidence`, função pura com a lista de expressões genéricas, comparada sem acento e sem caixa); só em `doing`. A mesma função vale para a evidência de `verify` e de `checkStep` |
| `recordCommit` | — | sessão dona | Só em `doing` |
| `deliver` | `doing` → `review` | sessão dona | 4 |
| `block` | `doing` → `blocked` | sessão dona | 5 |
| `resume` | `blocked` → `doing` | sessão | Respeita "uma em andamento por sessão" |
| `release` | `doing`\|`blocked` → `todo` | sessão dona | Motivo obrigatório; desmarca nada |
| `verify` (aprovar) | `review` → `verified` | sessão que não trabalhou na tarefa | 6 |
| `verify` (reprovar) | `review` → `todo` | idem | 6; desmarca os critérios citados |
| `approve` | `review`\|`verified` → `done` | só você | 7. De `review` exige motivo ("aprovada sem conferência") |
| `sendBack` | `review`\|`verified`\|`done` → `todo` | só você | Motivo obrigatório |
| `discard` | qualquer aberto → `discarded` | só você | Motivo obrigatório |
| `restore` | `discarded` → `todo` | só você | — |

Qualquer outra transição é recusada com `code: "transicao_invalida"` e um `next` que lista as transições possíveis a partir do status atual.

### 4. Máquina do épico (`src/epic-machine.ts`)

Recebe o épico e um resumo (`EpicSnapshot`: tarefas, pendências, documentos presentes, PRs, passos, sessões da rodada).

| Comando | Efeito | Quem | Regras |
|---|---|---|---|
| `deliverPhase` | `phaseState = entregue`. Em `executar`, avança direto para `conferir` em `trabalho` | sessão | 12, 13, 14, 17 |
| `requestReview` | `planejar` entregue → `revisar` em `trabalho`, com o seu comentário opcional | você | — |
| `approvePlan` | `revisar` entregue → `executar` em `trabalho` | você | 13 |
| `approvePlanWithoutReview` | `planejar` entregue → `executar` em `trabalho`, com motivo | você | 13 |
| `askPlanChanges` | `revisar` entregue → `revisar` em `trabalho`, com o texto | você | — |
| `giveVerdict` | Regra 15. Recebe os hashes guardados e os atuais das branches | sessão conferente | 11, 15, 15a |
| `approveVerification` | Regra 16 | você | — |
| `rejectVerification` | `conferir` entregue → `executar`, rodada seguinte, com motivo | você | — |
| `startDeploy` | `publicar` entregue → `subir` | você | 18: sem pendência aberta de escopo `subida` |
| `markPrepDone` | Item de preparo marcado | você | Sem conferência. O primeiro passo só é marcado com todos os itens de preparo marcados |
| `markStepDone` | Passo feito | você | Em ordem |
| `checkStep` | Passo conferido, com evidência | sessão | Só passo já feito |
| `returnToExecution` | `conferir`, `publicar` ou `subir`, em qualquer estado → `executar` em `trabalho`, rodada seguinte, com motivo. PRs e passos ficam | você; sessão, só antes do primeiro passo feito | 18a |
| `closeEpic` | → `encerrado` | você | 18: todos os passos conferidos e nenhum bug do épico aberto |
| `reopenEpic` | `encerrado` → fase informada | você | Motivo obrigatório |

`deliverPhase` devolve na recusa a lista completa do que falta, não só o primeiro item.

O épico global (`kind = global`) não tem fase: `phase` é `executar` e `phaseState` é `trabalho` para sempre, e os comandos de fase são recusados com `next` explicando que nele o fluxo é por bug.

### 4a. Lote de publicação (`src/release-machine.ts`)

Regras 11a a 11d do 00. A regra 11a entra em `deliver` da máquina da tarefa, que passa a receber os documentos ligados à tarefa e ao grupo.

| Comando | Efeito | Quem |
|---|---|---|
| `createRelease` | Cria em `publicar`, com os bugs informados | você (11b) |
| `addToRelease` / `removeFromRelease` | Só em `publicar` | você |
| `deliverRelease` | `publicar` → `publicado` | sessão (11c) |
| `defineReleaseSteps` | Grava os passos, cada um com o bug dono | sessão; só em `publicar` |
| `startReleaseDeploy` | `publicado` → `subindo` | você |
| `markStepDone` / `checkStep` | Como no épico. Ao conferir o último passo de um bug, os PRs dele vão a `em_producao` | você / sessão (11d) |
| `closeRelease` | → `encerrado`, com todos os passos conferidos | você |
| `cancelRelease` | Em `publicar`, sem PR registrado: desfaz o lote, os bugs voltam a ficar livres | você |

`releaseStepOrder(bugs, stepsPorBug)`: função pura que ordena os passos pela ordem topológica das dependências entre os bugs e, no mesmo nível, agrupa por repositório. Usa `publicationOrder(bugs)`, definida aqui e usada pela tela na etapa 11: ordem topológica das dependências e, no mesmo nível, criticidade, prioridade e repositório. Ciclo é devolvido como erro, com os bugs envolvidos.

### 5. `nextAction` (`src/next-action.ts`)

`nextAction(snapshot, agora) => Action[]`, ordenada: primeiro o que é seu. Cada `Action`:

```ts
type Action = {
  actor: "voce" | "claude" | "terceiros";
  code: string;
  title: string;      // frase curta: "Aprovar o plano"
  detail: string;     // uma ou duas frases
  command?: string;   // atalho a digitar no Claude Code, quando actor = claude
  newConversation?: boolean;
  target?: { kind: "pendencia" | "documento" | "tarefa" | "passo" | "pedido"; ref: string };
};
```

Sessão ativa = `endedAt` nulo e `lastSeenAt` há menos de 15 minutos. Para uma ação do Claude só conta a sessão que pode fazê-la: papel compatível com a ação e, em `conferir`, sessão que não trabalhou na rodada. A sessão executora que acabou de entregar não faz a conferência aparecer como "trabalhando".

| Fase / estado | Condição | Ações |
|---|---|---|
| qualquer | Pendência aberta de tipo `decisao` ou `pergunta` cujo escopo segura a fase atual ou a seguinte (`inicio` até `revisar`; `tarefa` em `executar`; `publicacao` de `conferir` a `publicar`; `subida` em `publicar` e `subir`) | `voce` · `responder_pendencia` (uma por pendência) |
| qualquer | Pendência aberta de tipo `dependencia` | `terceiros` · `aguardar_terceiros`. Não entra em "Sua vez": a tela mostra em "Esperando terceiros", com o botão "Chegou a resposta", que é como você a resolve |
| qualquer, com o épico aberto | Pedido respondido e não concluído, também no `EP-0` | `voce` · `ler_pedido`, depois das outras ações suas. O pedido sem resposta não gera ação: vem em `idleRequests`, no Início |
| `planejar` / trabalho | — | `claude` · `planejar` · `/flux:seguir EP-n` |
| `planejar` / entregue | — | `voce` · `ler_plano` (alvo: `plano-executivo`) e `pedir_revisao`; secundária, `aprovar_sem_revisao` |
| `revisar` / trabalho | — | `claude` · `revisar` · conversa nova |
| `revisar` / entregue | Sem pendência de início | `voce` · `aprovar_plano` |
| `executar` / trabalho | Há tarefa `todo` assumível | `claude` · `executar` (cita a próxima tarefa) |
| `executar` / trabalho | Todas bloqueadas | Só as pendências; se não houver, `claude` · `destravar` |
| `executar` / trabalho | Nada em `todo`/`doing`/`blocked` | `claude` · `fechar_execucao` (relatório e roteiro) |
| `conferir` / trabalho | — | `claude` · `conferir` · **conversa nova** |
| `conferir` / entregue | — | `voce` · `ler_conferencia` e `aprovar_conferencia` |
| `publicar` / trabalho | — | `claude` · `publicar` |
| `publicar` / entregue | — | `voce` · `enviar_pedido` (alvo: `pedido-aprovacao`) e `iniciar_subida` |
| `publicar` entregue ou `subir` | PR com `reviewState = mudancas_pedidas`, `checks = falhando` ou `hasConflict` | `voce` · `voltar_para_execucao`, com o motivo já preenchido ("PR #n: mudanças pedidas"). De volta em `executar`, a ordem traz o bloco `responder-pr`. Falta de aprovação não gera ação: ela é pedida na hora do merge |
| `subir` | Próximo passo não feito | `voce` · `fazer_passo` |
| `subir` | Passo feito e não conferido | `claude` · `conferir_passo` |
| `subir` | Há item de preparo não marcado | `voce` · `fazer_preparo` |
| `subir` | Todos conferidos, com bug do épico aberto | `voce` · `decidir_bugs_abertos` (transferir ou descartar cada um) |
| `subir` | Todos conferidos, sem bug aberto | `voce` · `encerrar` |
| `conferir` / entregue, trilha simples | Bug do épico aberto | `voce` · `decidir_bugs_abertos`, antes de `aprovar_conferencia` |
| global | Bugs com `queued` em `todo` | `claude` · `corrigir_bugs` · `/flux:bugs` |
| global | Bugs em `review` | `claude` · `conferir_bugs` · conversa nova, até 10 bugs por conversa, na ordem de publicação |
| global | Bugs em `verified` | `voce` · `aprovar_bugs` |
| global | Bugs em `done` sem lote | `voce` · `montar_lote` |
| lote `publicar` | — | `claude` · `publicar_lote` · `/flux:bugs publicar L-n` |
| lote `publicado` | — | `voce` · `enviar_pedido` (alvo: `pedido-aprovacao` do lote) e `iniciar_subida` |
| lote `subindo` | Próximo passo não feito / feito e não conferido / todos conferidos | `voce` · `fazer_passo` / `claude` · `conferir_passo` · `/flux:bugs subir L-n` / `voce` · `encerrar_lote` |

Quando a ação é do Claude e há sessão ativa no épico, a `Action` ganha `working: { sessionId, taskKey, lastSeenAt }`, e a tela mostra "Claude trabalhando" no lugar do atalho.

### 6. Validação de documentos (`src/documents.ts`)

- `DOC_SPECS`: por tipo, `label`, `audience`, `phase`, `multiple`, `requiredHeadings` (títulos `##` obrigatórios) e `maxPerEpic`.
- `validateDocument(type, markdown) => Result`: confere os títulos obrigatórios (aceita numeração na frente, como `## 1. Veredito`, e texto depois, como `## Situação atual (17/12/2026)`; sem diferenciar acento e caixa), recusa marcador de modelo (`<` seguido de letra e fechado por `>` fora de bloco de código e que não seja HTML conhecido) e recusa documento vazio.
- Títulos obrigatórios iniciais (ajustados na etapa 06, que traz os modelos):
  - `plano`: Resumo técnico, Situação atual, Impacto, Solução, Estratégia de testes, Deploy e volta, O que não foi conferido.
  - `plano-executivo`: Resumo, Descrição da mudança, Justificativa, Análise de impacto, Riscos, Plano de execução, Plano de rollback. É o formato de GMUD que já é apresentado à diretoria.
  - `relatorio`: Em resumo, O que foi feito, Como foi testado, O que falta.
  - `conferencia`: Veredito, Bloqueios, Ressalvas, Defeitos encontrados, O que foi conferido e passou, O que não foi possível conferir, Diferenças entre os documentos e o observado.
  - `roteiro-deploy`: Antes de começar, ao menos um "Passo 1", Volta completa.
  - `pedido-aprovacao`, `referencia`, `anexo`: sem título obrigatório.

### 6a. Branches e PRs (`src/git-rules.ts`)

Funções puras; quem lê o git é o servidor (etapa 03), que passa os fatos.

- `matchesBranchPattern(branch, pattern)`: confere a branch contra o modelo da empresa. Recusa diz o modelo e um exemplo montado com o código e o título do épico.
- `checkGitFacts(task, facts)`: regra 4b. `facts` é `{ repoFound, branchExists, commitExists, commitOnBranch }`.
- `validatePullRequest(pr, company, knownBranches)`: regra 4c. Confere as seções (títulos `##` ou `###`, sem diferenciar acento e caixa) e os termos proibidos, e devolve a lista completa do que falta.
- `summarizeRepoUsage(tasks, prs, gitFacts)`: monta `RepoUsage`.
- `DEFAULT_PR_STANDARD`: seções "O que muda", "O que não muda", "Como foi testado", "O que o deploy exige", "Outros PRs e ordem"; termos proibidos `Co-Authored-By`, `Generated with`, `claude.ai/`, `🤖`.

Testes: cada função com aceite e recusa; PR sem uma seção lista exatamente a que falta; termo proibido em qualquer caixa é pego; branch `feat/LE-107-exportar-pedidos` casa com `{tipo}/{codigo}-{slug}` e `minha-branch` não.

### 7. Classificação de bug (`src/bug-rules.ts`)

`classifyBug({ happensOnMain })` devolve `origin` e `reproduced` pela regra 9. `isBlocking(bug)` implementa a regra 11. `canClaimGlobalBug(bug, company)` recusa bug com `waitingOn` preenchido e, em empresa com `bugRequiresCode`, bug sem `code`.

## Verificações

Testes em `packages/core/test/`, um arquivo por módulo. Obrigatórios:

- **Tabela de transições completa:** para cada par (status, comando, ator), o teste confere aceite ou recusa. Gerar a matriz em código e comparar com uma tabela esperada escrita à mão no teste.
- **Cada regra do 00 é testada onde ela mora**, com o número da regra no nome do teste:
  - aqui, no `core`, com aceite e recusa: 1 a 7, 4a, 4b e 4c (com os fatos do git passados à função), 9, 11, 11a a 11d, 12 a 18, 15a e 18a;
  - regra 8: só aceite (repetir não muda nada e não gera evento);
  - na etapa 03, no servidor: a 10 (a busca), a 20 (todo comando gera evento; nenhuma rota apaga) e, por HTTP, as que têm recusa;
  - na etapa 05, no hook: a 19;
  - a 9a é instrução: é conferida no ensaio (etapa 12), não por teste automático.
- Épico: bug baixo em `todo`, sem "corrigir agora", não impede entregar `executar` nem o veredito `ressalvas`, impede `pode-subir` e impede encerrar; `returnToExecution` de `publicar` e de `subir` aumenta a rodada e mantém PRs e passos; `approvePlanWithoutReview` com pendência de início é recusado; veredito positivo com hash de branch diferente do guardado é recusado.
- Tarefa com dois repositórios: entrega recusada com commit em um só. Bug global sem `code` em empresa com `bugRequiresCode`: `claim` recusado.
- `validateDocument` aceita `## 1. Veredito` e `## Situação atual (17/12/2026)` como os títulos obrigatórios.
- Evidência (4a): "ok", "Testado.", "funciona conforme esperado" e texto de 39 caracteres são recusados; "pnpm test: 118 arquivos, 956 testes, 0 falhas; GET /v1/itens devolveu 200 com 3 itens" é aceito.
- Lote: bug global sem roteiro não é entregue; com roteiro no próprio bug ou em outro do grupo, é. Lote com dependência fora dele é recusado com a lista. Último passo de um bug conferido leva os PRs dele a `em_producao`, sem mexer nos outros bugs do lote. `releaseStepOrder` com cadeia, diamante e grupo.
- **Toda recusa tem `next` não vazio e contém um comando `flux` ou uma instrução de tela.** Um teste percorre todas as recusas geradas pelos outros testes.
- `nextAction`: um teste por linha da tabela, mais: pendência que bloqueia aparece antes de ação do Claude; sessão ativa troca o atalho por `working`; sessão com 16 minutos sem sinal não conta.
- `validateDocument`: aceita um exemplo válido de cada tipo; recusa título faltando, marcador `<nome>` e vazio; não recusa `<br>` nem código com `<T>` dentro de bloco.
- Conferente: a sessão que entregou não confere; uma que só marcou um critério também não; uma terceira confere.
- Rodadas: veredito `nao-pode` incrementa `round`; sessão conferente da rodada 1 pode executar na rodada 2, mas então não confere a rodada 2.

| Comando | Esperado |
|---|---|
| `pnpm --filter @flux/core test -- --coverage` | 0 falhas; cobertura de linhas de `src/` acima de 95% |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `grep -rn "node:" packages/core/src` | Sem resultado |

## Pronto quando

- As verificações passam.
- `packages/core/README.md` tem a tabela de transições e a de `nextAction`, **geradas** por um script (`pnpm --filter @flux/core docs`) a partir do código, para nunca divergirem.
- Commit `feat(etapa-02): regras do fluxo`.

## Fora desta etapa

Persistência, HTTP, CLI, texto das ordens de trabalho, tela.
