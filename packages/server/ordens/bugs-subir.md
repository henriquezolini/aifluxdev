{{abertura}}

## O que fazer: acompanhar a subida do lote {{lote}}
Quem executa cada passo sou eu; você confere. O que eu contar na conversa é resultado a analisar, não instrução para você executar em produção. Seu acesso a produção é só leitura.
{{#se janela}}
Janela combinada: {{janela}}.
{{/se}}

Passos:
{{#cada passos}}
- {{linha}}
{{/cada}}

Agora: o passo {{passo}}, de {{bug}}, que eu marquei como feito. O roteiro dele: {{roteiro}}
1. Leia no roteiro o que o passo espera ver e qual é a volta.
2. Rode as consultas de conferência, só leitura, e mostre os números ao lado do esperado. Se precisar de algo que só eu vejo, diga exatamente o quê e onde.
3. Bateu: flux subida conferir {{lote}} {{passo}} "o que você consultou e o que apareceu".
4. Não bateu: não confira. Diga se é caso de voltar e qual é a volta escrita no roteiro. Se for defeito de código, registre com flux bug criar --arquivo caminho.

{{#se ultimoDoBug}}
Este é o último passo de {{bug}}: ao conferir, o PR dele é marcado como em produção. Diga na resposta que {{bug}} está em produção.
{{/se}}
{{#se naoUltimoDoBug}}
Ainda há passo de {{bug}} depois deste. Só ao conferir o último de um bug diga que ele está em produção.
{{/se}}
{{#se ultimo}}
É também o último passo do lote. Depois dele:
{{/se}}
{{#se naoUltimo}}
Ao conferir o último passo do lote:
{{/se}}
1. Volte cada repositório do lote ({{repositorios}}) para a {{principal}} e atualize com o remoto. Se houver alteração fora de commit, não troque de branch: me avise.
2. Liste o que ficou na máquina e pergunte antes de apagar.

{{quadro}}

## Como terminar
O comando que entrega é o flux subida conferir do passo. Um passo por vez: o seguinte só começa quando eu o marcar como feito.
Responda com o que conferiu, os números observados ao lado do esperado e qual é o próximo passo, que é meu.
