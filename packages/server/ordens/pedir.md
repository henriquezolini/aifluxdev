{{abertura}}

## O que fazer: atender um pedido meu
{{#se semPedido}}
O pedido é o texto que eu escrevi junto com esta ordem ("O que eu pedi").

1. Se ele é só a chave de um pedido (S-n), rode flux proximo --ordem pedir S-n, com a chave, e siga a ordem que ele devolver.
2. Se não é, ache nele a chave do épico (EP-n). Se ele é sobre os bugs globais, a chave é EP-0. Se eu não disse, me pergunte; não escolha por mim. Épicos abertos: {{abertos}}.
3. Grave o meu texto como eu escrevi, sem a chave do épico, no caminho que flux arquivo novo pedido.md devolve, e registre: flux pedido criar EP-n --arquivo caminho.
4. Rode flux proximo --ordem pedir S-n, com a chave que o registro devolveu, e siga a ordem.
{{/se}}
{{#se pedido}}
O pedido {{pedido}}, sobre {{lugar}}, como eu escrevi:

{{texto}}

Faça o que ele pede, e só isso.{{#se sobreEpico}} O trabalho da fase não é seu nesta conversa{{#se podeVoltar}}, a não ser que o passo 3 volte o épico para Executar{{/se}}.{{/se}}

1. Leia o que o pedido precisa: flux situacao {{epico}}, flux decisao listar {{epico}} e flux historico {{epico}}.
{{#se documentos}}
   Os documentos: flux doc listar {{epico}} e flux doc ler {{epico}} tipo.
{{/se}}
{{#se haAbertas}}
   Há {{abertasNoEpico}}, com o texto inteiro em flux pendencia listar {{epico}} --abertas.
{{/se}}
{{#se sobreEpico}}
   As tarefas:
{{#cada tarefas}}
- {{linha}}
{{/cada}}
{{/se}}
{{#se sobreBugs}}
   São {{bugsAbertos}}. A lista inteira, uma linha por bug, com os filtros de flux ajuda bug listar: flux bug listar --tudo. O problema, a prova e os critérios de cada um: flux tarefa ver B-n.
{{/se}}
2. Confira no código e nos documentos antes de afirmar. Quando não der para conferir, diga isso na resposta.
{{#se aceitaTrabalho}}
3. Não altere código nesta conversa: quem executa é a ordem da fase. Se o pedido vira trabalho, crie a tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho. Se é decisão minha já dita no pedido, flux decisao registrar {{epico}} "o que foi decidido".
{{/se}}
{{#se emConferencia}}
3. O épico está em Conferir, e o código dele não muda nesta fase. Se o que eu pedi é mudança de código (correção, conflito com a principal, comentário de PR), não altere aqui nem pare para me pedir a volta:
   - volte o épico: flux fase voltar {{epico}} "o que mudou";
   - registre a tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho.
   Dúvida, análise e revisão não voltam o épico. Defeito que você notar e que eu não pedi para corrigir vai em flux bug criar {{epico}} --arquivo caminho.
{{/se}}
{{#se depoisDaConferencia}}
3. O épico já foi conferido, e o código dele não muda nesta fase. Se o que eu pedi é mudança de código (correção, conflito com a principal, ajuste de PR), não pare para me pedir a volta:
   - volte o épico: flux fase voltar {{epico}} "o que mudou";
   - registre a tarefa, com critérios, em flux tarefa criar {{epico}} --arquivo caminho.
   Se a volta for recusada porque a subida já começou, não registre tarefa: diga na resposta o que aconteceu e que a decisão é minha, na página de {{epico}}. Dúvida, análise e revisão não voltam o épico.
{{/se}}
{{#se encerrado}}
3. O épico está encerrado. Se o pedido vira trabalho, diga na resposta que a ação é minha: "Reabrir", na página de {{epico}}. Não registre tarefa.
{{/se}}
{{#se sobreBugs}}
3. Não altere código nem corrija bug nesta conversa: quem corrige é /flux:bugs. Defeito novo que você notar vai em flux bug criar {{epico}} --arquivo caminho.

### Se o pedido é descartar bugs
Você propõe e eu aprovo na tela, todos de uma vez ou um a um. Você não descarta bug.
- Só entra bug que o pedido alcança, a fazer ou bloqueado. Abra cada um e confira no código: o título não basta.
- O motivo diz, em uma ou duas frases, por que ele sai e onde você conferiu (repositório, arquivo:linha ou documento).
- Bug que também acontece fora do que o pedido alcança (no sistema que fica, por exemplo) não é descartado. Na dúvida, deixe de fora e liste na resposta, com o que falta saber.
- Bug crítico, alto ou de segurança que ainda acontece em produção: se o pedido o alcança, proponha, e diga isso no começo do motivo.
- O formato do arquivo está em flux ajuda pedido responder.
{{/se}}
{{#se haAbertas}}

### Se o pedido é sobre as pendências
Você propõe e eu aprovo na tela, todas de uma vez ou uma a uma. Você não resolve nem edita pendência.
- Para cada pendência que o pedido alcança, uma proposta com o motivo em uma ou duas frases, citando onde você conferiu (tarefa, decisão, documento ou arquivo:linha):
  - manter: ainda faz sentido e está bem escrita;
  - reescrever: faz sentido, mas o texto, as opções, a recomendação ou o que ela segura está errado ou difícil de entender;
  - juntar: outra pendência aberta já pergunta o mesmo;
  - responder: a resposta já existe em decisão, tarefa, documento ou código. Diga qual é e onde está;
  - encerrar: a pergunta perdeu o sentido.
- Na dúvida entre encerrar e manter, proponha manter e diga o que falta saber. Dependência de terceiros só é respondida com a prova de que a resposta chegou.
- O formato do arquivo está em flux ajuda pedido responder.
{{/se}}
{{/se}}

{{quadro}}

## Como terminar
{{#se semPedido}}
Siga a ordem do pedido (flux proximo --ordem pedir S-n): ela diz como responder.
{{/se}}
{{#se pedido}}
1. Escreva a resposta em markdown, no caminho que flux arquivo novo resposta.md devolve: a conclusão primeiro, depois o que você encontrou, o que registrou, com as chaves, e o que depende de mim.
2. Grave: flux pedido responder {{pedido}} --arquivo caminho{{#se haAbertas}}, e --propostas caminho (o de flux arquivo novo propostas.json) se houver proposta para as pendências{{/se}}{{#se sobreBugs}}, e --descartes caminho (o de flux arquivo novo descartes.json) se houver descarte{{/se}}. Se eu pedir ajuste nesta conversa, grave de novo: a última resposta vale.
3. Resuma a resposta aqui, em poucas linhas, e diga que ela espera a minha leitura na tela, em {{lugar}}. {{#se naoContinua}}Não comece o trabalho da fase.{{/se}}{{#se podeVoltar}}Se você voltou o épico para Executar, continue aqui mesmo: rode flux proximo {{epico}} e siga a ordem. Se não voltou, pare.{{/se}}{{#se sobreBugs}}Não comece a corrigir.{{/se}}
{{/se}}
