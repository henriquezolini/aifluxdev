# aifluxdev v2

Ler `docs/00-visao-geral.md` antes de qualquer mudança. As etapas estão em `docs/README.md`.

## Comandos

- `pnpm lint`, `pnpm format`, `pnpm typecheck`, `pnpm test`, `pnpm build`
- `pnpm test:e2e`: compila e roda o Playwright, sem alterar arquivo versionado
- `pnpm capturas [arquivo]`: o mesmo, regravando as telas em `docs/telas`
- `pnpm dev`: servidor e tela; `pnpm painel`: compila e inicia o servidor

## Pacotes

- `packages/core`: regras puras, sem dependência de Node
- `packages/server`: API Hono; serve a tela compilada
- `packages/cli`: o comando `flux`
- `packages/web`: React, Vite e Tailwind
- `packages/plugin`: plugin do Claude Code

## Regras

- Regras de negócio só em `packages/core`.
- Tela só com Tailwind.
- Código em inglês, sem comentário explicativo; texto para o usuário em português.
- Imports relativos com extensão `.ts`; o `tsc` reescreve para `.js`.
- A condição `flux-source` resolve `@flux/core` direto do fonte em testes, tipos e desenvolvimento.
- Testes usam `FLUX_HOME` e porta temporários, nunca `~/.aiflux`.
