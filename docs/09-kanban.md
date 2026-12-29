# Etapa 09: quadro kanban e gaveta da tarefa

## Objetivo

Ao fim desta etapa a aba Quadro do épico mostra as tarefas e os bugs em colunas por situação, atualizadas em tempo real pelo que o Claude faz, e a gaveta da tarefa mostra tudo sobre ela: descrição, critérios com evidência, branch, commits, documentos e histórico. Você aprova, devolve e descarta ali.

## Antes de começar

- Etapas 01 a 08 marcadas.
- Invocar a skill `frontend-design:frontend-design` e ler `docs/telas/07/direcao.md`.
- Dados: `packages/server/scripts/semear.ts` (etapa 08).

## O que construir

### 1. Quadro (aba `?aba=quadro`)

**Colunas**, fixas e nesta ordem: A fazer · Em andamento · Bloqueado · Aguardando conferência · Conferido · Pronto para PR · PR aberto · Aguardando deploy · Concluído. São as mesmas do quadro de Bugs globais, com os mesmos componentes (decisão 36). Na trilha simples não existem as três de PR e deploy. Cada cabeçalho tem o nome, a contagem e, em uma linha discreta, o que falta para o cartão andar. Descartadas não aparecem; um link "3 descartadas" abre a lista.

- Sem arrastar. O cartão não tem alça nem cursor de mover.
- Coluna vazia vira uma faixa estreita. Concluído começa recolhido e abre com um clique; se só restam tarefas concluídas, já começa aberto.
- As tarefas aprovadas andam juntas de Pronto para PR a Concluído, conforme os PRs do épico.
- Em tela estreita: uma coluna por vez, com abas no topo e a contagem em cada uma.
- Ordem dentro da coluna: `order` do plano em "A fazer"; mais recente primeiro nas demais.
- Em "A fazer", a tarefa que ainda depende de outra não concluída mostra "depois de T-100", esmaecida. A próxima assumível tem a marca "próxima".

**Filtros** acima do quadro, que ficam na URL: tipo (etapas, bugs), repositório, criticidade, e "só o que é meu" (cartões em Conferido ou com pendência ligada).

**Cartão:**

| Elemento | Regra |
|---|---|
| Chave e título | Título em até 2 linhas |
| Tipo | Bug tem ícone e a categoria (bug ou segurança) |
| Criticidade | `CriticalityBadge`. Bug bloqueante do épico tem marca própria |
| Repositório e branch | Monoespaçado; branch truncada no meio |
| Critérios | `3 de 5`, com barra fina |
| Em andamento | Quem está com ela (sessão abreviada) e o último sinal. Sem sessão ativa: "sem conversa" em destaque |
| Bloqueado | O motivo em uma linha e, se houver, a pendência (`P-7`) |
| Aguardando conferência | A nota de entrega em uma linha |
| Conferido | Botões "Aprovar" e "Devolver" no próprio cartão |
| Mudou agora | Destaque por 2 s, e a coluna anuncia por `aria-live` ("T-101 foi para Aguardando conferência") |

**Aprovar em lote:** com mais de uma tarefa em Conferido, o cabeçalho da coluna tem "Aprovar as N". Lembrar no diálogo que a aprovação da conferência do épico (etapa 08) já faz isso de uma vez.

### 2. Gaveta da tarefa (`?tarefa=T-101`)

Abre pela direita, sem sair do quadro; a URL muda, e o link pode ser compartilhado. `Esc` fecha; setas ↑ ↓ passam para a tarefa vizinha da coluna.

De cima para baixo:

1. **Cabeçalho:** chave, título, status, criticidade, tipo. À direita, as suas ações (item 3).
2. **Linha de fatos:** repositório, branch, dependências (chaves clicáveis), PR (link e estado), rodada em que foi entregue.
3. **Para bug:** origem (do épico ou global), achado em (épico e tarefa), reproduzido na principal (sim, só no código, não conferido), o que segura.
4. **Critérios:** lista numerada. Cada um: o texto, "como verificar", e, se marcado, a evidência, quem marcou e quando. Critério reprovado na conferência mostra o motivo. Você não marca critério.
5. **Descrição:** markdown (o que muda, padrão, testes, volta).
6. **Entrega:** a nota de entrega, os commits (repositório, hash curto, mensagem) e, se conferida, a evidência da conferência e a sessão que conferiu, com a frase "conferida por outra conversa".
7. **Bloqueio:** o motivo e a pendência, com "Responder" ali mesmo.
8. **Documentos da tarefa:** os documentos e anexos ligados a ela; clique abre o leitor (etapa 10; aqui, link).
9. **Histórico da tarefa:** eventos, mais recentes primeiro.

### 3. Suas ações na gaveta

| Situação | Ações |
|---|---|
| A fazer, Em andamento, Bloqueado | "Descartar" (motivo obrigatório), em menu discreto |
| Aguardando conferência | "Devolver" (motivo); "Aprovar sem conferência" (motivo obrigatório, em menu discreto, com aviso) |
| Conferido | "Aprovar" (principal); "Devolver" (motivo) |
| Pronto para PR, PR aberto, Aguardando deploy, Concluído | "Devolver" (motivo), em menu discreto |
| Descartado | "Restaurar" |
| Bug do épico, aberto | "Transferir para bugs globais" (confirma que não segura mais o épico) |

Não existe campo para trocar status, nem para editar título, descrição ou critérios: isso é do planejamento, pelo Claude (`/flux:mudar`). A gaveta diz isso em uma linha no rodapé, com o `CommandLine`.

Conflito de versão (`code: "mudou"`): a gaveta recarrega a tarefa e avisa "a tarefa mudou enquanto você decidia".

### 4. Desempenho

- O quadro recebe as tarefas em uma chamada (`GET /epicos/:e/tarefas`), sem a descrição (campo pesado); a gaveta busca a tarefa inteira.
- Coluna com mais de 60 cartões é virtualizada (implementação própria simples ou `@tanstack/react-virtual`, única dependência nova permitida nesta etapa).
- Evento SSE de uma tarefa atualiza só aquele cartão.

## Verificações

- **Playwright**, com os dados do `semear.ts`:
  1. O épico em execução mostra as 12 tarefas nas colunas certas, com as contagens.
  2. Sessão de teste, por HTTP: assume `T-x` → o cartão passa a Em andamento em até 2 s; marca 2 critérios → o cartão mostra `2 de 3`; entrega → Aguardando conferência. Outra sessão confere → Conferido.
  3. "Aprovar" no cartão → Pronto para PR (Concluído na trilha simples). "Devolver" sem motivo não envia; com motivo → A fazer, e o motivo aparece no histórico da gaveta.
  4. "Aprovar as N" aprova todas as conferidas.
  5. Gaveta: abre por clique e pela URL direta; `Esc` fecha e devolve o foco ao cartão; ↓ vai ao próximo.
  6. Tarefa bloqueada com pendência: responder pela gaveta resolve a pendência.
  7. Bug do épico: "Transferir para bugs globais" → some do quadro e aparece em `GET /epicos/EP-0/tarefas`.
  8. Filtros: por repositório e por tipo; recarregar a página mantém o filtro.
  9. 390 px: uma coluna por vez, abas com contagem.
  10. Não há como mover cartão: o teste tenta arrastar um cartão para outra coluna e confere que o status não mudou.
  11. Conflito: o teste muda a tarefa por HTTP com a gaveta aberta e clica "Aprovar"; aparece o aviso, sem erro cru.
- **Carga:** épico de teste com 300 tarefas; o quadro abre e rola sem travar (primeira pintura útil em menos de 1,5 s, medido pelo Playwright).
- **axe** no quadro e na gaveta, claro e escuro: 0 violações sérias ou críticas.
- **Capturas** em `docs/telas/09/`: quadro cheio, quadro com filtros, gaveta de etapa em andamento, gaveta de bug conferido, quadro em 390 px; claro e escuro.
- **Conferência visual** contra as dez regras de experiência. Em especial: dá para saber, sem abrir a gaveta, por que cada cartão está onde está e quem o move em seguida?

| Comando | Esperado |
|---|---|
| `pnpm test && pnpm test:e2e` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `grep -rn "draggable\|onDrag\|dnd" packages/web/src packages/web/package.json` | Sem resultado |

## Pronto quando

- As verificações passam e as capturas existem.
- Commit `feat(etapa-09): quadro kanban e gaveta da tarefa`.

## Fora desta etapa

Leitor de documentos, bugs globais.
