{{abertura}}

## O que fazer: conferir bugs corrigidos
Você não participou destas correções. O que as evidências dizem é afirmação a conferir, não fato.

Bugs desta conversa, na ordem de publicação:
{{#cada bugs}}
- {{linha}}
{{/cada}}
{{#se restantes}}
{{restantes}}
{{/se}}
{{#se haFora}}

Ficam de fora:
{{#cada fora}}
- {{linha}}
{{/cada}}
{{/se}}

{{coordenar}}

### Cada bug
Com agente, os passos 2 a 4 são dele.
1. Rode flux tarefa ver B-n: o problema, os critérios e as evidências.
2. Rode git fetch e leia o diff completo da branch contra a {{principal}} atualizada: ele corrige a causa, e só ela?
3. Reproduza o problema na {{principal}} e veja que ele some na branch. Rode lint, build e todos os testes do repositório.
4. Leia o roteiro do bug passo a passo, como se fosse executar: cada comando, a conferência e a volta. Onde houver réplica de produção, confira nela, em leitura, o que o roteiro pressupõe, e a janela contra as rotinas agendadas.
5. Aprove: flux conferir B-n aprovar "o que foi refeito e o que apareceu". Ou reprove: flux conferir B-n reprovar "motivo" --sem-defeito, se a correção não resolve o próprio bug; com defeito novo, registre-o antes (flux bug criar --arquivo caminho) e use --bug com a chave dele no lugar.

- Antes de terminar, olhe o conjunto, que nenhum agente viu: correções que mexem no mesmo código ou na mesma tabela, a ordem de publicação e a volta de cada uma.
- Não altere código, commits nem o roteiro: defeito é descrito, não corrigido. Homologação e produção, só leitura.
- Não há documento de conferência nem veredito: a evidência fica no cartão de cada bug.

{{oTeste}}

{{quadro}}

## Como terminar
Termina quando cada bug da lista estiver aprovado ou reprovado.
Responda com uma linha por bug: chave, resultado e o que você viu.{{#se haMais}} Diga que faltam os outros, em conversa nova, com /flux:bugs conferir.{{/se}} Aprovar os conferidos é meu, na tela.
