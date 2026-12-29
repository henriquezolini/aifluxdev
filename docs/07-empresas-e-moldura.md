# Etapa 07: empresas, design system e moldura

## Objetivo

Ao fim desta etapa a tela tem identidade visual definida, os componentes de base, a navegação entre empresas e áreas, e o cadastro completo da empresa. As páginas de conteúdo (início, épico, quadro, documentos, bugs) existem como rotas vazias, com a moldura pronta.

## Antes de começar

- Etapas 01 a 06 marcadas. O painel sobe com `pnpm painel`.
- **Invocar a skill `frontend-design:frontend-design`** antes de escrever qualquer componente e seguir o que ela orienta para definir a direção visual. Esta etapa fixa a direção; as etapas 08 a 11 a seguem.
- Conferir a documentação do Tailwind CSS 4 instalado (configuração por CSS, `@theme`), do React Router e do TanStack Query nas versões instaladas.

## Direção de experiência (é requisito, não sugestão)

A tentativa anterior falhou em clareza. Estas regras valem para todas as telas:

1. **Cada tela responde primeiro "o que eu faço agora?".** A ação que é sua fica no topo, com um único botão principal por tela.
2. **De quem é a vez tem sempre a mesma cara:** você, Claude trabalhando, Claude parado. Cor, ícone e texto juntos; cor nunca sozinha.
3. **Você nunca move cartão.** Não existe arrastar, nem menu de trocar status. Suas ações são: aprovar, devolver, descartar, responder pendência, marcar "corrigir agora", marcar passo de subida feito, encerrar.
4. **Quando a vez é do Claude e ele está parado, a tela mostra o atalho a digitar** (por exemplo `/flux:seguir EP-12`), em fonte monoespaçada, com um botão pequeno de copiar essa única linha, e diz se precisa ser conversa nova.
5. **Fase e status nunca se misturam.** Fase aparece no trilho do épico; status, nas colunas do quadro.
6. **Densidade de ferramenta de trabalho:** muita informação legível, pouco enfeite. Sem ilustração decorativa, sem gradiente de fundo, sem cartão dentro de cartão.
7. **Movimento só para mudança real:** o item que mudou por evento em tempo real é destacado por 2 s. Respeitar `prefers-reduced-motion`.
8. **Texto em português direto**, sem caixa alta em rótulo, datas como `28/12/2026 14:30` e tempos relativos ("há 4 min").
9. **Acessível:** tudo operável por teclado, foco visível, contraste AA, `aria-live` para mudanças em tempo real.
10. **Tema claro apenas** nesta versão. As cores ficam em tokens, para o tema escuro entrar depois sem tocar em componente (seção 9 do 00).

## O que construir

Dependências novas em `@flux/web`: `react-router`, `@tanstack/react-query`, `lucide-react` (ícones). Nenhuma biblioteca de componentes.

### 1. Fundamentos (`src/styles/`, `src/ui/`)

- `tokens.css` com `@theme`: cores semânticas (`surface`, `surface-raised`, `border`, `text`, `text-muted`, `accent`), cores de ator (`actor-you`, `actor-claude-working`, `actor-claude-idle`), cores de status (uma por coluna do quadro), cores de criticidade (4), `danger`, `success`; escala tipográfica; raios; sombras. Nenhum valor de cor solto em componente: só token.
- Tipografia: uma família para interface e uma monoespaçada para chaves, branches, commits e atalhos, servidas localmente (`@fontsource`), escolhidas com a skill de frontend.
- Componentes de base em `src/ui/`, cada um com estados de foco, desabilitado e carregando: `Button` (principal, secundário, perigo, discreto), `Badge`, `ActorBadge`, `SituationBadge`, `CriticalityBadge`, `Key` (chave monoespaçada clicável), `Dialog` (foco preso, `Esc` fecha), `Drawer` (lateral, usado na etapa 09), `Tabs`, `Field`/`Input`/`Textarea`/`Select`, `Tooltip`, `EmptyState`, `Skeleton`, `Toast`, `CommandLine` (a linha do atalho com copiar), `RelativeTime`. O texto em markdown usa `FormattedText`, de `src/documents/` (decisão 30).
- Página `/_ui` (só em desenvolvimento) mostrando todos os componentes nos dois temas. É a referência visual das etapas seguintes.

### 2. Dados (`src/api/`)

- `client.ts`: `fetch` com `X-Flux-Actor: voce` e `X-Flux-Token` lido de `window.__FLUX__`, injetado pelo servidor no `index.html`.
- Erro da API (`{ code, message, next }`) vira `Toast` com `message` e `next`.
- `useLive(empresa)`: uma conexão SSE por aba; a cada evento, invalida as consultas do TanStack Query ligadas ao épico ou à tarefa. Indicador discreto "ao vivo" / "reconectando" na moldura.
- Tipos importados de `@flux/core`. Nenhum tipo de entidade redeclarado na tela.

### 3. Moldura (`src/shell/`)

- Barra lateral: seletor de empresa no topo; **Início**; **Épicos** (lista dos abertos, cada um com o ponto colorido da vez); **Bugs globais** (com a contagem de abertos); **Documentos da empresa**; **Configuração**; e, no rodapé, **Como usar**. Recolhível; em tela estreita vira gaveta.
- Cabeçalho da página: título, caminho (empresa › épico) e indicador ao vivo.
- Busca rápida (`Ctrl+K`): adiada (seção 9 do 00). Os testes e trechos desta etapa que a citam são pulados.
- Rotas: `/` (redireciona para a última empresa, ou para criar a primeira), `/:empresa`, `/:empresa/epicos/:epico` (com `?aba=`), `/:empresa/bugs`, `/:empresa/documentos`, `/:empresa/configuracao`, `/empresas/nova`, `/como-usar`.

### 4. Empresas

**Criar (`/empresas/nova`)**, em um passo só, com explicação curta de cada campo:

| Campo | Regra |
|---|---|
| Nome | Obrigatório. Gera o identificador (minúsculas, hífens), mostrado e fixo depois de criado |
| Pasta no WSL | Obrigatória. Validada pelo servidor: existe e é pasta. Mostra o que foi achado: "vazia", "1 repositório", "34 repositórios" |
| Visão geral | Markdown. O que a empresa faz, os sistemas, quem usa. Entra em toda ordem de trabalho |
| Porte e escala | Texto curto. Exemplo no campo: "cerca de 1.500 clientes e 1.000.000 de registros principais" |
| Regras | Markdown. Autoria, git, produção, padrões. Vem preenchido com um modelo neutro editável |
| Trilha padrão | Completa (com PR e deploy) ou simples |
| Branch principal padrão | `main` |
| Padrão de branch de épico | Vem com `{tipo}/{codigo}-{slug}`. Mostra ao lado um exemplo montado ("feat/TS-0000-avisos-por-central") que muda enquanto você digita |
| Padrão de branch de bug | Vem com `hotfix/{slug}` |
| Padrão de commit | Texto curto: formato e tipos aceitos. Vem com `tipo(codigo): assunto` |
| Padrão de PR | Lista editável das seções obrigatórias (acrescentar, remover, reordenar com botões de subir e descer), a orientação de cada uma e os termos proibidos. Vem preenchido com o padrão da etapa 02. Uma pré-visualização mostra o esqueleto de PR resultante |
| Não citar a ferramenta em código, commit e PR | Ligado por padrão |
| Conta do GitHub | Com qual conta do `gh` o painel lê os PRs e publica as respostas aprovadas. Lista as contas com login na máquina; vazio usa a ativa. Só em Configuração |
| Exigir código da tarefa em bug global | Desligado por padrão. Ligado, um bug global só é assumido com o código preenchido (o número dele no Jira) |

Ao criar: o servidor cria o `EP-0` e os documentos da empresa `visao-geral`, `regras` e `guia-testes` (este a partir de um modelo com as seções: Ambiente local, Como rodar os testes de cada repositório, Navegador, Dados de teste, Armadilhas conhecidas).

**Configuração (`/:empresa/configuracao`)**: os mesmos campos; a lista de repositórios encontrados (nome, branch atual), só leitura; se o `gh` está instalado e autenticado ("o estado dos PRs é lido do GitHub" ou "atualização manual"); o estado do plugin do Claude Code (`flux plugin estado`) com a instrução de instalação; e "Arquivar empresa" (some das listas; os dados ficam).

**Documentos da empresa (`/:empresa/documentos`)**: os três documentos, lidos com o componente `Markdown`. Visão geral e regras são editáveis por você aqui (área de texto com pré-visualização); o guia de testes é mantido pelo Claude e só lido.

### 5. Como usar (`/como-usar`)

Página fixa de referência, aberta pela barra lateral e pela tecla `?`. Responde "qual comando eu uso e quando", sem sair do painel.

**Fonte única.** O catálogo fica em `packages/core/src/reference.ts`: uma lista de atalhos e uma de comandos, cada item com `name`, `usage`, `summary` (uma frase), `when` (quando usar), `example` e `audience` (`voce` ou `claude`). A página, o `flux ajuda` e as skills do plugin usam esse catálogo; nada é escrito duas vezes. O catálogo já existe desde a etapa 04, e a CLI e as skills já saem dele: aqui ele só é lido.

Três seções, nesta ordem:

1. **Os atalhos que você digita no Claude Code.** Um cartão por atalho, com o `CommandLine` do exemplo e copiar:

   | Atalho | Quando usar |
   |---|---|
   | `/flux:novo <o que você quer>` | Começar um épico só com texto, ou citando arquivos com `@`. Com telas e documentos para enviar, use "Novo épico" no painel e depois `/flux:seguir` |
   | `/flux:seguir [EP-n]` | Sempre que a vez for do Claude. Ele recebe a ordem de trabalho do momento |
   | `/flux:situacao [EP-n]` | Perguntar onde as coisas estão, sem trabalhar |
   | `/flux:bug <descrição>` | Registrar um defeito que você achou |
   | `/flux:bugs [B-n ...]` | Corrigir os bugs globais marcados "corrigir agora", ou os citados. Com `conferir` ou `publicar` na frente, faz essas etapas |
   | `/flux:mudar EP-n <o que mudar>` | Pedir alteração, decisão ou tarefa nova fora das fases |
   | `/flux:pedir S-n` ou `/flux:pedir EP-n <o que você quer>`, com `bugs` no lugar da chave para os bugs globais | Uma revisão, uma dúvida ou qualquer pedido que não é de uma fase |
   | `/flux:planejar`, `:revisar`, `:executar`, `:conferir`, `:publicar`, `:subir` | Forçar uma fase específica. No dia a dia, `/flux:seguir` basta |

   Acima dos cartões, três linhas: abrir o Claude Code na pasta da empresa; digitar o atalho; para conferir, sempre conversa nova.

2. **Quem faz o quê.** Duas colunas curtas: "Você, na tela" (aprovar, devolver, descartar, responder pendência, priorizar bug, marcar passo de subida, encerrar) e "O Claude, pelo `flux`" (criar tarefas, assumir, marcar critérios, entregar, bloquear, conferir, registrar bug e PR). Uma frase embaixo: você não digita comandos `flux`; eles estão aqui só para consulta.

3. **Comandos `flux` (consulta).** Recolhida por padrão. Os comandos com `audience = claude`, agrupados como na etapa 04 (ler, planejar, executar, conferir, documentos, sistema), com uso e uma frase. Busca por texto no topo da seção.

**O caminho de um épico**, no topo da página, antes das três seções: uma lista ordenada, gerada de `PHASES_COMPLETA`, `PHASES_SIMPLES` e da tabela de `nextAction` (nada escrito à mão), com um item por passo: quem age, o atalho ou o botão com o mesmo texto da tela, e "conversa nova" na conferência. A volta da reprovação e a volta da regra 18a ("Voltar para execução") aparecem em uma linha cada. Seletor "trilha completa / trilha simples". Abaixo, duas listas menores: o ciclo de uma tarefa pelas colunas do quadro, dizendo quem move e com qual comando, e o do bug global. O diagrama desenhado em SVG ficou adiado (seção 9 do 00).

No rodapé da página, o bloco **Limites**, com o que o painel não garante, tirado da seção 7 do 00: a identidade da sessão, o hook de parada e a edição por Bash.

### 6. Estados vazios

- Sem empresa: página de boas-vindas com um botão, "Cadastrar empresa".
- Empresa sem épico: explica em três linhas como começar (o botão "Novo épico", que chega na etapa 08, ou "abra o Claude Code em `<pasta>` e digite `/flux:novo` seguido do que você quer") e mostra se o plugin está instalado.

## Verificações

- **Componentes:** teste de cada componente de base com Vitest e Testing Library (`@testing-library/react`, dependência de desenvolvimento): renderiza, responde a teclado, tem nome acessível.
- **Acessibilidade automática:** `@axe-core/playwright` nas páginas desta etapa, nos dois temas: 0 violações sérias ou críticas.
- **Playwright** (servidor de teste, `FLUX_HOME` temporário):
  1. Sem empresa → boas-vindas → cadastra empresa apontando para pasta temporária com 2 repositórios git → cai no Início vazio, e a barra lateral mostra "Bugs globais".
  2. Pasta inexistente: erro no campo, com a mensagem do servidor.
  3. Edita a visão geral e confere, por `GET /api/empresas/:c`, que gravou.
  4. Duas empresas: o seletor troca, e a URL muda.
  5. `Ctrl+K`, digita `EP-0`, `Enter`: abre Bugs globais.
  6. Ao vivo: com a página aberta, uma mudança feita por HTTP no teste aparece sem recarregar em até 2 s.
  7. Navegação completa só com teclado, de boas-vindas até salvar a configuração.
  8. Como usar: abre pela barra lateral e pela tecla `?`; mostra os sete cartões de atalho; copiar em `/flux:seguir` põe o texto na área de transferência; a seção de comandos abre e a busca por "entregar" acha `flux entregar`; `Ctrl+K` com "seguir" leva à âncora do atalho.
  9. O caminho de um épico: a lista mostra as seis fases na trilha completa e quatro na simples, cada passo com o ator certo (comparar com `nextAction`), e as duas voltas. Teste unitário: uma fase fictícia acrescentada à lista recebida aparece.
- **Catálogo único:** um teste confere que todo atalho do catálogo tem a skill correspondente em `packages/plugin/flux/skills/`, que todo comando do catálogo existe na CLI, e o contrário nos dois casos. `flux ajuda` continua passando nos testes da etapa 04.
- **Capturas** em `docs/telas/07/`, claro e escuro, 1440 e 390: boas-vindas, nova empresa, início vazio, configuração, como usar, `/_ui`.
- **Conferência visual:** abrir as capturas e conferir, uma a uma, contra as dez regras de experiência. Registrar na resposta final o que foi ajustado.

| Comando | Esperado |
|---|---|
| `pnpm test && pnpm test:e2e` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| `grep -rnE "#[0-9a-fA-F]{3,8}\b" packages/web/src --include=*.tsx` | Sem resultado: cor só por token |
| `grep -rn "draggable\|onDrag" packages/web/src` | Sem resultado |

## Pronto quando

- As verificações passam e as capturas existem.
- `docs/telas/07/direcao.md` registra, em até 40 linhas, a direção visual escolhida (tipografia, paleta, princípios) para as etapas seguintes seguirem.
- Commit `feat(etapa-07): design system, moldura e empresas`.

## Fora desta etapa

Conteúdo das páginas Início, Épico, Quadro, Documentos do épico e Bugs globais.
