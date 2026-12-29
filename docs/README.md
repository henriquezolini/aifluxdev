# aifluxdev v2: plano de construção

Painel local que orquestra épicos de desenvolvimento feitos com o Claude Code. Ele responde a uma pergunta, para você e para o Claude: **o que tem de ser feito agora?**

Este diretório é o plano inteiro. Cada etapa é um arquivo, roda em conversa nova e não depende de conversa anterior nem de modelo.

## Como executar

Envie, em conversa nova aberta em `~/projetos/aifluxdev.v2`, trocando o arquivo:

```
Execute a etapa descrita em docs/01-fundacao.md.
Leia antes docs/00-visao-geral.md inteiro: ele vale para todas as etapas.
Só feche a etapa com as verificações dela executadas e o resultado observado.
Ao final, marque a etapa em docs/README.md e diga o que ficou de fora.
```

A ordem é obrigatória: cada etapa usa as anteriores. Uma etapa só começa com a anterior marcada.

As etapas 02, 03 e 12 são feitas em partes; cada arquivo diz quais. Cada parte roda em conversa nova (acrescente ao texto acima "Faça só a parte A"), fecha com as verificações dela e um commit `feat(etapa-NN-parte-X): <assunto>`, e a etapa só é marcada com a última parte.

## Etapas

- [x] [01: fundação](01-fundacao.md): monorepo, ferramentas, Tailwind, testes
- [x] [02: domínio](02-dominio.md): entidades, máquinas de estado e a "próxima ação" (em duas partes)
- [x] [03: API e banco](03-api-e-banco.md): esquema, rotas, histórico, tempo real (em três partes)
- [x] [04: CLI `flux`](04-cli.md): as mãos do Claude
- [x] [05: plugin e hooks](05-plugin-e-hooks.md): atalhos e cobrança do fluxo no Claude Code
- [x] [06: ordens de trabalho](06-ordens-de-trabalho.md): o texto de cada fase, que o servidor entrega ao Claude. Cópias geradas para leitura em [ordens/](ordens/)
- [x] [07: empresas e moldura](07-empresas-e-moldura.md): design system, navegação, configuração
- [x] [08: início e épico](08-inicio-e-epico.md): "Sua vez", visão geral, trilho das fases
- [x] [09: quadro kanban](09-kanban.md): colunas, cartão, gaveta da tarefa
- [x] [10: documentos](10-documentos.md): leitor por épico, fase e tarefa
- [x] [11: bugs globais](11-bugs-globais.md): épico fixo de bugs e segurança
- [ ] [12: ensaio](12-ensaio.md): empresa nova em pasta vazia, épico real com o Claude (em cinco partes, com você na tela). Interrompida a pedido do usuário depois do passo 4 do cenário A (decisão 29)
- [x] [14: Oráculo](14-oraculo.md): análise somente leitura dos projetos da empresa, pedida depois do plano

## O que cada arquivo de etapa tem

1. **Objetivo:** o que existe ao fim da etapa.
2. **Antes de começar:** o que precisa estar pronto e como conferir.
3. **O que construir:** arquivos, contratos e regras, sem "ajustar o necessário".
4. **Verificações:** comandos e resultados esperados. Sem elas a etapa não fecha.
5. **Pronto quando:** critérios observáveis.
6. **Fora desta etapa:** o que não fazer agora.

## Decisões já tomadas (28/12/2026)

1. Sem arrastar e soltar. O Claude move os cartões pelo `flux`. Na tela, você aprova, devolve, responde pendências e escolhe prioridades.
2. Sem botão de copiar prompt longo. O trabalho chega ao Claude por atalhos do plugin (`/flux:seguir`) e pela ordem de trabalho que o servidor devolve.
3. Sem servidor MCP: a CLI gasta menos contexto e o erro é mais legível.
4. Sem executor que abre sessões sozinho nesta versão. A única exceção é o Oráculo (decisão 33).
5. Retirada: tratava da importação de um fluxo anterior, que não faz parte do projeto.

## Decisões da revisão (28/12/2026)

6. Depois da conferência, código só muda com o épico de volta em Executar. A volta é sua ("Voltar para execução"), de Publicar ou de Subir; desde a decisão 40, também de uma sessão, antes do primeiro passo da subida. Mudança pedida em PR segue esse caminho.
7. Bug que não bloqueia não segura a entrega da execução nem o veredito "com ressalvas", mas o épico só encerra depois de você transferir ou descartar cada um.
8. Uma tarefa pode ter mais de um repositório e mais de uma branch (`targets`), e tem código próprio opcional (`code`), que a empresa pode exigir para bug global.
9. Pendência de dependência externa aparece em "Esperando terceiros", não em "Sua vez". Só o que segura a fase atual ou a seguinte vira ação sua.
10. Você pode aprovar o plano sem a conversa de revisão, com motivo.
11. As ordens que não são de fase são pedidas por nome: `flux proximo --ordem <nome>`.
12. Arquivos de entrada do `flux` ficam em `~/.aiflux/rascunhos/<sessão>/`; o servidor não abre caminho recebido do cliente.
13. Retirada, como a 5.
14. O que ficou adiado está na seção 9 do `00-visao-geral.md`: tema escuro, telas de 390 px, diagramas em SVG, `Ctrl+K`, comparação de versões e busca em documentos, CSV em tabela, realce de código, filtros salvos, raias, impressão do roteiro do dia.
15. Os limites do que o painel garante (identidade da sessão, hook de parada, edição por Bash) estão na seção 7 do `00-visao-geral.md`.

## Decisões da construção

16. A visão geral e as regras da empresa têm uma fonte só: os documentos `visao-geral` e `regras`, com versões, em `/empresas/:c/documentos`. `Company` não tem mais `overview` nem `rules`: no cadastro eles viram a versão 1 dos documentos, e a edição é gravar o documento. Vale para as etapas 06 (o bloco `empresa` lê os documentos) e 07 (configuração e documentos da empresa).
17. Visual padrão do Tailwind, sem identidade própria, a pedido do usuário em 28/12/2026: paleta, fontes e escalas padrão, com `indigo` de destaque. Vale para as etapas 07 a 11 e está descrito em `docs/telas/07/direcao.md`. Substitui a fonte servida por `@fontsource` pedida na etapa 07.
18. Tarefa e bug de épico não são devolvidos nem restaurados com o épico em `publicar`, `subir` ou `encerrado`: cairiam em `todo` numa fase em que ninguém pode assumir (regras 2 e 18a). A recusa aponta "Voltar para execução", ou "Reabrir" no encerrado, e a tela mostra a opção bloqueada com o motivo. Bug global não muda.
19. Só referência é editada (a descrição) ou removida pela tela, e só por você. A remoção é lógica: some das listas, dos links e das ordens, o arquivo fica no disco e o histórico registra.
20. PDF não abre dentro da página: o Chrome bloqueia PDF em quadro com `sandbox`, e quadro sem `sandbox` não é aceito. O leitor oferece "Abrir em outra aba" e "Baixar".
21. O leitor de markdown é carregado sob demanda, em pacote próprio. As páginas continuam no pacote inicial.
22. Informar a criticidade de um bug global confirma a gravidade. Prioridade, grupo, código, criticidade e "o que segura" são mudados só por você, só em bug global e só enquanto ele está aberto.
23. "Na fila" é o bug marcado e em A fazer. O que tem espera continua marcado na tela, com o motivo, mas não entra na ordem do Claude.
24. Em bugs globais, arquivado (em produção) e descartado saem da lista padrão; voltam pelo filtro de publicação ou de status. Além dos filtros da etapa 11, a API aceita `lote` e `comprovacao`, usados pelos números do resumo.
25. O resumo tem o número "segurança grave sem correção" (crítica ou alta, ainda em A fazer, Em andamento ou Bloqueada). Ele e a visão Publicar cobrem os filtros salvos, que estão adiados.
26. Na lista de bugs, código, comprovação, espera, origem, fila e branch ficam na segunda linha da coluna a que pertencem. São 7 colunas de dados, e a rolagem lateral fica dentro da tabela.
27. O trecho do roteiro em cada passo do lote é achado pelo título do passo. Sem título igual, vale a posição, e só quando o número de passos do bug é o mesmo do roteiro; senão, a tela mostra só o link do roteiro completo.
28. O lote só aceita bug cujas dependências, inclusive as indiretas, estejam no lote ou em produção. PR de lote é recusado se o bug deixou de estar Concluído.
29. O ensaio (etapa 12) foi interrompido em 28/12/2026, depois do passo 4 do cenário A, porque gasta tokens. A etapa 12 continua desmarcada. O que não foi observado com o Claude real está em [ensaio/relatorio.md](ensaio/relatorio.md).
30. A linha do tempo do épico e o leitor de documentos ocupam a largura total do container, a pedido do usuário em 28/12/2026. Substitui a largura de leitura de cerca de 80 caracteres da etapa 10. O sumário lateral só aparece quando o leitor tem 1024 px ou mais; abaixo disso vira menu, para não estreitar o documento. Descrição da tarefa e do bug, objetivo, pendência, PR, passo e pedido de aprovação usam o mesmo formatador do leitor, em tamanho menor; o segundo interpretador de markdown saiu. O pacote continua separado (decisão 21) e é pedido ao abrir o épico, os bugs ou o lote.
31. Na aba Documentos do épico, o índice tem dois grupos, a pedido do usuário em 28/12/2026: "Principais", com os seis documentos do épico em ordem fixa e só com o nome do tipo, e "Arquivos", uma árvore de pastas montada pelo caminho de origem. Substitui o agrupamento por fase e por tarefa e a grade de miniaturas da etapa 10. Descrição, origem, versão e "Fora do padrão" ficam no cabeçalho do leitor. Sem documento na URL, abre o Plano executivo, em qualquer fase.
32. Em bugs globais, a pedido do usuário em 28/12/2026, "Concluído" é só o que está em produção. A tela e o `flux` mostram uma situação derivada do status, dos PRs e da publicação, com um filtro só (`situacao`), no lugar de status e publicação; a máquina de estados não muda. Substitui os filtros da decisão 24. Quadro é a visão padrão. O bug abre em um painel largo, com os fatos no alto e os documentos dentro dele. O resumo de 11 números da etapa 11 e da decisão 25 virou um cabeçalho com os abertos por criticidade, até dois alertas e a próxima ação; aberto é tudo o que não está em produção nem descartado. O importador grava a descrição limpa e o resto na nota de entrega e no histórico, e `--sem-gh` repete a importação sem consultar o GitHub.
33. O Oráculo é a única parte do painel que abre o Claude Code, a pedido do usuário em 28/12/2026. É exceção à decisão 4, com três limites: só começa por ação sua na tela, só lê, e no máximo três análises ao mesmo tempo. A leitura única vem das opções com que o `claude` é aberto, não só da instrução, e uma sessão do Claude não pode iniciá-lo. O trabalho nos épicos e bugs continua só nas conversas que você abre. O que isso garante e o que não garante está em [14-oraculo.md](14-oraculo.md).
34. Na execução e na correção de bugs globais, a conversa principal é sempre coordenadora quando há duas ou mais tarefas abertas, a pedido do usuário em 28/12/2026: lança um agente novo por tarefa, um de cada vez, confere e registra. Antes era opcional, e a conversa corrigia tudo sozinha até encher o contexto. As regras 2, 5 e 11 não mudam: o agente trabalha sob a tarefa da sessão que o lançou. Como o Claude Code roda subagente em segundo plano por padrão, o hook de parada não cobra a tarefa enquanto um deles está rodando. A conferência, do épico e de bugs globais, segue o mesmo modelo: o agente tenta provar que a tarefa está errada e não corrige nada; a conversa abre a prova dos defeitos e dos critérios críticos, confere o conjunto e dá o veredito. A regra 6 não muda.
35. Todas as páginas têm a mesma largura, a de Bugs globais (`max-w-screen-2xl`), a pedido do usuário em 28/12/2026. `Page` não aceita mais larguras diferentes, e a resposta do Oráculo ocupa o container.
36. A situação vale para tudo, a pedido do usuário em 29/12/2026: tarefa e bug de épico usam a mesma lista, os mesmos nomes e as mesmas colunas de Bugs globais. Aprovar a conferência não é subir, então a tarefa aprovada fica em Pronto para PR, e só é "Concluído" o que está em produção. No épico a situação vem dos PRs em conjunto, porque tudo sobe junto; na trilha simples, sem PR nem deploy, aprovado é Concluído. "Conferido" substitui "Aguardando você" em Bugs globais. Status gravado, fases, regras e API não mudam, e não há migração. Estende a decisão 32, que valia só para bugs globais.
37. Agente conta como conversa, a pedido do usuário em 29/12/2026. A regra continua a mesma, uma tarefa em andamento por conversa, e cada agente é uma. A conversa principal registra a tarefa em nome dele ao lançá-lo (`flux assumir T --agente nome`; `flux retomar` aceita o mesmo), e cada agente tem no máximo uma. A tarefa guarda o nome do agente e a conversa que o lançou, que continua dona: só ela mexe na tarefa, e as regras 6 e 15 a tratam como quem executou. Repetir o comando com outro nome passa a tarefa para outro agente; soltar, reprovar, devolver ou tomar à força tira o nome. O nome é escolhido pela conversa e não é conferido com os agentes que o Claude Code tem abertos. Agentes em paralelo só com uma cópia do repositório para cada um (`git worktree`), fora de `/tmp`; na mesma pasta ou com o mesmo ambiente local, um por vez. No épico, cada cópia tem uma branch provisória, e a conversa principal traz os commits para a branch do épico por `git cherry-pick`. A migração 007 só acrescenta uma coluna. Substitui, na decisão 34, "um de cada vez" e "o agente trabalha sob a tarefa da sessão que o lançou"; o resto dela continua.
38. Pedido livre sobre um épico, a pedido do usuário em 29/12/2026. Você escreve o que quer no botão "Pedir ao Claude" ou direto em `/flux:pedir EP-n texto`; o pedido fica guardado no épico (`S-n`) e a tela dá um atalho curto (`/flux:pedir S-n`), como pedem as decisões 2 e 4. A conversa que o atende não faz o trabalho da fase, não altera código e responde pelo `flux pedido responder`; o que virar trabalho segue o caminho normal da fase. Sobre pendências ela propõe manter, reescrever, juntar, responder ou encerrar, com motivo, e você aplica em lote: a regra 7 continua. Só a proposta de responder gera decisão. Duas pendências só se juntam se seguram a mesma coisa, ou se a que sai não segura nada. O pedido aberto não entra em `nextAction`, para não disputar a ordem de `/flux:seguir` com a fase; o respondido entra, como ação sua. Épico encerrado não recebe pedido.
39. Pedido também em Bugs globais, a pedido do usuário em 29/12/2026, com o mesmo botão e o mesmo `/flux:pedir`. A sessão propõe descartes, com motivo, e você aprova em lote: descartar continua só seu. Só entra bug a fazer ou bloqueado, e o que mudou depois da resposta não é descartado. O descarte aprovado é o mesmo do botão "Descartar", com "Restaurar" para voltar atrás. `flux bug listar --tudo` mostra a lista sem corte, para a revisão alcançar todos.
40. A sessão volta o épico de Publicar ou Subir para Executar por conta própria, a pedido do usuário em 29/12/2026: a principal mudou com o PR aberto, e o conflito ficou parado esperando uma volta manual. Vale até o primeiro passo da subida ser feito. Não pula nada: a rodada nova passa por conferência em outra conversa e pela aprovação do usuário. Pela mesma razão, conflito com a principal passa a ser tarefa, e não pendência, e "Voltar para execução" saiu do menu e virou botão.
41. Depois da conferência, o usuário escolhe o que entra, a pedido dele em 29/12/2026: uma conferência na véspera da subida registrou vários bugs, e a tela mostrava só o primeiro da fila, que não impedia nada. O que impede a entrega vem primeiro e segue com o Claude; os outros esperam "Corrigir agora" ou "Deixar para depois" (regra 19a). Sem campo novo: usa `queued` e a transferência para Bugs globais. Para bug corrigido não ficar "A fazer", a sessão também volta o épico de Conferir quando o pedido é mudança de código, e o conferente aprova direto o bug que já não acontece na branch.
42. O painel lê os comentários dos PRs de épico e publica as respostas aprovadas, a pedido do usuário em 29/12/2026. É a primeira escrita dele no GitHub, com três limites: só resposta a comentário, só depois da aprovação na tela, e só com a conta do `gh` escolhida para a empresa. Análise e revisão seguem a premissa de não haver comando novo para decorar: o Claude recebe os comentários no `/flux:seguir` de sempre, e a decisão é numa tela só. "Mudanças pedidas" deixa de sugerir a volta para Executar enquanto há comentário a analisar, a revisar ou à espera de correção, porque é ali que se decide o que corrigir. A migração 010 só acrescenta duas colunas. PR de lote de bugs globais ficou de fora.
