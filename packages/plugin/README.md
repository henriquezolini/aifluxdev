# Plugin do Claude Code

Atalhos `/flux:*` e hooks do painel. A pasta é um marketplace local, `aiflux`, com o plugin em `flux/`.

- `flux/skills/`: gerado do catálogo de atalhos do `@flux/core`. Não edite: rode `pnpm --filter @flux/plugin gerar`.
- `flux/hooks/hooks.json`: cada hook chama `flux hook <evento>`. A lógica está em `packages/cli/src/hooks/`, e as regras, no `@flux/core`.

Instalar: `flux plugin instalar`. Em desenvolvimento: `claude --plugin-dir packages/plugin/flux`.

O comando `flux` precisa estar no `PATH` de quem abre o Claude Code.
