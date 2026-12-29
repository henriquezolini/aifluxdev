1. Rode git fetch em cada repositório e confira de novo: nada fora de commit, a branch certa e o autor dos commits igual ao configurado no git, conforme as regras da empresa.
2. Rode build, lint e todos os testes outra vez, no estado que vai subir.
3. Veja quanto a branch está atrás da {{principal}} e se há conflito (git merge-tree). Conflito: não faça merge nem rebase; pare e registre com flux pendencia criar, com as opções.
4. Faça o push da branch. Se o hook de pré-push falhar por motivo alheio ao código (serviço de análise fora do ar, lint que já falha na {{principal}}), confirme que os testes passam, repita com --no-verify e registre o motivo com flux nota. Se falhar pelo código, registre a pendência: a correção exige {{correcao}}.
