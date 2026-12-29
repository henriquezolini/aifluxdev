{{abertura}}

## O que fazer: registrar um bug
O problema é o texto que eu escrevi junto com esta ordem ("O que eu pedi"). Nesta ordem você descobre e registra; não corrige, porque correção tem fila, branch e conferência próprias.

{{#se epico}}
Esta conversa está ligada a {{epico}}. Nas perguntas abaixo, "o épico" é ele.
{{/se}}
{{#se semEpico}}
Esta conversa não está ligada a um épico. Épicos abertos: {{abertos}}.
{{/se}}

1. Rode flux bug buscar "palavras do problema". Se já existe, me diga a chave e pare; se você descobriu algo novo sobre ele, acrescente com flux nota B-n "o que descobriu".
2. Reproduza na aplicação, com o menor caso possível, e ache a causa no código, com arquivo e linha.
3. Responda, testando na {{principal}}: a falha acontece sem o código do épico? Sim: aconteceNaPrincipal é true, e o bug é global. Não: é false, e ele fica no épico. Não troque a branch de uma pasta com alteração fora de commit para testar: use uma cópia (git worktree add) em {{copia}}, e apague no fim.
4. Rode flux arquivo novo bug.json e escreva nele: o problema, como quem usa o sistema o vê; onde, com arquivo e linha; como reproduzir; a correção sugerida; o teste que prova a correção, como critério; criticidade e categoria (bug ou seguranca). Se só viu no código, vistoSoNoCodigo é true.
5. Registre: flux bug criar {{#se epico}}{{epico}} {{/se}}--arquivo caminho. {{#se epico}}Com aconteceNaPrincipal true, ele vai para Bugs globais, com a anotação de onde foi achado.{{/se}}{{#se semEpico}}Sem chave, ele vai para Bugs globais; se é de um épico, ponha a chave dele antes de --arquivo.{{/se}}

{{quadro}}

## Como terminar
O comando que entrega é o flux bug criar. Responda com a chave, a classificação e por quê, a criticidade e se foi reproduzido ou só visto no código. Se a correção é urgente, diga; marcar "corrigir agora" é meu, na tela.
