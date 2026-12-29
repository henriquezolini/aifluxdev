import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { DocumentMeta } from "@flux/core";
import {
  bug,
  type Cena,
  type Cliente,
  conferirTarefa,
  dadosDoPr,
  descricaoDePr,
  documento,
  EVIDENCIA,
  entregarExecucao,
  etapa,
} from "./apoio.ts";
import { criarRepositorio, type Repositorio } from "./repositorios.ts";

export const SECOES = [
  "O que muda",
  "O que não muda",
  "Como foi testado",
  "O que o deploy exige",
  "Outros PRs e ordem",
  "Risco",
];

const linhas = (titulo: string, texto: string, quantas: number) =>
  Array.from({ length: quantas }, (_, i) => `- ${titulo} ${i + 1}: ${texto}`);

export const VISAO_GERAL = [
  "A Loja Exemplo vende por um site próprio e por um aplicativo de balcão. O pedido não pode parar de entrar em horário comercial.",
  "",
  "Repositórios:",
  "- api: serviço de pedidos, em Node, com banco relacional. Atende o site, o balcão e o parceiro de entrega.",
  "- web: site e área do lojista, em React. Só conversa com a api.",
  "",
  "Ambientes: máquina, homologação e produção. Há uma réplica de produção só para leitura.",
  "",
  "Rotinas:",
  ...linhas("Rotina", "roda de madrugada e lê a tabela de pedidos.", 21),
].join("\n");

export const REGRAS = [
  "- Commit só com o autor configurado no git, sem coautoria.",
  "- Migração sempre aditiva: a coluna antiga sai em outra publicação.",
  "- Tela segue os componentes do repositório web.",
  ...linhas("Regra", "vale para api e web, e quem abre exceção é o responsável pelo sistema.", 22),
].join("\n");

export type Ordem = { text: string; next: string };
export type Percurso = { ordens: Record<string, string>; todas: string[] };

const BRANCH = "feat/TS-10-exportar-pedidos-em-csv";

export function criarLeitor(cena: Cena) {
  const ids = new Map<string, string>();
  const limpar = (texto: string) =>
    texto
      .replaceAll(cena.pasta, "/home/voce/exemplo")
      .replaceAll(cena.servidor.home, "/home/voce/.aiflux")
      .replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
        ids.set(id, ids.get(id) ?? `id-${ids.size + 1}`);
        return ids.get(id) ?? "";
      });
  return async (cliente: Cliente, rota: string): Promise<string> =>
    limpar((await cliente.ler<Ordem>(rota)).text);
}

export async function prepararEmpresa(cena: Cena): Promise<{ api: Repositorio; web: Repositorio }> {
  const { voce } = cena;
  await voce.editar("/empresas/exemplo", {
    name: "Loja Exemplo",
    scale: "40 lojas, 2 milhões de pedidos por ano, pico às 18h.",
    commitPattern: "{tipo}({codigo}): {titulo}",
    branchPatternBug: "hotfix/{slug}",
    hideToolInArtifacts: true,
    prStandard: {
      requiredSections: SECOES,
      guidance:
        "Risco: o pior caso em produção e como ele seria percebido.\nEscreva para quem não acompanhou.",
      forbiddenTerms: ["Co-Authored-By", "Generated with"],
    },
  });
  for (const [type, content] of [
    ["visao-geral", VISAO_GERAL],
    ["regras", REGRAS],
    ["guia-testes", "## Rodar\n\npnpm test em cada repositório."],
  ]) {
    await voce.criar("/empresas/exemplo/documentos", { type, content });
  }
  await mkdir(cena.pasta, { recursive: true });
  return {
    api: criarRepositorio(join(cena.pasta, "api")),
    web: criarRepositorio(join(cena.pasta, "web")),
  };
}

const ASSINATURAS: Record<string, number[]> = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: [...new TextEncoder().encode("%PDF-1.7\n")],
};

export const enviarReferencia = async (cliente: Cliente, nome: string, descricao: string) => {
  const resposta = await cliente.enviarArquivo(
    "/epicos/EP-1/referencias",
    new Uint8Array(
      ASSINATURAS[nome.split(".").at(-1) ?? ""] ?? new TextEncoder().encode(`Sobre ${nome}`),
    ),
    {
      "X-Flux-Filename": encodeURIComponent(nome),
      "X-Flux-Descricao": encodeURIComponent(descricao),
    },
  );
  if (!resposta.ok) throw new Error(await resposta.text());
  return ((await resposta.json()) as { document: DocumentMeta }).document;
};

async function executar(cliente: Cliente, chave: string, hash: string): Promise<void> {
  const { task } = await cliente.criar(`/tarefas/${chave}/assumir`);
  for (const { n } of task.criteria) {
    await cliente.criar(`/tarefas/${chave}/criterio`, { n, evidence: EVIDENCIA });
  }
  await cliente.criar(`/tarefas/${chave}/commit`, { repo: "api", branch: BRANCH, hash });
  await cliente.criar(`/tarefas/${chave}/entregar`, { note: "Pronto" });
}

export async function percorrerEpico(cena: Cena, quantas: number): Promise<Percurso> {
  const { voce, a, b, sessao } = cena;
  const ler = criarLeitor(cena);
  const ordens: Record<string, string> = {};
  const todas: string[] = [];
  const pedir = async (cliente: Cliente, nome?: string, rota = "/epicos/EP-1/ordem") => {
    const texto = await ler(cliente, rota);
    todas.push(texto);
    if (nome) ordens[nome] = texto;
  };
  const nomeada = (cliente: Cliente, nome: string, consulta = `nome=${nome}`) =>
    pedir(cliente, nome, `/empresas/exemplo/ordem?${consulta}`);

  const { api, web } = await prepararEmpresa(cena);
  await nomeada(a, "novo");
  await voce.criar("/empresas/exemplo/epicos", {
    title: "Exportar pedidos em CSV",
    code: "TS-10",
    objective:
      "O lojista precisa levar os pedidos do mês para a planilha dele.\nO arquivo sai pela área do lojista, com os filtros da tela.",
  });
  await enviarReferencia(voce, "tela-atual.png", "a lista de pedidos hoje");
  await enviarReferencia(voce, "contrato-do-parceiro.pdf", "");
  await enviarReferencia(voce, "conversa.md", "o que o lojista pediu");
  await pedir(a, "planejar");
  await nomeada(a, "bug");
  await nomeada(a, "mudar", "nome=mudar&epico=EP-1");
  await pedir(a, undefined, "/empresas/exemplo/ordem?nome=mudar");
  await nomeada(a, "pedir");

  const targets = [{ repo: "api", branch: BRANCH }];
  await a.criar("/epicos/EP-1/tarefas", {
    tasks: [
      ...Array.from({ length: quantas - 1 }, (_, i) =>
        etapa(i === 0 ? "Gerar o arquivo na api" : `Entrega ${i + 1} da exportação`, {
          targets,
          ...(i === 0 ? {} : { dependsOn: ["#1"] }),
        }),
      ),
      etapa("Validação do conjunto", { isFinalValidation: true, targets, dependsOn: ["#1"] }),
    ],
  });
  await a.criar("/epicos/EP-1/pendencias", {
    kind: "decisao",
    title: "Qual separador usar?",
    options: ["ponto e vírgula", "vírgula"],
    recommendation: "ponto e vírgula",
    blocks: { scope: "inicio" },
  });
  for (const tipo of ["plano", "plano-executivo"]) {
    await a.criar("/epicos/EP-1/documentos", documento(tipo));
  }
  await pedir(a, "planejar-continuando");
  await a.criar("/epicos/EP-1/fase/entregar", { note: "Plano pronto" });
  await pedir(a, "vez-minha");
  await voce.criar("/epicos/EP-1/fase/pedir-revisao", {
    comment: "Quero entender o que acontece com pedido cancelado.",
  });
  await pedir(a);
  await voce.criar("/pendencias/P-1/resolver", { answer: "ponto e vírgula" });
  await pedir(a, "revisar");
  await a.criar("/epicos/EP-1/fase/entregar", { note: "Revisto" });
  await pedir(a);
  await voce.criar("/epicos/EP-1/fase/aprovar-plano");
  await pedir(a, "executar");

  api.branch(BRANCH);
  const hash = api.commit("feat(TS-10): exportar pedidos em CSV").slice(0, 10);
  await a.criar("/tarefas/T-1/assumir");
  await pedir(a);
  await pedir(b, "executar-retomada");
  await a.criar("/tarefas/T-1/soltar", { reason: "Parei" });
  for (let n = 1; n <= quantas; n++) {
    await executar(a, `T-${n}`, hash);
    if (n < 3) await pedir(a);
  }
  await pedir(a, "executar-fechar");
  await entregarExecucao(a, "EP-1");
  await voce.editar("/epicos/EP-1", {
    verificationFocus: "O arquivo com muitos pedidos não pode derrubar a api.",
    window: "terça, 22h",
  });
  await pedir(a, "conversa-nova");
  await pedir(b, "conferir");
  await a.criar("/epicos/EP-1/pendencias", {
    kind: "pergunta",
    title: "O arquivo leva o telefone do cliente?",
    detail: "O contrato do parceiro não diz.",
    blocks: { scope: "publicacao" },
  });
  await voce.criar("/epicos/EP-1/pedidos", {
    text: "Revise as pendências abertas.\nDiga quais ainda fazem sentido.",
  });
  await nomeada(a, "pedir-conferindo", "nome=pedir&pedido=S-1");
  await a.criar("/pedidos/S-1/responder", {
    answer: "A pergunta perdeu o sentido.",
    proposals: [{ pendencyKey: "P-2", action: "encerrar", reason: "Já decidido em D-1" }],
  });
  await nomeada(a, "pedir-respondido", "nome=pedir&pedido=S-1");
  const { answeredAt } = await a.ler<{ answeredAt: string }>("/pedidos/S-1");
  await voce.criar("/pedidos/S-1/concluir", { accepted: ["P-2"], answeredAt });
  for (let n = 1; n <= quantas; n++) await conferirTarefa(b, `T-${n}`);
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  await b.criar("/epicos/EP-1/fase/veredito", { verdict: "pode-subir", reason: "Refeito" });
  await pedir(b);
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  await pedir(a, "publicar");
  await nomeada(a, "mudar-publicando", "nome=mudar&epico=EP-1");
  await voce.criar("/epicos/EP-1/pedidos", {
    text: "A principal mudou e o PR está em conflito. Atualize a branch e resolva.",
  });
  await nomeada(a, "pedir-publicando", "nome=pedir&pedido=S-2");
  await voce.criar("/pedidos/S-2/retirar");
  await a.criar("/epicos/EP-1/documentos", documento("pedido-aprovacao"));
  const { pullRequest } = await a.criar("/epicos/EP-1/prs", {
    ...dadosDoPr({ branch: BRANCH }),
    description: descricaoDePr(SECOES),
  });
  await a.editar(`/prs/${pullRequest.id}`, { reviewState: "mudancas_pedidas" });
  await a.criar("/epicos/EP-1/fase/entregar", { note: "PR aberto" });
  await pedir(a);

  await voce.criar("/epicos/EP-1/fase/voltar-para-execucao", {
    reason: "o revisor pediu o nome do arquivo com a data",
  });
  await pedir(a);
  await a.criar("/epicos/EP-1/tarefas", {
    tasks: [etapa("Pôr a data no nome do arquivo", { targets })],
  });
  await a.criar("/epicos/EP-1/bugs", bug("Espaço sobrando no fim da linha"));
  await pedir(a, "executar-rodada-2");
  const nova = `T-${quantas + 1}`;
  await executar(a, nova, hash);
  await a.criar("/epicos/EP-1/fase/entregar", { note: "Atendido" });
  await conferirTarefa(b, nova);
  await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
  await b.criar("/epicos/EP-1/fase/veredito", { verdict: "ressalvas", reason: "Bug baixo" });
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  await pedir(a, "publicar-de-novo");
  await a.editar(`/prs/${pullRequest.id}`, { reviewState: "aprovado" });
  await a.criar("/epicos/EP-1/fase/entregar", { note: "Push feito" });
  await pedir(a);
  await voce.criar("/epicos/EP-1/fase/iniciar-subida");
  await pedir(a);
  await a.definir("/epicos/EP-1/passos", {
    steps: [
      { kind: "preparo", title: "Avisar o grupo" },
      { kind: "passo", title: "Subir a api" },
      { kind: "passo", title: "Ligar para uma loja" },
    ],
  });
  await pedir(a);
  await voce.criar("/epicos/EP-1/passos/1/feito", { kind: "preparo" });
  await pedir(a);
  for (const [n, nome] of [
    [1, "subir"],
    [2, "subir-ultimo"],
  ] as const) {
    await voce.criar(`/epicos/EP-1/passos/${n}/feito`);
    await pedir(a, nome);
    await a.criar(`/epicos/EP-1/passos/${n}/conferir`, { evidence: EVIDENCIA });
  }
  await pedir(a);
  await voce.criar("/tarefas/B-1/descartar", { reason: "Não vale a pena" });
  await voce.criar("/epicos/EP-1/fase/encerrar");
  await pedir(a, "encerrado");
  await nomeada(a, "mudar-encerrado", "nome=mudar&epico=EP-1");

  await pedir(a, undefined, "/epicos/EP-0/ordem");
  for (const [titulo, extra] of [
    ["Total errado no recibo", { criticality: "alta" }],
    ["Recibo sem data", { dependsOn: ["B-2"] }],
    ["Desconto some no balcão", { waitingOn: "resposta do parceiro" }],
  ] as const) {
    await a.criar("/epicos/EP-0/bugs", bug(titulo, { happensOnMain: true, ...extra }));
  }
  for (const chave of ["B-2", "B-3", "B-4"]) {
    await voce.criar(`/tarefas/${chave}/fila`, { queued: true });
  }
  await nomeada(a, "bugs-globais");
  await voce.criar("/epicos/EP-0/pedidos", {
    text: "Descarte os bugs que só acontecem no sistema antigo: ele será desligado.",
  });
  await nomeada(a, "pedir-bugs", "nome=pedir&pedido=S-3");
  await voce.criar("/pedidos/S-3/retirar");
  for (const [chave, repo, branch] of [
    ["B-2", api, "hotfix/total-errado-no-recibo"],
    ["B-3", web, "hotfix/recibo-sem-data"],
  ] as const) {
    repo.branch(branch);
    const commit = repo.commit(`fix: ${chave}`).slice(0, 10);
    await a.criar(`/tarefas/${chave}/assumir`);
    await a.criar(`/tarefas/${chave}/commit`, { repo: repo.nome, branch, hash: commit });
    await a.criar(`/tarefas/${chave}/criterio`, { n: 1, evidence: EVIDENCIA });
    await a.criar("/epicos/EP-0/documentos", { ...documento("roteiro-deploy"), taskKey: chave });
    await a.criar(`/tarefas/${chave}/entregar`, { note: "Corrigido" });
  }
  await nomeada(a, "bugs-conversa-nova", "nome=bugs-conferir");
  const c = await sessao("C");
  await nomeada(c, "bugs-conferir");
  for (const chave of ["B-2", "B-3"]) {
    await conferirTarefa(c, chave);
    await voce.criar(`/tarefas/${chave}/aprovar`);
  }
  await voce.criar("/empresas/exemplo/lotes", { taskKeys: ["B-2", "B-3"], title: "Recibos" });
  await nomeada(a, "bugs-publicar", "nome=bugs-publicar&lote=L-1");
  await nomeada(a, "bugs-subir-cedo", "nome=bugs-subir&lote=L-1");
  await pedir(a, undefined, "/epicos/EP-0/ordem");
  for (const [chave, repo, branch, numero] of [
    ["B-2", "api", "hotfix/total-errado-no-recibo", 7],
    ["B-3", "web", "hotfix/recibo-sem-data", 8],
  ] as const) {
    await a.criar("/lotes/L-1/prs", {
      ...dadosDoPr({ repo, branch, url: `https://github.com/exemplo/${repo}/pull/${numero}` }),
      taskKeys: [chave],
      description: descricaoDePr(SECOES),
    });
  }
  await a.criar("/lotes/L-1/documentos", documento("pedido-aprovacao"));
  await a.definir("/lotes/L-1/passos", {
    steps: [
      { kind: "passo", title: "Subir a api", taskKey: "B-2" },
      { kind: "passo", title: "Subir o site", taskKey: "B-3" },
    ],
  });
  await a.criar("/lotes/L-1/entregar", { note: "PRs abertos" });
  await pedir(a, undefined, "/empresas/exemplo/ordem?nome=bugs-publicar&lote=L-1");
  await voce.criar("/lotes/L-1/iniciar-subida");
  await voce.criar("/lotes/L-1/passos/1/feito");
  await nomeada(a, "bugs-subir", "nome=bugs-subir&lote=L-1");
  return { ordens, todas };
}
