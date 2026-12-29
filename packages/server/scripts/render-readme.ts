import { ROUTES } from "../src/routes/index.ts";

function table(rows: [string, string][]): string {
  const widths = [0, 1].map((column) => Math.max(...rows.map((row) => row[column]?.length ?? 0)));
  const line = (row: string[], fill = " ") =>
    `| ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0, fill)).join(" | ")} |`;
  const [title = ["", ""], ...body] = rows;
  return [line(title), line(["", ""], "-"), ...body.map((row) => line(row))].join("\n");
}

export function renderReadme(): string {
  const rows = ROUTES.map(({ method, path, summary }): [string, string] => [
    `\`${method} ${path}\``,
    summary.replaceAll("|", "\\|"),
  ]);
  return `# @flux/server

API do fluxo: Hono, \`node:sqlite\` e SSE. As regras estão em \`@flux/core\`; aqui ficam o banco, os documentos e o HTTP.

Este arquivo é gerado do registro de rotas. Não edite: rode \`pnpm --filter @flux/server run docs\`.

## Como chamar

- Prefixo \`/api\`. Só responde a \`127.0.0.1\` e \`localhost\`, na própria porta.
- Escrita exige \`Content-Type: application/json\` (menos \`POST /epicos/:e/referencias\`, que recebe o arquivo no corpo, e \`POST /empresas/:c/epicos/com-referencias\`, \`POST /empresas/:c/oraculo\` e \`POST /empresas/:c/oraculo/:o/mensagens\`, que recebem um formulário) e \`X-Flux-Actor\`: \`voce\`, \`sessao:<id>\` ou \`sistema:<nome>\`. Em leitura o autor é opcional.
- \`voce\` e \`sistema\` exigem \`X-Flux-Token\`, entregue só no \`index.html\` (\`window.__FLUX__.token\`).
- As chaves se repetem entre empresas. Para sessão, vale a empresa dela; nos demais casos, use \`?empresa=\` quando a chave existir em mais de uma.
- Erro é sempre \`{ code, message, next }\`: 400 dados ou autor inválidos, 403 autor sem permissão, 404 não encontrado, 409 recusa de regra, 413 arquivo acima de 25 MB, 415 escrita sem \`application/json\`.
- \`X-Flux-Filename\` e \`X-Flux-Descricao\` vão codificados com \`encodeURIComponent\`.
- \`draft\` é o nome devolvido ao abrir o rascunho, relativo a \`rascunhos/<sessao>/\`. Gravar apaga o rascunho.
- A visão geral e as regras da empresa são os documentos \`visao-geral\` e \`regras\`; \`overview\` e \`rules\` só valem ao cadastrar, como primeira versão deles. Sem \`rules\`, valem as regras neutras.
- Empresa arquivada sai de \`GET /empresas\` e de \`resolver\`, e continua acessível pela chave.
- Comando de tarefa aceita \`version\`; se a tarefa mudou, a recusa é \`mudou\`. A resposta traz em \`summaries\` o que entrou no histórico.
- \`POST /empresas\` e \`POST /sessoes\` aceitam sessão ainda não registrada.
- O servidor só lê o git (\`for-each-ref\`, \`rev-parse\`, \`merge-base\`, \`rev-list\` e \`log\`) e, do \`gh\`, só \`pr view\` e \`auth status\`; do \`claude\`, só \`plugin list\` e, a seu pedido, a análise somente leitura do Oráculo (\`src/oracle/\`, \`docs/14-oraculo.md\`). As telas usam a leitura guardada por 30 s; as regras leem na hora.
- A distância da principal é contra o que está na máquina; \`fetchedAt\` é a data do último \`fetch\`.
- Sem \`gh\`, ou sem acesso ao PR, \`sincronizar\` responde 200 com \`read: false\` e nada muda.
- Todo sucesso traz em \`X-Flux-Proximo\` o próximo passo, em texto codificado com \`encodeURIComponent\`. É a linha \`Próximo:\` do comando \`flux\`.
- O stream traz também o evento \`oraculo\`, com o texto e a atividade da análise em andamento; \`progress: null\` avisa que ela terminou. Ele não entra no histórico.
- Repetir um comando já aplicado devolve 200 com \`changed: false\`.

## Rotas

${table([["Rota", "O que faz"], ...rows])}
`;
}
