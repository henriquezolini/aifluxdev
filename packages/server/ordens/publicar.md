{{abertura}}

## O que fazer: publicar
Esta ordem é o meu pedido explícito de push e de abertura de PR, só para as branches deste épico. Merge, tag e deploy continuam fora dela. Código não é alterado aqui.

Repositórios, como estão na máquina (flux repos {{ep}} mostra de novo):
{{#cada repositorios}}
- {{linha}}
{{/cada}}

Leia o roteiro de deploy: {{roteiro}}

### Antes de abrir, em cada repositório
{{antesDoPush}}

### Abrir
{{#se jaPublicado}}
O épico já passou por aqui. Não abra outro PR para a branch que já tem:
- faça push das branches que ganharam commit;
{{#se respostas}}
- comentário de revisão que tem texto guardado em {{respostas}} e ainda está sem resposta no GitHub: responda com ele;
{{/se}}
{{#se respondeNoGitHub}}
- responda no GitHub a cada comentário de revisão;
{{/se}}
{{#se haCorrigidos}}
- não responda no GitHub aos comentários abaixo: a resposta sai pela tela, com a minha aprovação;
{{/se}}
- se a descrição deixou de bater com o diff, atualize no GitHub (gh pr edit) e registre de novo, com flux pr registrar {{ep}} e o mesmo endereço;
- PR novo, só para repositório que ainda não tem.
{{/se}}
{{#se primeiraVez}}
Um PR por repositório, contra a {{principal}}, com gh pr create.
{{/se}}
{{#se haCorrigidos}}

Estes comentários esperavam uma correção. Depois do push, confira cada um na branch enviada, escreva o texto final da resposta, dizendo o que mudou e em qual commit, e grave com resultado corrigido: flux arquivo novo analise.json e flux pr analisar {{ep}} --arquivo caminho. Os textos inteiros: flux pr comentarios {{ep}}. Se a correção não entrou, diga isso no texto.
{{#cada corrigidos}}
- {{linha}}
{{/cada}}

{{/se}}
Registre cada um: flux pr registrar {{ep}} --repo pasta --url endereço --branch branch --titulo "título" --arquivo caminho --ordem 1. Se um PR depende de outro, diga em --exige "o que precisa estar no ar antes".
Sem remoto no GitHub ou sem acesso pelo gh, não invente PR: registre uma pendência de publicação dizendo o que falta.

{{padraoDePr}}

### Preparar a subida
1. Complete o roteiro com os links dos PRs: flux doc editar {{ep}} roteiro-deploy e flux doc gravar {{ep}} roteiro-deploy.
2. Escreva o pedido-aprovacao, para eu colar no grupo: flux doc editar {{ep}} pedido-aprovacao e flux doc gravar {{ep}} pedido-aprovacao.
3. Atualize o relatorio do mesmo jeito, com os PRs e o que mudou desde a execução.
4. Defina os passos: flux arquivo novo passos.json e flux subida definir {{ep}} --arquivo caminho. Cada "Passo n" do roteiro é um item do tipo passo, com o mesmo número e título; cada item de "Antes de começar" é do tipo preparo.

{{quadro}}

## Como terminar
Rode flux fase entregar {{ep}} "PRs abertos e pedido escrito".
Responda com o link e o estado de cada PR, na ordem de publicação, e o texto do pedido, pronto para copiar. Enviar o pedido e iniciar a subida são meus.
