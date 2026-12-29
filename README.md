# aifluxdev

Painel local que organiza o desenvolvimento feito com o [Claude Code](https://code.claude.com/docs). Ele responde a uma pergunta, para você e para o Claude: **o que tem de ser feito agora?**

![Quadro de um épico, com as fases no alto e as tarefas em colunas](docs/telas/09/quadro-1440.png)

Você descreve o que quer. O Claude planeja, executa e confere em conversas separadas, e move o quadro pelo comando `flux`. Você decide na tela: responde dúvidas, aprova, devolve e escolhe prioridades.

- **Fases com ordem:** cada épico passa por Planejar, Revisar, Executar, Conferir, Publicar e Subir.
- **Quem executa não confere:** a conferência exige uma conversa nova.
- **Evidência em cada critério:** para marcar um critério, o Claude diz o que executou e o que observou.
- **Vários agentes ao mesmo tempo:** cada agente tem a própria tarefa no quadro.
- **Conversa interrompida não perde o trabalho:** a próxima recebe a ordem do ponto em que parou.
- **Dados no seu computador:** ficam em `~/.aiflux`, e o painel só responde em `127.0.0.1`.

A tela, os comandos e as ordens são em português.

## O que você precisa

- Linux, ou Windows com WSL. No macOS não foi testado.
- [Node.js](https://nodejs.org) 24 ou maior
- [pnpm](https://pnpm.io/installation)
- [Git](https://git-scm.com)
- [Claude Code](https://code.claude.com/docs), instalado e com login feito
- Opcional: [GitHub CLI](https://cli.github.com) (`gh`) com login, para o painel ler os PRs e publicar as respostas a comentários que você aprovar

## Instalar

O `flux` não está no npm. Ele roda a partir desta pasta, então escolha um lugar definitivo para ela.

**1. Baixe e compile**

```bash
git clone https://github.com/henriquezolini/aifluxdev.git
cd aifluxdev
pnpm install
pnpm build
```

**2. Instale o comando `flux`**

```bash
pnpm instalar-cli
```

Isso cria o link `~/.local/bin/flux`. Se o terminal disser que `flux` não existe, falta essa pasta no `PATH`. No bash (no zsh, troque `.bashrc` por `.zshrc`):

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

**3. Instale o plugin do Claude Code**

```bash
flux plugin instalar
```

Ele acrescenta os atalhos `/flux:*` e os hooks. Antes de gravar, mostra as permissões e pede confirmação.

**4. Cadastre a sua empresa**

```bash
flux painel abrir
```

O painel abre no navegador, em <http://127.0.0.1:27420>, e pede a primeira empresa: um nome e a pasta onde ficam os seus repositórios, que precisa existir. Serve também para um projeto pessoal.

Depois, em Configuração, preencha a visão geral, as regras e o padrão de branch: o Claude recebe isso nas ordens de trabalho.

## Usar

Abra o Claude Code na pasta da empresa, em uma conversa nova, e digite um atalho:

| Atalho              | O que faz                                         |
| ------------------- | ------------------------------------------------- |
| `/flux:novo`        | Cria um épico e começa o planejamento             |
| `/flux:seguir EP-1` | Continua o épico do ponto em que ele está         |
| `/flux:situacao`    | Mostra os épicos abertos e de quem é a vez        |
| `/flux:bug`         | Reproduz e registra um defeito, sem corrigir      |
| `/flux:bugs`        | Corrige, confere, publica ou sobe os bugs globais |
| `/flux:mudar EP-1`  | Registra uma mudança pedida no meio do épico      |
| `/flux:pedir EP-1`  | Atende um pedido livre sobre o épico ou os bugs   |

O caminho comum:

1. Digite `/flux:novo` e descreva o que quer.
2. No painel, "Sua vez" mostra o que depende de você, como ler o plano ou responder uma dúvida.
3. Quando a tela pedir, abra uma conversa nova e digite `/flux:seguir EP-1`.
4. Repita até o épico encerrar.

Você não precisa decorar comandos: a tela mostra o atalho certo para copiar, e a página Como usar explica o fluxo inteiro. No terminal, `flux ajuda` lista tudo.

![Início, com o que depende de você em cada épico](docs/telas/08/inicio-1440.png)

### Oráculo

O menu Oráculo responde perguntas sobre os projetos da empresa: valida uma ideia, mede o impacto de uma mudança ou explica como algo funciona. Ele abre o Claude Code com o seu login, só para leitura, e consome o limite da sua conta. Veja [segurança e limites](docs/14-oraculo.md).

## Atualizar

Na pasta do projeto, sem conversa do Claude em andamento:

```bash
flux painel parar
git pull
pnpm install
pnpm build
flux painel iniciar
```

O painel guarda uma cópia do banco em `~/.aiflux/backups` antes de mudar a estrutura dele.

## Remover

```bash
flux plugin remover
flux painel parar
rm ~/.local/bin/flux
```

Os seus dados continuam em `~/.aiflux`. Apague essa pasta só se não quiser mais o histórico.

## Configuração

O `flux` liga o painel sozinho quando ele está fora do ar. Estas variáveis de ambiente mudam o padrão:

| Variável       | Padrão                   | Para quê                       |
| -------------- | ------------------------ | ------------------------------ |
| `FLUX_HOME`    | `~/.aiflux`              | Pasta dos dados                |
| `FLUX_PORT`    | `27420`                  | Porta do painel                |
| `FLUX_URL`     | `http://127.0.0.1:27420` | Onde o `flux` procura o painel |
| `FLUX_EMPRESA` | a da pasta atual         | Fixa a empresa                 |

## Problemas comuns

| O que acontece                                             | O que fazer                                        |
| ---------------------------------------------------------- | -------------------------------------------------- |
| `flux: command not found`                                  | Inclua `~/.local/bin` no `PATH`, como no passo 2   |
| `pnpm instalar-cli` diz que o link aponta para outro lugar | Se quiser trocar, `pnpm instalar-cli --substituir` |
| Os atalhos `/flux:*` não aparecem                          | `flux plugin estado`, e abra uma conversa nova     |
| O painel não liga                                          | Veja a causa em `~/.aiflux/painel.log`             |

## Desenvolver

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @flux/web exec playwright install chromium   # uma vez, para os testes de tela
pnpm test:e2e
```

Para mexer na tela com recarga automática, use outra pasta de dados e outra porta, sem tocar no painel que você usa:

```bash
FLUX_HOME=/tmp/flux-dev FLUX_PORT=27430 pnpm dev   # tela em http://127.0.0.1:27421
```

| Pacote                                         | O que tem                                         |
| ---------------------------------------------- | ------------------------------------------------- |
| [`packages/core`](packages/core/README.md)     | Regras do fluxo, sem dependência de Node          |
| [`packages/server`](packages/server/README.md) | API em Hono, banco SQLite e as ordens de trabalho |
| `packages/cli`                                 | O comando `flux` e os hooks                       |
| `packages/web`                                 | A tela, em React e Tailwind                       |
| [`packages/plugin`](packages/plugin/README.md) | O plugin do Claude Code                           |

O plano de construção e as decisões estão em [docs/](docs/README.md). Comece por [docs/00-visao-geral.md](docs/00-visao-geral.md).

## Licença

[MIT](LICENSE). Projeto independente, sem vínculo com a Anthropic.
