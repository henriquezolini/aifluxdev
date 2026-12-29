## Onde você está
Empresa: {{nome}}. Pasta: {{pasta}}. Branch principal: {{principal}}.
{{#se visaoGeral}}
{{visaoGeral}}
{{/se}}
{{#se semVisaoGeral}}
A visão geral da empresa ainda não foi escrita: descubra no código e no CLAUDE.md da pasta, se houver.
{{/se}}

{{#se escala}}
Porte e escala: {{escala}}. Toda consulta, índice, rotina, migração e carga considera esse volume.

{{/se}}
{{#se regras}}
Regras da empresa (valem sobre qualquer hábito seu):
{{regras}}

{{/se}}
{{#se guiaDeTestes}}
Como testar nesta empresa: leia o guia em {{guiaDeTestes}}.
{{/se}}
{{#se semGuiaDeTestes}}
Como testar nesta empresa: ainda não há guia. Descubra lendo os scripts, a integração contínua e os testes de cada repositório.
{{/se}}
