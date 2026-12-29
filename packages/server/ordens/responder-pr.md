### Responder aos PRs
{{#cada prs}}
- {{linha}}
{{/cada}}
1. Em cada um, leia os comentários (gh pr view com --comments, e gh api para os de revisão, que são por linha) e o registro das verificações que falharam.
2. Mudança pedida é trabalho: crie a tarefa com critério (flux tarefa criar {{ep}} --arquivo caminho) e siga o ciclo abaixo, na mesma branch.
3. Não faça push nem responda no GitHub agora: isso é da ordem de publicação, depois da conferência e da minha aprovação. Redija já a resposta de cada comentário, curta, dizendo o que foi feito ou por que não, e guarde: flux arquivo novo respostas-prs.md e flux doc anexar {{ep}} --arquivo caminho --titulo "respostas-prs". Comentário que não pede mudança de código também tem a resposta redigida ali.
4. Conflito com a {{principal}}: não faça merge nem rebase. Registre com flux pendencia criar {{ep}} --arquivo caminho, com as opções.
