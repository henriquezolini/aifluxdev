import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Session } from "@flux/core";
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import {
  bug,
  type Cena,
  type Cliente,
  criarEpico,
  documento,
  EVIDENCIA,
  entregarBugGlobal,
  entregarExecucao,
  entregarTarefa,
  etapa,
  levarParaExecucao,
  montarCena,
} from "./apoio.ts";
import { enviarReferencia, type Ordem, type Percurso, percorrerEpico, SECOES } from "./percurso.ts";

const RODADA = () => new Date("2026-12-28T12:00:00.000Z");
const TITULO_DO_TRABALHO = "## Como trabalhar";
const DEFEITO = "- Defeito que você notar no sistema, em qualquer fase";
const eFrase = (texto: string) => !texto.includes("\n");

async function percorrer(quantas: number): Promise<Percurso> {
  const cena = await montarCena({ agora: RODADA });
  try {
    return await percorrerEpico(cena, quantas);
  } finally {
    await cena.servidor.parar();
  }
}

describe("roteiro completo, em cada estado", () => {
  let pequeno: Percurso;
  let grande: Percurso;

  beforeAll(async () => {
    [pequeno, grande] = await Promise.all([percorrer(4), percorrer(20)]);
  }, 120_000);

  const completas = (percurso: Percurso) =>
    Object.entries(percurso.ordens).filter(([, texto]) => !eFrase(texto));
  const ordem = (nome: string) => pequeno.ordens[nome] ?? "";

  test("instantâneo de cada ordem, com a cópia para leitura em docs/ordens", async () => {
    const pastas = ["ordens", "../../../docs/ordens"];
    for (const [nome, texto] of Object.entries(pequeno.ordens)) {
      for (const pasta of pastas) {
        await expect(`${texto}\n`).toMatchFileSnapshot(`${pasta}/${nome}.md`);
      }
    }
    const nomes = Object.keys(pequeno.ordens).map((nome) => `${nome}.md`);
    for (const pasta of pastas) {
      const caminho = fileURLToPath(new URL(pasta, import.meta.url));
      const gravados = existsSync(caminho) ? readdirSync(caminho) : [];
      const sobrando = gravados.filter((arquivo) => !nomes.includes(arquivo));
      expect(sobrando, pasta).toEqual([]);
    }
  });

  test("nenhum marcador sobra", () => {
    const todas = [...pequeno.todas, ...grande.todas];
    expect(todas.length).toBeGreaterThan(80);
    for (const texto of todas) {
      expect(texto).not.toMatch(/\{\{|\}\}|<trocar|undefined|null/);
      expect(texto.trim()).not.toBe("");
    }
  });

  test("cada linha que aponta para um arquivo guardado diz o caminho inteiro", () => {
    expect(ordem("executar")).toMatch(/Leia antes: \/home\/voce\/\.aiflux\/arquivos\/\S+\.md/);
    for (const [nome, texto] of completas(pequeno)) {
      expect(texto, nome).not.toContain("ainda não foi escrito");
    }
  });

  test("tamanho: até 220 linhas com 20 tarefas, e até 120 de texto fixo", () => {
    const medidas = completas(grande).map(([nome, texto]) => {
      const semEmpresa = texto.replace(
        /## Onde você está\n[\s\S]*?\n(?=## (?:Material|Como tr))/,
        "",
      );
      const fixo = semEmpresa.split("\n").filter((linha) => !/^- T-\d+ · /.test(linha));
      return { nome, total: texto.split("\n").length, fixo: fixo.length };
    });
    expect(medidas.length).toBeGreaterThan(15);
    expect(medidas.filter(({ total }) => total > 220)).toEqual([]);
    expect(medidas.filter(({ fixo }) => fixo > 120)).toEqual([]);
  });

  test("blocos obrigatórios e a regra do defeito em toda ordem", () => {
    const comTeste = ["executar", "bugs-globais"];
    for (const [nome, texto] of completas(pequeno)) {
      expect(texto, nome).toContain(TITULO_DO_TRABALHO);
      expect(texto, nome).toContain(DEFEITO);
      expect(texto, nome).toContain('flux bug buscar "');
      expect(texto, nome).toContain("## Como terminar");
      const executa = comTeste.some((inicio) => nome.startsWith(inicio));
      const confere = /^(?:bugs-)?conferir$/.test(nome);
      expect(texto.includes("## O teste é seu"), nome).toBe(executa);
      expect(texto.includes("## Refazer o teste é seu"), nome).toBe(confere);
      expect(texto.includes("## Regras de trabalho"), nome).toBe(executa);
    }
  });

  test("cuidados que vieram dos prompts manuais", () => {
    for (const nome of ["executar", "executar-rodada-2", "bugs-globais"]) {
      expect(ordem(nome), nome).toContain("- Nada novo fica ligado por padrão");
      expect(ordem(nome), nome).toContain("- Nada fora da máquina");
      expect(ordem(nome), nome).toContain("sem --no-verify");
      expect(ordem(nome), nome).toContain("git worktree add");
    }
    for (const nome of ["conferir", "bugs-conferir"]) {
      expect(ordem(nome), nome).toContain("réplica de produção");
      expect(ordem(nome), nome).toContain("janela");
    }
    for (const nome of ["subir", "bugs-subir"]) {
      expect(ordem(nome), nome).toMatch(/Volte cada repositório do .* para a main/);
    }
  });

  test("trabalho coordenado: um agente por tarefa, em toda ordem que corrige ou confere", () => {
    for (const [nome, texto] of completas(pequeno)) {
      const executa = /^(?:executar|bugs-globais)/.test(nome);
      const confere = /^(?:bugs-)?conferir$/.test(nome);
      expect(texto.includes("### Esta conversa coordena"), nome).toBe(executa || confere);
      expect(texto.includes("tentar provar que está errado"), nome).toBe(confere);
      expect(texto.includes("não edita código, não faz commit"), nome).toBe(confere);
      expect(texto.includes("não do que o agente disse"), nome).toBe(executa);
      expect(texto, nome).not.toContain("Pode lançar um agente");
    }
    for (const nome of ["executar", "bugs-globais"]) {
      expect(ordem(nome), nome).toContain("Só quando cada um tem a própria cópia");
      expect(ordem(nome), nome).toContain("Nunca em /tmp");
      expect(ordem(nome), nome).toMatch(/flux assumir [TB]-n --agente nome/);
      expect(ordem(nome), nome).not.toContain("um de cada vez");
    }
    expect(ordem("executar")).toContain("os caminhos do plano e da última conferência");
    expect(ordem("bugs-globais")).toContain("e o que o deploy exige");
    expect(ordem("conferir")).toContain("O veredito é seu, não de um agente.");
    expect(ordem("conferir")).toContain("git diff main...branch");
  });

  test("a ordem de cada situação traz o que é dela", () => {
    expect(ordem("revisar")).toContain("pedido cancelado");
    expect(ordem("revisar")).toContain("resposta: ponto e vírgula");
    expect(ordem("executar")).toContain("Comece por T-1: flux assumir T-1.");
    expect(ordem("executar")).toContain("### Antes da primeira tarefa");
    expect(ordem("executar-retomada")).toContain('flux assumir T-1 --forcar "retomada"');
    expect(ordem("executar-retomada")).not.toContain("### Antes da primeira tarefa");
    expect(ordem("conferir")).toContain("não pode derrubar a api");
    expect(ordem("conferir")).toContain("terça, 22h");
    expect(ordem("publicar")).toContain("1 commit · 0 atrás da main · ainda não enviada");
    expect(ordem("publicar-de-novo")).toContain("O épico já passou por aqui.");
    expect(ordem("subir-ultimo")).toContain("É este. Depois dele:");
    expect(ordem("bugs-globais")).toContain("B-4 espera: resposta do parceiro");
    expect(ordem("mudar-publicando")).toContain("flux fase voltar EP-1");
    expect(ordem("mudar-encerrado")).toContain('"Reabrir"');
  });

  test("volta por PR: o motivo, o PR e o bloco de resposta", () => {
    const texto = ordem("executar-rodada-2");
    expect(texto).toContain("o revisor pediu o nome do arquivo com a data");
    expect(texto).toContain("### Responder aos PRs");
    expect(texto).toContain("PR #1 de api");
    expect(texto).toContain("mudanças pedidas");
    expect(texto).toContain(
      "B-1 · A fazer · Espaço sobrando no fim da linha · espera a minha escolha: não mexa",
    );
    expect(texto).toContain('Bug marcado "espera a minha escolha" não é seu ainda');
    expect(texto).not.toContain("- T-1 · ");
  });

  test("vez errada: uma frase e nada mais", () => {
    expect(ordem("vez-minha")).toMatch(/a vez é minha, não do Claude; na tela, em EP-1, falta: /);
    expect(ordem("conversa-nova")).toContain("peça para abrir uma conversa nova e digitar");
    expect(ordem("bugs-conversa-nova")).toContain("corrigiu B-2, B-3");
    expect(ordem("bugs-subir-cedo")).toContain("flux proximo --ordem bugs-publicar L-1");
    for (const nome of ["vez-minha", "conversa-nova", "encerrado", "bugs-subir-cedo"]) {
      expect(eFrase(ordem(nome)), nome).toBe(true);
    }
  });

  test("padrão de PR com as seções da empresa, nas duas ordens de publicação", () => {
    for (const nome of ["publicar", "bugs-publicar"]) {
      expect(ordem(nome)).toContain("## Como escrever o PR");
      for (const secao of SECOES) expect(ordem(nome)).toContain(`   - ${secao}: `);
      expect(ordem(nome)).toContain("Risco: o pior caso em produção");
      expect(ordem(nome)).toContain("Sem menção ao quadro nem ao flux.");
    }
  });
});

describe("situações próprias", () => {
  let cena: Cena;
  afterEach(() => cena.servidor.parar());

  const ler = async (cliente: Cliente, rota = "/epicos/EP-1/ordem") =>
    (await cliente.ler<Ordem>(rota)).text;
  const nomeada = (cliente: Cliente, consulta: string) =>
    ler(cliente, `/empresas/exemplo/ordem?${consulta}`);

  test("referências: caminho que existe, nova uma vez, e épico sem elas não tem o bloco", async () => {
    cena = await montarCena();
    const { a, b, voce } = cena;
    await criarEpico(cena);
    expect(await ler(a)).not.toContain("## Material que eu forneci");
    for (const nome of ["tela.png", "contrato.pdf", "pedido.md"]) {
      await enviarReferencia(voce, nome, "");
    }
    const caminhos = (texto: string) =>
      [...texto.matchAll(/^ {2}(\/.*)$/gm)].map(([, caminho = ""]) => caminho);
    const conferir = (texto: string, quantos: number) => {
      expect(caminhos(texto)).toHaveLength(quantos);
      for (const caminho of caminhos(texto)) expect(existsSync(caminho), caminho).toBe(true);
    };
    await ler(voce);
    const primeira = await ler(a);
    conferir(primeira, 3);
    expect(primeira.match(/NOVA, ainda não vista/g)).toHaveLength(3);
    expect(primeira).toContain("tela.png (imagem png)");
    expect(primeira).toContain("contrato.pdf (PDF)");
    expect(await ler(a)).not.toContain("NOVA");

    await a.criar("/epicos/EP-1/tarefas", { tasks: [etapa("Final", { isFinalValidation: true })] });
    for (const tipo of ["plano", "plano-executivo"]) {
      await a.criar("/epicos/EP-1/documentos", documento(tipo));
    }
    await a.criar("/epicos/EP-1/fase/entregar", { note: "Pronto" });
    await voce.criar("/epicos/EP-1/fase/aprovar-sem-revisao", { reason: "Pequeno" });
    await enviarReferencia(voce, "depois.md", "chegou agora");
    const executar = await ler(a);
    conferir(executar, 4);
    expect(executar.match(/NOVA, ainda não vista/g)).toHaveLength(1);
    expect(executar).toContain("Há material novo desde a última vez");
    expect(await ler(a)).not.toContain("NOVA");
    await entregarTarefa(a, "T-1");
    await entregarExecucao(a, "EP-1");
    conferir(await ler(b), 4);
  });

  test("papel e épico ficam gravados na sessão, e quem não pode conferir não muda de papel", async () => {
    cena = await montarCena();
    const { a, b, voce } = cena;
    const sessao = async (id: string) => {
      const { epicKey, role } = await voce.ler<Session>(`/sessoes/${id}`);
      return [epicKey, role];
    };
    const { epico, chaves } = await levarParaExecucao(cena);
    await ler(a);
    expect(await sessao("A")).toEqual([epico, "executar"]);
    await entregarTarefa(a, chaves[0] ?? "");
    await entregarExecucao(a, epico);
    expect(eFrase(await ler(a))).toBe(true);
    expect(await sessao("A")).toEqual([epico, "executar"]);
    await ler(b);
    expect(await sessao("B")).toEqual([epico, "conferir"]);
    await nomeada(b, "nome=novo");
    expect(await sessao("B")).toEqual([epico, "conferir"]);
    await nomeada(b, "nome=bugs-globais");
    expect(await sessao("B")).toEqual(["EP-0", "executar"]);
  });

  test("outra conversa ativa no mesmo trabalho é avisada; a própria, não", async () => {
    cena = await montarCena();
    const { a, b } = cena;
    await criarEpico(cena);
    await ler(a);
    expect(await ler(a)).not.toContain("Outra conversa mexeu");
    expect(await ler(b)).toContain("Outra conversa mexeu neste trabalho");
  });

  test("rodada 2: reprovadas com o motivo, sem as que passaram, e a última conferência", async () => {
    cena = await montarCena();
    const { a, b } = cena;
    const { chaves } = await levarParaExecucao(cena, [
      etapa("Gerar"),
      etapa("Final", { isFinalValidation: true }),
    ]);
    for (const chave of chaves) await entregarTarefa(a, chave);
    await entregarExecucao(a, "EP-1");
    await b.criar("/tarefas/T-1/conferir", { result: "aprovar", evidence: EVIDENCIA });
    await b.criar("/epicos/EP-1/bugs", bug("Total errado", { criticality: "alta" }));
    await b.criar("/tarefas/T-2/conferir", {
      result: "reprovar",
      reason: "o total não bate",
      hasDefect: true,
      bugKey: "B-1",
    });
    await b.criar("/epicos/EP-1/documentos", documento("conferencia"));
    await b.criar("/epicos/EP-1/fase/veredito", { verdict: "nao-pode", reason: "total errado" });
    const texto = await ler(a);
    expect(texto).toContain("Veredito da rodada 1");
    expect(texto).toContain("voltou: T-2 reprovada: o total não bate (B-1)");
    expect(texto).toContain("- B-1 · A fazer · Total errado");
    expect(texto).not.toContain("- T-1 ·");
    expect(texto).toContain("A outra já foi entregue ou conferida e não muda.");
    expect(texto).toMatch(/A última conferência: \/.*\.md/);
    expect(texto).not.toContain("### Responder aos PRs");

    for (const chave of ["T-2", "B-1"]) await entregarTarefa(a, chave);
    await entregarExecucao(a, "EP-1");
    const conferir = await ler(b);
    expect(conferir).toContain("É a rodada 2: o foco é o que mudou desde a última conferência");
    expect(conferir).toContain("A outra já foi conferida e não é refeita");
    expect(conferir).toMatch(/^- T-2 · /m);
    expect(conferir).toMatch(/^- B-1 · /m);
    expect(conferir).not.toContain("- T-1 ·");
    expect(conferir).not.toContain("git diff main...branch");
  });

  test("bugs-conferir: 25 em conferência, lista 10 e diz que faltam 15", async () => {
    cena = await montarCena();
    const { a, b } = cena;
    for (let n = 1; n <= 25; n++) {
      await a.criar("/epicos/EP-0/bugs", bug(`Defeito ${n}`, { happensOnMain: true }));
      await entregarBugGlobal(a, `B-${n}`, "api", `hotfix/defeito-${n}`);
    }
    const texto = await nomeada(b, "nome=bugs-conferir");
    expect(texto.match(/^- B-\d+ · /gm)).toHaveLength(10);
    expect(texto).toContain("Esta conversa confere 10. Faltam 15 para a próxima conversa.");
    const citados = await nomeada(b, "nome=bugs-conferir&bugs=B-3,B-12");
    expect(citados.match(/^- B-\d+ · /gm)).toHaveLength(2);
    expect(await ler(b, "/epicos/EP-0/ordem")).toContain("conferir bugs corrigidos");
  }, 60_000);

  test("fila vazia e bug citado que não serve: uma frase com o motivo", async () => {
    cena = await montarCena();
    const { a } = cena;
    const vazia = await nomeada(a, "nome=bugs-globais");
    expect(vazia).toContain('marco "corrigir agora" na tela');
    expect(await nomeada(a, "nome=bugs-globais&bugs=B-9")).toContain(
      "B-9 não está em Bugs globais",
    );
    expect(eFrase(vazia)).toBe(true);
    expect(eFrase(await nomeada(a, "nome=bugs-conferir"))).toBe(true);
    expect(eFrase(await ler(a, "/epicos/EP-0/ordem"))).toBe(true);
  });

  test("destravar: diz o que está parado e como seguir", async () => {
    cena = await montarCena();
    const { a } = cena;
    await levarParaExecucao(cena);
    await a.criar("/tarefas/T-1/assumir");
    await a.criar("/tarefas/T-1/bloquear", { reason: "o banco local não sobe" });
    const texto = await ler(a);
    expect(texto).toContain("Nenhuma tarefa pode começar.");
    expect(texto).toContain("flux retomar T-1");
    expect(texto).toContain("o banco local não sobe");
  });

  test("trilha simples: guia de testes no lugar do roteiro de deploy", async () => {
    cena = await montarCena();
    const { a, b } = cena;
    const { chaves } = await levarParaExecucao(cena, undefined, { track: "simples" });
    const executar = await ler(a);
    expect(executar).toContain("flux doc empresa editar guia-testes");
    expect(executar).not.toContain("flux doc editar EP-1 roteiro-deploy");
    await entregarTarefa(a, chaves[0] ?? "");
    await a.criar("/epicos/EP-1/documentos", documento("relatorio"));
    await a.criar("/epicos/EP-1/fase/entregar");
    const conferir = await ler(b);
    expect(conferir).not.toContain("roteiro de deploy, passo a passo");
    expect(conferir).toContain("réplica de produção");
  });

  test("padrão de PR: a rota devolve o bloco da ordem, e muda com o cadastro", async () => {
    cena = await montarCena();
    const { a, voce } = cena;
    await criarEpico(cena);
    const rota = "/empresas/exemplo/padrao-de-pr?epico=EP-1";
    const antes = await ler(a, rota);
    expect(antes).toContain("   - O que muda: ");
    await voce.editar("/empresas/exemplo", {
      prStandard: { requiredSections: ["Resumo"], guidance: "", forbiddenTerms: [] },
    });
    const depois = await ler(a, rota);
    expect(depois).toContain("   - Resumo: ");
    expect(depois).not.toContain("O que o deploy exige:");
    await voce.editar("/empresas/exemplo", {
      prStandard: { requiredSections: [], guidance: "", forbiddenTerms: [] },
    });
    expect(await ler(a, "/empresas/exemplo/padrao-de-pr")).toContain("não exige seções");
    await a.recusado("nao_encontrado", "GET", "/empresas/exemplo/padrao-de-pr?epico=EP-9", {}, 404);
  });
});
