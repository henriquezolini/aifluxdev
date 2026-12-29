# Etapa 01: fundação

## Objetivo

Ao fim desta etapa existe um monorepo que instala, verifica tipos, testa e compila, com um servidor que responde "ok", uma tela vazia com Tailwind e um comando `flux` que imprime a versão. Nenhuma regra de negócio ainda.

## Antes de começar

- Ler `docs/00-visao-geral.md`.
- Conferir: `node -v` é 24 ou maior; `pnpm -v` responde. Se o pnpm faltar: `corepack enable pnpm`.
- A pasta `~/projetos/aifluxdev.v2` só tem `docs/`. Se tiver mais, pare e pergunte.

## O que construir

### 1. Raiz

- `git init`, branch `main`. `.gitignore` com `node_modules`, `dist`, `.vite`, `coverage`, `test-results`, `playwright-report`, `*.log`.
- `package.json` privado, `"type": "module"`, `"packageManager": "pnpm@<versão instalada>"`, `"engines": { "node": ">=24" }`.
- `pnpm-workspace.yaml` com `packages/*`.
- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module` e `moduleResolution` `NodeNext`, `target` `ES2023`, `verbatimModuleSyntax`.
- **Biome** para lint e formatação (`biome.json`, regras recomendadas, aspas duplas, largura 100).
- **Vitest** para testes, com um `vitest.workspace.ts` na raiz.
- Scripts da raiz: `lint`, `format`, `typecheck`, `test`, `build`, `dev` (servidor e tela juntos), `painel` (compila e inicia o servidor).
- `README.md` curto: o que é, como instalar, como rodar, link para `docs/`.
- `CLAUDE.md` do repositório, com no máximo 30 linhas: os comandos, a estrutura de pacotes, "regras de negócio só em `packages/core`", "tela só com Tailwind" e "ler `docs/00-visao-geral.md`".

### 2. Pacotes

Cada pacote tem `package.json`, `tsconfig.json` que estende a base, `src/` e ao menos um teste.

| Pacote | Nome | Nesta etapa |
|---|---|---|
| `packages/core` | `@flux/core` | `src/index.ts` exporta `VERSION`. Sem dependência de Node (roda no navegador) |
| `packages/server` | `@flux/server` | Hono com `@hono/node-server`. `GET /api/saude` responde `{ "ok": true, "versao": VERSION }` |
| `packages/cli` | `@flux/cli` | `bin/flux.js` com shebang. `flux --version` e `flux --help` |
| `packages/web` | `@flux/web` | Vite + React 19 + Tailwind 4 (`@tailwindcss/vite`). Uma página que busca `/api/saude` e mostra a versão |
| `packages/plugin` | — | Só a pasta com um `README.md`. O conteúdo vem na etapa 05 |

- `@flux/server` e `@flux/cli` compilam com `tsc` para `dist/`. `@flux/web` compila com `vite build`.
- Configuração do servidor em `packages/server/src/config.ts`: `FLUX_HOME` (padrão `~/.aiflux`), `FLUX_PORT` (padrão `27420`), host fixo `127.0.0.1`.
- Em produção o servidor serve `packages/web/dist` na raiz e devolve `index.html` para rotas que não começam com `/api`. Em desenvolvimento, o Vite roda em outra porta com proxy de `/api` para o servidor.
- A CLI usa `node:util` `parseArgs`. Sem biblioteca de linha de comando.

### 3. Teste de tela

- Playwright em `packages/web` (`@playwright/test`), só Chromium. Um teste que sobe o servidor compilado em porta e `FLUX_HOME` temporários, abre a página e confere a versão. Script `test:e2e` na raiz.
- Um utilitário `packages/web/e2e/captura.ts` que grava capturas em `docs/telas/<etapa>/<nome>-<largura>.png`, usado por todas as etapas de tela.

### 4. Utilitário de teste do servidor

`packages/server/test/apoio.ts` exporta `iniciarServidorDeTeste()`: cria pasta temporária para `FLUX_HOME`, sobe o servidor na porta 0 e devolve `{ url, home, parar }`. Todas as etapas seguintes usam isso.

## Verificações

| Comando | Esperado |
|---|---|
| `pnpm install` | Sem erro e sem aviso de dependência par não atendida |
| `pnpm lint` | 0 erros |
| `pnpm typecheck` | 0 erros |
| `pnpm test` | Ao menos um teste por pacote, 0 falhas |
| `pnpm build` | `dist/` em `core`, `server`, `cli` e `web` (`core` também compila com `tsc`) |
| `node packages/cli/bin/flux.js --version` | Imprime a versão |
| `FLUX_HOME=$(mktemp -d) FLUX_PORT=27499 node packages/server/dist/main.js` e `curl -s 127.0.0.1:27499/api/saude` | `{"ok":true,...}` |
| `curl -sI 127.0.0.1:27499/` | 200 com `text/html` |
| `pnpm test:e2e` | 1 teste, 0 falhas; capturas em `docs/telas/01/` |

## Pronto quando

- Todas as verificações acima passam em uma instalação limpa (`rm -rf node_modules packages/*/node_modules && pnpm install`).
- O servidor não escuta em `0.0.0.0` (`ss -ltnp | grep 27499` mostra `127.0.0.1`).
- Commit `feat(etapa-01): fundação do monorepo`.

## Fora desta etapa

Banco, regras, rotas, telas reais, plugin.
