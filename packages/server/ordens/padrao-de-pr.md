## Como escrever o PR
O PR é lido por quem vai aprovar sem ter acompanhado o trabalho. Em dois minutos essa pessoa precisa saber o que entra, o que não muda e o que o deploy exige.

1. Leia o modelo do repositório (.github/pull_request_template.md), se existir, e os 5 PRs mais recentes já mergeados (gh pr list --state merged --limit 5), para seguir o formato e o tom do time. O modelo do repositório manda na forma; as seções abaixo têm de estar presentes, com estes títulos.
2. Título no padrão do time, {{titulo}}.
{{#se haSecoes}}
3. Seções obrigatórias, cada uma com "## " na frente:
{{#cada secoes}}
   - {{nome}}: {{orientacao}}
{{/cada}}
{{/se}}
{{#se semSecoes}}
3. A empresa não exige seções: siga o modelo do repositório e diga o que muda, como foi testado e o que o deploy exige.
{{/se}}
4. Curto e exato. Diga o que entra, não a história de como foi feito. Sem lista de arquivos: o diff já mostra.{{#se orientacaoGeral}} {{orientacaoGeral}}{{/se}}
5. Depois de escrever, confira a descrição contra o diff (git diff {{principal}}...HEAD --stat e o diff inteiro): tudo que a descrição afirma está no diff, e nada relevante do diff ficou de fora.
6. Em nome do autor configurado no git. Sem assinatura, coautoria, selo de ferramenta ou link de sessão.{{#se semCitarFerramenta}} Sem menção ao quadro nem ao flux.{{/se}}{{#se proibidos}} Descrição com um destes termos é recusada: {{proibidos}}.{{/se}}
7. Antes de abrir: flux pr conferir --arquivo corpo.md. Depois de abrir: flux pr registrar, com a mesma descrição em --arquivo.
