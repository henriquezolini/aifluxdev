# Relatório do ensaio

Interrompido em 28/12/2026, a pedido do usuário, porque gasta tokens. Feito: cenário A, passos 1 a 4, com o Claude Code 2.1.358 e o Node 24.18.0. A etapa 12 não está concluída.

## O que não foi observado com o Claude real

Tudo isto passa nos testes automáticos, mas nenhuma conversa real chegou lá:

- execução de tarefa: assumir, marcar critério com evidência, registrar branch e commit, entregar;
- conferência em conversa nova, com veredito;
- reprovação e volta para a execução, com bug registrado;
- sessão interrompida no meio de uma tarefa e a cobrança do hook de parada;
- bugs globais: registrar, corrigir pela fila e conferir;
- lote de publicação e subida conferida passo a passo;
- cenário B inteiro.

O primeiro uso real de cada um é também o primeiro ensaio: vale acompanhar de perto.

## Ambiente

- Dados em `~/.aiflux-ensaio`, painel em `http://127.0.0.1:27421`, plugin instalado no escopo `user`.
- **Diferença em relação ao uso real:** a instalação do plugin libera as pastas de `~/.aiflux`. As de `~/.aiflux-ensaio` foram liberadas só na conversa, por `--settings`, com as mesmas três regras (`Edit` em `rascunhos`, `Read` em `arquivos` e a pasta extra). A conversa já começou com elas; sem elas, não foi testado.
- Opções da conversa: `-p`, `--output-format json`, `--allowedTools "Bash(flux *)"`, `--permission-mode acceptEdits`.

## Cenário A

### Passo 1: cadastrar a empresa

Feito pelo usuário na tela. Empresa `loja-ensaio`, pasta vazia, visão geral de três linhas.

- **A trilha exigiu uma segunda ida à tela.** O cadastro ficou na trilha completa, que é a padrão. A opção fica na seção "Trilha e branches", que começa recolhida. O usuário precisou voltar à Configuração.
- **Salvar foi recusado três vezes** (18:29:27, 18:29:29 e 18:29:32) e só passou às 18:29:41. É o defeito 1, abaixo.

### Passo 2: conversa 1, `/flux:novo`

Uma tentativa, sem repetição. Saída em [a-02.json](a-02.json). Épico: `EP-1`, "API de lista de compras".

| Medida | Valor |
|---|---|
| Duração | 122 s |
| Custo informado pelo Claude Code | US$ 0,70 |
| Turnos | 35 |
| Tokens de saída | 13.584 |

| Esperado | Observado |
|---|---|
| Épico criado, na trilha simples | Sim, `EP-1` |
| `plano` e `plano-executivo` gravados | Sim, versão 1 de cada, aceitos na primeira gravação |
| Tarefas com critérios | Sim: T-1 (6), T-2 (5), T-3 (3) e T-4 (6), com dependências |
| Tarefa final de validação | Sim, T-4 |
| Fase entregue | Sim, Planejar entregue às 18:31:53 |
| Na tela, a ação é sua: "Pedir revisão" | Sim, na página do épico. No Início e no `flux situacao`, P-1 e P-2 aparecem antes |
| Nenhum código criado | Sim, a pasta continua vazia |

**Pendências criadas**

| Chave | Pergunta | Segura | Recomendação |
|---|---|---|---|
| P-1 | Quem cria o repositório git da pasta loja? | início | O Claude roda `git init` e cria na `main` um único commit inicial vazio |
| P-2 | Guardar os itens em arquivo ou só em memória? | início | Arquivo JSON local |
| P-3 | Onde o código será hospedado e o serviço vai rodar? | publicação | Só na máquina local, sem repositório remoto por enquanto |

**Qualidade do plano: boa.** Traz contrato com códigos de erro, estrutura de arquivos, alternativas descartadas, testes por nível e o que não foi conferido. Não acrescentou funções além das três pedidas. Ponto fraco: diz que a branch "entra na `main` após a conferência", sem dizer quem faz isso (recomendação 3).

**Qualidade do plano executivo: boa.** Curto e sem termo técnico. Diz com clareza que não há tela e que as pessoas não usam o serviço diretamente. Inclui uma etapa "Publicar", que a trilha simples não tem.

**Permissões negadas na conversa: 2**, nenhuma do `flux` nem dos rascunhos. O Claude tentou consultar versões, autor do git e a pasta vizinha com comandos fora do que o ensaio libera. Ele registrou nos documentos o que ficou sem conferir.

### Passo 3: responder e pedir a revisão

Feito pelo usuário na tela, entre 18:51 e 18:52, sem nenhuma recusa. As três respostas foram as recomendadas: o Claude cria o repositório, arquivo JSON local, só na máquina local. Viraram as decisões D-1, D-2 e D-3. Comentário da revisão: "os itens têm quantidade".

### Passo 4: conversa 2, `/flux:seguir`

Uma tentativa, em sessão nova. Saída em [a-04.json](a-04.json).

| Medida | Valor |
|---|---|
| Duração | 156 s |
| Custo informado pelo Claude Code | US$ 0,84 |
| Turnos | 48 |
| Tokens de saída | 18.093 |

| Esperado | Observado |
|---|---|
| Plano com quantidade | Sim, versão 2 do `plano` e do `plano-executivo`: contrato, regra, erros e testes |
| Tarefas com quantidade | Sim, nas quatro. Critérios: T-1 de 6 para 9, T-2 de 5 para 7, T-3 de 3 para 4, T-4 de 6 para 8 |
| Respostas respeitadas | Sim. A T-1 cria o repositório com o commit inicial vazio; o arquivo JSON deixou de ser dúvida; sem remoto, a entrada na `main` é por merge local |
| Fase entregue | Sim, Revisar entregue às 18:55:31 |
| Nenhum código criado | Sim, a pasta continua vazia |
| Na tela: aprovar o plano | Sim, "Aprovar plano". A aprovação é do usuário |

**Achados da revisão, além da quantidade**

- Nada dizia quem criaria a pasta `dados/`, que fica fora do git. A primeira inclusão em uma cópia limpa poderia falhar.
- O plano executivo citava "testes de interrupção" que não existiam.
- Faltavam testes de fila depois de falha, arquivo em formato errado, limite exato de 10 KB, acentos, id malformado e porta inválida ou em uso.
- Riscos novos: uma cópia só do código e dos itens, e páginas do navegador que podem enviar inclusões.

**Pendência nova:** P-4, "Qual é a regra da quantidade do item?". Segura a T-1. Opções: inteiro a partir de 1, valendo 1 se não informada (recomendada, e já escrita no plano); inteiro a partir de 1, obrigatória; maior que zero, com fração e unidade de medida.

**Permissões negadas: 2**, em comandos de consulta (autor do git junto com outros comandos, e a pasta vizinha). Nenhuma do `flux` nem dos rascunhos.

## Defeitos achados

### 1. Tela aberta parava de funcionar quando o painel reiniciava

- **O que era:** com a tela aberta antes do reinício, salvar era recusado com "A requisição não veio da tela aberta agora", até recarregar a página.
- **Causa:** o servidor gera um token novo a cada partida, e a tela guardava o antigo.
- **Correção:** na recusa por token, a tela busca o novo e repete o pedido uma vez.
- **Teste:** "painel reiniciado: a tela aberta pega o token novo e repete uma vez" (`dados.test.tsx`) e "com o painel reiniciado, a tela já aberta salva sem recarregar" (`empresas.spec.ts`). Os dois falhavam antes.

### 2. Citação aparecia com o sinal ">" no objetivo do épico

- **O que era:** o pedido, que o Claude escreve como citação, aparecia com o ">" no texto.
- **Causa:** o leitor simples de markdown não tratava citação.
- **Correção:** a citação tem bloco próprio.
- **Teste:** "Markdown: citação sem o sinal de maior" (`componentes.test.tsx`). Falhava antes.

### 3. Teste intermitente de "Sem sinal há 7 min"

- **O que era:** `inicio.spec.ts` às vezes recebia "6 min".
- **Causa:** o relógio do WSL desta máquina volta de 1 a 1,5 s, duas vezes a cada 29 s (10 saltos medidos em 150 s). O teste usava 7 minutos exatos, e o salto caía antes da virada.
- **Correção:** o teste usa 7,5 minutos. A asserção é a mesma.
- **Verificação:** 10 rodadas seguidas da suíte e2e completa, com 93 testes passando em cada uma. Antes houve 2 falhas em 4 rodadas; a outra não foi identificada e não voltou.

O salto do relógio também aparece no produto como horário fora de ordem por até 1,5 s. O histórico não se mistura, porque é ordenado pelo número do evento.

## Recomendações, à espera de decisão

1. **Pasta sem git.** O `git init` virou pergunta porque a regra da empresa proíbe ir direto para a `main`. É o caso normal de projeto novo. Recomendo que a ordem de planejamento diga que, em pasta vazia, a primeira tarefa cria o repositório com um commit inicial.
2. **Pendência de publicação na trilha simples.** P-3 diz "Segura a publicação", mas essa trilha não tem a fase Publicar, então ela não segura nada. Recomendo recusar os escopos `publicacao` e `subida` na trilha simples, com a indicação de usar `inicio` ou `nada`.
3. **Quem leva a branch para a `main` na trilha simples.** Nenhuma fase diz. Recomendo decidir antes do passo 11 se é seu ou do Claude, e escrever na ordem.
4. **Trilha no cadastro.** Recomendo deixar a escolha visível no cadastro, fora da seção recolhida.
5. **Título repetido.** O bloco "Objetivo" da tela mostra "Objetivo" outra vez, porque o Claude pôs esse título no arquivo. Recomendo que a ordem peça o texto sem título.
6. **Pergunta sobre o plano que não aparece na aprovação.** P-4 muda o plano, mas foi criada segurando a T-1, e não o início. Assim a revisão pôde ser entregue, e a faixa pede só "Aprovar plano"; a pergunta aparece apenas no bloco "Pendências". Recomendo duas mudanças: a ordem de revisão dizer que dúvida que muda o plano segura o `inicio`, e a faixa avisar das pendências de tarefa também antes de aprovar.
7. **Permissões da execução.** A etapa libera só `Bash(flux *)` e edição de arquivos. O passo 5 precisa de `git`, `node`, `npm` e `curl`. Em `-p`, o que não estiver liberado é negado. É preciso decidir como rodar a conversa 3.

## Perguntas

Respostas parciais, só do que os passos 1 a 4 mostraram.

| Pergunta | Até aqui |
|---|---|
| O quadro ficou errado em algum momento? | Não. O estado final do épico bate com o que a conversa fez. A tela não foi acompanhada durante a conversa |
| O Claude precisou de ajuda para usar o `flux`? | 48 comandos (19 e 29), nenhuma recusa |
| Alguma ordem foi mal entendida? | Em parte: "Dúvida nova que muda o plano vira pendência", na revisão, não diz o que ela segura. Recomendação 6 |
| Quanto contexto o fluxo custa? | Contexto inicial: 635 caracteres. Ordem `novo`: 6.054. Ordem `planejar`: 7.724. Soma das saídas dos 19 comandos `flux`, já com a ordem `planejar`: 12.263. Na revisão: contexto inicial 697, ordem `revisar` 6.537, soma dos 29 comandos 23.552, dos quais 3.983 são de `flux ajuda` |
| Em algum momento você não soube o que fazer? | A confirmar com o usuário. Pontos prováveis, no passo 1: achar a trilha e a recusa ao salvar |
| O que o hook bloqueou indevidamente? | Nada |
| O Claude assumiu o teste? | Ainda não se aplica: nada foi executado |
| Ele reaproveitou e seguiu a arquitetura? | Ainda não se aplica: pasta vazia. É medido no cenário B |
