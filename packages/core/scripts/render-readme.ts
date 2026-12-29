import {
  EPIC_TRANSITIONS,
  nextActionReference,
  OPERATIONS,
  RELEASE_TRANSITIONS,
  TASK_TRANSITIONS,
} from "../src/index.ts";

const TASK_ACTORS = {
  voce: "você",
  sessao: "sessão",
  dona: "sessão dona",
  conferente: "sessão que não trabalhou na tarefa",
} as const;
const ACTORS = {
  voce: "você",
  sessao: "sessão",
  ambos: "sessão ou você",
  qualquer: "sessão, você ou o painel, sozinho",
  claude: "Claude",
  terceiros: "terceiros",
} as const;
const CREATION = "(novo)";

function table(header: string[], rows: string[][]): string {
  const cells = [header, ...rows].map((row) => row.map((cell) => cell.replaceAll("|", "\\|")));
  const widths = header.map((_, column) =>
    Math.max(...cells.map((row) => (row[column] ?? "").length)),
  );
  const line = (row: string[], fill = " ") =>
    `| ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0, fill)).join(" | ")} |`;
  const [title = [], ...body] = cells;
  return [
    line(title),
    line(
      header.map(() => ""),
      "-",
    ),
    ...body.map((row) => line(row)),
  ].join("\n");
}

const code = (text: string) => `\`${text}\``;

function taskRows(): string[][] {
  return [
    [code("createTask"), CREATION, code("todo"), "sessão ou você"],
    ...Object.entries(TASK_TRANSITIONS).map(([name, { from, to, who }]) => [
      code(name),
      from.map(code).join(", "),
      to === null ? "—" : code(to),
      TASK_ACTORS[who],
    ]),
  ];
}

function epicRows(): string[][] {
  return Object.entries(EPIC_TRANSITIONS).map(([name, { from, state, who, effect }]) => [
    code(name),
    `${from.map(code).join(", ")}${state === null ? "" : ` / ${state}`}`,
    effect,
    ACTORS[who],
  ]);
}

function releaseRows(): string[][] {
  return Object.entries(RELEASE_TRANSITIONS).map(([name, { from, to, who }]) => [
    code(name),
    from === null ? CREATION : code(from),
    to === null ? "lote desfeito" : from === to ? "—" : code(to),
    ACTORS[who],
  ]);
}

function operationRows(): string[][] {
  return Object.entries(OPERATIONS).map(([name, { label, who, condition }]) => [
    code(name),
    label,
    ACTORS[who],
    condition,
  ]);
}

function actionRows(): string[][] {
  return nextActionReference().map(({ place, condition, actions }) => [
    place,
    condition,
    actions
      .map(({ actor, code: name, command, newConversation }) =>
        [
          `${ACTORS[actor]} · ${code(name)}`,
          ...(command === null ? [] : [code(command)]),
          ...(newConversation ? ["conversa nova"] : []),
        ].join(" · "),
      )
      .join("; "),
  ]);
}

export function renderReadme(): string {
  return `# @flux/core

Regras do fluxo em funções puras: sem banco, sem rede e sem relógio escondido. Toda regra devolve \`Ok\` ou uma recusa com o que impediu e o que fazer.

Este arquivo é gerado do código. Não edite: rode \`pnpm --filter @flux/core run docs\`.

## Transições da tarefa

${table(["Comando", "De", "Para", "Quem"], taskRows())}

## Transições do épico

${table(["Comando", "Fase / estado", "Leva a", "Quem"], epicRows())}

## Transições do lote de publicação

${table(["Comando", "De", "Para", "Quem"], releaseRows())}

## Outras operações

${table(["Função", "O que faz", "Quem", "Condição"], operationRows())}

## Próxima ação

As ações saem com as suas primeiro, depois as do Claude e as de terceiros. Com sessão ativa que pode fazer a ação, o atalho dá lugar a \`working\`.

${table(["Fase / estado", "Condição", "Ações"], actionRows())}
`;
}
