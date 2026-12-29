import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import type {
  Actor,
  DeployStep,
  DocumentMeta,
  Epic,
  Pendency,
  PullRequest,
  Release,
  Task,
} from "@flux/core";
import { HOST, loadConfig } from "../src/config.ts";
import { startServer } from "../src/server.ts";
import { pdfDeUmaPagina, telaDoBalcao } from "./imagem.ts";
import { semearBugsEmMassa } from "./semear-bugs.ts";
import {
  type Assunto,
  BUGS_GLOBAIS,
  DOCUMENTOS,
  descricaoDePr,
  EMPRESA,
  EVIDENCIA,
} from "./semente.ts";

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

function caminhoReal(caminho: string): string {
  const absoluto = resolve(caminho);
  if (existsSync(absoluto)) return realpathSync(absoluto);
  return join(caminhoReal(dirname(absoluto)), basename(absoluto));
}

export function conferirDestino(home: string | undefined, usuario = homedir()): string {
  if (!home?.trim()) {
    throw new Error("Diga onde semear: FLUX_HOME=/caminho/de/teste. Nada foi gravado.");
  }
  const [destino, proibido] = [caminhoReal(home), caminhoReal(join(usuario, ".aiflux"))];
  if (destino === proibido || destino.startsWith(proibido + sep)) {
    throw new Error("Os dados de exemplo não vão para ~/.aiflux. Escolha outro FLUX_HOME.");
  }
  if (existsSync(destino) && readdirSync(destino).length > 0) {
    throw new Error(`${destino} já tem dados. Escolha uma pasta vazia ou que ainda não existe.`);
  }
  return destino;
}

function git(pasta: string, ...args: string[]): string {
  const autor = { NAME: "Ana Souza", EMAIL: "ana@example.invalid" };
  const herdado = Object.entries(process.env).filter(([nome]) => !nome.startsWith("GIT_"));
  return execFileSync("git", args, {
    cwd: pasta,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...Object.fromEntries(herdado),
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_AUTHOR_NAME: autor.NAME,
      GIT_AUTHOR_EMAIL: autor.EMAIL,
      GIT_COMMITTER_NAME: autor.NAME,
      GIT_COMMITTER_EMAIL: autor.EMAIL,
    },
  }).trim();
}

function criarRepositorio(base: string, nome: string) {
  const pasta = join(base, EMPRESA.id, nome);
  const remoto = join(base, "remotos", `${nome}.git`);
  mkdirSync(pasta, { recursive: true });
  mkdirSync(remoto, { recursive: true });
  git(remoto, "init", "--bare", "-q", "-b", "main");
  git(pasta, "init", "-q", "-b", "main");
  git(pasta, "remote", "add", "origin", remoto);
  let numero = 0;
  const commit = (branch: string, mensagem: string): string => {
    numero += 1;
    git(pasta, "checkout", "-q", branch);
    writeFileSync(join(pasta, `mudanca-${numero}.txt`), `${mensagem}\n`);
    git(pasta, "add", ".");
    git(pasta, "commit", "-q", "-m", mensagem);
    return git(pasta, "rev-parse", "HEAD");
  };
  writeFileSync(join(pasta, "LEIA.txt"), `${nome}\n`);
  git(pasta, "add", ".");
  git(pasta, "commit", "-q", "-m", "chore: início");
  return {
    nome,
    commit,
    branch: (branch: string) => git(pasta, "branch", branch, "main"),
    avancar: (quantos: number) => {
      for (let n = 1; n <= quantos; n++) commit("main", `chore: ajuste de rotina ${n}`);
    },
    enviar: (...branches: string[]) => {
      git(pasta, "push", "-q", "origin", "main", ...branches);
      git(pasta, "fetch", "-q", "origin");
    },
  };
}

export type Repositorio = ReturnType<typeof criarRepositorio>;
type Resposta = {
  epic: Epic;
  task: Task;
  tasks: Task[];
  bug: Task;
  pendency: Pendency;
  document: DocumentMeta;
  pullRequest: PullRequest;
  release: Release;
  steps: DeployStep[];
};
export type Cliente = ReturnType<typeof criarCliente>;

function criarCliente(
  servidor: { url: string; token: string },
  autor: Actor,
  passarTempo: () => void,
) {
  const enviar = async (metodo: string, rota: string, corpo: unknown = {}): Promise<Resposta> => {
    passarTempo();
    const resposta = await fetch(`${servidor.url}/api${rota}`, {
      method: metodo,
      headers: {
        "Content-Type": "application/json",
        Connection: "close",
        ...(autor.kind === "sessao"
          ? { "X-Flux-Actor": `sessao:${autor.sessionId}` }
          : { "X-Flux-Actor": "voce", "X-Flux-Token": servidor.token }),
      },
      body: JSON.stringify(corpo),
    });
    const texto = await resposta.text();
    if (!resposta.ok) throw new Error(`${metodo} ${rota}: ${resposta.status} ${texto}`);
    return JSON.parse(texto) as Resposta;
  };
  return {
    criar: (rota: string, corpo?: unknown) => enviar("POST", rota, corpo),
    definir: (rota: string, corpo: unknown) => enviar("PUT", rota, corpo),
    editar: (rota: string, corpo: unknown) => enviar("PATCH", rota, corpo),
  };
}

const exemplo = (nome: string): Buffer =>
  readFileSync(new URL(`./exemplos/${nome}`, import.meta.url));

const etapa = (title: string, criterios: string[], extra: object = {}) => ({
  title,
  criteria: criterios.map((text) => ({ text, howToVerify: "pnpm test" })),
  ...extra,
});

const FINAL = (targets: object[]) =>
  etapa("Validação final", ["Todos os testes passam", "A função foi usada no navegador"], {
    isFinalValidation: true,
    targets,
  });

export async function semear(home: string): Promise<{ home: string; pasta: string }> {
  const destino = conferirDestino(home);
  const base = mkdtempSync(join(tmpdir(), "flux-semente-"));
  const pasta = join(base, EMPRESA.id);
  const api = criarRepositorio(base, "api");
  const web = criarRepositorio(base, "web");
  let relogio = Date.now() - 24 * DIA;
  const irPara = (diasAtras: number) => {
    relogio = Date.now() - diasAtras * DIA;
  };
  const passarTempo = () => {
    relogio = Math.min(Date.now(), relogio + 3 * MINUTO);
  };
  const servidor = await startServer(
    { ...loadConfig({ FLUX_HOME: destino, FLUX_PORT: "0" }), host: HOST },
    { now: () => new Date(relogio) },
  );
  try {
    await gravar({ servidor, pasta, api, web, irPara, passarTempo });
  } finally {
    await servidor.stop();
  }
  return { home: destino, pasta };
}

type ArquivoDeExemplo = {
  type?: "anexo" | "referencia";
  dados?: Buffer;
  description: string;
  taskKey?: string | undefined;
};

type Cena = {
  servidor: { url: string; token: string };
  pasta: string;
  api: Repositorio;
  web: Repositorio;
  irPara: (diasAtras: number) => void;
  passarTempo: () => void;
};

async function gravar({ servidor, pasta, api, web, irPara, passarTempo }: Cena): Promise<void> {
  const voce = criarCliente(servidor, { kind: "voce" }, passarTempo);
  const abrir = async (sessionId: string, epicKey: string, role: string) => {
    const cliente = criarCliente(servidor, { kind: "sessao", sessionId }, passarTempo);
    await cliente.criar("/sessoes", { id: sessionId, cwd: pasta, epicKey, role });
    return { ...cliente, fechar: () => cliente.criar(`/sessoes/${sessionId}/fim`) };
  };
  const novoEpico = async (dados: object) =>
    (await voce.criar(`/empresas/${EMPRESA.id}/epicos`, dados)).epic.key;
  const documento = (cliente: Cliente, epico: string, type: string, assunto: Assunto) =>
    cliente.criar(`/epicos/${epico}/documentos`, { type, content: DOCUMENTOS[type]?.(assunto) });

  const gravarExemplo = (cliente: Cliente, epico: string, nome: string, dados: object) =>
    cliente.criar(`/epicos/${epico}/documentos`, { ...dados, content: exemplo(nome).toString() });
  const anexar = (
    cliente: Cliente,
    epico: string,
    fileName: string,
    { type = "anexo", dados = exemplo(fileName), ...extra }: ArquivoDeExemplo,
  ) =>
    cliente.criar(`/epicos/${epico}/documentos`, {
      type,
      fileName,
      contentBase64: dados.toString("base64"),
      ...extra,
    });

  const marcar = async (cliente: Cliente, chave: string, quantos: number) => {
    for (let n = 1; n <= quantos; n++) {
      await cliente.criar(`/tarefas/${chave}/criterio`, { n, evidence: EVIDENCIA });
    }
  };
  const executar = async (
    cliente: Cliente,
    chave: string,
    commit?: { em: Repositorio; branch: string; mensagem: string },
  ) => {
    const { task } = await cliente.criar(`/tarefas/${chave}/assumir`);
    if (commit) {
      const hash = commit.em.commit(commit.branch, commit.mensagem);
      await cliente.criar(`/tarefas/${chave}/commit`, {
        repo: commit.em.nome,
        branch: commit.branch,
        hash: hash.slice(0, 10),
        message: commit.mensagem,
      });
    }
    await marcar(cliente, chave, task.criteria.length);
    await cliente.criar(`/tarefas/${chave}/entregar`, {
      note: "Pronto, com testes.",
      ...(commit ? {} : { noCommitReason: "Só validação, sem mudança de código" }),
    });
  };
  const planejar = async (
    sessao: string,
    epico: string,
    assunto: Assunto,
    tasks: object[],
  ): Promise<string[]> => {
    const claude = await abrir(sessao, epico, "planejar");
    const criadas = await claude.criar(`/epicos/${epico}/tarefas`, { tasks });
    for (const tipo of ["plano", "plano-executivo"]) {
      await documento(claude, epico, tipo, assunto);
    }
    await claude.criar(`/epicos/${epico}/fase/entregar`, { note: "Plano pronto" });
    await claude.fechar();
    return criadas.tasks.map(({ key }) => key);
  };
  const aprovar = async (sessao: string, epico: string) => {
    await voce.criar(`/epicos/${epico}/fase/pedir-revisao`, {});
    const claude = await abrir(sessao, epico, "planejar");
    await claude.criar(`/epicos/${epico}/fase/entregar`, { note: "Plano revisado" });
    await claude.fechar();
    await voce.criar(`/epicos/${epico}/fase/aprovar-plano`);
  };
  const entregarExecucao = async (claude: Cliente, epico: string, assunto: Assunto) => {
    for (const tipo of ["relatorio", "roteiro-deploy"]) {
      await documento(claude, epico, tipo, assunto);
    }
    await claude.criar(`/epicos/${epico}/fase/entregar`, { note: "Tudo pronto" });
  };
  const conferir = async (
    claude: Cliente,
    epico: string,
    chaves: string[],
    assunto: Assunto,
    verdict: "pode-subir" | "ressalvas",
    texto?: string,
  ) => {
    for (const chave of chaves) {
      await claude.criar(`/tarefas/${chave}/conferir`, { result: "aprovar", evidence: EVIDENCIA });
    }
    await (texto
      ? gravarExemplo(claude, epico, texto, { type: "conferencia" })
      : documento(claude, epico, "conferencia", assunto));
    await claude.criar(`/epicos/${epico}/fase/veredito`, {
      verdict,
      reason:
        verdict === "ressalvas"
          ? "Funciona como combinado. Ficou um erro de acento na mensagem de saldo zerado."
          : "Tudo conferido, sem defeito aberto.",
    });
  };
  const publicar = async (
    sessao: string,
    epico: string,
    assunto: Assunto,
    prs: { repo: Repositorio; branch: string; numero: number; title: string; requires?: string }[],
  ) => {
    const claude = await abrir(sessao, epico, "publicar");
    for (const [indice, { repo, branch, numero, title, requires }] of prs.entries()) {
      repo.enviar(branch);
      const { pullRequest } = await claude.criar(`/epicos/${epico}/prs`, {
        title,
        url: `https://github.com/loja-exemplo/${repo.nome}/pull/${numero}`,
        repo: repo.nome,
        branch,
        description: descricaoDePr(assunto, repo.nome),
        order: indice + 1,
        ...(requires ? { requires } : {}),
      });
      await claude.editar(`/prs/${pullRequest.id}`, {
        checks: "passando",
        reviewState: "aprovado",
      });
    }
    await documento(claude, epico, "pedido-aprovacao", assunto);
    await claude.criar(`/epicos/${epico}/fase/entregar`, { note: "PRs abertos" });
    await claude.fechar();
  };
  const conferirPasso = (claude: Cliente, epico: string, n: number) =>
    claude.criar(`/epicos/${epico}/passos/${n}/conferir`, {
      evidence: `GET /saude devolveu 200 nas 2 instâncias, versão nova, 0 erros no log em 5 min (passo ${n})`,
    });

  await voce.criar("/empresas", { ...EMPRESA, rootPath: pasta });

  irPara(22);
  const cupom: Assunto = {
    titulo: "Cupom por loja",
    resumo: "Cada loja passa a criar os próprios cupons, com validade e limite de uso.",
    motivo: "Hoje o suporte cria os cupons à mão, cerca de 30 por semana.",
  };
  const encerrado = await novoEpico({
    title: cupom.titulo,
    code: "LE-98",
    objective: `${cupom.resumo} ${cupom.motivo}`,
  });
  const branchCupom = "feat/LE-98-cupom-por-loja";
  api.branch(branchCupom);
  const doCupom = await planejar("2b7d10aa-cupom-plano", encerrado, cupom, [
    etapa("Rota de cupons por loja", ["Cria cupom com validade", "Recusa cupom repetido"], {
      targets: [{ repo: "api", branch: branchCupom }],
    }),
    FINAL([{ repo: "api", branch: branchCupom }]),
  ]);
  await aprovar("3c8e21bb-cupom-revisao", encerrado);
  const executorDoCupom = await abrir("4d9f32cc-cupom-execucao", encerrado, "executar");
  await executar(executorDoCupom, doCupom[0] ?? "", {
    em: api,
    branch: branchCupom,
    mensagem: "feat(LE-98): cupom por loja",
  });
  await executar(executorDoCupom, doCupom[1] ?? "");
  await entregarExecucao(executorDoCupom, encerrado, cupom);
  await executorDoCupom.fechar();
  const conferenteDoCupom = await abrir("5ea043dd-cupom-conferencia", encerrado, "conferir");
  await conferir(conferenteDoCupom, encerrado, doCupom, cupom, "pode-subir");
  await conferenteDoCupom.fechar();
  await voce.criar(`/epicos/${encerrado}/fase/aprovar-conferencia`);
  await publicar("6fb154ee-cupom-publicacao", encerrado, cupom, [
    { repo: api, branch: branchCupom, numero: 38, title: "Cupom por loja" },
  ]);
  await voce.criar(`/epicos/${encerrado}/fase/iniciar-subida`);
  const subidaDoCupom = await abrir("70c265ff-cupom-subida", encerrado, "subir");
  await subidaDoCupom.definir(`/epicos/${encerrado}/passos`, {
    steps: [{ kind: "passo", title: "Publicar a api" }],
  });
  await voce.criar(`/epicos/${encerrado}/passos/1/feito`);
  await conferirPasso(subidaDoCupom, encerrado, 1);
  await subidaDoCupom.fechar();
  await voce.criar(`/epicos/${encerrado}/fase/encerrar`);

  irPara(15);
  const recibo: Assunto = {
    titulo: "Recibo por e-mail",
    resumo: "O cliente recebe o recibo por e-mail assim que o pagamento é confirmado.",
    motivo: "As lojas imprimem 4 mil recibos por dia, e metade vai para o lixo.",
  };
  const subir = await novoEpico({
    title: recibo.titulo,
    code: "LE-101",
    objective: `${recibo.resumo}\n\n${recibo.motivo}\n\n**Não pode quebrar:** a impressão no balcão continua como está.`,
    window: "Terça, das 22h às 23h",
  });
  const branchRecibo = "feat/LE-101-recibo-por-email";
  api.branch(branchRecibo);
  web.branch(branchRecibo);
  const alvosDoRecibo = [
    { repo: "api", branch: branchRecibo },
    { repo: "web", branch: branchRecibo },
  ];
  const doRecibo = await planejar("81d37600-recibo-plano", subir, recibo, [
    etapa("Envio do recibo ao confirmar o pagamento", ["O e-mail sai em até 1 minuto"], {
      targets: [alvosDoRecibo[0]],
    }),
    etapa("Botão para reenviar o recibo", ["O botão reenvia", "Mostra a data do último envio"], {
      targets: [alvosDoRecibo[1]],
    }),
    FINAL(alvosDoRecibo),
  ]);
  await aprovar("92e48711-recibo-revisao", subir);
  await voce.criar(`/epicos/${subir}/decisoes`, {
    text: "O recibo sai do endereço da loja, não do endereço geral.",
  });
  const executorDoRecibo = await abrir("a3f59822-recibo-execucao", subir, "executar");
  await executar(executorDoRecibo, doRecibo[0] ?? "", {
    em: api,
    branch: branchRecibo,
    mensagem: "feat(LE-101): enviar recibo ao confirmar o pagamento",
  });
  await executar(executorDoRecibo, doRecibo[1] ?? "", {
    em: web,
    branch: branchRecibo,
    mensagem: "feat(LE-101): botão para reenviar o recibo",
  });
  await executar(executorDoRecibo, doRecibo[2] ?? "");
  await entregarExecucao(executorDoRecibo, subir, recibo);
  await executorDoRecibo.fechar();
  const conferenteDoRecibo = await abrir("b406a933-recibo-conferencia", subir, "conferir");
  await conferir(conferenteDoRecibo, subir, doRecibo, recibo, "pode-subir");
  await conferenteDoRecibo.fechar();
  await voce.criar(`/epicos/${subir}/fase/aprovar-conferencia`);
  await publicar("c517ba44-recibo-publicacao", subir, recibo, [
    { repo: api, branch: branchRecibo, numero: 41, title: "Enviar recibo por e-mail" },
    {
      repo: web,
      branch: branchRecibo,
      numero: 57,
      title: "Botão para reenviar o recibo",
      requires: "PR da api publicado antes",
    },
  ]);
  irPara(0.2);
  await voce.criar(`/epicos/${subir}/fase/iniciar-subida`);
  const acompanhante = await abrir("d628cb55-recibo-subida", subir, "subir");
  await acompanhante.definir(`/epicos/${subir}/passos`, {
    steps: [
      { kind: "preparo", title: "Avisar o grupo de operação" },
      { kind: "preparo", title: "Conferir o backup da madrugada" },
      { kind: "preparo", title: "Deixar a versão anterior anotada" },
      { kind: "passo", title: "Aplicar a migração" },
      { kind: "passo", title: "Publicar a api" },
      { kind: "passo", title: "Publicar o site" },
      { kind: "passo", title: "Ligar a função para uma loja" },
      { kind: "passo", title: "Ligar para todas as lojas" },
    ],
  });
  for (const n of [1, 2, 3]) {
    await voce.criar(`/epicos/${subir}/passos/${n}/feito`, { kind: "preparo" });
  }
  for (const n of [1, 2]) {
    await voce.criar(`/epicos/${subir}/passos/${n}/feito`);
    await conferirPasso(acompanhante, subir, n);
  }
  await acompanhante.fechar();

  irPara(9);
  const estoque: Assunto = {
    titulo: "Estoque ao vivo no balcão",
    resumo: "O balcão mostra o saldo do produto no momento da venda, sem recarregar.",
    motivo: "Toda semana há venda de produto que já tinha acabado.",
  };
  const conferindo = await novoEpico({
    title: estoque.titulo,
    code: "LE-104",
    objective: `${estoque.resumo} ${estoque.motivo}`,
    verificationFocus: "O balcão não pode travar se o serviço de estoque cair.",
  });
  for (const [nome, dados, description] of [
    ["balcao-hoje.png", telaDoBalcao([209, 213, 219]), "Como o balcão mostra o saldo hoje"],
    ["balcao-pedido.png", telaDoBalcao([187, 247, 208]), "Como as gerentes querem ver o saldo"],
    ["pedido-do-comercial.md", exemplo("pedido-do-comercial.md"), "O pedido, nas palavras delas"],
    [
      "manual-do-leitor.pdf",
      pdfDeUmaPagina("Manual do leitor de codigo de barras"),
      "Manual do leitor usado no balcão",
    ],
  ] as const) {
    await anexar(voce, conferindo, nome, { type: "referencia", dados, description });
  }
  const branchEstoque = "feat/LE-104-estoque-ao-vivo";
  api.branch(branchEstoque);
  const doEstoque = await planejar("e739dc66-estoque-plano", conferindo, estoque, [
    etapa("Avisar o balcão quando o saldo muda", ["O saldo muda em até 2 segundos"], {
      targets: [{ repo: "api", branch: branchEstoque }],
    }),
    etapa("Funcionar sem o serviço de estoque", ["A venda segue com aviso de saldo antigo"], {
      targets: [{ repo: "api", branch: branchEstoque }],
    }),
    FINAL([{ repo: "api", branch: branchEstoque }]),
  ]);
  await voce.criar(`/epicos/${conferindo}/fase/pedir-revisao`, {});
  const revisorDoEstoque = await abrir("f84aed77-estoque-revisao", conferindo, "planejar");
  await anexar(revisorDoEstoque, conferindo, "tela-do-balcao.png", {
    dados: telaDoBalcao([187, 247, 208]),
    description: "Desenho aprovado da tela do balcão",
  });
  await anexar(revisorDoEstoque, conferindo, "contagem-por-loja.csv", {
    description: "Última contagem de cada loja",
  });
  await gravarExemplo(revisorDoEstoque, conferindo, "plano.md", { type: "plano" });
  await revisorDoEstoque.criar(`/epicos/${conferindo}/fase/entregar`, { note: "Plano revisado" });
  await revisorDoEstoque.fechar();
  await voce.criar(`/epicos/${conferindo}/fase/aprovar-plano`);
  const executorDoEstoque = await abrir("095bfe88-estoque-execucao", conferindo, "executar");
  for (const [indice, mensagem] of [
    "feat(LE-104): avisar o balcão quando o saldo muda",
    "feat(LE-104): seguir a venda sem o serviço de estoque",
  ].entries()) {
    await executar(executorDoEstoque, doEstoque[indice] ?? "", {
      em: api,
      branch: branchEstoque,
      mensagem,
    });
  }
  await executar(executorDoEstoque, doEstoque[2] ?? "");
  await anexar(executorDoEstoque, conferindo, "consultas-de-conferencia.sql", {
    description: "Consultas para conferir a carga inicial",
    taskKey: doEstoque[0],
  });
  await anexar(executorDoEstoque, conferindo, "saida-do-teste-de-carga.txt", {
    description: "Teste com 250 balcões abertos",
  });
  await entregarExecucao(executorDoEstoque, conferindo, estoque);
  await executorDoEstoque.fechar();

  irPara(4);
  const primeiroConferente = await abrir("0b6d1e88-estoque-rodada-1", conferindo, "conferir");
  await primeiroConferente.criar(`/tarefas/${doEstoque[0]}/conferir`, {
    result: "aprovar",
    evidence: EVIDENCIA,
  });
  await primeiroConferente.criar(`/tarefas/${doEstoque[1]}/conferir`, {
    result: "reprovar",
    reason: "A venda precisa fechar com o serviço de estoque parado.",
    hasDefect: false,
  });
  await gravarExemplo(primeiroConferente, conferindo, "conferencia-1.md", { type: "conferencia" });
  await primeiroConferente.criar(`/epicos/${conferindo}/fase/veredito`, {
    verdict: "nao-pode",
    reason: "O balcão trava sem o serviço de estoque.",
  });
  await primeiroConferente.fechar();
  const correcao = await abrir("1c7e2f99-estoque-correcao", conferindo, "executar");
  await executar(correcao, doEstoque[1] ?? "", {
    em: api,
    branch: branchEstoque,
    mensagem: "fix(LE-104): fechar a venda sem esperar o serviço de estoque",
  });
  await entregarExecucao(correcao, conferindo, estoque);
  await correcao.fechar();

  irPara(0.4);
  const conferente = await abrir("1a6c0f99-estoque-conferencia", conferindo, "conferir");
  const { bug: semAcento } = await conferente.criar(`/epicos/${conferindo}/bugs`, {
    title: "Mensagem de saldo zerado sem acento",
    description: 'Aparece "Nao ha saldo" quando o produto acaba.',
    criticality: "baixa",
    happensOnMain: false,
    criteria: [{ text: "A mensagem aparece com acento", howToVerify: "pnpm test" }],
  });
  await gravarExemplo(conferente, conferindo, "roteiro-do-bug.md", {
    type: "roteiro-deploy",
    taskKey: semAcento.key,
  });
  await conferir(
    conferente,
    conferindo,
    doEstoque.slice(1),
    estoque,
    "ressalvas",
    "conferencia-2.md",
  );
  await conferente.fechar();

  irPara(3);
  const exportar: Assunto = {
    titulo: "Exportar pedidos em planilha",
    resumo: "O lojista baixa os pedidos do período em CSV, sem pedir ao suporte.",
    motivo: "O suporte recebe 25 pedidos de planilha por semana.",
  };
  const executando = await novoEpico({
    title: exportar.titulo,
    code: "LE-107",
    objective: `${exportar.resumo} ${exportar.motivo}\n\n**Não pode quebrar:** a listagem de pedidos no horário de pico.\n\nJá combinado:\n\n- só pedidos da própria loja\n- no máximo 90 dias por arquivo`,
  });
  const branchExportar = "feat/LE-107-exportar-pedidos";
  api.branch(branchExportar);
  web.branch(branchExportar);
  const naApi = { targets: [{ repo: "api", branch: branchExportar }] };
  const naWeb = { targets: [{ repo: "web", branch: branchExportar }] };
  const [consulta, arquivo, permissao, limite, botao, periodo, andamento, envio, ajuda] =
    await planejar("2b7d10ab-exportar-plano", executando, exportar, [
      etapa("Consulta de pedidos por período", ["Filtra por loja", "Filtra por data"], naApi),
      etapa("Gerar o arquivo CSV", ["Abre no editor de planilha", "Acentos corretos"], naApi),
      etapa("Permissão para exportar", ["Só o dono da loja exporta"], naApi),
      etapa("Limite de 90 dias por arquivo", ["Recusa período maior"], naApi),
      etapa("Botão de exportar na lista", ["O botão baixa o arquivo"], naWeb),
      etapa("Escolha do período", ["Aceita o mesmo dia", "Mostra o limite"], naWeb),
      etapa(
        "Andamento da exportação",
        [
          "Mostra a porcentagem",
          "Avisa quando termina",
          "Permite cancelar",
          "Mostra o erro",
          "Volta ao ponto ao recarregar",
        ],
        naWeb,
      ),
      etapa("Enviar a planilha ao parceiro de entrega", ["O parceiro recebe o arquivo"], naApi),
      etapa("Texto de ajuda da exportação", ["Explica o limite"], naWeb),
      FINAL([...naApi.targets, ...naWeb.targets]),
    ]);
  await aprovar("3c8e21bc-exportar-revisao", executando);
  const { pendency: separador } = await voce.criar(`/epicos/${executando}/pendencias`, {
    kind: "decisao",
    title: "Qual separador usar no arquivo?",
    options: ["Vírgula", "Ponto e vírgula"],
    recommendation: "Ponto e vírgula",
    blocks: { scope: "tarefa", ref: arquivo },
  });
  await voce.criar(`/pendencias/${separador.key}/resolver`, { answer: "Ponto e vírgula" });
  api.avancar(12);
  web.avancar(4);
  irPara(1);
  const executora = "9d1f4c2e-exportar-execucao";
  const claude = await abrir(executora, executando, "executar");
  await claude.criar(`/epicos/${executando}/decisoes`, {
    text: "A exportação lê da réplica, para não pesar no banco principal.",
  });
  const prontas: [string | undefined, Repositorio, string][] = [
    [consulta, api, "feat(LE-107): consulta de pedidos por período"],
    [arquivo, api, "feat(LE-107): gerar o arquivo CSV"],
    [permissao, api, "feat(LE-107): permissão para exportar"],
    [limite, api, "feat(LE-107): limite de 90 dias por arquivo"],
    [botao, web, "feat(LE-107): botão de exportar na lista"],
    [periodo, web, "feat(LE-107): escolha do período"],
  ];
  for (const [chave = "", em, mensagem] of prontas) {
    await executar(claude, chave, { em, branch: branchExportar, mensagem });
  }
  const revisor = await abrir("4d9f32cd-exportar-apoio", executando, "conferir");
  for (const chave of [consulta, arquivo, permissao, limite, botao]) {
    await revisor.criar(`/tarefas/${chave}/conferir`, { result: "aprovar", evidence: EVIDENCIA });
  }
  await revisor.fechar();
  for (const chave of [consulta, arquivo, permissao]) {
    await voce.criar(`/tarefas/${chave}/aprovar`);
  }
  const { pendency: parceiro } = await claude.criar(`/epicos/${executando}/pendencias`, {
    kind: "dependencia",
    title: "Endereço para onde enviar a planilha",
    detail: "O parceiro precisa informar o endereço de envio e a senha de homologação.",
    whoDecides: "Parceiro de entrega",
    blocks: { scope: "tarefa", ref: envio },
  });
  await claude.criar(`/tarefas/${envio}/assumir`);
  await claude.criar(`/tarefas/${envio}/bloquear`, {
    reason: "Falta o endereço do parceiro.",
    pendencyKey: parceiro.key,
  });
  for (const [title, criticality] of [
    ["Planilha sai sem o nome do cliente", "alta"],
    ["Nome do arquivo sem a data", "baixa"],
  ]) {
    await claude.criar(`/epicos/${executando}/bugs`, {
      title,
      description: "Visto ao abrir a planilha de teste.",
      criticality,
      happensOnMain: false,
      criteria: [{ text: "A planilha sai certa", howToVerify: "pnpm test" }],
      ...naApi,
    });
  }
  irPara(0.05);
  await claude.criar(`/tarefas/${andamento}/assumir`);
  web.commit(branchExportar, "feat(LE-107): mostrar o andamento da exportação");
  await marcar(claude, andamento ?? "", 3);
  await claude.criar(`/epicos/${executando}/notas`, {
    text: `${ajuda} fica por último, depois de fechar os textos da tela.`,
  });

  irPara(1.1);
  const assinatura: Assunto = {
    titulo: "Assinatura de produtos",
    resumo: "O cliente escolhe receber o mesmo produto todo mês, com cobrança automática.",
    motivo: "Um em cada cinco clientes repete a mesma compra todo mês.",
  };
  const planejando = await novoEpico({
    title: assinatura.titulo,
    code: "LE-110",
    objective: `${assinatura.resumo} ${assinatura.motivo}`,
  });
  const branchAssinatura = "feat/LE-110-assinatura";
  const alvosDaAssinatura = [{ repo: "api", branch: branchAssinatura }];
  const planejador = await abrir("5ea043de-assinatura-perguntas", planejando, "planejar");
  for (const pergunta of [
    {
      kind: "decisao",
      title: "O que acontece quando a cobrança falha?",
      detail: "O cartão pode vencer entre um mês e outro. A regra muda a tela e os avisos.",
      options: ["Tentar por 3 dias e pausar", "Cancelar na primeira falha"],
      recommendation: "Tentar por 3 dias e pausar",
    },
    {
      kind: "decisao",
      title: "O preço muda para quem já assina?",
      detail: "Quando o preço do produto sobe, a assinatura pode manter o preço antigo.",
      options: ["Mantém o preço por 12 meses", "Segue o preço do produto"],
      recommendation: "Mantém o preço por 12 meses",
    },
    {
      kind: "pergunta",
      title: "O cliente pode pular um mês?",
      detail: "Se puder, a entrega e a cobrança do mês não acontecem.",
    },
  ]) {
    await planejador.criar(`/epicos/${planejando}/pendencias`, {
      ...pergunta,
      blocks: { scope: "inicio" },
    });
  }
  await planejador.fechar();
  await planejar("6fb154ef-assinatura-plano", planejando, assinatura, [
    etapa("Cadastro da assinatura", ["O cliente escolhe o dia"], { targets: alvosDaAssinatura }),
    etapa("Cobrança mensal", ["Cobra no dia escolhido"], { targets: alvosDaAssinatura }),
    FINAL(alvosDaAssinatura),
  ]);

  irPara(6);
  const global = "EP-0";
  const relator = await abrir("70c26500-bugs-registro", global, "livre");
  const bugs: string[] = [];
  for (const [title, criticality, extra] of BUGS_GLOBAIS) {
    const { bug } = await relator.criar(`/epicos/${global}/bugs`, {
      title,
      description: "Acontece em produção. Relatado por uma loja.",
      criticality,
      happensOnMain: true,
      criteria: [{ text: "O caso relatado passa a funcionar", howToVerify: "pnpm test" }],
      ...extra,
    });
    bugs.push(bug.key);
  }
  await relator.fechar();
  const doBug = (n: number) => bugs[n - 1] ?? "";
  const corretor = await abrir("81d37601-bugs-correcao", global, "executar");
  for (const n of [4, 10, 12, 21, 22, 23]) {
    const branch = `hotfix/bug-${doBug(n).toLowerCase()}`;
    api.branch(branch);
    await voce.criar(`/tarefas/${doBug(n)}/fila`, { queued: true });
    const { task } = await corretor.criar(`/tarefas/${doBug(n)}/assumir`);
    const mensagem = `fix: ${task.title.toLowerCase()}`;
    await corretor.criar(`/tarefas/${doBug(n)}/commit`, {
      repo: "api",
      branch,
      hash: api.commit(branch, mensagem).slice(0, 10),
      message: mensagem,
    });
    await marcar(corretor, doBug(n), 1);
    await corretor.criar(`/epicos/${global}/documentos`, {
      type: "roteiro-deploy",
      taskKey: doBug(n),
      content: DOCUMENTOS["roteiro-deploy"]?.(exportar),
    });
    await corretor.criar(`/tarefas/${doBug(n)}/entregar`, { note: "Corrigido, com teste." });
  }
  await corretor.fechar();
  irPara(2);
  const conferenteDeBugs = await abrir("92e48712-bugs-conferencia", global, "conferir");
  for (const n of [4, 10, 21, 22]) {
    await conferenteDeBugs.criar(`/tarefas/${doBug(n)}/conferir`, {
      result: "aprovar",
      evidence: EVIDENCIA,
    });
  }
  await conferenteDeBugs.fechar();
  for (const n of [21, 22]) await voce.criar(`/tarefas/${doBug(n)}/aprovar`);
  await voce.criar(`/tarefas/${doBug(28)}/descartar`, { reason: "Não vale o esforço." });
  for (const n of [1, 2, 5]) await voce.criar(`/tarefas/${doBug(n)}/fila`, { queued: true });

  await semearBugsEmMassa({
    voce,
    abrir,
    irPara,
    epicos: [executando, encerrado, subir],
    jaExistem: BUGS_GLOBAIS.length,
    api,
    web,
  });

  api.enviar(branchExportar);
  irPara(0);
  await claude.criar(`/sessoes/${executora}/sinal`);
}

if (import.meta.main) {
  try {
    const { home, pasta } = await semear(conferirDestino(process.env.FLUX_HOME));
    console.log(`Dados de exemplo em ${home}`);
    console.log(`Repositórios de exemplo em ${pasta}`);
    console.log("A conversa de exemplo conta como ativa por 15 minutos.");
    console.log(`Para abrir: FLUX_HOME=${home} FLUX_PORT=27999 node packages/server/dist/main.js`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
