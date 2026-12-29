import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Action,
  type Company,
  DEFAULT_PR_STANDARD,
  type Decision,
  type DeployStep,
  type DocumentMeta,
  type Epic,
  type Event,
  type Pendency,
  type PullRequest,
  type Refusal,
  type Release,
  type Session,
  type Task,
} from "@flux/core";
import { expect } from "vitest";
import { type Config, loadConfig } from "../src/config.ts";
import type { Store } from "../src/db/store.ts";
import type { GitReader } from "../src/git/git.ts";
import type { OracleSettings } from "../src/oracle/runner.ts";
import { startServer } from "../src/server.ts";

export interface ServidorDeTeste {
  url: string;
  home: string;
  token: string;
  store: Store;
  parar: () => Promise<void>;
}

type Opcoes = Partial<Pick<Config, "webDir" | "home">> & {
  agora?: () => Date;
  git?: GitReader;
  oraculo?: Partial<OracleSettings>;
};

export async function iniciarServidorDeTeste(opcoes: Opcoes = {}): Promise<ServidorDeTeste> {
  const { agora, git, oraculo, ...config } = opcoes;
  const home = opcoes.home ?? (await mkdtemp(join(tmpdir(), "flux-teste-")));
  const servidor = await startServer(
    { ...loadConfig({ FLUX_HOME: home, FLUX_PORT: "0" }), ...config },
    {
      ...(agora ? { now: agora } : {}),
      ...(git ? { git } : {}),
      ...(oraculo ? { oracle: oraculo } : {}),
    },
  );

  return {
    url: servidor.url,
    home,
    token: servidor.token,
    store: servidor.store,
    parar: async () => {
      await servidor.stop();
      if (opcoes.home === undefined) await rm(home, { recursive: true, force: true });
    },
  };
}

export type Resposta = {
  changed: boolean;
  company: Company;
  epic: Epic;
  task: Task;
  tasks: Task[];
  bug: Task;
  pendency: Pendency;
  decision: Decision;
  document: DocumentMeta;
  version: number;
  session: Session;
  steps: DeployStep[];
  release: Release;
  pullRequest: PullRequest;
  pullRequests: PullRequest[];
  read: boolean;
  events: Event[];
  next: number | null;
  nextActions: Action[];
};
export type Metodo = "GET" | "POST" | "PATCH" | "PUT";
export type Cliente = ReturnType<typeof criarCliente>;

export function criarCliente(servidor: ServidorDeTeste, autor: string, empresa?: string) {
  const enviar = (metodo: Metodo, rota: string, corpo?: unknown) => {
    const url = new URL(`${servidor.url}/api${rota}`);
    if (empresa) url.searchParams.set("empresa", empresa);
    return fetch(url, {
      method: metodo,
      headers: {
        "X-Flux-Actor": autor,
        ...(autor.startsWith("sessao:") ? {} : { "X-Flux-Token": servidor.token }),
        ...(metodo === "GET" ? {} : { "Content-Type": "application/json" }),
      },
      ...(metodo === "GET" ? {} : { body: JSON.stringify(corpo ?? {}) }),
    });
  };
  const aceitar = async <T = Resposta>(
    metodo: Metodo,
    rota: string,
    corpo?: unknown,
  ): Promise<T> => {
    const resposta = await enviar(metodo, rota, corpo);
    const texto = await resposta.text();
    expect(resposta.ok, `${metodo} ${rota}: ${resposta.status} ${texto}`).toBe(true);
    return JSON.parse(texto) as T;
  };
  const enviarArquivo = (
    rota: string,
    corpo: Uint8Array | ReadableStream,
    cabecalhos: Record<string, string> = {},
  ) => {
    const token = autor.startsWith("sessao:") ? {} : { "X-Flux-Token": servidor.token };
    return fetch(`${servidor.url}/api${rota}`, {
      method: "POST",
      headers: {
        "X-Flux-Actor": autor,
        "Content-Type": "application/octet-stream",
        ...token,
        ...cabecalhos,
      },
      body: corpo,
      duplex: "half",
    } as RequestInit);
  };
  return {
    enviar,
    enviarArquivo,
    ler: <T = Resposta>(rota: string) => aceitar<T>("GET", rota),
    criar: <T = Resposta>(rota: string, corpo?: unknown) => aceitar<T>("POST", rota, corpo),
    editar: <T = Resposta>(rota: string, corpo: unknown) => aceitar<T>("PATCH", rota, corpo),
    definir: <T = Resposta>(rota: string, corpo: unknown) => aceitar<T>("PUT", rota, corpo),
    recusado: async (
      codigo: string,
      metodo: Metodo,
      rota: string,
      corpo?: unknown,
      status = 409,
    ): Promise<Refusal> => {
      const resposta = await enviar(metodo, rota, corpo);
      const erro = (await resposta.json()) as Refusal;
      expect({ status: resposta.status, code: erro.code }, JSON.stringify(erro)).toEqual({
        status,
        code: codigo,
      });
      expect(Object.keys(erro).sort()).toEqual(["code", "message", "next"]);
      expect(erro.message).not.toBe("");
      expect(erro.next).toMatch(/\bflux [a-z]|\/flux:[a-z]|\bna tela\b/);
      expect(erro.next).toMatch(/^[^\p{Lu}]/u);
      return erro;
    },
  };
}

export const EVIDENCIA =
  "pnpm test: 118 arquivos, 956 testes, 0 falhas; GET /v1/itens devolveu 200 com 3 itens";

const TITULOS: Record<string, string[]> = {
  plano: [
    "Resumo técnico",
    "Situação atual",
    "Impacto",
    "Solução",
    "Estratégia de testes",
    "Deploy e volta",
    "O que não foi conferido",
  ],
  "plano-executivo": [
    "Resumo",
    "Descrição da mudança",
    "Justificativa",
    "Análise de impacto",
    "Riscos",
    "Plano de execução",
    "Plano de rollback",
  ],
  relatorio: ["Em resumo", "O que foi feito", "Como foi testado", "O que falta"],
  conferencia: [
    "Veredito",
    "Bloqueios",
    "Ressalvas",
    "Defeitos encontrados",
    "O que foi conferido e passou",
    "O que não foi possível conferir",
    "Diferenças entre os documentos e o observado",
  ],
  "roteiro-deploy": ["Antes de começar", "Passo 1: subir a api", "Volta completa"],
  "pedido-aprovacao": ["Pedido"],
};

export const documento = (type: string, texto = "Conteúdo.") => ({
  type,
  content: (TITULOS[type] ?? ["Notas"]).map((titulo) => `## ${titulo}\n\n${texto}\n`).join("\n"),
});

export const etapa = (title: string, extra: object = {}) => ({
  title,
  criteria: [{ text: "A exportação funciona", howToVerify: "pnpm test" }],
  ...extra,
});

export const bug = (title: string, extra: object = {}) => ({
  title,
  description: "A exportação sai sem o cabeçalho.",
  criticality: "baixa",
  happensOnMain: false,
  criteria: [{ text: "O cabeçalho aparece", howToVerify: "pnpm test" }],
  ...extra,
});

export type Cena = {
  servidor: ServidorDeTeste;
  pasta: string;
  voce: Cliente;
  a: Cliente;
  b: Cliente;
  sessao: (id: string, extra?: object) => Promise<Cliente>;
};

export async function montarCena(opcoes: Opcoes = {}): Promise<Cena> {
  const servidor = await iniciarServidorDeTeste(opcoes);
  const pasta = join(servidor.home, "empresa");
  await mkdir(pasta);
  const voce = criarCliente(servidor, "voce");
  await voce.criar("/empresas", { id: "exemplo", name: "Exemplo", rootPath: pasta });
  const sessao = async (id: string, extra: object = {}) => {
    const cliente = criarCliente(servidor, `sessao:${id}`);
    await cliente.criar("/sessoes", { id, cwd: pasta, ...extra });
    return cliente;
  };
  return { servidor, pasta, voce, sessao, a: await sessao("A"), b: await sessao("B") };
}

export const codigos = ({ nextActions }: Pick<Resposta, "nextActions">) =>
  nextActions.map((acao) => `${acao.actor}:${acao.code}`);

export async function criarEpico({ voce }: Cena, extra: object = {}): Promise<string> {
  const { epic } = await voce.criar("/empresas/exemplo/epicos", { title: "Exportar", ...extra });
  return epic.key;
}

export async function levarParaExecucao(
  cena: Cena,
  tarefas: object[] = [etapa("Validação final", { isFinalValidation: true })],
  extra: object = {},
): Promise<{ epico: string; chaves: string[] }> {
  const { a, voce } = cena;
  const epico = await criarEpico(cena, extra);
  const { tasks } = await a.criar(`/epicos/${epico}/tarefas`, { tasks: tarefas });
  for (const tipo of ["plano", "plano-executivo"]) {
    await a.criar(`/epicos/${epico}/documentos`, documento(tipo));
  }
  await a.criar(`/epicos/${epico}/fase/entregar`, { note: "Plano pronto" });
  await voce.criar(`/epicos/${epico}/fase/aprovar-sem-revisao`, { reason: "Mudança pequena" });
  return { epico, chaves: tasks.map((task) => task.key) };
}

export async function entregarTarefa(cliente: Cliente, chave: string): Promise<void> {
  const { task } = await cliente.criar(`/tarefas/${chave}/assumir`);
  for (const { n } of task.criteria) {
    await cliente.criar(`/tarefas/${chave}/criterio`, { n, evidence: EVIDENCIA });
  }
  await cliente.criar(`/tarefas/${chave}/entregar`, { note: "Pronto", noCommitReason: "Só texto" });
}

export async function conferirTarefa(cliente: Cliente, chave: string): Promise<void> {
  await cliente.criar(`/tarefas/${chave}/conferir`, { result: "aprovar", evidence: EVIDENCIA });
}

export async function entregarExecucao(cliente: Cliente, epico: string): Promise<Resposta> {
  for (const tipo of ["relatorio", "roteiro-deploy"]) {
    await cliente.criar(`/epicos/${epico}/documentos`, documento(tipo));
  }
  return cliente.criar(`/epicos/${epico}/fase/entregar`, { note: "Tudo pronto" });
}

export async function darVeredito(
  cliente: Cliente,
  epico: string,
  verdict: string,
): Promise<Resposta> {
  await cliente.criar(`/epicos/${epico}/documentos`, documento("conferencia"));
  return cliente.criar(`/epicos/${epico}/fase/veredito`, { verdict, reason: "Conferido" });
}

export const descricaoDePr = (secoes: string[] = DEFAULT_PR_STANDARD.requiredSections) =>
  secoes.map((secao) => `## ${secao}\n\nTexto.`).join("\n\n");

export const dadosDoPr = (extra: object = {}) => ({
  title: "Exportar",
  url: "https://github.com/exemplo/api/pull/1",
  repo: "api",
  branch: "feat/TS-1-exportar",
  description: descricaoDePr(),
  ...extra,
});

export const registrarPr = (
  cliente: Cliente,
  dono: `EP-${string}` | `L-${string}`,
  extra: object = {},
): Promise<Resposta> =>
  cliente.criar(`/${dono.startsWith("L-") ? "lotes" : "epicos"}/${dono}/prs`, dadosDoPr(extra));

export async function entregarBugGlobal(
  cliente: Cliente,
  chave: string,
  repo: string,
  branch: string,
  hash = "abcdef1",
): Promise<void> {
  const { task } = await cliente.criar(`/tarefas/${chave}/assumir`);
  await cliente.criar(`/tarefas/${chave}/commit`, { repo, branch, hash });
  for (const { n } of task.criteria) {
    await cliente.criar(`/tarefas/${chave}/criterio`, { n, evidence: EVIDENCIA });
  }
  await cliente.criar("/epicos/EP-0/documentos", {
    ...documento("roteiro-deploy"),
    taskKey: chave,
  });
  await cliente.criar(`/tarefas/${chave}/entregar`, { note: "Corrigido" });
}
