## Veredito

Pode subir com ressalvas. O bloqueio da rodada 1 foi corrigido e conferido no navegador.

## Bloqueios

Nenhum.

## Ressalvas

- A mensagem de saldo zerado tem um erro de acento. Registrada como B-1, não atrapalha a venda.

## Defeitos encontrados

| Defeito                                  | Onde   | Criticidade | Situação |
| ---------------------------------------- | ------ | ----------- | -------- |
| B-1: mensagem de saldo zerado sem acento | Balcão | Baixa       | Aberto   |

## O que foi conferido e passou

- T-7: com o serviço de estoque parado, a venda fechou em 1,2 s, três vezes seguidas
- T-6: o saldo mudou em 0,6 s em outro navegador
- T-8: 118 arquivos de teste, 956 testes, 0 falhas
- Teste com volume, com a [saída completa](saida-do-teste-de-carga.txt)

## O que não foi possível conferir

O comportamento com mais de 40 balcões abertos na mesma loja.

## Diferenças entre os documentos e o observado

Nenhuma. O [plano](plano.md#comportamento-da-tela) e a tela dizem a mesma coisa.
