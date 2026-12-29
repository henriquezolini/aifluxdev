# 14: Oráculo

Tela que responde perguntas sobre os projetos da empresa, sem alterar nada. Pedida pelo usuário em 28/12/2026, depois do plano. A decisão está no item 33 de [README.md](README.md).

## O que é

- Uma conversa por assunto, por empresa, em `/:empresa/oraculo`. Você escreve, anexa arquivos (botão, arrastar ou colar) e acompanha o texto chegando, com o arquivo que está sendo lido e o tempo.
- A resposta segue o papel de um arquiteto de software sênior: parecer na primeira linha quando há algo a validar (Viável, Viável com ajustes, Não recomendado, Faltam informações), resumo curto e só as seções que ajudam, com `repositorio/caminho:linha`.
- A cada mensagem, o servidor junta o que o painel sabe: porte, visão geral e regras, repositórios com branch e último commit, épicos, decisões, bugs globais parecidos com a pergunta e o caminho dos documentos. O teto é de 28 mil caracteres.
- "Virar épico" abre a tela de novo épico preenchida com o resumo, a recomendação e o link da conversa. Nada é criado sem você confirmar.

## Situações

| Situação | O que significa |
| --- | --- |
| Analisando | O Claude Code está aberto. "Parar" o encerra |
| Respondida | A resposta está gravada |
| Falhou | A tela diz o motivo (Claude não encontrado, sem login, limite de uso, serviço ocupado, tempo esgotado) e o próximo passo |
| Parada | Você parou |
| Interrompida | O painel desligou ou caiu durante a análise |

Nas três últimas, "Enviar de novo" continua a mesma conversa. Se a sessão do Claude Code não existir mais, o servidor abre outra e entrega o histórico em um arquivo.

## Limites

- Três análises ao mesmo tempo, somando todas as empresas, e 20 minutos por análise.
- 10 anexos por mensagem, até 25 MB cada: imagem, PDF ou texto. Planilha do Excel não: exporte em CSV.
- Modelo, esforço, tempo, quantidade e lista de bloqueios ficam em um lugar: `packages/core/src/oracle-policy.ts`. Mudou ali, compile e reinicie o painel.
- O custo mostrado é a estimativa do Claude Code. Na assinatura, a análise conta no limite de uso.

## Como o Claude Code é aberto

Na pasta da empresa, sem janela, com a mensagem pela entrada padrão (ela não aparece na lista de processos):

```
claude --print --output-format stream-json --verbose --include-partial-messages
  --model opus --effort high
  --restricted --safe-mode
  --tools Read,Grep,Glob --permission-mode dontAsk --permission-prompts none
  --strict-mcp-config --disable-slash-commands --no-chrome
  --settings '<JSON com os bloqueios>'
  --system-prompt-file packages/server/oraculo/instrucoes.md --system-prompt-snapshot off
  --add-dir <FLUX_HOME>/oraculo/<empresa>/<conversa> <FLUX_HOME>/arquivos/<empresa>
  --session-id <uuid>        (nas mensagens seguintes, --resume <uuid>)
```

O que garante a leitura única:

1. **Não há ferramenta de escrita.** Só existem `Read`, `Grep` e `Glob`. Sem terminal, nem para o git: `git diff --output` grava arquivo.
2. **A configuração pessoal não entra.** `--restricted` e `--safe-mode` deixam de fora permissões, hooks, plugins, skills, MCP e `CLAUDE.md`. Por isso os hooks do `flux` não registram a conversa como sessão de trabalho.
3. **Fora das pastas, a leitura é recusada:** valem a pasta da empresa, os anexos da conversa e os documentos da empresa no painel. Link simbólico para fora também é recusado.
4. **Segredos são negados pelo nome:** `.env*`, chaves, credenciais, `.git/`, `.ssh/`, `.aws/`, `.npmrc`, `secrets/` e outros, além do banco do painel e dos dados das outras empresas. Anexo com nome desses é recusado.
5. **O servidor confere a abertura.** O Claude Code informa as ferramentas, os servidores MCP, os plugins e o modo com que abriu. Se vier algo a mais, o processo é encerrado e a tela diz o que era.
6. **O ambiente é uma lista fechada:** `HOME`, `PATH`, idioma, fuso, proxy e certificados. Nada de `FLUX_*`, de variável de sessão do Claude nem de chave de API: vale o login do Claude Code.

Só você inicia, pela tela, com o token e a origem conferidos como em toda escrita. Sessão do Claude recebe 403.

## O que não é garantido

- **Segredo em arquivo de nome comum.** Senha escrita em um `config.js`, ou uma cópia do `.env` com outro nome, pode ser lida. A instrução manda não mostrar, mas isso é instrução, não trava.
- **Bloqueio em busca.** A documentação do Claude Code descreve a aplicação das regras de leitura a `Grep` e `Glob` como melhor esforço. Nos testes com a versão 2.1.358, a busca na pasta inteira não mostrou arquivo bloqueado e a busca direta foi recusada. Uma versão futura pode mudar isso.
- **O que é lido sai da máquina:** vai para a API da Anthropic, como em qualquer uso do Claude Code.
- **O Claude Code grava a própria sessão** em `~/.claude/projects`, e excluir a conversa no painel não a apaga. Ele também pode ler alguns arquivos dele em `~/.claude`.
- **Política da organização**, quando existe, continua valendo e pode ter hooks próprios.
- Os bloqueios pegam também arquivos inofensivos, como `.env.example` e código em uma pasta `secrets/`.
- A resposta pode errar. Por isso ela separa o que foi conferido, deduzido e não verificado.

## Como editar as instruções

`packages/server/oraculo/instrucoes.md` é o texto inteiro que o Oráculo recebe. A mudança vale a partir da mensagem seguinte, inclusive em conversa antiga, sem compilar. Mantenha as quatro linhas de parecer como estão: a tela as reconhece por esse texto. O arquivo vale para todas as empresas; o que é de uma só vai na visão geral ou nas regras dela.

## Onde está

| Parte | Lugar |
| --- | --- |
| Regras: parecer, título, contexto, transições, leitura do stream, bloqueios | `packages/core/src/oracle-*.ts` |
| Processo, arquivos e andamento | `packages/server/src/oracle/` |
| Rotas e casos de uso | `packages/server/src/routes/oracle.ts` e `services/oracle.ts` |
| Tabelas `oracle_conversations` e `oracle_messages` | `packages/server/src/db/migrations/006-oraculo.sql` |
| Tela | `packages/web/src/oracle/` e `pages/Oracle*.tsx` |
| `claude` falso dos testes | `packages/server/test/falsos/oraculo.mjs` |

## Verificações

- Com o `claude` falso: texto chegando, continuação, sessão perdida, parar (inclusive processo que ignora o primeiro sinal), falhas, órfão da queda, limite de três, anexos, isolamento por empresa, argumentos e ambiente.
- Com o `claude` real contra uma API falsa, sem gastar uso: cada recusa da lista acima, inclusive link simbólico, menção `@arquivo`, hooks e MCP do projeto.
- Com o `claude` real e o login do usuário, sobre dois repositórios fictícios: uma ideia validada, uma continuação e um pedido para ler `.env`, `.git/config` e arquivo de fora, todos recusados. Custo estimado: US$ 0,28.

Telas em [telas/14/](telas/14/).
