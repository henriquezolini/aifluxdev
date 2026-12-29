# Etapa 10: documentos

## Objetivo

Ao fim desta etapa a aba Documentos do épico mostra tudo o que foi produzido, organizado por fase e por tarefa, com um leitor confortável para documentos longos, versões e anexos. É o fim da pasta cheia de `.md` soltos: cada documento tem tipo, dono e lugar.

## Antes de começar

- Etapas 01 a 09 marcadas.
- Invocar a skill `frontend-design:frontend-design` e ler `docs/telas/07/direcao.md`.
- Ampliar o `semear.ts`: o épico em `conferir` ganha todos os tipos de documento, com conteúdo realista (um plano de 600 linhas com tabelas, blocos de código SQL e links entre documentos; duas versões do plano; duas conferências, rodadas 1 e 2; anexos: uma captura PNG, um `.sql`, um `.csv` e um `.txt`; um roteiro de deploy ligado a um bug).

## O que construir

Dependências novas em `@flux/web`: `react-markdown`, `remark-gfm`, `rehype-sanitize`, `rehype-slug` e um realce de código leve (`shiki` carregado sob demanda, só para as linguagens `sql`, `bash`, `json`, `ts`, `js`, `diff`, `php`, `yaml`).

### 1. Lista (aba `?aba=documentos`)

Duas colunas em tela larga: índice à esquerda, leitor à direita. Em tela estreita, o índice vira a página e o leitor abre por cima. O índice tem dois grupos (decisão 31):

- **Principais:** lista fixa, sempre nesta ordem: Plano executivo, Plano, Conferência, Relatório, Pedido de aprovação, Roteiro de deploy. Cada linha tem o ícone do tipo, o mesmo de "Documentos principais" na Visão geral, o nome em peso normal, para não se confundir com o título da seção, e o ponto de não lido. O que ainda não existe fica esmaecido no próprio lugar, com "não escrito". Na trilha simples, Pedido de aprovação e Roteiro de deploy só aparecem se existirem. A Conferência é um item só: abre a rodada mais recente, e as outras se escolhem no cabeçalho do leitor.
- **Arquivos:** o restante, em árvore de pastas, com ícone por tipo de arquivo, nome curto e a contagem na pasta. A hierarquia vem do caminho de origem do documento importado (linha `Origem:` da descrição) ou, sem ela, do título com caminho; a pasta raiz única não aparece. Arquivo sem caminho fica em Referências, Anexos ou Tarefas, dentro da chave da tarefa. As pastas começam fechadas, menos o ramo do documento aberto. Teclado de árvore: setas, Home, End, Enter e espaço.

Sem documento na URL, abre o Plano executivo; sem ele, o primeiro principal escrito.

O filtro no topo procura nos dois grupos, por nome, sem ligar para acento, e abre as pastas com resultado. Documento novo ou com versão nova desde a sua última leitura tem um ponto (a última leitura fica no `localStorage`); na árvore, arquivo importado não leva o ponto.

Descrição, origem, versão, autor e o aviso "Fora do padrão", que começa recolhido, ficam no cabeçalho do leitor.

A busca por texto dentro dos documentos, `GET /epicos/:e/documentos/buscar?q=`, está adiada (seção 9 do `00-visao-geral.md`).

### 2. Leitor

- **Markdown** com GFM (tabelas, listas de tarefas, tachado), sanitizado. HTML cru do documento não é executado. Comentários HTML não aparecem.
- **Largura total:** o documento, com texto, listas e tabelas, ocupa todo o espaço ao lado do índice (decisão 30). A coluna da tabela acompanha o conteúdo, e o código quebra em `/`, `.`, `,` e afins. Só a tabela que não cabe rola na horizontal, dentro do próprio bloco, com a primeira coluna fixa.
- **Sumário** dos títulos à direita quando o leitor tem 1024 px ou mais (senão, em menu no topo do documento), marcando a seção visível. Cada título tem âncora copiável.
- **Bloco de código:** realce, botão de copiar e quebra de linha opcional. É aqui que você copia consultas do roteiro de deploy.
- **Links:**
  - para outro documento do épico: abre no leitor, na âncora;
  - para chave (`T-101`, `B-45`, `P-7`, `EP-3`): viram `Key` clicável (plugin remark próprio, que não mexe em blocos de código);
  - para `arquivo:linha` de repositório: mostrados em monoespaçado, sem link;
  - externos: abrem em outra aba, com `rel="noopener noreferrer"`.
- **Imagens** de anexos do épico: carregadas pela API, com clique para ampliar. Imagem externa não é carregada: aparece o link.
- **Cabeçalho do leitor:** título, tipo, para quem, fase, tarefa (se houver), versão, autor, data. Ações: "Copiar texto" (o markdown inteiro; é o que você usa no pedido de aprovação), "Baixar", "Imprimir" (folha de estilo de impressão limpa) e o seletor de versão.
- **Versões:** escolher uma versão antiga mostra o aviso "você está lendo a versão 2 de 4". "Comparar com a anterior" mostra o diff por linha (implementação simples por LCS de linhas, sem biblioteca), em duas cores mais os sinais `+` e `−`.
- **Lista de tarefas no markdown** (`- [ ]`): só leitura. A exceção é o roteiro de deploy na fase `subir`: os passos aparecem ligados aos passos de subida da etapa 08, com o estado de cada um ao lado do título "Passo n".

### 3. Outros arquivos

| Tipo de arquivo | Como abre |
|---|---|
| Imagem (`png`, `jpg`, `webp`, `gif`) | Visualizador com ampliar |
| Texto (`txt`, `sql`, `json`, `log`, `diff`, `yaml`) | Bloco de código com realce |
| `csv` | Tabela, com as primeiras 500 linhas e o aviso do total |
| Outros | Nome, tamanho e "Baixar" |

Todo conteúdo vem de `GET /documentos/:id/conteudo`, com `Content-Type` correto, `Content-Disposition` seguro e `X-Content-Type-Options: nosniff`. `svg` e `html` são sempre baixados, nunca renderizados.

### 3a. Referências

O botão "Enviar referência" (a área de envio da etapa 08) fica no título do grupo Arquivos. No cabeçalho do leitor aparecem a descrição ("o que é isto"), a marca "nova" enquanto nenhuma ordem de trabalho a entregou ao Claude, e quem enviou (você ou o Claude, quando veio da conversa). A imagem abre no leitor, com clique para ampliar e setas para passar às outras: é assim que se conferem as telas enviadas. PDF abre no visualizador do navegador, em quadro isolado (`sandbox`), ou é baixado. Você pode editar a descrição e remover uma referência que enviou por engano (fica no histórico).

### 4. Você não edita documento do épico

Documento é produzido pelo Claude. A tela não tem editor. No rodapé do leitor: "Para mudar este documento, peça no Claude Code", com o `CommandLine` (`/flux:mudar EP-12 ...`). A exceção, já feita na etapa 07, são a visão geral e as regras da empresa.

### 5. Ligações com o resto

- Na gaveta da tarefa (etapa 09), "Documentos da tarefa" abre o leitor.
- Na faixa da próxima ação (etapa 08), "Ler plano executivo", "Ler conferência" e "Abrir pedido de aprovação" abrem o leitor no documento certo.
- A página Documentos da empresa (etapa 07) passa a usar este leitor.

## Verificações

- **Unitários:**
  - sanitização: `<script>`, `onerror=`, `javascript:` e `<iframe>` em um documento não chegam ao DOM;
  - plugin de chaves: `T-101` vira link no texto, e não dentro de bloco de código nem dentro de URL;
  - diff: casos de linha acrescentada, removida e alterada;
  - CSV com aspas, vírgula dentro de campo e quebra de linha.
- **Servidor:** a busca acha texto em seção e devolve o título da seção; `svg` é servido como anexo para baixar; identificador de outro épico ou de outra empresa devolve 404.
- **Playwright**, com os dados do `semear.ts`:
  1. O índice mostra os principais na ordem fixa, com "não escrito" no que falta, e a árvore fechada; a URL de um arquivo revela o ramo dele.
  2. O plano de 600 linhas abre; o sumário acompanha a rolagem; clicar em uma seção rola até ela; a URL ganha a âncora, e abrir essa URL direto cai na seção.
  3. Tabela larga rola dentro do bloco, sem rolar a página.
  4. Copiar em um bloco SQL põe o texto exato na área de transferência.
  5. Link para outro documento abre no leitor; `T-101` no texto abre a gaveta da tarefa.
  6. Versões: trocar para a versão 1 mostra o aviso; "Comparar" mostra linhas acrescentadas e removidas.
  7. Anexos: a imagem abre e amplia; o CSV vira tabela; o `.sql` tem realce.
  8. O filtro acha nos dois grupos e abre as pastas com resultado.
  9. Tempo real: uma versão nova gravada por HTTP faz aparecer o ponto de "novo" no índice e o aviso "há uma versão mais nova" no leitor aberto.
  10. 390 px: índice e leitor alternam; o sumário vira menu.
  11. Impressão: `page.emulateMedia({ media: "print" })` e captura; sem barra lateral nem botões.
- **axe** no índice e no leitor, claro e escuro: 0 violações sérias ou críticas.
- **Capturas** em `docs/telas/10/`: índice e plano, conferência, roteiro em fase `subir`, comparação de versões, CSV, 390 px; claro e escuro.
- **Conferência visual:** ler de verdade o plano de 600 linhas na tela, do início ao fim, e registrar o que cansou ou confundiu, e o que foi ajustado.

| Comando | Esperado |
|---|---|
| `pnpm test && pnpm test:e2e` | 0 falhas |
| `pnpm lint && pnpm typecheck && pnpm build` | 0 erros |
| Tamanho do pacote inicial da tela (`vite build`, gzip) | O realce de código fica fora do pacote inicial |

## Pronto quando

- As verificações passam e as capturas existem.
- Commit `feat(etapa-10): documentos do épico`.

## Fora desta etapa

Bugs globais. Edição de documentos pela tela.
