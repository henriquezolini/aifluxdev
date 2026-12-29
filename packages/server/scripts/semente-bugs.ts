import { type Assunto, secoes } from "./semente.ts";

export const BUGS_NO_TOTAL = 300;

const ASSUNTOS: [repo: string, assuntos: [string, string, string]][] = [
  ["api", ["pedidos", "clientes", "preços"]],
  ["web", ["vitrines", "avaliações", "favoritos"]],
  ["balcao", ["vendas", "trocas", "sangrias"]],
  ["pagamentos", ["cobranças", "estornos", "parcelas"]],
  ["estoque", ["saldos", "inventários", "transferências"]],
  ["entregas", ["rotas", "etiquetas", "prazos"]],
  ["catalogo", ["produtos", "categorias", "fotos"]],
  ["avisos", ["mensagens", "lembretes", "modelos de aviso"]],
  ["relatorios", ["fechamentos", "metas", "comissões"]],
  ["busca", ["sugestões", "sinônimos", "destaques"]],
  ["cupons", ["cupons", "campanhas", "descontos"]],
  ["fiscal", ["notas", "impostos", "cartas de correção"]],
  ["parceiros", ["integrações", "chaves de acesso", "repasses"]],
  ["importador", ["planilhas", "cargas", "conferências"]],
  ["app-lojista", ["notificações", "perfis", "turnos"]],
];

type Problema = {
  titulo: (assunto: string) => string;
  causa: string;
  correcao: string;
  seguranca?: true;
};
const PROBLEMAS: Problema[] = [
  {
    titulo: (assunto) => `Lista de ${assunto} perde o filtro ao voltar`,
    causa: "O filtro fica só na memória da tela.",
    correcao: "Guardar o filtro no endereço da página.",
  },
  {
    titulo: (assunto) => `Consulta de ${assunto} sem conferir a loja do usuário`,
    causa: "A rota confia no código da loja que vem na chamada.",
    correcao: "Conferir a loja da sessão antes de responder.",
    seguranca: true,
  },
  {
    titulo: (assunto) => `Erro 500 ao gravar ${assunto} com campo vazio`,
    causa: "O campo vazio chega ao banco sem validação.",
    correcao: "Validar na entrada e responder 400 com o nome do campo.",
  },
  {
    titulo: (assunto) => `Data de ${assunto} aparece com um dia a menos`,
    causa: "A data é gravada em UTC e lida como hora local.",
    correcao: "Converter para o fuso da loja na leitura.",
  },
  {
    titulo: (assunto) => `Tela de ${assunto} demora mais de cinco segundos`,
    causa: "Uma consulta por linha, sem índice por loja.",
    correcao: "Buscar tudo em uma consulta e criar o índice.",
  },
  {
    titulo: (assunto) => `Arquivo de ${assunto} sai com acento trocado`,
    causa: "O arquivo é gravado sem dizer a codificação.",
    correcao: "Gravar em UTF-8 com a marca no início.",
  },
];
const CRITICIDADES = [
  "media",
  "baixa",
  "alta",
  "media",
  "baixa",
  "media",
  "critica",
  "baixa",
  "media",
  "alta",
];
const DE_SEGURANCA = ["alta", "critica", "media", "alta"];
const ESPERAS = ["resposta do parceiro", "acesso ao banco de homologação", "decisão do comercial"];

export type BugEmMassa = {
  repo: string;
  dados: { title: string; criticality: string } & Record<string, unknown>;
  epico: string | null;
};

const descricao = (repo: string, { causa, correcao }: Problema, titulo: string) =>
  secoes({
    Problema: `${titulo}. Acontece em produção e foi relatado por uma loja.`,
    Onde: `Repositório \`${repo}\`, em \`src/consulta.ts\`. ${causa}`,
    "Como reproduzir": "1. Entrar com um usuário da loja Centro\n2. Repetir o caminho do relato",
    "Correção sugerida": correcao,
    "Teste que prova": "Um teste de rota com o caso do relato, que hoje falha.",
  });

export function bugsEmMassa(quantos: number, epicos: readonly string[]): BugEmMassa[] {
  return Array.from({ length: quantos }, (_, n) => {
    const [repo, assuntos] = ASSUNTOS[n % ASSUNTOS.length] as (typeof ASSUNTOS)[number];
    const volta = Math.floor(n / ASSUNTOS.length);
    const problema = PROBLEMAS[(Math.floor(volta / 3) + n) % PROBLEMAS.length] as Problema;
    const title = problema.titulo(assuntos[volta % 3] as string);
    const criticality = problema.seguranca
      ? DE_SEGURANCA[Math.floor(n / 6) % DE_SEGURANCA.length]
      : CRITICIDADES[(n * 7 + volta) % CRITICIDADES.length];
    return {
      repo,
      epico: n % 23 === 5 ? (epicos[Math.floor(n / 23) % epicos.length] ?? null) : null,
      dados: {
        title,
        description: descricao(repo, problema, title),
        criticality: criticality as string,
        category: problema.seguranca ? "seguranca" : "bug",
        severityConfirmed: n % 3 !== 0,
        seenOnlyInCode: n % 5 === 1,
        priority: n % 4 === 0 ? (n % 3) + 1 : null,
        waitingOn: n % 19 === 7 ? ESPERAS[n % ESPERAS.length] : null,
        code: n % 7 === 0 ? `LE-${300 + n}` : null,
      },
    };
  });
}

export const roteiroDoBug = ({ titulo, resumo }: Assunto, repo: string) =>
  secoes({
    "Antes de começar": `- Anotar a versão de ${repo} que está no ar`,
    [`Passo 1: publicar ${repo}`]: `Publique a versão com "${titulo}".\n\n\`\`\`sh\npnpm publicar ${repo}\n\`\`\`\n\nDeve responder \`publicado\`.`,
    "Passo 2: conferir o caso relatado": `${resumo}\n\n\`\`\`sql\nSELECT count(*) FROM ${repo.replace("-", "_")}_erros WHERE criado_em > now() - interval '10 minutes';\n\`\`\`\n\nDeve responder \`0\`.`,
    "Volta completa": `Publique a versão anterior de ${repo}.`,
  });

export const passosDoRoteiro = (repo: string) => [
  { kind: "preparo", title: `Anotar a versão de ${repo} que está no ar` },
  { kind: "passo", title: `Publicar ${repo}` },
  { kind: "passo", title: "Conferir o caso relatado" },
];
