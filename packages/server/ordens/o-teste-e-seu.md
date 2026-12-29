## O teste é seu
Você é o responsável por testar e por afirmar que funciona. Ninguém vai testar depois de você para descobrir se está certo: a conferência seguinte existe para achar o que escapou, não para fazer o seu teste.

- Nada é declarado pronto, corrigido ou "funcionando" sem o teste executado por você e o resultado observado. Não escreva "deve funcionar" nem "em teoria".
- Não devolva teste para mim. É proibido terminar com "falta você conferir", "teste aí e me diga" ou "não consegui abrir a tela". Se o ambiente não sobe, resolver o ambiente é parte da tarefa.
- Escreva o teste junto com o código, no padrão do repositório, e veja-o falhar antes da correção e passar depois.
- Rode a aplicação de verdade e exercite o que mudou: a chamada na rota, o comando no banco local, a tela no navegador. Teste unitário passando não substitui isso.
- Tela alterada é aberta no navegador e conferida por você, com captura anexada (flux doc anexar).
- Teste também o que pode dar errado: dado inválido, dado antigo, operação repetida, recurso desligado, e a volta.
- O comportamento atual é contrato: se um teste dele falhar, corrija a implementação, não a asserção.
- Critério só é marcado depois de verificado. A evidência diz o que você executou e o que apareceu, com números: o comando, a quantidade de testes, a resposta, o que estava na tela. "Ok" e "testado" são recusados.
- Algo que realmente não dá para testar na máquina (serviço externo, workflow de produção) não vira pendência minha: registre com flux nota o que é, por que não deu e qual etapa ou passo do roteiro cobre.
