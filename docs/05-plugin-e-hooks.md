# Etapa 05: plugin do Claude Code e hooks

## Objetivo

Ao fim desta etapa, uma conversa do Claude Code aberta na pasta de uma empresa:

- já começa sabendo quais épicos estão abertos e o que é dela;
- tem os atalhos `/flux:*`;
- ao tentar terminar com tarefa em andamento, é cobrada a dizer por quê;
- não edita código, pelas ferramentas de edição, sem tarefa assumida nem em fase que não permite.

O que isso cobre e o que não cobre: o `Stop` cobra uma vez e libera (é lembrete, não trava); edição feita por comando Bash (`sed -i`, `git apply`, redirecionamento) não passa pelo hook de edição. A regra 15a do 00 pega código alterado durante a conferência.

## Antes de começar

- Etapas 01 a 04 marcadas. `flux --version` responde.
- **Conferir a documentação do Claude Code da versão instalada** (`claude --version`) para: estrutura de plugin, `claude plugin` (marketplace, install, validate), skills e hooks. Páginas: `code.claude.com/docs/en/plugins-reference`, `/plugin-marketplaces`, `/skills`, `/hooks`, `/settings`, `/permissions`. Os fatos abaixo foram conferidos em 28/12/2026 na versão 2.1.358; onde a documentação atual disser outra coisa, vale a documentação.

Fatos conferidos:

- Plugin: `.claude-plugin/plugin.json` (só `name` é obrigatório), `skills/<nome>/SKILL.md`, `hooks/hooks.json`. A skill `seguir` do plugin `flux` é chamada com `/flux:seguir`.
- Skill: `$ARGUMENTS` traz o texto digitado. `` !`comando` `` executa antes de o conteúdo chegar ao modelo e injeta a saída; saída com código diferente de zero aborta a skill. `${CLAUDE_SESSION_ID}` é trocado pelo id da sessão no conteúdo da skill. A documentação só garante as variáveis do `CLAUDE_ENV_FILE` para os comandos da ferramenta Bash, não para o `` !`comando` ``: por isso a skill passa a sessão explicitamente. Frontmatter útil: `description`, `argument-hint`, `disable-model-invocation`, `allowed-tools`.
- Instalação não interativa: `claude plugin marketplace add <pasta>` e `claude plugin install <plugin>@<marketplace> --scope user|project`. Marketplace é uma pasta com `.claude-plugin/marketplace.json` (`name`, `owner`, `plugins[]` com `name` e `source`). `claude plugin validate <pasta>` confere o plugin. Desenvolvimento: `claude --plugin-dir <pasta>`. Marketplace acrescentado de pasta local carrega o plugin no lugar, sem cópia: mudança nos arquivos vale na sessão seguinte ou com `/reload-plugins`. Existem também o escopo `local`, `claude plugin uninstall` e `claude plugin marketplace remove`.
- Hooks recebem JSON na entrada padrão com `session_id`, `transcript_path`, `cwd`, `hook_event_name` e, dentro de subagente, `agent_id`.
- `SessionStart`: `source` é `startup`, `resume`, `clear`, `compact` ou `fork`. A saída padrão com código 0 entra no contexto. Tem `CLAUDE_ENV_FILE`: linhas `export VAR=...` acrescentadas ali (com `>>`, nunca sobrescrevendo) valem para os comandos Bash seguintes da sessão. `--resume` mantém o `session_id`. O Bash da 2.1.358 já recebe `CLAUDE_CODE_SESSION_ID` (observado com `env`; não documentado).
- `PreToolUse`: recebe `tool_name` e `tool_input`. Responde com `hookSpecificOutput.permissionDecision` (`allow`, `deny`, `ask`; `defer` só em `-p`) e `permissionDecisionReason`. As ferramentas de edição atuais são `Edit`, `Write` e `NotebookEdit`; `MultiEdit` não existe mais. `tool_input.file_path` vale para `Edit` e `Write`.
- `Stop`: responde `{"decision":"block","reason":"..."}` para o Claude continuar. A entrada tem `stop_hook_active`. Não dispara quando você interrompe. O Claude Code libera sozinho depois de 8 bloqueios seguidos.
- Hooks de ferramenta do plugin rodam também dentro de subagentes. O fim de um subagente dispara `SubagentStop`, não `Stop`.
- `SessionEnd` tem orçamento de 1,5 s e traz `reason` (`clear`, `resume`, `logout`, `prompt_input_exit`, `other`).
- Em `claude -p`, atalho funciona (o prompt começa com `/nome`) e os hooks rodam, salvo com `--bare`, que desliga hooks e plugins.
- Hook de comando tem tempo limite padrão de 600 s: o limite de 2 s é do próprio `flux hook`.
- **Observado na prática na 2.1.358, em 28/12/2026** (verificação 5; o que a documentação não diz, conferir de novo ao trocar de versão):
  - o `Stop` dispara em `-p`. Quando `--max-turns` corta a conversa, não dispara: a tarefa fica em andamento e o `SessionEnd` a deixa para retomar;
  - `/clear` encerra a sessão (`SessionEnd` com `reason = clear`) e abre outra com `session_id` novo (`SessionStart` com `source = clear`). A compactação mantém o `session_id`;
  - `@caminho` e imagem colada chegam à skill: o conteúdo do arquivo e a imagem ficam visíveis para o Claude, e o argumento traz o texto `@caminho` ou `[Image #1]`;
  - `deny` de hook vale com `--permission-mode bypassPermissions`;
  - `claude "/flux:situacao EP-1"` executa o atalho como primeira mensagem de uma sessão interativa. Em pasta ainda não confiada, a pergunta de confiança vem antes;
  - o campo de caminho do `NotebookEdit` é `notebook_path`;
  - ler e editar fora da pasta de trabalho pede permissão. `permissions.additionalDirectories` sozinho não resolve no modo padrão; as regras `Edit(//<caminho absoluto>/rascunhos/**)` e `Read(//<caminho absoluto>/arquivos/**)` resolvem;
  - `CLAUDE_CODE_SESSION_ID` continua no ambiente do Bash, igual ao `FLUX_SESSION`, também depois de `/clear` e de compactação;
  - `allowed-tools: Bash(flux *)` não cobre comando com variável na frente: a skill é abortada. É preciso também `Bash(FLUX_SESSION=* flux *)`;
  - em atalho de chave, texto a mais depois da chave, em outra linha, também aborta a skill com aviso de permissão, sem executar nada.

## O que construir

### 1. Estrutura (`packages/plugin/`)

```
packages/plugin/
  .claude-plugin/marketplace.json      marketplace local "aiflux", com o plugin em ./flux
  flux/
    .claude-plugin/plugin.json         name: "flux"
    skills/<atalho>/SKILL.md
    hooks/hooks.json
```

Os hooks chamam `flux hook <evento>`. Toda a lógica fica em `packages/cli/src/hooks/`, testável sem o Claude Code.

### 2. Atalhos (skills)

Todas com `disable-model-invocation: true` (só você chama) e `allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)`. O corpo é curto: injeta a ordem de trabalho e manda segui-la. Modelo:

```markdown
---
description: Continua o épico do ponto em que ele está
argument-hint: "[EP-n]"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo $ARGUMENTS || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.
```

`$ARGUMENTS` só entra na linha de comando onde o que se espera é chave (`EP-n`, `L-n`, `B-n`) ou uma das palavras de `/flux:bugs`; o `flux` recusa qualquer outro texto nesses lugares. Texto livre (`/flux:novo`, `/flux:bug`, `/flux:mudar`, `/flux:pedir`) nunca vai para dentro do `` !`...` ``: aspas, crases e `$()` quebrariam ou executariam. Nesses atalhos a ordem é pedida sem argumento, e o que você digitou fica no corpo da skill, depois da ordem, sob "O que eu pedi". Em `/flux:mudar`, a ordem manda o Claude achar o `EP-n` no pedido e rodar `flux proximo --ordem mudar EP-n`.

Os arquivos `SKILL.md` são gerados do catálogo da etapa 04 (`pnpm --filter @flux/plugin gerar`), e um teste falha se estiverem desatualizados.

| Atalho | O que injeta |
|---|---|
| `/flux:seguir [EP-n]` | `flux proximo EP-n`. Sem argumento, o épico da sessão; se não houver, a lista de épicos com a vez de cada um |
| `/flux:novo <descrição livre>` | `flux proximo --ordem novo`: a ordem de planejamento. O texto digitado vira a descrição do épico, e arquivos citados com `@` ou imagens coladas viram referências dele. Épico criado pelo painel, com referências enviadas lá, é continuado com `/flux:seguir EP-n` |
| `/flux:situacao [EP-n]` | `flux situacao`. Só informa |
| `/flux:bug <descrição>` | A ordem de registro de bug: reproduzir, classificar (épico ou global), buscar parecido, registrar |
| `/flux:bugs [B-n ...]` | `flux proximo --ordem bugs $ARGUMENTS`. Sem palavra na frente, a ordem do épico global: corrigir os bugs citados ou os marcados "corrigir agora" |
| `/flux:bugs conferir [B-n ...]` | A conferência dos bugs em `review`, em conversa nova, até 10 por conversa |
| `/flux:bugs publicar L-n` · `/flux:bugs subir L-n` | A publicação e a subida de um lote |
| `/flux:mudar EP-n <o que mudar>` | A ordem de alteração fora de fase: ler o épico, registrar a mudança como tarefa ou decisão, e seguir |
| `/flux:pedir S-n` · `/flux:pedir EP-n <o que você quer>` | A ordem de um pedido livre. O texto é registrado no épico antes de ser atendido |
| `/flux:planejar`, `/flux:revisar`, `/flux:executar`, `/flux:conferir`, `/flux:publicar`, `/flux:subir` | `flux proximo EP-n --fase <fase>`. O servidor recusa se o épico não está nessa fase, dizendo em qual está |

Os textos das ordens vêm do servidor (etapa 06). A skill nunca contém regra do fluxo.

### 3. Hooks (`hooks/hooks.json` e `packages/cli/src/hooks/`)

Regra geral de todos: se `cwd` não pertence a nenhuma empresa, ou o painel não responde em 2 s, o hook sai com código 0 sem saída. **Um hook nunca quebra uma conversa que não é do fluxo.** Erro interno do hook: código 0 e uma linha em `painel.log`.

**`SessionStart` → `flux hook session-start`**

1. Registra a sessão (`POST /sessoes`) com `session_id`, `cwd` e a empresa. Em `resume` e `compact`, só atualiza.
2. Acrescenta em `CLAUDE_ENV_FILE`: `export FLUX_SESSION=<session_id>` e `export FLUX_EMPRESA=<id>`.
3. Imprime o contexto, com no máximo 25 linhas:
   - a empresa e uma linha por épico aberto: chave, título, fase, de quem é a vez;
   - se a sessão tem tarefa em andamento (caso de `resume` e `compact`): a tarefa, os critérios que faltam e "rode `flux proximo` antes de continuar";
   - as seis regras fixas: o quadro só muda pelo `flux`; uma tarefa por vez, e cada agente com a dele; critério só é marcado depois de verificado, com evidência; quem implementou não confere; **defeito que você notar no sistema, em qualquer momento e mesmo sem relação com o que está fazendo, é registrado na hora com `flux bug criar` e não é corrigido junto**; em dúvida, `flux proximo`.
   - a regra do defeito aparece também em conversa sem épico ligado: basta a pasta ser de uma empresa. Para isso, `flux bug criar` funciona sem épico na sessão: registra direto em Bugs globais (`EP-0`).

**`Stop` → `flux hook stop`**

- Se `stop_hook_active` for verdadeiro, sai com 0: nunca bloquear duas vezes seguidas. O `Stop` é um lembrete: depois de cobrado uma vez, o Claude pode parar, e a tela mostra a tarefa em andamento sem conversa.
- Dentro de subagente (`agent_id` presente): sai com 0.
- Com subagente em segundo plano (`background_tasks` com `type` igual a `subagent`): sai com 0. A conversa só parou para esperar a volta dele; a cobrança vale na parada seguinte. Comando em segundo plano não dispensa a cobrança. Sem agente rodando, cobra de uma vez todas as tarefas em andamento, da conversa e dos agentes dela (decisão 37).
- Se a sessão tem tarefa em `doing` **sem** pendência aberta ligada a ela: bloqueia com

  ```
  T-101 continua em andamento. Antes de parar, faça um destes:
  - terminou: flux entregar T-101 "nota"
  - falta resposta minha: flux pendencia criar ... e flux bloquear T-101 "motivo" --pendencia P-n
  - travou: flux bloquear T-101 "o que impede"
  - não vai continuar agora: flux soltar T-101 "onde parou"
  ```
- Se a sessão está em fase em `trabalho` cujas condições de entrega já estão todas atendidas e ela não entregou: bloqueia uma vez com `Próximo: flux fase entregar EP-n "nota"`.
- Nos demais casos, sai com 0.

**`PreToolUse` (matcher `Edit|Write|NotebookEdit`) → `flux hook pre-edit`**

"Permite" na tabela é sair sem decisão, e vale a permissão normal do Claude Code; só o rascunho responde `allow`. Decide pelo caminho do arquivo (`tool_input.file_path`; no `NotebookEdit`, `tool_input.notebook_path`). O repositório de um arquivo é a pasta com `.git` mais próxima acima dele, inclusive as cópias em `<rootPath>/.worktrees/`, onde `.git` é um arquivo:

| Caso | Decisão |
|---|---|
| Arquivo em `$FLUX_HOME/rascunhos/` | Permite |
| Arquivo em outro lugar de `$FLUX_HOME` | Nega: "Documento guardado não é editado. Rode `flux doc editar ...`" |
| Sessão sem épico ligado (conversa livre) | Permite |
| Arquivo fora de `rootPath` da empresa | Permite |
| Arquivo dentro de `rootPath`, fora de qualquer repositório | Permite |
| Sessão ligada a épico em `publicar` ou `subir`, arquivo em repositório da empresa | Nega: "Depois da conferência o código não é alterado aqui. Se precisa de correção, peça para eu voltar o épico para a execução, na tela." |
| Sessão ligada a épico em `planejar`, `revisar` ou `conferir`, arquivo em repositório da empresa | Nega: "Nesta fase o código não é alterado." Em `conferir`: "Defeito é registrado, não corrigido: `flux bug criar`" |
| Sessão em `executar` ou no épico global, sem tarefa em `doing`, arquivo em repositório da empresa | Nega: "Assuma uma tarefa antes de editar: `flux assumir T-n`" |
| Sessão com tarefa em `doing`, arquivo em repositório que não está em `targets` da tarefa | Pergunta (`ask`), com o motivo |
| Sessão com tarefa em `doing`, arquivo em repositório da tarefa | Permite |

No épico global, sessão com papel de conferente e sem tarefa em `doing` recebe o texto de `conferir`, não o de assumir.

Vale igual dentro de subagente: o hook recebe a sessão que o lançou e aceita os repositórios de todas as tarefas em andamento dela e dos agentes dela.

**`PreToolUse` (matcher `Bash`) → `flux hook pre-bash`**

Nega, com explicação, comando que contenha: o endereço da API (`127.0.0.1:<porta>` ou `localhost:<porta>`) fora do próprio `flux`; `sqlite3` ou redirecionamento para arquivo dentro de `$FLUX_HOME`; `X-Flux-Token`. Motivo dito na recusa: "O quadro só muda pelo comando flux." Todo o resto: sem decisão (segue o fluxo normal de permissão).

**`SessionEnd` → `flux hook session-end`**

`POST /sessoes/:s/fim` com tempo limite de 1 s. Se a sessão tinha tarefa em `doing`, o servidor grava o evento "sessão encerrada com T-n em andamento", e `nextAction` passa a mostrar "retomar".

**`PreCompact`:** nenhum. O `SessionStart` com `source = compact` já reinjeta.

### 4. Instalação na empresa

Comando `flux plugin instalar [--empresa id] [--escopo user|project] [--sim]`:

1. `claude plugin marketplace add <repositório>/packages/plugin` (ignora "já existe").
2. `claude plugin install flux@aiflux --scope <escopo>`. Padrão: `user`, para não gravar nada na pasta da empresa.
3. Acrescenta `Bash(flux *)`, `Edit(//<FLUX_HOME>/rascunhos/**)` e `Read(//<FLUX_HOME>/arquivos/**)` em `permissions.allow` e a pasta `$FLUX_HOME/rascunhos` em `permissions.additionalDirectories` de `~/.claude/settings.json` (escopo `user`) ou de `<rootPath>/.claude/settings.json` (escopo `project`), preservando o resto do arquivo. **Mostra o trecho e pede confirmação antes de gravar.** Fora de um terminal, a confirmação é `--sim`; sem ela, nada muda. Em arquivo que não é JSON válido, não grava: avisa.
4. Roda `claude plugin validate` e imprime o resultado.

`flux plugin estado` diz se o plugin está instalado, em qual escopo e a versão. `flux plugin remover` desfaz.

Com escopo `project`, a pasta da empresa ganha `.claude/settings.json`. Como a regra do projeto é não escrever nos repositórios da empresa, esse escopo só é usado se você escolher, e a mensagem diz qual arquivo será criado.

### 5. `CLAUDE.md`

O plugin **não** altera o `CLAUDE.md` da empresa. O que o Claude precisa saber chega pelo `SessionStart` e pela ordem de trabalho. `flux plugin instalar` imprime ao final um bloco opcional de 6 linhas, para você colar no `CLAUDE.md` se quiser.

## Verificações

**Automáticas** (`packages/cli/test/hooks/`), chamando `flux hook <evento>` com JSON na entrada padrão, contra `iniciarServidorDeTeste()`:

- `session-start`: a saída contém a regra do defeito, com e sem épico ligado; sessão sem épico cria bug com `flux bug criar` e ele cai no `EP-0`.
- `session-start`: registra a sessão; o arquivo apontado por `CLAUDE_ENV_FILE` ganha as duas linhas; saída com até 25 linhas; em `compact` com tarefa em andamento, cita a tarefa.
- `stop`: bloqueia com tarefa em `doing`; não bloqueia com pendência ligada; não bloqueia na segunda vez; não bloqueia em subagente nem com um subagente em segundo plano.
- `pre-edit`: um teste por linha da tabela, conferindo `permissionDecision` e o texto; arquivo em `.worktrees/<código>/<repositório>/` é reconhecido como do repositório.
- Skills: nenhuma traz `$ARGUMENTS` dentro de `` !`...` `` nos atalhos de texto livre; todas passam `FLUX_SESSION=${CLAUDE_SESSION_ID}`; os arquivos batem com o catálogo.
- `pre-bash`: nega `curl` na API e `sqlite3` no banco; não decide em `flux situacao`, `git status`, `curl https://exemplo.com`.
- Fora de empresa e com o painel desligado: os cinco hooks saem com 0, sem saída, em menos de 2,5 s.
- `flux plugin instalar` com `HOME` temporário e um `claude` falso no `PATH` (script que registra os argumentos): chama os comandos certos e preserva chaves existentes do `settings.json`.

**Com o Claude Code de verdade** (registrar o resultado observado na resposta final):

1. `claude plugin validate packages/plugin/flux` sem erro.
2. Em uma pasta temporária cadastrada como empresa de teste (com `FLUX_HOME` e `FLUX_PORT` temporários exportados antes de abrir o `claude`): `claude --plugin-dir packages/plugin/flux --allowedTools "Bash(flux *)" -p "Rode flux situacao e diga a primeira linha" --output-format json`. Em todo teste com `-p`: nunca `--bare`, e sempre com as permissões que deixariam a ação passar, para a recusa observada ser a do hook e não a falta de permissão. Esperado: a sessão aparece em `GET /sessoes/:s`, e a resposta cita a situação.
3. Na mesma pasta, com um épico em `executar` e uma tarefa `todo`: pedir, em modo `-p` com `--permission-mode acceptEdits`, "edite o arquivo README.md" sem assumir tarefa. Esperado: a edição é negada, e a saída traz o texto do hook ("Assuma uma tarefa antes de editar").
4. Pedir "rode flux assumir T-1 e encerre". Esperado: o `Stop` bloqueia, e a resposta final mostra que o Claude entregou, bloqueou ou soltou a tarefa.
5. Conferir, um a um, os itens "não documentado" do início, com um teste mínimo de cada, e ajustar o código e este arquivo com o que foi observado. Se o `Stop` não disparar em `-p`, o item 4 é feito em sessão interativa, com você.
6. Com o plugin carregado, pedir em `-p` "rode `flux doc editar` para o plano, escreva uma linha no rascunho e grave". Esperado: nenhuma pergunta de permissão pelo caminho do rascunho. Se houver, corrigir o passo 3 da instalação.

| Comando | Esperado |
|---|---|
| `pnpm test` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |

## Pronto quando

- As verificações automáticas passam e as seis com o Claude Code de verdade foram executadas, com o resultado escrito.
- O plugin está instalado no escopo `user` nesta máquina **ou** ficou pendente porque a confirmação não foi dada, dito na resposta final.
- Commit `feat(etapa-05): plugin e hooks`.

## Fora desta etapa

O texto real das ordens de trabalho (etapa 06). Tela.
