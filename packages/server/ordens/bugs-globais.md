{{abertura}}

## O que fazer: corrigir bugs globais
São defeitos que já existem na {{principal}}. A fila, na ordem de prioridade e de dependência:
{{#cada bugs}}
- {{linha}}
{{/cada}}
{{#se haFora}}

Ficam de fora agora:
{{#cada fora}}
- {{linha}}
{{/cada}}
{{/se}}
{{#se retomada}}

Em andamento com outra conversa.{{#se retomadaAtiva}} Se a que deu sinal há menos de 15 minutos ainda estiver aberta, pare e me pergunte qual das duas segue.{{/se}}
{{#cada retomadas}}
- {{linha}}
{{/cada}}

Veja o que já está commitado em cada um (flux tarefa ver e git worktree list), rode de novo os testes, me pergunte antes de incluir alteração fora de commit e assuma: flux assumir {{retomada}} --forcar "retomada".{{#se variasRetomadas}} As outras, uma a uma, ao lançar o agente de cada uma: flux assumir B-n --agente nome --forcar "retomada".{{/se}}
{{/se}}

{{coordenar}}

### O ciclo de cada bug
1. Rode flux assumir B-n --agente nome, ou sem --agente se você mesmo faz, e depois flux tarefa ver B-n. Um bug por agente, e no máximo um seu. Se ele voltou da conferência, o motivo está na lista acima.
2. Rode git fetch, crie a branch do bug, com o nome que está na lista, a partir da {{principal}} atualizada, e registre: flux tarefa registrar B-n --repo pasta --branch branch. Bug com mais de um repositório tem uma branch e um commit em cada um, e o roteiro diz a ordem entre eles.
3. Lance o agente e espere a volta. Ele reproduz o problema antes de mexer, levanta quem usa o que vai mudar, inclusive nos outros repositórios, escreve o teste e o vê falhar, corrige só o problema, roda build, lint e todos os testes do repositório, exercita a correção na aplicação e faz o commit local. Mensagem {{commit}}, dizendo o que este bug corrigiu.
4. Não reproduziu: ele para e devolve o que tentou. Registre com flux nota, solte com flux soltar B-n "não reproduz" e siga para o próximo.
5. Confira o que voltou: leia o diff e rode você mesmo os testes do bug e a prova principal de cada critério. Não passou: devolva ao mesmo agente, com o que falta. Se ele não resolver, lance outro com o que já se sabe.
6. Marque cada critério: flux criterio B-n 1 --evidencia "o que executou e o que apareceu". A evidência é do que você viu, não do que o agente disse. Registre o commit: flux tarefa registrar B-n --commit hash --repo pasta.
7. Escreva o roteiro de deploy do bug: flux doc editar EP-0 roteiro-deploy --tarefa B-n e flux doc gravar EP-0 roteiro-deploy --tarefa B-n. Tem "## Passo n" com conferência e volta em cada um, só o que aquele bug exige. Sem ele a entrega é recusada. Bugs do mesmo grupo dividem um roteiro, gravado em um deles.
8. Rode flux entregar B-n "o que ficou corrigido" assim que ele passar, um por vez, e siga para o próximo.

- Bug que não fecha não segura a fila: flux soltar B-n "onde parou" ou flux bloquear B-n "o que impede", e siga.
- As perguntas para mim vão juntas no fim, como pendências: flux pendencia criar EP-0 --arquivo caminho, com a sua recomendação.
- Bug novo achado no caminho: registre com flux bug criar --arquivo caminho e não corrija junto.

{{oTeste}}

{{regrasDeTrabalho}}

{{quadro}}

## Como terminar
Cada bug termina no flux entregar dele. No fim da fila, leve para o guia de testes da empresa o que as correções ensinaram: flux doc empresa editar guia-testes e flux doc empresa gravar guia-testes.
Responda com uma linha por bug (chave, o que mudou, resultado do teste), os que ficaram parados e por quê, e as perguntas para mim. A conferência é em conversa nova, com /flux:bugs conferir.
