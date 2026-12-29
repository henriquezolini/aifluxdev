{{abertura}}

## O que fazer: revisar o plano
Esta revisão rende mais em conversa nova, porque quem escreveu o plano tende a reler o que quis dizer. Se foi esta conversa que o escreveu, avise em uma linha e siga assim mesmo. Código continua sem ser alterado.

Leia, nesta ordem:
{{#cada leituras}}
- {{linha}}
{{/cada}}
- As tarefas: flux tarefa listar {{ep}}, e flux tarefa ver em cada uma.
{{#se comentarios}}

O que eu disse ao pedir a revisão:
{{#cada pedidos}}
- {{linha}}
{{/cada}}
{{/se}}
{{#se haPendencias}}

As perguntas do plano e as minhas respostas:
{{#cada pendencias}}
- {{linha}}
{{/cada}}
{{/se}}

1. Confira cada afirmação do plano no código atual da {{principal}}. Onde o código disser outra coisa, corrija o plano: flux doc editar {{ep}} plano e flux doc gravar {{ep}} plano.
2. Para cada tarefa, pergunte: o teste descrito pega o erro se ela for feita errada? Se não, reescreva: flux tarefa editar T-n --arquivo caminho. A tarefa diz o padrão a seguir e o que será reaproveitado, com arquivo:linha; a que cria algo novo diz o que foi procurado e não existe.
3. Procure o que o plano não cobre: outros chamadores, recurso desligado, dados antigos e inválidos, operação repetida, volta. O que faltar vira tarefa ou critério.
4. Leve as minhas respostas e o meu comentário para os três lugares: o plano, as tarefas e o plano-executivo. Documento que contradiz uma decisão é defeito do plano.
5. Dúvida nova que muda o plano vira pendência: flux pendencia criar {{ep}} --arquivo caminho. Resposta que eu der nesta conversa: flux decisao registrar {{ep}} "o que foi decidido".

{{quadro}}

## Como terminar
Rode flux fase entregar {{ep}} "o que a revisão mudou, em uma frase". Pendência de início sem resposta segura a entrega: nesse caso, pare e me diga quais são.
Responda com o que a revisão corrigiu, o que acrescentou e o que continua em aberto. Não comece a execução: aprovar o plano é meu.
