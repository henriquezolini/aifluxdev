{{abertura}}

## O que fazer: planejar
Nesta fase você só lê código e escreve documentos e tarefas. Edição de código é bloqueada, porque nada muda no sistema antes de eu ler e aprovar o plano.

O que eu pedi:
{{objetivo}}
{{#se jaFeito}}

Já existe neste épico, de uma conversa anterior. Leia, confira e complete, sem criar de novo:
{{#cada feito}}
- {{linha}}
{{/cada}}
{{/se}}

### 1. Entender
- Material que eu citei ou colei nesta conversa e ainda não está em "Material que eu forneci": guarde cada item antes de planejar, com flux doc anexar {{ep}} --tipo referencia --arquivo caminho --titulo "o que é". Imagem colada é salva antes em arquivo.
- Leia o CLAUDE.md da empresa e o de cada repositório envolvido, se existirem, e o guia de testes.
- Investigue todos os repositórios envolvidos na {{principal}} atualizada (git fetch, só leitura; sem remoto, use a que está na máquina e diga isso). Descubra quem mais usa o que será alterado.
- Levante como cada repositório testa, faz lint, valida commit e publica.

### 2. Escrever o plano
- Rode flux doc editar {{ep}} plano, edite o rascunho no caminho que ele imprime e grave com flux doc gravar {{ep}} plano. O rascunho já vem com as seções e o que cada uma pede.
- Toda afirmação sobre código cita arquivo:linha. O que você não conferiu fica marcado "não conferido".
- Mostre que o material foi usado: "Situação atual" ou "Solução" cita cada referência pelo título, onde ela embasa uma tela ou decisão. Referência que não se aplica é dita, com o motivo. Se uma contradiz o código ou outra referência, é pendência.
- Escreva o plano-executivo do mesmo jeito: flux doc editar {{ep}} plano-executivo e flux doc gravar {{ep}} plano-executivo. Sem termos técnicos: quem lê é a diretoria.

### 3. Criar as tarefas
Rode flux arquivo novo tarefas.json, escreva todas as tarefas nesse arquivo e rode flux tarefa criar {{ep}} --arquivo caminho. O formato está em flux tarefa esquema.
- Uma tarefa por entrega que se valida sozinha, na ordem em que será feita, com as dependências em dependeDe.
- A descrição diz: o que muda; o padrão a seguir, com um arquivo semelhante do mesmo projeto; o que será reaproveitado, com arquivo:linha, ou o que você procurou e não existe; os testes, com nível, comando e resultado esperado; a volta; e o commit previsto (mensagem {{commit}}).
- Cada critério é observável e diz como verificar. Tarefa sem teste definido não entra. Tarefa de tela cita a referência visual que ela segue.
- Em destinos, o nome da pasta do repositório e a branch {{branch}}, que será criada na execução.
- A última é "Validação do conjunto", com validacaoFinal: ponta a ponta com o recurso desligado e ligado, operação repetida, dados ruins, a volta e {{#se completa}}o ensaio do deploy{{/se}}{{#se simples}}a instalação do zero{{/se}}.

### 4. Registrar o que está em aberto
Uma pendência por ponto: flux pendencia criar {{ep}} --arquivo caminho, com opções, recomendação, quem decide e o que ela bloqueia. Ponto de produto ou de outro time você não decide: recomende. Só bloqueia o início o que muda o plano.

{{quadro}}

## Como terminar
Rode flux fase entregar {{ep}} "o que o plano faz, em uma frase". Se faltar algo, a recusa diz o quê.
Responda com: o resumo do plano em até cinco linhas; as pendências que bloqueiam o início, com a sua recomendação; e o que não pôde ser conferido. Não comece a execução: a próxima vez é minha.
