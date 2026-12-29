## Material que eu forneci
{{#cada itens}}
- {{titulo}}{{#se descricao}}: {{descricao}}{{/se}} ({{arquivo}}){{#se nova}} · NOVA, ainda não vista{{/se}}
  {{caminho}}
{{/cada}}
Abra cada arquivo pelo caminho. Imagem e PDF você abre e enxerga com a ferramenta de leitura; não trabalhe só pelo título.
{{#se haPlanilha}}
Planilha xlsx não abre direto: converta para CSV em uma pasta temporária e leia o CSV.
{{/se}}
{{#se haNovas}}
Há material novo desde a última vez: leia antes de continuar e diga, em uma linha, o que ele muda no plano ou na tarefa.
{{/se}}
