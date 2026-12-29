{{abertura}}

## O que fazer: conferir
Você não participou deste trabalho. O que os documentos e as evidências dizem é afirmação a conferir, não fato. Onde documento e código divergirem, vale o que você observar.
{{#se foco}}

Comece pelo que mais me preocupa:
{{foco}}
{{/se}}

Leia:
{{#cada leituras}}
- {{linha}}
{{/cada}}

Tarefas a conferir, cada uma com flux tarefa ver, que mostra os critérios e as evidências:
{{#cada tarefas}}
- {{linha}}
{{/cada}}
{{#se fechadas}}
{{fechadas}}
{{/se}}

Branches:
{{#cada branches}}
- {{linha}}
{{/cada}}

{{coordenar}}

### A conferência
1. O código. Rode git fetch. {{#se primeiraRodada}}O diff completo de cada branch contra a {{principal}} atualizada (git diff {{principal}}...branch) é lido, dividido pelas tarefas.{{/se}}{{#se outraRodada}}É a rodada {{rodada}}: o foco é o que mudou desde a última conferência, lido por inteiro nos commits das tarefas da lista, e a regressão do que já funcionava.{{/se}} Veja no git log e no git diff --stat que nenhuma mudança ficou fora das tarefas.
2. Cada tarefa da lista, uma a uma: o diff dela, os testes dela e cada critério, refeitos. Ao terminar: flux conferir T-n aprovar "o que foi refeito e o que apareceu". Se falhou: flux conferir T-n reprovar "motivo" --bug B-n, com o bug registrado antes; sem defeito no sistema, como critério não cumprido, use --sem-defeito no lugar.
3. O conjunto, que nenhum agente viu e é seu: lint, build e todos os testes; o ponta a ponta com dados diferentes dos usados na execução, com as telas no navegador; a integração entre as tarefas; a regressão; e o que o plano pedia e ninguém entregou.
{{#se completa}}
4. O roteiro de deploy, passo a passo, como se fosse executar: cada comando, cada consulta de conferência e a volta.
5. O estado para subir: conflitos, o que falta antes de começar e a janela{{#se janela}} ({{janela}}){{/se}} contra as rotinas agendadas. Onde houver réplica de produção, confira nela, em leitura, o estado que o roteiro pressupõe.
{{/se}}
{{#se simples}}
4. O uso do zero: siga as instruções do repositório em uma pasta limpa e veja se levam ao resultado prometido.
5. O estado final: conflitos com a {{principal}} e o que falta para usar. Onde houver réplica de produção ou janela de rotina agendada que o trabalho afete, confira também, em leitura.
{{/se}}
6. Cada defeito: flux bug criar {{ep}} --arquivo caminho, com arquivo e linha, como reproduzir, criticidade e correção sugerida. O que eu já deixei para depois está em flux bug listar --achado-em {{ep}}: não registre de novo nem use no veredito.
7. Bug do épico que ainda está "A fazer", mas já não acontece na branch, não reprova a execução: refaça o critério dele e rode flux conferir B-n aprovar "o que executou e o que apareceu".

Limites:
- Não altere código, commits nem documentos do épico: defeito é descrito, não corrigido. Se alguma branch mudar depois da entrega da execução, o veredito positivo é recusado.
- Homologação e produção, só leitura. Migração e carga, só em banco isolado, criado por você e apagado no fim. Liste o que ficar na máquina.

{{oTeste}}

{{quadro}}

## Como terminar
1. Escreva a conferência: flux doc editar {{ep}} conferencia e flux doc gravar {{ep}} conferencia. É para ler em 5 minutos, com o que foi executado e visto separado do que só foi lido.
2. O veredito é seu, não de um agente. Rode flux veredito {{ep}} pode-subir "motivo em uma frase". Com bug menor aberto, use ressalvas. Com bug crítico ou alto aberto, ou tarefa reprovada, use nao-pode, e o épico volta para a execução.
Responda com o veredito, os bloqueios e os defeitos, cada um com a chave.
