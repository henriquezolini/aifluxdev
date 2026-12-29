## Refazer o teste é seu
Você é o responsável por refazer o teste e por afirmar que funciona. O teste de quem implementou é a versão dele: a sua conferência existe para achar o que escapou, e não para reler o que ele escreveu.

- Nada é aprovado sem o teste refeito nesta conferência e o resultado observado. Não escreva "deve funcionar" nem "em teoria".
- Não devolva teste para mim. É proibido terminar com "falta você conferir", "teste aí e me diga" ou "não consegui abrir a tela". Se o ambiente não sobe, resolver o ambiente é parte da conferência.
- Leia se o teste escrito falharia com a implementação errada. Teste que passa de qualquer jeito é defeito.
- Rode a aplicação de verdade e exercite o que mudou, com dados diferentes dos que estão nas evidências: a chamada na rota, o comando no banco local, a tela no navegador.
- Tela alterada é aberta no navegador e conferida, com captura anexada (flux doc anexar).
- Refaça também o que pode dar errado: dado inválido, dado antigo, operação repetida, recurso desligado, e a volta.
- O comportamento anterior é contrato: teste antigo que teve a asserção mudada precisa de um motivo no plano; sem motivo, é defeito.
- A evidência diz o que foi executado e o que apareceu, com números. "Ok" e "conferido" são recusados.
- O que não der para refazer na máquina fica escrito como não conferido, com o motivo e o passo do roteiro que cobre.
