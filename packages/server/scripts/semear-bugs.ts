import { slugify } from "@flux/core";
import type { Cliente, Repositorio } from "./semear.ts";
import { type Assunto, DOCUMENTOS, descricaoDePr, EMPRESA, EVIDENCIA } from "./semente.ts";
import {
  BUGS_NO_TOTAL,
  type BugEmMassa,
  bugsEmMassa,
  passosDoRoteiro,
  roteiroDoBug,
} from "./semente-bugs.ts";

type Sessao = Cliente & { fechar: () => Promise<unknown> };
type Cena = {
  voce: Cliente;
  abrir: (sessionId: string, epicKey: string, role: string) => Promise<Sessao>;
  irPara: (diasAtras: number) => void;
  epicos: string[];
  jaExistem: number;
  api: Repositorio;
  web: Repositorio;
};
type Bug = { chave: string; repo: string; branch: string; assunto: Assunto };
const GLOBAL = "EP-0";
const LINK = "https://github.com/loja-exemplo";

const ENCADEADOS: [titulo: string, repo: "api" | "web", dependeDe: number[]][] = [
  ["Cálculo do frete grátis usa o preço sem desconto", "api", []],
  ["Carrinho mostra frete grátis que a api recusa", "web", [0]],
  ["Resumo do pedido repete a linha do frete", "web", [0]],
  ["Recibo não mostra o frete grátis", "api", [1, 2]],
];

const RESERVA = {
  emProducao: 4,
  publicados: 3,
  prontos: 7,
  conferidos: 6,
  aguardando: 10,
  andamento: 2,
  bloqueados: 2,
  descartados: 7,
};

export async function semearBugsEmMassa(cena: Cena): Promise<void> {
  const { voce, abrir, irPara, jaExistem } = cena;
  irPara(5.5);
  const relator = await abrir("a3f15c02-bugs-levantamento", GLOBAL, "livre");
  const registrar = async ({ repo, dados, epico }: BugEmMassa, dependsOn: string[] = []) => {
    const branch = `hotfix/${slugify(`${repo} ${dados.title}`)}`;
    const { bug } = await relator.criar(`/epicos/${epico ?? GLOBAL}/bugs`, {
      happensOnMain: true,
      criteria: [{ text: "O caso relatado passa a funcionar", howToVerify: "pnpm test" }],
      ...dados,
      targets: [{ repo, branch }],
      dependsOn,
    });
    return { chave: bug.key, repo, branch, assunto: assuntoDe(bug.title) };
  };
  const encadeados: Bug[] = [];
  for (const [title, repo, dependeDe] of ENCADEADOS) {
    const dados = { title, criticality: "alta", severityConfirmed: true };
    encadeados.push(
      await registrar(
        { repo, dados, epico: null },
        dependeDe.map((n) => encadeados[n]?.chave ?? ""),
      ),
    );
  }
  const massa = bugsEmMassa(BUGS_NO_TOTAL - jaExistem - ENCADEADOS.length, cena.epicos);
  const bugs: Bug[] = [];
  for (const [n, item] of massa.entries()) {
    const anterior = n % 17 === 9 ? bugs[n - 1] : undefined;
    bugs.push(await registrar(item, anterior === undefined ? [] : [anterior.chave]));
  }
  await relator.fechar();

  const livres = bugs.filter(
    (_, n) => n % 4 === 3 && n % 15 > 1 && n % 17 !== 9 && massa[n]?.dados.waitingOn === null,
  );
  const separar = (quantos: number) => livres.splice(0, quantos);
  const emProducao = separar(RESERVA.emProducao);
  const publicados = separar(RESERVA.publicados);
  const prontos = separar(RESERVA.prontos);
  const conferidos = separar(RESERVA.conferidos);
  const aguardando = separar(RESERVA.aguardando);
  const andamento = separar(RESERVA.andamento);
  const bloqueados = separar(RESERVA.bloqueados);
  const descartados = separar(RESERVA.descartados);

  irPara(5);
  const corretor = await abrir("b4a26d13-bugs-correcao", GLOBAL, "executar");
  const corrigidos = [...encadeados, ...emProducao, ...publicados, ...prontos, ...conferidos];
  for (const bug of [...corrigidos, ...aguardando]) await corrigir(corretor, bug, cena);
  await corretor.fechar();

  irPara(4);
  const conferente = await abrir("c5b37e24-bugs-conferencia", GLOBAL, "conferir");
  for (const { chave } of corrigidos) {
    await conferente.criar(`/tarefas/${chave}/conferir`, {
      result: "aprovar",
      evidence: EVIDENCIA,
    });
  }
  await conferente.fechar();
  for (const { chave } of [...encadeados, ...emProducao, ...publicados, ...prontos]) {
    await voce.criar(`/tarefas/${chave}/aprovar`);
  }

  irPara(3);
  const publicador = await abrir("d6c48f35-bugs-publicacao", GLOBAL, "publicar");
  const publicar = async (titulo: string, lote: Bug[], janela: string, primeiroPr: number) => {
    const { release } = await voce.criar(`/empresas/${EMPRESA.id}/lotes`, {
      title: titulo,
      window: janela,
      taskKeys: lote.map(({ chave }) => chave),
    });
    const prs: string[] = [];
    for (const [indice, bug] of lote.entries()) {
      const { pullRequest } = await publicador.criar(
        `/lotes/${release.key}/prs`,
        dadosDoPr(bug, primeiroPr + indice),
      );
      prs.push(pullRequest.id);
    }
    await publicador.criar(`/lotes/${release.key}/documentos`, {
      type: "pedido-aprovacao",
      content: DOCUMENTOS["pedido-aprovacao"]?.({
        titulo,
        resumo: lote.map(({ assunto }) => `- ${assunto.titulo}`).join("\n"),
        motivo: "",
      }),
    });
    const { steps } = await publicador.definir(`/lotes/${release.key}/passos`, {
      steps: lote.flatMap(({ chave, repo }) =>
        passosDoRoteiro(repo).map((passo) => ({ ...passo, taskKey: chave })),
      ),
    });
    await publicador.criar(`/lotes/${release.key}/entregar`, { note: "PRs abertos" });
    return { rota: `/lotes/${release.key}`, prs, steps };
  };

  const encerrado = await publicar("Correções da semana 30", emProducao, "Terça, 22h", 201);
  await voce.criar(`${encerrado.rota}/iniciar-subida`);
  for (const { kind, n } of encerrado.steps) {
    await voce.criar(`${encerrado.rota}/passos/${n}/feito`, { kind });
    if (kind === "passo") {
      await publicador.criar(`${encerrado.rota}/passos/${n}/conferir`, { evidence: EVIDENCIA });
    }
  }
  await voce.criar(`${encerrado.rota}/encerrar`);

  irPara(2.5);
  const aberto = await publicar("Correções de telas e acesso", publicados, "Quinta, 22h", 211);
  await publicador.fechar();
  await voce.editar(`/prs/${aberto.prs[0]}`, { state: "mergeado", reviewState: "aprovado" });

  const deOutraPessoa = bugs.filter((_, n) => [40, 71, 102].includes(n));
  for (const [indice, state] of ["aberto", "mergeado", "fechado"].entries()) {
    const bug = deOutraPessoa[indice] as Bug;
    const { pullRequest } = await voce.criar(`/epicos/${GLOBAL}/prs`, {
      ...dadosDoPr(bug, 180 + indice),
      existing: true,
    });
    if (state !== "aberto") await voce.editar(`/prs/${pullRequest.id}`, { state });
  }

  for (const [indice, bug] of [...andamento, ...bloqueados].entries()) {
    const sessao = await abrir(`e7d5${indice}a46-bugs-correcao`, GLOBAL, "executar");
    await sessao.criar(`/tarefas/${bug.chave}/assumir`);
    if (indice % 2 === 1) await gravarRoteiro(sessao, bug);
    if (indice >= RESERVA.andamento) {
      await sessao.criar(`/tarefas/${bug.chave}/bloquear`, {
        reason: "Falta acesso ao ambiente de homologação.",
      });
    }
    await sessao.fechar();
  }
  for (const { chave } of descartados) {
    await voce.criar(`/tarefas/${chave}/descartar`, { reason: "Não se repete na versão atual." });
  }
  const ocupados = new Set([...andamento, ...bloqueados, ...descartados].map(({ chave }) => chave));
  const naFila = livres.filter(({ chave }) => !ocupados.has(chave)).slice(0, 5);
  const esperando = bugs.find((_, n) => massa[n]?.dados.waitingOn) as Bug;
  await voce.criar(`/empresas/${EMPRESA.id}/bugs/fila`, {
    taskKeys: [...naFila, esperando].map(({ chave }) => chave),
  });
}

const assuntoDe = (titulo: string): Assunto => ({
  titulo,
  resumo: `O caso "${titulo.toLowerCase()}" deixa de acontecer.`,
  motivo: "Relatado por uma loja.",
});

const dadosDoPr = ({ chave, repo, branch, assunto }: Bug, numero: number) => ({
  title: `fix: ${assunto.titulo.toLowerCase()}`,
  url: `${LINK}/${repo}/pull/${numero}`,
  repo,
  branch,
  description: descricaoDePr(assunto, repo),
  taskKeys: [chave],
});

const gravarRoteiro = (cliente: Cliente, { chave, repo, assunto }: Bug) =>
  cliente.criar(`/epicos/${GLOBAL}/documentos`, {
    type: "roteiro-deploy",
    taskKey: chave,
    content: roteiroDoBug(assunto, repo),
  });

async function corrigir(cliente: Cliente, bug: Bug, { api, web }: Cena): Promise<void> {
  const { chave, repo, branch, assunto } = bug;
  const message = `fix: ${assunto.titulo.toLowerCase()}`;
  const real = { api, web }[repo];
  real?.branch(branch);
  const hash = real
    ? real.commit(branch, message).slice(0, 10)
    : Number(chave.slice(2)).toString(16).padStart(10, "c0de");
  await cliente.criar(`/tarefas/${chave}/assumir`);
  await cliente.criar(`/tarefas/${chave}/commit`, { repo, branch, hash, message });
  await cliente.criar(`/tarefas/${chave}/criterio`, { n: 1, evidence: EVIDENCIA });
  await gravarRoteiro(cliente, bug);
  await cliente.criar(`/tarefas/${chave}/entregar`, { note: "Corrigido, com teste." });
}
