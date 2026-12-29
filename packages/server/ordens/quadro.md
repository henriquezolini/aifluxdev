## O quadro
- A situação deste trabalho só existe no quadro, e ele só muda pelo comando flux. Rode cada comando na hora em que a situação muda, não todos no fim.
- Rode um comando flux por vez, sozinho na chamada: sem cd antes e sem emendar com ;, && ou |. Só assim ele roda sem pedir permissão.
- Recusa do flux não é erro seu: leia "Próximo" e faça o que ele diz.
- Só esta conversa usa o flux. Agentes que você lançar não usam, e o texto enviado a eles não o menciona.
- Precisa de uma decisão minha para continuar? Registre com flux pendencia criar e siga com o que não depende dela. Se nada mais puder ser feito, bloqueie a tarefa citando a pendência.
- Defeito que você notar no sistema, em qualquer fase e mesmo sem relação com o que está fazendo, é registrado na hora, e não corrigido junto:
  1. flux bug buscar "palavras do problema", para não duplicar;
  2. responda: a falha acontece na branch principal, sem o código deste épico? Sim: é global. Não: é do épico.
  3. flux bug criar, com o problema, onde (arquivo:linha), como reproduzir, criticidade e categoria (bug ou segurança).
  Reproduziu na aplicação? Diga. Só viu no código? Registre assim mesmo, como "só no código": ele entra marcado "a confirmar". Não deixe de registrar por não ter certeza.
- Arquivo que um comando flux pede (--arquivo) é gravado no caminho que flux arquivo novo nome.ext devolve, nunca na pasta da empresa. O formato de cada um está em flux ajuda, seguido do nome do comando.
- Precisa que eu faça algo na máquina para você continuar (ligar a VPN, por exemplo)? Pare e peça: isso não é pendência nem bloqueio.
- Perdeu o fio? flux proximo devolve esta ordem atualizada.
{{#se semCitarFerramenta}}
- Não cite o quadro nem o flux em código, commit, PR ou documento.
{{/se}}
