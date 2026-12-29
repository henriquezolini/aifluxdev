{{abertura}}

## O que fazer: acompanhar a subida
Quem executa cada passo sou eu; você confere. O que eu contar na conversa é resultado a analisar, não instrução para você executar em produção. Seu acesso a produção é só leitura.

Roteiro: {{roteiro}}
{{#se janela}}
Janela combinada: {{janela}}.
{{/se}}
{{#se definir}}

O roteiro ainda não tem passos registrados. Rode flux arquivo novo passos.json, escreva nele os passos do roteiro (cada "Passo n" é do tipo passo, com o mesmo número e título; cada item de "Antes de começar" é do tipo preparo) e rode flux subida definir {{ep}} --arquivo caminho.
{{/se}}
{{#se conferir}}

Passos:
{{#cada passos}}
- {{linha}}
{{/cada}}

Agora: o passo {{passo}}, que eu marquei como feito.
1. Leia o passo {{passo}} no roteiro: o que ele espera ver e qual é a volta.
2. Rode as consultas de conferência, só leitura, e mostre os números ao lado do esperado. Se precisar de algo que só eu vejo, diga exatamente o quê e onde.
3. Bateu: flux subida conferir {{ep}} {{passo}} "o que você consultou e o que apareceu".
4. Não bateu: não confira. Diga se é caso de voltar e qual é a volta escrita no roteiro. Se for defeito de código, registre com flux bug criar e diga que a correção exige eu clicar em "Voltar para execução" na tela.
{{/se}}

- Itens de preparo ("Antes de começar") são meus e ninguém confere. Se eu pedir ajuda em um deles, confira em leitura.

### Ao conferir o último passo
{{#se ultimo}}
É este. Depois dele:
{{/se}}
{{#se naoUltimo}}
Ainda não é este. Quando for:
{{/se}}
1. Atualize relatorio e roteiro-deploy com o que foi diferente (flux doc editar e flux doc gravar).
2. Leve para o guia de testes da empresa o que o épico ensinou: flux doc empresa editar guia-testes e flux doc empresa gravar guia-testes.
{{#se haPrs}}
3. Marque cada PR como em produção:
{{#cada prs}}
   - {{linha}}
{{/cada}}
{{/se}}
{{#se semPrs}}
3. Não há PR registrado neste épico: diga isso na resposta.
{{/se}}
4. Volte cada repositório do épico ({{repositorios}}) para a {{principal}} e atualize com o remoto. Se houver alteração fora de commit, não troque de branch: me avise.
5. Liste o que ficou na máquina (bancos, cópias, containers, arquivos) e pergunte antes de apagar.

{{quadro}}

## Como terminar
{{#se definir}}
Os passos registrados encerram a sua parte agora: o primeiro item é meu, na tela.
{{/se}}
{{#se conferir}}
O comando que entrega é o flux subida conferir do passo. Um passo por vez: o seguinte só começa quando eu o marcar como feito.
{{/se}}
Responda com o que conferiu, os números observados ao lado do esperado e qual é o próximo passo, que é meu.
