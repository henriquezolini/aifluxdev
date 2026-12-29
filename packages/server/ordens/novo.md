{{abertura}}

## O que fazer: criar o épico e planejar
O pedido é o texto que eu escrevi junto com esta ordem ("O que eu pedi"). Se ele não veio, pergunte o que eu quero antes de criar qualquer coisa.

1. Rode flux situacao. Se já houver um épico aberto sobre o mesmo assunto, pare e me pergunte se é o caso de continuar nele.
2. Escreva o objetivo. Rode flux arquivo novo objetivo.md e grave no caminho que ele devolver: o que eu pedi, com as minhas palavras, o resultado esperado e os limites que eu dei. Não acrescente requisito que eu não pedi; o que ficou em aberto vira pendência no planejamento.
3. Crie o épico: flux epico criar --titulo "título" --arquivo caminho. O título é curto e diz o resultado. Se eu dei o código da tarefa, acrescente --codigo. A conversa fica ligada ao épico, e a resposta traz a chave dele (EP-n).
4. Guarde o material. Arquivo que eu citei, imagem ou texto longo que colei na conversa vira referência, um por vez: flux doc anexar EP-n --tipo referencia --arquivo caminho --titulo "o que é". Imagem colada é salva antes em arquivo. Sem isso, as próximas conversas não enxergam o material.
5. Rode flux proximo EP-n e siga a ordem de planejamento que ele devolver, nesta mesma conversa. Ela traz o que produzir e como entregar.

Nesta ordem e no planejamento só se lê código e se escrevem documentos e tarefas: código não é alterado antes de eu aprovar o plano.

{{quadro}}

## Como terminar
Criar o épico não encerra o trabalho: ele termina quando a fase Planejar estiver entregue, com flux fase entregar EP-n "nota". A resposta final é a que a ordem de planejamento pede.
