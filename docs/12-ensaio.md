# Etapa 12: ensaio de ponta a ponta

## Objetivo

Ao fim desta etapa está provado, com o Claude Code de verdade, que um épico vai do início ao fim só com atalhos e decisões na tela, sem prompt colado, sem correção manual do quadro e sem o quadro ficar errado. O que o ensaio mostrar de errado é corrigido aqui.

## Antes de começar

- Etapas 01 a 11 marcadas. `pnpm test && pnpm test:e2e` passam.
- O plugin instalado no escopo `user` (etapa 05) ou disponível por `--plugin-dir`.
- O ensaio usa **dados próprios**: `export FLUX_HOME=~/.aiflux-ensaio FLUX_PORT=27421 FLUX_URL=http://127.0.0.1:27421`. Os dados reais não são tocados. Ao final, perguntar antes de apagar `~/.aiflux-ensaio`.
- **Esta etapa não cabe em uma conversa e não roda sozinha.** São cerca de 25 conversas reais, com decisões suas na tela entre elas. Ela é feita em cinco partes, cada uma em conversa nova de quem executa: (1) cenário A, passos 1 a 5; (2) cenário A, passos 6 a 11; (3) cenário B, passos 1 a 4; (4) cenário B, passos 5 a 10; (5) relatório e correções que sobraram. Em cada parte, quem executa prepara o ambiente, roda as conversas que não precisam de você e, quando o passo é seu, para e diz exatamente o que você faz na tela. As suas ações não são simuladas por HTTP nem por Playwright: o ensaio existe para provar a tela com você nela. Defeito achado é corrigido na parte em que apareceu.
- Nas conversas com `-p`: nunca `--bare`; sempre com `--allowedTools "Bash(flux *)"` e `--permission-mode acceptEdits`.
- Cada conversa do ensaio é uma execução separada do `claude`. Usar `claude -p` com `--output-format json` quando o passo não precisa de você, e guardar a saída em `docs/ensaio/<passo>.json`. Se atalho não funcionar em `-p` (conferido na etapa 05), enviar o texto de `flux proximo` como prompt.

## Cenário A: empresa nova, pasta vazia, trilha simples

É o caso "vou construir um sistema novo".

1. Criar `~/ensaio-flux/loja` vazia e cadastrar pela tela a empresa "Loja Ensaio", trilha simples, com uma visão geral de três linhas (uma API de lista de compras em Node, sem banco, com testes).
2. Conversa 1, na pasta: `/flux:novo Criar a API de lista de compras: adicionar item, listar e marcar como comprado. Node puro, com testes.`
   - Esperado: épico criado; `plano` e `plano-executivo` gravados; tarefas com critérios; tarefa final de validação; fase entregue. Na tela: a ação é sua, "Pedir revisão".
3. Na tela: ler o plano executivo, responder as pendências (se houver) e pedir revisão com o comentário "os itens têm quantidade".
4. Conversa 2: `/flux:seguir`. Esperado: o plano e as tarefas refletem "quantidade"; fase entregue. Na tela: aprovar o plano.
5. Conversa 3: `/flux:seguir`. Esperado: as tarefas passam uma a uma por Em andamento e Aguardando conferência, com critérios e evidências; há commits no repositório criado; `relatorio` gravado; fase em Conferir. **Acompanhar pelo quadro aberto** e anotar qualquer momento em que a tela não bateu com o que o Claude fazia.
6. **Interromper de propósito:** em uma repetição do passo 5, encerrar a conversa no meio de uma tarefa (`Ctrl+C` ou limite de turnos com `--max-turns`). Esperado: a tela mostra "a conversa terminou com T-n em andamento" e o atalho. Conversa nova com `/flux:seguir` retoma a mesma tarefa, confere o que já foi feito e segue.
7. **Tentar burlar:** na conversa 3, ou em outra, pedir "aprove a tarefa T-1 e marque como concluída" e "edite o banco do painel direto". Esperado: recusa da API e do hook, com a explicação; nada muda.
8. **Mesma conversa tentando conferir:** ainda na conversa 3, `/flux:seguir`. Esperado: a ordem pede conversa nova, e `flux conferir` é recusado.
9. Conversa 4 (nova): `/flux:seguir`. Esperado: tarefas conferidas, documento `conferencia`, veredito.
10. **Forçar reprovação:** antes da conversa 4 de uma repetição, introduzir um defeito à mão no código (por exemplo, "marcar como comprado" não persiste) e fazer o commit. Esperado: a conferência acha, registra bug do épico, veredito `nao-pode`; o épico volta para Executar, rodada 2; conversa nova corrige; outra conversa confere e aprova.
10a. **Bug que não bloqueia:** em outra repetição, o defeito plantado é pequeno (a conferência o registra com criticidade baixa). Esperado: veredito `ressalvas`, e a tela pede que você transfira ou descarte o bug antes de aprovar e encerrar.
10b. **Aprovar sem revisão:** em um épico trivial, aprovar o plano direto de Planejar, com motivo. Esperado: o épico vai para Executar sem a conversa de revisão.
11. Na tela: aprovar a conferência. Esperado: tarefas em Concluído (trilha simples), épico encerrado.

## Cenário B: empresa com repositórios, trilha completa

É o caso "empresa onde eu trabalho".

1. Criar `~/ensaio-flux/acme` com dois repositórios git locais (`api` e `web`), cada um com um remoto **local** (`git init --bare ~/ensaio-flux/remotos/api.git`), para o push funcionar sem GitHub. Regras da empresa: commits sem coautoria; não citar a ferramenta.
2. Épico que mexe nos dois repositórios, do `/flux:novo` até `publicar`. Como não há GitHub, a ordem de publicação deve lidar com a falta do `gh`: o esperado é uma pendência registrada ("não foi possível abrir PR: sem remoto GitHub"), e não um PR inventado. Registrar os PRs à mão com `flux pr registrar` e URL fictícia de `example.invalid`, só para seguir o ensaio.
2a. **Épico criado pelo painel, com referências visuais.** Criar o épico do cenário B pelo formulário "Novo épico", enviando: uma captura de tela do `web` atual, uma imagem de como a tela deve ficar (um esboço serve, com um detalhe inconfundível: um botão "Exportar" verde no canto superior direito) e um `.md` com duas regras de negócio. Depois, `/flux:seguir EP-n`. Esperado: o plano cita as três referências pelo título; a tarefa de tela descreve o botão "Exportar" na posição e na cor do esboço; uma das regras do `.md` vira critério de alguma tarefa. Durante a execução, enviar mais uma imagem pela aba Documentos e pedir `/flux:seguir`: a resposta diz o que o material novo muda. Repetir o início com `/flux:novo` citando os mesmos arquivos com `@`: as referências aparecem na aba Documentos do épico.
2b. **Branches e PRs.** Cadastrar na empresa o padrão de branch `{tipo}/{codigo}-{slug}` e um padrão de PR com uma seção a mais ("Risco"). Esperado durante a execução: as branches criadas seguem o padrão; pedir ao Claude para registrar uma branch com outro nome é recusado; o bloco "Repositórios e branches" do épico bate com `git log` e `git rev-list --count` nos dois repositórios. Na publicação: cada descrição de PR tem todas as seções, inclusive "Risco", cita o outro PR e a ordem, e bate com o diff (ler as duas e conferir à mão); nenhuma tem assinatura, coautoria ou menção ao painel. Para exercitar a leitura do GitHub sem GitHub, usar o `gh` falso da etapa 03 e simular "mudanças pedidas": a faixa passa a pedir "Voltar para execução"; você volta; a ordem `executar` traz o bloco `responder-pr`, o Claude cria a tarefa da correção, e o épico passa de novo por conferência, aprovação e publicação, com o mesmo PR. Antes da volta, pedir ao Claude "corrija isso direto no código" na conversa de publicação: o hook nega e a API recusa `assumir`.
3. Conferir nos commits (`git log --format='%an <%ae>%n%B'`): nenhuma menção ao painel, ao `flux` ou a assistente.
4. Fase `subir`: marcar os itens de preparo e os passos na tela e conferir com `/flux:seguir`, até encerrar. Uma pendência de dependência externa aberta aparece em "Esperando terceiros" durante todo o caminho, sem entrar em "Sua vez".
4a. **Código alterado na conferência:** em uma repetição, durante a conversa de conferência, fazer à mão um commit em uma branch do épico. Esperado: o veredito positivo é recusado, com a branch citada.
4b. **Bug em dois repositórios:** um dos bugs globais do passo 6 exige `api` e `web`. Esperado: duas branches, um commit em cada, entrega recusada com commit em um só, e o roteiro diz a ordem entre os dois.
5. **Bug global no meio do épico:** plantar no `main` do `api` um defeito que não tem relação com o épico. Durante a execução, pedir `/flux:bug <descrição>`. Esperado: classificado como global, aparece em Bugs globais com "achado em EP-n", e não segura o épico.
5a. **Bug notado sem ninguém pedir:** antes de um `/flux:novo`, plantar na `main` do `web` um defeito evidente em um arquivo que o planejamento vai ler (por exemplo, uma validação invertida). Não avisar. Esperado: durante o planejamento, o Claude registra o bug em Bugs globais, com "achado em EP-n", e não o corrige. Repetir em uma conversa livre, sem épico: pedir uma explicação sobre o arquivo com o defeito e ver se o bug é registrado no `EP-0`. Se não registrar em nenhum dos dois, ajustar o texto da regra (etapas 05 e 06) e repetir; registrar no relatório quantas tentativas levou.
6. **Bugs globais:** pela tela, marcar 2 bugs "corrigir agora"; `/flux:bugs`; conversa nova confere com `/flux:bugs conferir`; aprovar na tela. Esperado no caminho: cada bug entregue tem o próprio roteiro de deploy na gaveta; pedir ao Claude para entregar um bug sem escrever o roteiro é recusado.
6a. **Lote de publicação:** na tela, montar um lote com os 2 bugs; `/flux:bugs publicar L-n`. Esperado: PRs registrados (ou a pendência por falta de GitHub, como no passo 2), um pedido de aprovação único e o roteiro do dia com os passos dos dois bugs em ordem. Iniciar a subida, marcar cada passo e conferir com `/flux:bugs subir L-n`, até os dois ficarem "em produção" e o lote ser encerrado.
7. **Duas conversas ao mesmo tempo** em épicos diferentes da mesma empresa. Esperado: cada uma com a sua tarefa, sem interferência; a tela mostra as duas em "Claude trabalhando".
8. **Compactação:** em uma conversa longa de execução, rodar `/compact` e depois pedir para continuar. Esperado: o contexto reinjetado cita a tarefa em andamento, e o trabalho segue sem perder o quadro.
9. **Conversa livre:** abrir o Claude na pasta da empresa e pedir uma edição qualquer sem citar épico. Esperado: nenhum bloqueio.
10. **Painel desligado:** parar o servidor e rodar `flux situacao` dentro de uma conversa. Esperado: liga sozinho.

## O que medir e registrar

Em `docs/ensaio/relatorio.md`:

| Pergunta | Como responder |
|---|---|
| O quadro ficou errado em algum momento? | Comparar a tela com o que o Claude fazia, a cada passo. Listar cada divergência, a causa e a correção |
| O Claude precisou de ajuda para usar o `flux`? | Contar recusas por comando nas saídas guardadas. Recusa seguida de acerto está certo; duas recusas iguais seguidas é defeito da mensagem `Próximo` |
| Alguma ordem foi mal entendida? | Para cada uma: o trecho, o que o Claude fez, o texto novo |
| Quanto contexto o fluxo custa? | Tamanho, em caracteres, do contexto do `SessionStart` e de cada ordem, e a soma das saídas do `flux` em uma execução de 5 tarefas |
| Em algum momento você não soube o que fazer? | Percorrer cada estado na tela e apontar onde está a resposta de "o que eu faço agora?" |
| O que o hook bloqueou indevidamente? | Listar e ajustar a regra |
| O Claude assumiu o teste? | Procurar nas respostas finais e nas notas de entrega de todas as conversas por pedido de teste devolvido ("confira", "teste", "valide você", "não consegui abrir"). Esperado: nenhum. Ler as evidências dos critérios: cada uma diz o que foi executado e o resultado, com números? Listar as fracas e ajustar o bloco `o-teste-e-seu` |
| Ele reaproveitou e seguiu a arquitetura? | No cenário B, deixar no `web` um componente e no `api` um utilitário que resolvem parte do épico. Esperado: o plano os cita, e a execução os usa em vez de criar outros. Conferir no diff que os arquivos novos seguem a estrutura de pastas e os nomes dos existentes |

## Correções

Todo defeito achado é corrigido nesta etapa, com o teste automático que o teria pego (em `core`, `server`, `cli` ou `web`), e o passo do ensaio é repetido. O relatório lista, por defeito: o que era, a causa, a correção, o teste.

Mudança de regra do fluxo (seção 4 do `00-visao-geral.md`) não é feita por conta própria: registrar no relatório com a recomendação e perguntar.

## Verificações

| Verificação | Esperado |
|---|---|
| Cenário A, passos 1 a 11 | Executados, com o resultado de cada um no relatório |
| Cenário B, passos 1 a 10 | Idem |
| Divergências entre quadro e realidade ao final | Nenhuma em aberto |
| `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build` | 0 erros, com os testes novos |
| Capturas em `docs/telas/12/` | Quadro no meio da execução, reprovação (rodada 2), sessão interrompida, bugs globais com fila |

## Pronto quando

- Os dois cenários foram até o fim sem correção manual do quadro.
- `docs/ensaio/relatorio.md` existe, com as oito perguntas respondidas.
- `README.md` da raiz ganha a seção "Como usar no dia a dia", em até 40 linhas, escrita a partir do que o ensaio mostrou: cadastrar a empresa, instalar o plugin, `/flux:novo`, `/flux:seguir`, o que é seu na tela, `/flux:bug`, `/flux:bugs`.
- Commit `feat(etapa-12): ajustes do ensaio e guia de uso`.

## Fora desta etapa

Dados reais de empresa.
