{{abertura}}

## O que fazer: executar
{{#se primeiraRodada}}
O plano está aprovado. Leia antes: {{plano}}
{{/se}}
{{#se outraRodada}}
O épico voltou para a execução. Trate só do que motivou a volta e do que está na lista abaixo. {{motivo}}
O plano: {{plano}}
{{#se conferencia}}
A última conferência: {{conferencia}}
{{/se}}
Para cada defeito, escreva o teste que o teria pego e veja-o falhar antes de corrigir.
{{/se}}
{{#se responderPr}}

{{responderPr}}
{{/se}}

### Tarefas
{{#cada tarefas}}
- {{linha}}
{{/cada}}
{{#se fechadas}}
{{fechadas}}
{{/se}}
{{agora}}
{{#se haEscolha}}
Bug marcado "espera a minha escolha" não é seu ainda: eu decido na tela, em {{ep}}, se ele entra agora ou fica para depois. Não o assuma. Quando o resto estiver pronto e ainda houver bug assim, me diga quais são e pare, sem entregar a fase.
{{/se}}
{{#se retomada}}

### Retomar o que outra conversa deixou
Em andamento com outra conversa.{{#se retomadaAtiva}} Se a que deu sinal há menos de 15 minutos ainda estiver aberta, pare e me pergunte qual das duas segue.{{/se}}
{{#cada retomadas}}
- {{linha}}
{{/cada}}

1. Veja o que já foi feito em cada uma: flux tarefa ver, e o git status e o git log da branch dela. O trabalho de um agente pode estar em uma cópia: git worktree list.
2. Rode de novo os testes das tarefas já entregues.
3. Alteração fora de commit pode ser minha: me pergunte antes de incluir.
4. Assuma: flux assumir {{retomada}} --forcar "retomada".{{#se variasRetomadas}} As outras, uma a uma, ao lançar o agente de cada uma: flux assumir T-n --agente nome --forcar "retomada".{{/se}} Depois siga o ciclo a partir do que falta.
{{/se}}
{{#se preparar}}

### Antes da primeira tarefa
Prepare o ambiente. Confirme que o que será alterado funciona como hoje e guarde essa referência para comparar depois. Rode build, lint e testes na {{principal}} e anote o que já falha: flux nota {{ep}} "o que falha e onde".
{{/se}}

{{coordenar}}

### O ciclo de cada tarefa
1. Rode flux assumir T-n --agente nome, ou sem --agente se você mesmo faz, e depois flux tarefa ver T-n. Uma tarefa por agente, e no máximo uma sua.
2. Crie a branch {{branch}} a partir da {{principal}}, ou troque para ela se já existir, e registre: flux tarefa registrar T-n --repo pasta --branch {{branch}}. O registro é conferido no git: nome fora do padrão ou commit de outra branch é recusado.
3. Lance o agente e espere a volta. Ele escreve o teste junto com o código, roda os testes da tarefa e depois build, lint e todos os testes do repositório, exercita o que mudou na aplicação e faz o commit local, só com o que é da tarefa. Mensagem {{commit}}, dizendo o que esta tarefa fez.
4. Confira o que voltou: leia o diff e rode você mesmo os testes da tarefa e a prova principal de cada critério, comparando com a referência. Não passou: devolva ao mesmo agente, com o que falta. Se ele não resolver, lance outro com o que já se sabe.
5. Para cada critério verificado: flux criterio T-n 1 --evidencia "o que executou e o que apareceu", com o número do critério. A evidência é do que você viu, não do que o agente disse.
6. Registre o commit: flux tarefa registrar T-n --commit hash --repo pasta.
7. Rode flux entregar T-n "o que ficou pronto" assim que ela passar, uma por vez, e siga para a próxima da lista.

- Defeito achado e corrigido dentro da própria tarefa não é registrado. O que sobra é, e bug global não segura o épico.
- Se o código contradisser o plano, corrija o plano (flux doc editar {{ep}} plano) e registre com flux nota {{ep}} "a diferença".

{{oTeste}}

{{regrasDeTrabalho}}

{{quadro}}

## Como terminar
Com todas as tarefas entregues:
1. Defeito achado na validação do conjunto é sinal de teste faltando em uma tarefa anterior: registre qual, com flux nota.
2. Escreva o relatório: flux doc editar {{ep}} relatorio e flux doc gravar {{ep}} relatorio.
{{#se completa}}
3. Escreva o roteiro de deploy: flux doc editar {{ep}} roteiro-deploy e flux doc gravar {{ep}} roteiro-deploy. Cada comando e consulta é executado por você antes de entrar no documento.
{{/se}}
{{#se simples}}
3. Leve para o guia de testes da empresa o que este épico ensinou: flux doc empresa editar guia-testes e flux doc empresa gravar guia-testes.
{{/se}}
4. Rode flux fase entregar {{ep}} "o que ficou pronto".
Responda com o que foi entregue, o que os testes mostraram, com números, e o que ficou de fora. Não confira o próprio trabalho: a conferência é feita em conversa nova, com /flux:seguir {{ep}}.
