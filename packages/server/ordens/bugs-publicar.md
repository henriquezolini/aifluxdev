{{abertura}}

## O que fazer: publicar o lote {{lote}}
Esta ordem é o meu pedido explícito de push e de abertura de PR, só para as branches dos bugs deste lote. Merge, tag e deploy continuam fora dela. Código não é alterado aqui.

Bugs do lote, na ordem de publicação:
{{#cada bugs}}
- {{linha}}
  Roteiro: {{roteiro}}
{{/cada}}

### Antes de abrir, em cada branch
{{antesDoPush}}

### Abrir
Um PR por branch, contra a {{principal}}, com gh pr create. Bugs do mesmo grupo na mesma branch dividem o PR. Se um PR depende de outro do lote, a descrição cita o link dele.
Registre cada um: flux pr registrar {{lote}} --tarefa B-n --repo pasta --url endereço --branch branch --titulo "título" --arquivo caminho --ordem 1.
Depois, complete o roteiro do bug com o link: flux doc editar EP-0 roteiro-deploy --tarefa B-n e flux doc gravar EP-0 roteiro-deploy --tarefa B-n.
Sem remoto no GitHub ou sem acesso pelo gh, não invente PR: registre uma pendência em EP-0 dizendo o que falta.

{{padraoDePr}}

### Preparar a subida do lote
1. Escreva o pedido-aprovacao do lote: flux doc editar {{lote}} pedido-aprovacao e flux doc gravar {{lote}} pedido-aprovacao. É uma mensagem só, com todos os PRs, na ordem em que devem ser aprovados e publicados.
2. Defina os passos: flux arquivo novo passos.json e flux subida definir {{lote}} --arquivo caminho. Eles vêm dos "Passo n" de cada roteiro, nesta ordem de bugs: {{ordemDosPassos}}. Cada item diz o bug dono em "bug". Não reescreva os roteiros: o passo aponta para o do bug.
3. Veja o que falta: flux lote ver {{lote}}.

{{quadro}}

## Como terminar
Rode flux lote entregar {{lote}} "PRs abertos e pedido escrito".
Responda com os links dos PRs, na ordem, e o texto do pedido, pronto para copiar. Enviar o pedido e iniciar a subida são meus.
