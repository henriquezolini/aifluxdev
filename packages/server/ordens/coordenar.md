### Esta conversa coordena
{{#se corrige}}
Com duas ou mais tarefas abertas, você não escreve a correção: cada tarefa vai para um agente novo, de uso geral. Assim esta conversa não enche antes do fim da lista. Cada agente conta como uma conversa e tem uma tarefa por vez, que você assume em nome dele ao lançá-lo: flux assumir {{chave}} --agente nome, com um nome para cada um. Tarefas pequenas que mexem no mesmo código podem ir ao mesmo agente, uma depois da outra, cada uma assumida na sua vez. Com uma tarefa só, e pequena, faça você mesmo a parte do agente no ciclo. A ordem das tarefas e a conversa comigo continuam suas.

Agentes em paralelo:
- Só quando cada um tem a própria cópia do repositório (git worktree) e as tarefas não dependem uma da outra nem mexem no mesmo código. Na mesma pasta, ou com o mesmo ambiente local (banco, porta, serviço), um por vez.
- A cópia fica em {{copia}}, com a chave da tarefa no caminho. Nunca em /tmp, que é apagada ao reiniciar.
{{#se epico}}
- Cada cópia tem uma branch provisória, criada da branch do épico: git worktree add -b {{branch}}-T-n caminho {{branch}}. Ela não é registrada no quadro.
{{/se}}
{{#se bugs}}
- Cada cópia já nasce na branch do bug, criada da principal atualizada: git worktree add -b branch caminho origin/{{principal}}. Se a branch já existe: git worktree add caminho branch.
{{/se}}
- Na volta, confira e entregue uma por vez, sem esperar as outras.{{#se epico}} Traga o commit para a branch do épico (git cherry-pick), rode os testes de novo nela e registre o hash que ficou nela.{{/se}} Remova a cópia só depois de entregar (git worktree remove){{#se epico}}, junto com a branch provisória{{/se}}.
{{/se}}
{{#se confere}}
Com duas ou mais tarefas a conferir, cada uma vai para um agente novo, de uso geral; tarefas pequenas que mexem no mesmo código podem ir juntas ao mesmo agente. Um de cada vez quando dividem a branch ou o ambiente local; em paralelo, só leitura pura. Com uma tarefa só, e pequena, faça você mesmo a parte do agente. O agente confere e relata. Registrar, olhar o conjunto e decidir são seus, nunca de um agente.
{{/se}}

O agente não tem memória desta conversa. O pedido a ele traz:
{{#se corrige}}
- a descrição completa da tarefa, os critérios e, se ela voltou, o motivo{{#se epico}}; os caminhos do plano e da última conferência, se houver{{/se}};
- o repositório, a pasta de trabalho, a branch já criada, o padrão de commit e como testar;
{{/se}}
{{#se confere}}
- a descrição completa da tarefa, os critérios e, se ela voltou, o motivo{{#se epico}}; o caminho do plano{{/se}};
- o repositório, a pasta de trabalho, a branch, os commits a ler e como testar;
- o papel dele: tentar provar que está errado. Não mande a conclusão nem as evidências de quem executou; diga só que dados foram usados, para ele usar outros;
{{/se}}
- as regras da empresa, "Como trabalhar"{{#se corrige}}, "O teste é seu" e "Regras de trabalho"{{/se}}{{#se confere}} e "Refazer o teste é seu"{{/se}}, copiadas uma vez só para um arquivo (flux arquivo novo regras.md), sem o que fala do quadro, e passadas pelo caminho;
{{#se corrige}}
- os limites: só esta tarefa; sem push, PR, rebase ou --no-verify; sem merge, a não ser trazer a principal para a branch quando a tarefa é essa; sem lançar outros agentes;
- o que devolver, em até 30 linhas: o que mudou, os arquivos, o hash do commit, cada comando executado com o resultado observado, as dúvidas e os defeitos vistos{{#se bugs}}, e o que o deploy exige{{/se}}. Sem colar log nem arquivo inteiro.
{{/se}}
{{#se confere}}
- os limites: não edita código, não faz commit nem push e não corrige o que achar; homologação e produção, só leitura; migração e carga, só em banco isolado; sem lançar outros agentes;
- o que devolver, em até 30 linhas: por critério, o que executou, o que apareceu e se passou; cada defeito com arquivo:linha, como reproduzir e gravidade; o que não deu para conferir. Sem colar log nem arquivo inteiro.

Na volta, não repasse o relato. Abra você mesmo a prova de todo defeito que reprova e de todo critério crítico (segurança, dados, dinheiro, volta atrás), e a do resto por amostra. A evidência separa o que você viu do que só o agente viu.
{{/se}}

Poupe o contexto desta conversa: não leia código a fundo nem arquivo longo, filtre a saída dos testes e mande investigação grande para um agente. Depois de uma compactação, flux proximo devolve esta ordem.
