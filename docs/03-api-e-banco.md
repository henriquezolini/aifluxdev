# Etapa 03: API e banco

## Objetivo

Ao fim desta etapa o servidor guarda tudo em SQLite, expõe a API completa do fluxo aplicando as regras de `@flux/core`, grava o histórico com autor, guarda documentos com versões e avisa a tela em tempo real por SSE.

## Antes de começar

- Etapas 01 e 02 marcadas. `pnpm test` passa.
- Conferir que `node:sqlite` funciona: `node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(':memory:');console.log(d.prepare('select sqlite_version() v').get())"`. Se imprimir aviso de experimental, suprimir só esse aviso no ponto de entrada do servidor.

## Em três conversas

Esta etapa é grande demais para uma conversa só. Cada parte fecha com lint, tipos, testes e build passando e um commit próprio.

- **Parte A: banco e fluxo.** Seções 1, 2, 5 e 6, e as rotas de empresa, épico, fase, tarefa, bug, pendência, decisão, passos, sessão, eventos e ordem. Inclui o gravar e ler documento markdown mais simples (conteúdo no corpo da requisição, validado, com versões), porque o roteiro completo precisa de `plano` e `relatorio`. Testes: roteiro completo, reprovação, volta depois da conferência, regras por HTTP, autor, concorrência, bugs (busca), SSE, migrações e backup, histórico, relógio.
- **Parte B: documentos e envio.** O resto da seção 3 (rascunhos, binários, leitura segura, modelos) e a rota de referências. Testes: documentos e referências.
- **Parte C: git, PRs e lotes.** Seção 3a, as rotas de PR, de repositórios e de lotes, e a regra 15a. Testes: git, PR e o roteiro de bugs globais.

## O que construir

Sem ORM. SQL escrito à mão em `packages/server/src/db/`, com instruções preparadas.

### 1. Banco (`src/db/`)

- Arquivo `$FLUX_HOME/flux.db`. Ao abrir: `PRAGMA journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`.
- Migrações numeradas em `src/db/migrations/NNN-nome.sql`, aplicadas em ordem na partida, dentro de transação, com a tabela `schema_migrations`. Antes de aplicar migração nova em banco existente, copiar o arquivo para `backups/antes-da-migracao-NNN.db`.
- Backup diário: na partida e a cada 24 h, `VACUUM INTO backups/flux-AAAA-MM-DD.db`. Manter 14.
- Tabelas, uma por entidade da etapa 02: `companies`, `epics`, `tasks`, `criteria`, `task_commits`, `task_dependencies`, `task_sessions`, `pendencies`, `decisions`, `documents`, `document_versions`, `pull_requests`, `pull_request_tasks`, `deploy_steps`, `releases`, `release_tasks`, `sessions`, `events`, `counters` (`company_id`, `kind`, `value`).
- Chaves (`EP-`, `T-`, `B-`, `P-`, `D-`, `L-`) saem de `counters`, na mesma transação da criação. `EP-0` é criado junto com a empresa, com `kind = global` e título "Bugs globais".
- Índices: `tasks(epic_key, status)`, `tasks(company_id, type, status)`, `events(company_id, epic_key, at)`, `sessions(company_id, ended_at)`. Busca de bugs por texto com FTS5 em `title` e `description` (`tasks_fts`).
- `src/db/repo/*.ts`: um repositório por agregado, que carrega e grava as entidades do `core`. Nenhuma regra aqui.

### 2. Serviços (`src/services/`)

Cada operação: abre transação, carrega o agregado, chama a função do `core`, grava o resultado e os eventos, confirma, e só então publica no barramento SSE. Recusa do `core` vira resposta `409` sem gravar nada.

Concorrência: escrita de tarefa compara `version`; se mudou, `409` com `code: "mudou"` e `next: "Rode flux tarefa ver T-n e repita."`.

### 3. Documentos (`src/storage/`)

- Conteúdo em `$FLUX_HOME/arquivos/<empresa>/<EP-n|empresa>/<id>/v<N>.<ext>`; metadados no banco.
- Rascunho: `POST .../documentos/rascunho` copia a última versão (ou o modelo do tipo, se não existir) para `$FLUX_HOME/rascunhos/<sessao>/<EP-n>/<tipo>[-<slug>].md` e devolve o caminho.
- Gravar: recebe o conteúdo, ou o nome de um rascunho da própria sessão. Quem lê o arquivo de `--arquivo` é a CLI, que envia o conteúdo: o servidor não abre caminho recebido do cliente. Para tipos markdown, valida com `validateDocument`. Arquivo binário só em `anexo` e `referencia`, até 25 MB.
- Leitura segura: o identificador nunca vira caminho; o único caminho que o servidor aceita do cliente é o de um rascunho, e ele é resolvido (links simbólicos inclusive) e tem de ficar dentro de `rascunhos/<sessao>/`. Links relativos entre documentos são resolvidos pelo servidor para `/api/.../documentos/<id>/conteudo`.
- Modelos por tipo em `packages/server/modelos/<tipo>.md` (o conteúdo vem na etapa 06; aqui, um modelo mínimo com os títulos obrigatórios).

### 3a. Leitura de git e de PRs (`src/git/`)

Tudo com `execFile` (nunca `exec` com texto montado), argumentos em lista, tempo limite de 5 s e `GIT_OPTIONAL_LOCKS=0`. Lista fechada de subcomandos permitidos; um teste falha se aparecer outro. Todo valor que vem do cliente e vira argumento é validado antes: branch e hash não começam com `-` e passam em uma expressão do que o git aceita como nome de referência; o nome do repositório não tem `/`, `\` nem `..`; e todo comando leva `--end-of-options` antes dos valores. Assim uma branch chamada `--output=...` não vira opção.

- `git.ts`, só leitura: `rev-parse --verify`, `cat-file -e`, `branch --list`, `branch --contains`, `merge-base --is-ancestor`, `rev-list --left-right --count`, `log --format`, `for-each-ref`, `remote get-url`. O repositório é achado pelo nome dentro de `rootPath` (inclusive cópias em `.worktrees/`). Devolve os fatos da regra 4b e, por branch: base, commits (hash, autor, mensagem), à frente e atrás da principal local e se já foi enviada (`refs/remotes`). Não faz `fetch`: a distância é contra o que está na máquina, e a resposta diz a data do último `fetch` (`FETCH_HEAD`).
- `gh.ts`, só leitura e opcional: `gh pr view <url> --json state,mergedAt,title,body,statusCheckRollup,reviewDecision,mergeable,baseRefName,headRefName`. Se o `gh` não existir, não estiver autenticado ou falhar, o PR fica com `syncedAt` nulo e nada quebra. Lista fechada: só `pr view`. A URL tem de ser `https://github.com/<dono>/<repositório>/pull/<número>`; qualquer outra coisa é recusada sem chamar o `gh`.
- Sincronização: ao abrir a página do épico ou do lote (no máximo uma vez a cada 2 minutos por PR), pelo botão "Atualizar", e por `flux pr atualizar`. `em_producao` nunca vem do `gh`: é dado pela conferência dos passos de subida.
- Regra 15a: ao entregar `executar`, o servidor grava em `Epic.branchHeads` o hash de cada branch das tarefas; no veredito, lê de novo e passa os dois conjuntos ao `core`.
- Resultado guardado em cache em memória por 30 s por repositório, para a tela não disparar `git` a cada evento.

### 4. Rotas (`src/routes/`)

Prefixo `/api`. Corpo e resposta em JSON, validados com os esquemas zod do `core`. Erro sempre no formato `{ code, message, next }`.

**Autor.** Cabeçalho `X-Flux-Actor`: `voce` ou `sessao:<id>`. `sessao:<id>` só é aceito para sessão registrada em `POST /sessoes`. Sem cabeçalho, `400`. Operação só sua vinda de sessão: `403` com `next` dizendo onde você faz isso na tela.

**Proteção local.** Toda requisição, de leitura ou de escrita, inclusive `/` e o SSE, exige `Host` igual a `127.0.0.1:<porta>` ou `localhost:<porta>`; se houver `Origin`, tem de ser um desses. Sem isso na leitura, uma página aberta no navegador chegaria ao token e aos documentos por troca de DNS. Escrita exige ainda `Content-Type: application/json`. Requisição com `X-Flux-Actor: voce` exige ainda o cabeçalho `X-Flux-Token`, igual ao segredo gerado na partida e entregue só dentro do `index.html` servido. Isso impede site aberto no navegador de mexer no quadro e dificulta a sessão se passar por você. Limite conhecido e aceito: um processo local decidido a burlar consegue; o hook da etapa 05 bloqueia o caminho óbvio. A identidade da sessão também não é autenticada (seção 7 do 00).

| Método e rota | O que faz |
|---|---|
| `GET /saude` | Versão e caminho dos dados |
| `GET /empresas` · `POST /empresas` · `GET/PATCH /empresas/:c` | Empresas. `POST` valida que `rootPath` existe e é pasta, e cria `EP-0` |
| `GET /empresas/resolver?cwd=` | Devolve a empresa cuja pasta contém `cwd` (a mais específica) |
| `GET /empresas/:c/repositorios` | Pastas com `.git` até 2 níveis abaixo de `rootPath`, com branch atual |
| `GET /empresas/:c/inicio` | Para a tela inicial: ações suas, sessões ativas, épicos parados |
| `GET/POST /empresas/:c/epicos` · `GET/PATCH /epicos/:e` | Épicos. `GET` de um épico traz o snapshot e `nextActions` |
| `POST /epicos/:e/referencias` | Envio de arquivo como documento `referencia`: corpo binário, com o nome em `X-Flux-Filename` (codificado) e a descrição em `X-Flux-Descricao`. Aceita você e sessão. Valida extensão e tipo real do conteúdo (os primeiros bytes), e o limite de 25 MB. É a única rota de escrita que não exige `application/json`; as demais proteções valem igual. `POST /empresas/:c/epicos` aceita você como autor: o épico nasce em `planejar`, em `trabalho`, sem sessão |
| `POST /epicos/:e/fase/:comando` | `entregar`, `pedir-revisao`, `aprovar-plano`, `aprovar-sem-revisao`, `voltar-para-execucao`, `pedir-ajustes`, `veredito`, `aprovar-conferencia`, `devolver-conferencia`, `iniciar-subida`, `encerrar`, `reabrir` |
| `GET /epicos/:e/tarefas` · `POST /epicos/:e/tarefas` | Lista (filtros: `status`, `tipo`, `repo`, `fila`) e criação, inclusive em lote |
| `GET/PATCH /tarefas/:t` | Ver e editar campos livres (título, descrição, repo, branch, criticidade, ordem, dependências). Critérios só são editados em `todo` |
| `POST /tarefas/:t/:comando` | `assumir`, `criterio`, `commit`, `entregar`, `bloquear`, `retomar`, `soltar`, `conferir`, `aprovar`, `devolver`, `descartar`, `restaurar`, `fila` (marca ou desmarca "corrigir agora") |
| `GET /empresas/:c/bugs/buscar?q=` | Busca FTS5; devolve até 5 candidatos com trecho |
| `POST /epicos/:e/bugs` | Cria bug; aplica `classifyBug`; se `origin = global`, cria em `EP-0` com `foundInEpicKey` |
| `POST /tarefas/:t/transferir-para-global` | Só você |
| `GET/POST /epicos/:e/pendencias` · `POST /pendencias/:p/resolver` | Resolver é só seu; gera uma `Decision` |
| `GET/POST /epicos/:e/pedidos` · `GET /pedidos/:s` · `POST /pedidos/:s/responder` · `/concluir` · `/retirar` | `EP-0` recebe pedido sobre os bugs globais. Responder é da sessão e não aplica nada; leva `proposals` (pendências) e, no `EP-0`, `discards` (bugs a fazer ou bloqueados). Concluir e retirar são só seus; concluir aplica as propostas aceitas em uma transação e recusa se a resposta mudou depois de lida |
| `GET/POST /epicos/:e/decisoes` | Decisão registrada por sessão fica com `source = sessao` |
| `GET /epicos/:e/documentos` · `POST .../rascunho` · `POST .../documentos` · `GET /documentos/:id` · `GET /documentos/:id/conteudo?v=` | Documentos. As três primeiras existem também em `/lotes/:l/documentos`, para o `pedido-aprovacao` do lote, guardado em `arquivos/<empresa>/<L-n>/` |
| `GET/POST /epicos/:e/prs` · `PATCH /prs/:id` · `POST /prs/:id/sincronizar` | PRs. `POST` aplica a regra 4c. `sincronizar` lê pelo `gh`. `GET/POST /lotes/:l/prs` faz o mesmo para os PRs de um lote, cada um com o bug dono |
| `GET /epicos/:e/repositorios` · `GET /lotes/:l/repositorios` | `RepoUsage` de cada repositório mexido, com os fatos do git |
| `PUT /epicos/:e/passos` · `POST /epicos/:e/passos/:n/feito` · `POST .../conferir` | Passos de subida e itens de preparo (`kind`); item de preparo não tem `conferir` |
| `GET/POST /empresas/:c/lotes` · `GET /lotes/:l` · `POST /lotes/:l/:comando` | Lotes de publicação. Comandos: `incluir`, `retirar`, `entregar`, `iniciar-subida`, `encerrar`, `cancelar`. `GET` de um lote traz os bugs, os PRs, o `pedido-aprovacao`, os passos na ordem e `nextActions` |
| `PUT /lotes/:l/passos` · `POST /lotes/:l/passos/:n/feito` · `POST .../conferir` | Passos do lote, cada um com o bug dono |
| `POST /sessoes` · `POST /sessoes/:s/sinal` · `POST /sessoes/:s/fim` · `GET /sessoes/:s` | Registro, batimento e fim. Toda chamada de sessão em qualquer rota também atualiza `lastSeenAt` |
| `GET /epicos/:e/eventos?antes=&limite=` · `GET /tarefas/:t/eventos` | Histórico, paginado |
| `GET /epicos/:e/ordem?fase=` · `GET /empresas/:c/ordem?nome=&lote=&bugs=&epico=&pedido=` | A ordem de trabalho. A primeira é a do épico no ponto em que ele está. A segunda entrega, pelo nome, as ordens que não são de fase: `novo`, `bug`, `bugs-globais`, `bugs-conferir`, `bugs-publicar` e `bugs-subir` (com `lote`), `mudar` (com `epico`). Nesta etapa as duas devolvem um texto mínimo, montado a partir de `nextActions`; o texto real vem na etapa 06 |
| `GET /eventos/stream?empresa=` | SSE |

### 5. Tempo real (`src/sse.ts`)

- Um emissor em memória. Cada evento gravado é publicado como `{ id, type, epicKey, taskKey }`. A tela, ao receber, refaz as consultas afetadas.
- Batimento a cada 25 s. `Last-Event-ID` não é atendido: ao reconectar, a tela refaz tudo.

### 6. Partida (`src/main.ts`)

- Cria `FLUX_HOME` com permissão `700`. Grava `painel.pid` e `painel.json` (`{ url, pid, versao, iniciadoEm }`), removidos na saída.
- Se a porta estiver ocupada por outro painel v2 vivo (confere em `/api/saude`), sai com código 0 e a mensagem "já está no ar". Se ocupada por outra coisa, sai com erro claro.
- Log em `painel.log`, uma linha por requisição de escrita, com rotação simples a 5 MB.

## Verificações

Testes em `packages/server/test/`, usando `iniciarServidorDeTeste()` e `fetch` de verdade.

- **Roteiro completo por HTTP:** criar empresa (pasta temporária), criar épico, registrar sessão A, criar 3 tarefas e a final, 1 pendência de início, gravar `plano` e `plano-executivo`, entregar `planejar`, pedir revisão, resolver a pendência, entregar `revisar`, aprovar plano, assumir, marcar critérios, registrar commit, entregar, fechar execução com `relatorio` e `roteiro-deploy`, sessão B confere e dá veredito `pode-subir`, você aprova, `publicar` com PR e `pedido-aprovacao`, iniciar subida, passo feito e conferido, encerrar. Em cada passo, conferir `nextActions`.
- **Caminho da reprovação:** veredito `nao-pode` com um bug do épico; o épico volta a `executar` com `round = 2`; a sessão A corrige; a sessão B não pode conferir a rodada 2 se trabalhou nela.
- **Volta depois da conferência:** em `publicar` entregue, sessão tentando `assumir` é recusada, com o `next` dizendo que a volta é sua, na tela; você volta para execução; rodada seguinte; tarefa nova criada, entregue e conferida; conferência aprovada; `publicar` entregue de novo com os mesmos PRs. Bug baixo aberto: veredito `ressalvas` aceito, `pode-subir` recusado, e `encerrar` recusado até você transferir ou descartar o bug. Plano aprovado sem revisão, com motivo.
- **Pendências:** a de dependência externa não aparece nas suas ações e aparece com ator `terceiros`; a de escopo `publicacao` não aparece em `executar` e segura a entrega de `publicar`.
- **Relógio:** o servidor de teste aceita o relógio injetado (`iniciarServidorDeTeste({ agora })`), para os testes de sessão sem sinal. Com a sessão executora ainda ativa e o épico em `conferir`, `nextActions` pede conversa nova, sem `working`.
- **Roteiro de bugs globais por HTTP:** três bugs no `EP-0`, um dependendo de outro; entrega sem `roteiro-deploy` recusada (11a); com o roteiro, entregue; outra sessão confere; você aprova; lote com só o dependente recusado (11b); lote com os três criado; sessão registra PRs, grava o `pedido-aprovacao` do lote, define os passos e entrega; você inicia a subida e marca passos; sessão confere; ao último passo de cada bug, os PRs dele ficam `em_producao`; você encerra o lote.
- **Regras por HTTP:** cada regra que tem recusa (1 a 7, 4a a 4c, 9, 11, 11a a 11d, 12 a 18, 15a e 18a) recusada ao menos uma vez, conferindo status `409` ou `403` e o `next`. Regra 8: repetir devolve 200 e não cria evento. Regra 10: a busca devolve os candidatos. Regra 20: coberta pelo teste de histórico. A 19 é da etapa 05.
- **Autor:** sessão tentando `aprovar` recebe `403`; `voce` sem token recebe `403`; `Origin` de outro site recebe `403`; `GET /` e `GET /api/empresas` com `Host: exemplo.com` recebem `403`; `sessao:<id>` não registrada recebe `403`; `sistema:<nome>` sem a variável de partida recebe `403`.
- **Concorrência:** duas escritas na mesma tarefa com a mesma `version`: uma passa, a outra recebe `mudou`. Cem criações de tarefa em paralelo geram cem chaves distintas e contínuas.
- **Documentos:** versão 1 e 2 gravadas e lidas; documento inválido recusado com a lista de títulos faltando; caminho com `..` recusado; anexo binário de 1 MB gravado e devolvido igual (comparar hash).
- **Git, com repositórios de teste criados no próprio teste** (`git init` em pasta temporária, dois repositórios, branches e commits de verdade): registrar branch inexistente, branch fora do padrão e commit de outra branch é recusado (4b); com tudo certo, aceito; repositório que não existe na pasta aceita com "não conferido no git"; `GET /epicos/:e/repositorios` devolve por repositório a branch, os commits, à frente e atrás, e as tarefas. Branch, hash ou URL começando com `-`, e repositório com `..`, são recusados sem executar nada. Tarefa com dois repositórios exige commit nos dois. Veredito positivo com branch alterada depois da entrega da execução é recusado (15a). Depois de todos os testes, `git status` e `git reflog` dos repositórios de teste mostram que o servidor não escreveu nada.
- **PR:** sem seção obrigatória ou com `Co-Authored-By` na descrição é recusado, com a lista (4c); com branch que nenhuma tarefa registrou, recusado. `gh` falso no `PATH` (script que devolve JSON fixo): `sincronizar` grava estado, verificações, revisão e conflito; sem `gh`, responde ok com `syncedAt` nulo.
- **Referências:** épico criado por você, sem sessão; PNG, PDF e `.md` enviados e devolvidos com o mesmo hash; `.mp4` e arquivo `.png` com conteúdo de executável recusados; 26 MB recusado; nome com `../` gravado sem sair da pasta do épico. A listagem das referências na ordem de trabalho é testada na etapa 06.
- **Bugs:** busca acha por palavra do título e da descrição; bug global criado a partir de épico aparece em `EP-0` com `foundInEpicKey`.
- **SSE:** cliente conectado recebe o evento de uma mudança em até 1 s.
- **Migrações e backup:** banco criado do zero; segunda partida não reaplica; arquivo de backup do dia existe.
- **Histórico:** todo comando do roteiro completo gerou evento com autor certo; nenhuma rota apaga evento.

| Comando | Esperado |
|---|---|
| `pnpm --filter @flux/server test` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `grep -rn "status ===\|phase ===" packages/server/src/routes` | Sem resultado: rota não decide regra |

## Pronto quando

- As verificações passam.
- `packages/server/README.md` lista as rotas, gerado a partir do registro de rotas.
- Commit `feat(etapa-03): api, banco e tempo real`.

## Fora desta etapa

CLI, hooks, texto das ordens, tela.
