import type { DocType } from "./model/document.ts";

export const DEFAULT_RULES = `## Git e autoria

- Commits e PRs saem só em nome do autor configurado no git, sem coautoria nem assinatura de ferramenta.
- Cada trabalho tem a sua branch. Nada vai direto para a branch principal.
- Histórico já enviado ao repositório remoto não é reescrito.

## Código e banco

- O código novo segue o padrão do que já existe no repositório.
- Mudança de banco vai em migração, com o caminho de volta descrito.
- Senha, token e dado de cliente não entram em código, commit, PR nem documento.

## Produção

- O Claude só lê produção. Quem publica e executa comandos lá é o responsável pela empresa.
`;

const UNWRITTEN_OVERVIEW =
  "A visão geral da empresa ainda não foi escrita: descubra no código e no CLAUDE.md da pasta, se houver.";
const UNWRITTEN_RULES = "Nenhuma regra própria foi registrada.";
const UNWRITTEN_SECTION =
  "Ainda não escrito. Descubra nos scripts, na integração contínua e nos testes, e registre aqui.";

export type InitialDocument = {
  type: Extract<DocType, "visao-geral" | "regras" | "guia-testes">;
  text: string;
};

export function initialCompanyDocuments(
  { overview, rules }: { overview: string; rules: string },
  testGuideTemplate: string,
): InitialDocument[] {
  return [
    { type: "visao-geral", text: overview.trim() ? overview : UNWRITTEN_OVERVIEW },
    { type: "regras", text: rules.trim() ? rules : UNWRITTEN_RULES },
    {
      type: "guia-testes",
      text: testGuideTemplate.replace(/<preencher: [^>\n]*>/g, UNWRITTEN_SECTION),
    },
  ];
}
