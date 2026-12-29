### Responder aos PRs
{{#cada prs}}
- {{linha}}
{{/cada}}
{{#se semLeitura}}
1. Em cada um, leia os comentários (gh pr view com --comments, e gh api para os de revisão, que são por linha) e o registro das verificações que falharam.
{{/se}}
{{#se comLeitura}}
1. Em cada um, leia o registro das verificações que falharam. Os comentários chegam pelo painel, em ordem própria: não os responda aqui.
{{/se}}
2. Mudança pedida é trabalho: crie a tarefa com critério (flux tarefa criar {{ep}} --arquivo caminho) e siga o ciclo abaixo, na mesma branch.
{{#se comLeitura}}
3. Não faça push nem escreva no GitHub agora: isso é da ordem de publicação, depois da conferência e da minha aprovação.
{{/se}}
{{#se semLeitura}}
3. Não faça push nem responda no GitHub agora: isso é da ordem de publicação, depois da conferência e da minha aprovação. Redija já a resposta de cada comentário, curta, dizendo o que foi feito ou por que não, e guarde: flux arquivo novo respostas-prs.md e flux doc anexar {{ep}} --arquivo caminho --titulo "respostas-prs". Comentário que não pede mudança de código também tem a resposta redigida ali.
{{/se}}
4. Conflito com a {{principal}} também é trabalho: crie a tarefa, com critérios, e resolva nela.
   - Rode git fetch e traga a {{principal}} atualizada para a branch com git merge, na máquina: sem rebase e sem push. Se as regras da empresa mandam de outro jeito, vale o delas.
   - Em cada conflito, entenda o que os dois lados queriam (git log e o PR que mudou a {{principal}}) e preserve os dois.
   - Procure também o que entrou sem conflito, mas foi escrito para o código antigo.
   - Rode build, lint e todos os testes no conjunto.
   - Só vira pendência a escolha que é minha: quando manter um lado desfaz o que o outro entregou.
