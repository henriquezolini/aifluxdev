## Veredito

Não pode subir. Com o serviço de estoque parado, a venda espera 30 segundos e o balcão trava.

## Bloqueios

1. T-7: a tela espera a resposta do serviço de estoque antes de liberar o botão de fechar. Visto em `api/src/balcao/fechar.ts:140`.

## Ressalvas

- A hora do último saldo aparece sem o zero à esquerda: `9:05` em vez de `09:05`.

## Defeitos encontrados

| Defeito                              | Onde   | Criticidade |
| ------------------------------------ | ------ | ----------- |
| Venda trava sem o serviço de estoque | Balcão | Alta        |
| Hora sem o zero à esquerda           | Balcão | Baixa       |

## O que foi conferido e passou

- T-6: o saldo mudou em 0,6 s em outro navegador
- Permissão: usuário da loja Norte recebeu 404 ao pedir produto da loja Centro
- Migração aplicada e desfeita duas vezes

## O que não foi possível conferir

O teste com volume, porque depende da correção de T-7.

## Diferenças entre os documentos e o observado

O [plano](plano.md#o-que-nao-pode-quebrar) diz que a venda fecha sem o serviço de estoque. Não fecha.
