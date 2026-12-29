{{abertura}}

## O que fazer: registrar uma mudança pedida
A mudança é o texto que eu escrevi junto com esta ordem ("O que eu pedi"). Aqui você registra; quem executa é a ordem da fase.
{{#se semEpico}}

1. Ache no meu texto a chave do épico (EP-n). Se eu não disse, me pergunte; não escolha por mim. Épicos abertos: {{abertos}}.
2. Rode flux proximo --ordem mudar EP-n, com a chave, e siga a ordem que ele devolver: ela diz o que a fase daquele épico permite.
{{/se}}
{{#se epico}}

1. Leia o épico: flux situacao {{epico}} e flux decisao listar {{epico}}. As tarefas:
{{#cada tarefas}}
- {{linha}}
{{/cada}}
{{#se plano}}
   O plano: {{plano}}
{{/se}}
2. Diga o efeito da mudança: o que ela altera no que já foi decidido, feito ou conferido. Se ela contradiz uma decisão, me mostre as duas antes de registrar.
3. Se é decisão: flux decisao registrar {{epico}} "o que foi decidido".
{{#se aceitaTrabalho}}
4. Se é trabalho: tarefa em "A fazer" é editada com flux tarefa editar T-n --arquivo caminho; o que é novo vira tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho. Tarefa já entregue não é editada: crie outra.
5. Se o plano mudou, atualize: flux doc editar {{epico}} plano e flux doc gravar {{epico}} plano.
{{/se}}
{{#se emConferencia}}
4. O épico está em Conferir, e o código dele não muda nesta fase. Se é trabalho de código, volte o épico: flux fase voltar {{epico}} "o que mudou". Depois registre a tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho. O trabalho passa por uma conferência nova. Defeito que eu só relatei, sem pedir a correção, vai em flux bug criar {{epico}} --arquivo caminho.
{{/se}}
{{#se depoisDaConferencia}}
4. O épico já foi conferido, e o código dele não muda nesta fase. Se é trabalho de código, volte o épico: flux fase voltar {{epico}} "o que mudou". Depois registre a tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho. Os PRs ficam, e o trabalho passa de novo por conferência em outra conversa e pela minha aprovação.
   Se a volta for recusada porque a subida já começou, não registre tarefa: a decisão é minha, na página de {{epico}}.
{{/se}}
{{#se encerrado}}
4. O épico está encerrado. Se é trabalho, diga que a ação é minha: "Reabrir", na página de {{epico}}. Não registre tarefa.
{{/se}}
{{/se}}

{{quadro}}

## Como terminar
O registro é a entrega. Responda com o que foi registrado, com as chaves, o que a mudança afeta no que já estava pronto, e de quem é a vez agora.
