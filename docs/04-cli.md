# Etapa 04: CLI `flux`

## Objetivo

Ao fim desta etapa o comando `flux` cobre todo o fluxo pela API, com saída curta, e toda resposta, de sucesso ou de recusa, termina dizendo o próximo passo. É por ele que o Claude move o quadro.

## Antes de começar

- Etapas 01 a 03 marcadas. `pnpm test` passa.
- Conferir se já existe um `flux` no `PATH`: `command -v flux && readlink -f "$(command -v flux)"`. Se apontar para `~/projetos/aifluxdev`, é o da tentativa anterior: **não troque sem perguntar**. A troca é o último passo desta etapa.

## Princípios

1. **Cliente fino.** Nenhuma regra na CLI. Ela monta a requisição, mostra a resposta.
2. **Saída curta, em texto.** No máximo 15 linhas por padrão. Sem cor, sem tabela desenhada, sem emoji. `--json` devolve a resposta crua da API.
3. **Última linha sempre `Próximo: ...`**, vinda do servidor.
4. **Recusa em três linhas:** `Recusado: <message>`, linha em branco, `Próximo: <next>`. Código de saída 1.
5. **Texto longo entra por arquivo** (`--arquivo`), nunca por argumento, para não quebrar com aspas.
6. **Idempotente:** repetir um comando já aplicado responde "já estava assim" e sai com 0.

Códigos de saída: `0` ok, `1` recusado por regra, `2` uso errado, `3` painel fora do ar e não foi possível ligá-lo.

## O que construir

### 1. Infraestrutura (`packages/cli/src/`)

- `client.ts`: `fetch` para `FLUX_URL` (padrão `http://127.0.0.1:27420`), com `X-Flux-Actor`.
- **Sessão:** vem de `FLUX_SESSION`, que o hook SessionStart grava (etapa 05). Na falta dela vale `CLAUDE_CODE_SESSION_ID`, que o Claude Code 2.1.358 põe no ambiente do Bash (observado em 28/12/2026 com `env`; não está na documentação, e a etapa 05 confere de novo). Sem a variável, os comandos de leitura funcionam, e os de escrita são recusados com `Próximo: abra o Claude Code na pasta da empresa; a sessão é registrada sozinha.` Exceção: `--como-voce` não existe; a CLI nunca age como você.
- **Empresa:** `--empresa`, ou a variável `FLUX_EMPRESA`, ou `GET /empresas/resolver?cwd=`. Sem empresa: recusa listando as existentes.
- **Painel fora do ar:** a CLI inicia o servidor em segundo plano (`spawn` desacoplado de `packages/server/dist/main.js`, saída em `painel.log`), espera `/api/saude` por até 8 s e repete a chamada. Sem fila offline.
- `render/`: uma função por tipo de resposta. Tudo que o Claude lê passa por aqui.
- **`--arquivo`:** a CLI lê o arquivo e envia o conteúdo; o servidor não abre caminhos. `flux arquivo novo <nome.ext>` devolve um caminho em `$FLUX_HOME/rascunhos/<sessao>/entrada/`: é ali que o Claude grava `tarefas.json`, `bug.json`, o corpo de PR e semelhantes, nunca na pasta da empresa.
- **Catálogo único** em `packages/core/src/reference.ts`: a lista de comandos e a de atalhos, cada item com `name`, `usage`, `summary` (uma frase), `when` (quando usar), `example` e `audience` (`voce` ou `claude`). O `flux ajuda` é gerado dele. As skills da etapa 05 e a página Como usar da etapa 07 saem do mesmo catálogo: nada é escrito duas vezes.

### 2. Comandos

`EP` é a chave do épico; `T` aceita `T-n` ou `B-n`. Onde o épico é opcional, vale o épico em que a sessão está.

**Ler**

| Comando | Saída |
|---|---|
| `flux situacao [EP]` | Sem EP: uma linha por épico aberto (chave, título, fase, de quem é a vez). Com EP: fase, rodada, contagem por situação, pendências abertas, tarefa da sessão |
| `flux proximo [EP] [--fase f]` | A **ordem de trabalho** completa do épico, no ponto em que ele está (texto do servidor). É a única saída sem limite de linhas. `--fase` recusa se o épico não está nela |
| `flux proximo --ordem <nome> [chaves]` | As ordens que não são de fase, pelo nome: `novo`; `bug`; `bugs-globais [B-n ...]`; `bugs-conferir [B-n ...]`; `bugs-publicar L-n`; `bugs-subir L-n`; `mudar EP-n`; `pedir S-n`. `--ordem bugs <resto>` aceita a forma do atalho `/flux:bugs`: sem palavra ou só com `B-n` é `bugs-globais`; `conferir`, `publicar L-n` e `subir L-n` escolhem as outras. Depois do nome só entram chaves (`EP-n`, `L-n`, `B-n`); qualquer outro texto é uso errado. `--novo` é o mesmo que `--ordem novo` |
| `flux tarefa ver T` | Título, status, repo, branch, dependências, descrição, critérios numerados com marca e evidência, últimos 5 eventos |
| `flux tarefa listar EP [--status s] [--tipo t]` | Uma linha por tarefa |
| `flux bug buscar "texto"` | Até 5 candidatos |
| `flux pendencia listar EP` · `flux decisao listar EP` | Uma linha por item |
| `flux pendencia listar EP --abertas` | Só as abertas, com o texto inteiro |
| `flux pedido listar EP` · `flux pedido ver S-n` | Os pedidos do épico; o pedido com a resposta e as propostas |
| `flux doc listar EP` | Tipo, título, versão, tarefa |
| `flux doc ler EP tipo [--tarefa T] [--titulo x]` | Imprime o **caminho** do arquivo guardado, para ler com a ferramenta de leitura |
| `flux historico EP\|T [--limite n]` | Eventos |

**Planejar**

| Comando | Efeito |
|---|---|
| `flux epico criar --titulo "..." [--codigo X] [--trilha completa\|simples] --arquivo objetivo.md` | Cria o épico em `planejar` e liga a sessão a ele |
| `flux tarefa criar EP --arquivo tarefas.json` | Cria uma ou várias. O JSON segue o esquema impresso por `flux tarefa esquema`. Um critério é `{ "texto", "comoVerificar" }` |
| `flux tarefa editar T --arquivo tarefa.json` | Edita campos livres |
| `flux pendencia criar EP --arquivo pendencia.json` | — |
| `flux pedido criar EP "texto"` | Aceita `--arquivo`, que é como o atalho o usa |
| `flux pedido responder S-n --arquivo resposta.md [--propostas propostas.json] [--descartes descartes.json]` | Pode ser repetido até você concluir; vale a última resposta |
| `flux decisao registrar EP "texto"` | — |
| `flux fase entregar EP "nota"` | Entrega a fase atual |
| `flux fase voltar EP "motivo"` | De Publicar ou Subir para Executar, na rodada seguinte. Recusado depois do primeiro passo da subida |

**Executar**

| Comando | Efeito |
|---|---|
| `flux assumir T [--agente nome] [--forcar "motivo"]` | `todo` → `doing`; com `--agente`, em nome de um agente que a sessão lançou (decisão 37) |
| `flux tarefa registrar T [--repo r --branch b] [--commit hash --repo r --mensagem m]` | `--repo` é obrigatório quando a tarefa tem mais de um repositório |
| `flux criterio T n --evidencia "o que foi executado e o resultado"` · `flux criterio T n --desmarcar` | — |
| `flux entregar T "nota" [--sem-commit "motivo"]` | `doing` → `review` |
| `flux bloquear T "motivo" [--pendencia P-n]` · `flux retomar T [--agente nome]` · `flux soltar T "motivo"` | — |
| `flux bug criar [EP] --arquivo bug.json [--novo]` | Mostra candidatos parecidos e recusa se houver, salvo `--novo` |
| `flux nota EP\|T "texto"` | Linha livre no histórico |

**Conferir, publicar, subir**

| Comando | Efeito |
|---|---|
| `flux conferir T aprovar "evidência"` · `flux conferir T reprovar "motivo" [--bug B-n] [--criterio n]` | — |
| `flux veredito EP pode-subir\|ressalvas\|nao-pode "motivo em uma frase"` | — |
| `flux pr padrao [EP]` | Imprime o padrão de PR da empresa: seções obrigatórias, orientação e termos proibidos. A ordem de publicação manda rodar antes de escrever |
| `flux pr conferir --arquivo corpo.md` | Valida uma descrição antes de abrir o PR, sem gravar nada |
| `flux pr registrar EP --repo r --url u --branch b --titulo t --arquivo corpo.md [--ordem n] [--exige "..."] [--tarefa T] [--existente]` | Registra, com a descrição. Recusa pela regra 4c |
| `flux pr atualizar <id> [--estado e]` | Sem `--estado`, lê pelo `gh` |
| `flux pr comentarios EP` | Comentários dos PRs abertos à espera de análise, de correção ou da sua decisão |
| `flux pr analisar EP --arquivo analise.json` | Grava a análise e a resposta proposta. Não publica nada (regra 19b) |
| `flux repos EP` | Uma linha por repositório mexido: branch, commits, à frente e atrás, PR e estado |
| `flux subida definir EP --arquivo passos.json` · `flux subida conferir EP n "evidência"` | — |
| `flux lote ver L` · `flux lote listar` | Bugs do lote, PRs, passos na ordem e o que falta para entregar |
| `flux lote entregar L "nota"` | Entrega o lote publicado (PRs e pedido de aprovação prontos) |
| `flux subida definir L --arquivo passos.json` · `flux subida conferir L n "evidência"` | Os mesmos comandos de subida aceitam a chave de um lote. Em lote, cada passo do JSON diz o bug dono |

`flux pr registrar`, `flux doc editar` e `flux doc gravar` aceitam `L-n` no lugar de `EP-n` para o `pedido-aprovacao` e os PRs do lote. A CLI não cria lote: isso é seu, na tela.

**Documentos**

| Comando | Efeito |
|---|---|
| `flux doc editar EP tipo [--tarefa T] [--titulo x]` | Cria o rascunho e imprime o caminho |
| `flux doc gravar EP tipo [--arquivo caminho] [--tarefa T] [--titulo x]` | Sem `--arquivo`, grava o rascunho da sessão |
| `flux doc anexar EP --arquivo caminho --titulo x [--tarefa T] [--tipo anexo\|referencia]` | Qualquer arquivo |
| `flux doc empresa ler\|editar\|gravar visao-geral\|regras\|guia-testes` | Documentos da empresa |

**Sistema**

| Comando | Efeito |
|---|---|
| `flux painel iniciar\|parar\|estado\|abrir` | `abrir` usa `wslview` ou `xdg-open`, o que existir |
| `flux empresa listar` · `flux empresa criar --nome n --pasta p` | — |
| `flux hook <evento>` · `flux plugin instalar\|estado\|remover` | Reservados para a etapa 05 |
| `flux bug listar [--situacao s]` · `flux bug fila` | Os bugs globais e a fila que você marcou, na ordem. Entram aqui porque as ordens da etapa 06 os citam; os demais filtros de `listar` chegam na etapa 11 |
| `flux arquivo novo <nome.ext>` | Caminho para um arquivo de entrada da sessão |
| `flux ajuda [comando]` | Uma tela por comando, com um exemplo |

Comando desconhecido ou argumento errado: código 2, uma linha dizendo o erro e `Próximo: flux ajuda <comando mais parecido>`.

### 3. Exemplos de saída (são contrato de teste)

```
$ flux assumir T-101
T-101 em andamento (api, feat/LE-107-exportar). 0 de 3 critérios.

Próximo: flux tarefa ver T-101
```

```
$ flux entregar T-101 "Permissão 78 criada e recusada para não admin"
Recusado: T-101 tem 2 critérios sem marcar: #2 e #3.

Próximo: valide cada um e rode: flux criterio T-101 2 --evidencia "..."
```

```
$ flux conferir T-101 aprovar "Refiz os testes: 946 passam"
Recusado: esta sessão trabalhou na T-101. Quem confere não pode ser quem implementou.

Próximo: peça para abrir uma conversa nova e digitar /flux:seguir EP-12
```

### 4. Instalação

- `packages/cli/package.json` com `"bin": { "flux": "bin/flux.js" }`.
- Script da raiz `pnpm instalar-cli`: cria o link `~/.local/bin/flux` → `packages/cli/bin/flux.js`. Se já existir um link para outro lugar, o script **para**, mostra o destino atual e pede `--substituir`. Rodar com `--substituir` só depois de perguntar.

## Verificações

Testes em `packages/cli/test/`, rodando o binário de verdade (`node bin/flux.js`) contra `iniciarServidorDeTeste()`.

- **Roteiro completo pela CLI:** o mesmo da etapa 03, só com comandos `flux`, com `FLUX_SESSION` de duas sessões. As ações suas são feitas por HTTP no teste.
- **Toda saída** de todos os testes: última linha não vazia começa com `Próximo: `; no máximo 15 linhas, exceto `proximo`, `tarefa ver` e `ajuda`. Um verificador comum aplica isso.
- **Os três exemplos acima** batem caractere por caractere com a saída.
- **Códigos de saída:** 0, 1, 2 e 3, um teste cada.
- **Painel desligado:** com `FLUX_URL` apontando para porta livre e `FLUX_HOME` temporário, `flux situacao` liga o servidor e responde. Depois o teste para o processo pelo `painel.pid`.
- **Sem sessão:** leitura funciona; escrita é recusada com o `Próximo` certo.
- **Empresa pela pasta:** de dentro de uma subpasta de `rootPath`, a empresa é achada sem `--empresa`.
- **Texto difícil:** nota com aspas, crase, `$()` e quebra de linha chega intacta (via `--arquivo` e via argumento).
- **`--json`:** saída é JSON válido.
- **Ordens por nome:** cada valor de `--ordem` devolve texto; `bugs-publicar` sem `L-n` e `--ordem bugs` seguido de texto que não é chave saem com código 2.
- **Arquivo de entrada:** `flux arquivo novo tarefas.json` devolve caminho dentro de `rascunhos/<sessao>/entrada/`; `--arquivo` com caminho de fora também funciona, porque quem lê é a CLI.
- **Sessão:** sem `FLUX_SESSION` e com `CLAUDE_CODE_SESSION_ID`, a escrita funciona com essa sessão.
- **Catálogo:** todo comando da CLI está em `reference.ts`, e o contrário; `flux ajuda` é gerado dele.

| Comando | Esperado |
|---|---|
| `pnpm --filter @flux/cli test` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `time node packages/cli/bin/flux.js situacao` (painel no ar) | Menos de 300 ms |

## Pronto quando

- As verificações passam.
- `flux ajuda` lista todos os comandos acima.
- O link em `~/.local/bin/flux` aponta para a v2 **ou** ficou pendente, dito na resposta final, porque a troca não foi autorizada.
- Commit `feat(etapa-04): comando flux`.

## Fora desta etapa

Hooks, atalhos do plugin, texto real das ordens de trabalho, tela.
