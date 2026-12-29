# Direção visual

Visual padrão do Tailwind, sem identidade própria (decisão 17 do `docs/README.md`). Referência viva: `pnpm dev` e `/_ui`.

## Aparência

- Página `gray-50`, barra lateral, cabeçalho e cartões brancos, borda `gray-200`, `rounded-lg`, `shadow-sm`.
- Fontes sans e mono padrão do Tailwind. Corpo `text-sm`, seção `text-base`, página `text-xl`, selo `text-xs`.
- Escalas padrão de espaço, raio e sombra. Nada de valor inventado.
- Contorno de foco `indigo-600` de 2 px em tudo que recebe foco.

## Cores

- `packages/web/src/styles/tokens.css` só dá nome de uso às cores padrão do Tailwind. Componente usa o nome (`bg-surface-raised`, `text-accent`), nunca a cor direta nem valor solto.
- Destaque `indigo`. Texto `gray-900`, apoio `gray-600`.
- Vez: você `indigo`, Claude trabalhando `green`, Claude parado `amber`, terceiros `purple`.
- Status: a fazer `gray`, em andamento `sky`, bloqueada `red`, aguardando conferência `amber`, conferida `indigo`, concluída `green`, descartada `gray`.
- Criticidade: `red`, `orange`, `yellow`, `gray`.

## Peças

- `Page` com `width="wide"` para conteúdo e `width="narrow"` para uma tarefa só (cadastro, começo).
- `Sheet` ou `CARD`: um cartão por assunto, com `space-y-6` entre eles. Dentro do cartão, linhas (`divide-y`), nunca outro cartão.
- `FormSection`: título e explicação à esquerda, cartão com os campos à direita.
- `Disclosure`: o que é opcional fica recolhido, com o valor atual resumido, e abre sozinho se tiver erro.
- `EmptyState`: centralizado, borda tracejada, diz o próximo passo.
- Selo arredondado de fundo claro, sempre com ícone e texto.

## Experiência

1. "O que eu faço agora?" é respondido no topo. O que impede de seguir vem antes dos passos.
2. Um botão principal por tela. Em formulário curto, no rodapé dele, sempre visível; em página longa, no cabeçalho.
3. Atalho sempre em `CommandLine`, com "Conversa nova" ao lado quando for o caso.
4. Todas as páginas usam o mesmo container, `max-w-screen-2xl` (decisão 35). Texto corrido da interface até `max-w-prose`; documento no leitor ocupa a largura toda (decisão 30). Rótulo em frase comum, sem caixa alta, sem emoji, sem ponto do meio.
5. Movimento só no item que mudou, por 2 s (`useRecentlyChanged` e `animate-changed`).
