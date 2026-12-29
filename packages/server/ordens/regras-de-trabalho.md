## Regras de trabalho
- Respeite lint e build, e não acrescente biblioteca fora do plano.
- Git: só o que a tarefa pede. Sem push, tag, PR, merge ou rebase fora da fase de publicação. A exceção é trazer a principal para a branch, com git merge na máquina, quando a tarefa é essa. Os hooks de commit do repositório rodam sempre: sem --no-verify e sem --author.
- Nada novo fica ligado por padrão: com a configuração padrão, o sistema se comporta como hoje.
- Nada fora da máquina: não escreva em homologação nem em produção, e não use credencial real em teste. Nenhuma senha, token ou chave em documento, commit ou resposta.
- Não troque a branch de uma pasta que tem alteração fora de commit ou que outra conversa está usando: trabalhe em uma cópia (git worktree add) em {{copia}}.
- Dúvida que não bloqueia não para o trabalho: escolha a opção mais conservadora, registre com flux nota e siga.
