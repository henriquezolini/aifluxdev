import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { codigos, descricaoDePr, documento, EVIDENCIA } from "../../server/test/apoio.ts";
import type { Flux } from "./apoio.ts";
import { type Cena, defeito, montarCena, tarefa } from "./cena.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
});
afterEach(() => cena.parar());

const BRANCH = "feat/TS-1-exportar";

async function gravarDocumento(flux: Flux, lugar: string, tipo: string, ...extra: string[]) {
  const arquivo = await cena.gravar(`${tipo}.md`, documento(tipo).content);
  return flux.ok("doc", "gravar", lugar, tipo, "--arquivo", arquivo, ...extra);
}

async function fazerTarefa(flux: Flux, chave: string) {
  await flux.ok("assumir", chave);
  await flux.ok("criterio", chave, "1", "--evidencia", EVIDENCIA);
  await flux.ok("entregar", chave, "Pronto", "--sem-commit", "Só texto");
}

test("roteiro completo: do épico criado ao encerrado, só com flux", async () => {
  const { a, b, voce, gravar } = cena;
  const agora = async () => codigos(await voce.ler("/epicos/EP-1"));

  const objetivo = await gravar("objetivo.md", "Exportar os pedidos em CSV.");
  const criado = await a.ok("epico", "criar", "--titulo", "Exportar em CSV", "--arquivo", objetivo);
  expect(criado.texto).toContain("EP-1 criado em Planejar");
  expect(criado.proximo).toBe("flux proximo EP-1");
  expect((await a.ok("proximo")).texto).toContain("EP-1 · Exportar em CSV");

  const tarefas = await gravar("tarefas.json", [
    tarefa("Gerar o arquivo", { destinos: [{ repo: "api", branch: BRANCH }] }),
    tarefa("Mostrar o botão", { dependeDe: ["#1"] }),
    tarefa("Escrever a ajuda"),
    tarefa("Validar o conjunto", { validacaoFinal: true, dependeDe: ["#1", "#2", "#3"] }),
  ]);
  expect((await a.ok("tarefa", "criar", "EP-1", "--arquivo", tarefas)).texto).toContain(
    "4 tarefas criadas em EP-1:",
  );
  await a.recusado("fase", "entregar", "EP-1", "Pronto");

  const pendencia = await gravar("pendencia.json", {
    tipo: "decisao",
    titulo: "Qual separador?",
    opcoes: [";", ","],
    recomendacao: ";",
    bloqueia: { escopo: "inicio" },
  });
  expect((await a.ok("pendencia", "criar", "EP-1", "--arquivo", pendencia)).texto).toContain("P-1");

  const rascunho = await a.ok("doc", "editar", "EP-1", "plano");
  expect(rascunho.proximo).toContain("flux doc gravar EP-1 plano");
  const caminho = rascunho.texto.split("\n")[1] ?? "";
  expect(caminho).toBe(join(cena.servidor.home, "rascunhos", "A", "EP-1", "plano.md"));
  await a.recusado("doc", "gravar", "EP-1", "plano");
  await writeFile(caminho, documento("plano").content);
  expect((await a.ok("doc", "gravar", "EP-1", "plano")).texto).toContain("versão 1");
  await gravarDocumento(a, "EP-1", "plano-executivo");
  const guardado = await a.ok("doc", "ler", "EP-1", "plano");
  expect(await readFile(guardado.texto.split("\n")[0] ?? "", "utf8")).toBe(
    documento("plano").content,
  );

  const entregue = await a.ok("fase", "entregar", "EP-1", "Plano pronto");
  expect(entregue.texto).toContain("EP-1 agora está em Planejar (entregue), rodada 1.");
  expect(entregue.proximo).toContain("na tela, em EP-1");
  await voce.criar("/epicos/EP-1/fase/pedir-revisao");
  await voce.criar("/pendencias/P-1/resolver", { answer: ";" });
  expect((await a.ok("decisao", "listar", "EP-1")).texto).toContain("D-1");
  expect((await a.ok("pendencia", "listar", "EP-1")).texto).toContain("resposta: ;");
  await a.ok("fase", "entregar", "EP-1", "Revisto");
  await voce.criar("/epicos/EP-1/fase/aprovar-plano");

  expect((await a.ok("assumir", "T-1")).proximo).toBe("flux tarefa ver T-1");
  expect((await a.ok("assumir", "T-1")).texto).toContain("já estava assim");
  expect((await a.ok("tarefa", "ver", "T-1")).proximo).toContain("flux criterio T-1 1 --evidencia");
  const marcado = await a.ok("criterio", "T-1", "1", "--evidencia", EVIDENCIA);
  expect(marcado.texto).toContain("critério #1 marcado. 1 de 1 critério.");
  expect(marcado.proximo).toContain("flux tarefa registrar T-1 --commit hash --repo api");
  const registrado = await a.ok("tarefa", "registrar", "T-1", "--commit", "abcdef1");
  expect(registrado.texto).toContain("não conferido no git");
  expect(registrado.proximo).toBe('flux entregar T-1 "nota"');
  expect((await a.ok("entregar", "T-1", "Arquivo gerado")).proximo).toBe("flux proximo EP-1");
  for (const chave of ["T-2", "T-3", "T-4"]) await fazerTarefa(a, chave);

  for (const tipo of ["relatorio", "roteiro-deploy"]) await gravarDocumento(a, "EP-1", tipo);
  expect((await a.ok("fase", "entregar", "EP-1", "Tudo pronto")).proximo).toBe(
    "peça para abrir uma conversa nova e digitar /flux:seguir EP-1",
  );

  for (const chave of ["T-1", "T-2", "T-3", "T-4"]) {
    await b.ok("conferir", chave, "aprovar", EVIDENCIA);
  }
  expect((await gravarDocumento(b, "EP-1", "conferencia")).proximo).toContain(
    "flux veredito EP-1 pode-subir",
  );
  const veredito = await b.ok("veredito", "EP-1", "pode-subir", "Tudo refeito");
  expect(veredito.texto).toContain("Veredito: pode subir.");
  expect((await a.ok("situacao", "EP-1")).texto).toContain("Tarefas: 4 conferido");
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  expect((await a.ok("situacao", "EP-1")).texto).toContain("Tarefas: 4 pronto para PR");
  expect((await a.ok("tarefa", "listar", "EP-1")).texto).toContain("T-1 · Pronto para PR");
  expect((await a.ok("tarefa", "ver", "T-1")).texto).toContain("Situação: Pronto para PR");

  await gravarDocumento(a, "EP-1", "pedido-aprovacao");
  const padrao = await a.ok("pr", "padrao", "EP-1");
  expect(padrao.proximo).toContain("flux pr conferir");
  expect((await a.ok("proximo", "EP-1")).texto).toContain(
    padrao.texto.split("\nPróximo: ")[0]?.trim(),
  );
  const ruim = await gravar("ruim.md", "sem seções");
  await a.recusado("pr", "conferir", "--arquivo", ruim);
  const corpo = await gravar("corpo.md", descricaoDePr());
  await a.ok("pr", "conferir", "--arquivo", corpo);
  const registrar = (arquivo: string) =>
    [
      ...["pr", "registrar", "EP-1", "--repo", "api", "--branch", BRANCH],
      ...["--url", "https://github.com/exemplo/api/pull/1", "--titulo", "Exportar"],
      ...["--arquivo", arquivo],
    ] as const;
  await a.recusado(...registrar(ruim));
  await a.ok(...registrar(corpo));
  const [uso] = await a.json<{ pr: { id: string } }[]>("repos", "EP-1");
  const id = uso?.pr.id ?? "";
  expect((await a.ok("repos", "EP-1")).texto).toContain(`id ${id}`);
  expect((await a.ok("pr", "atualizar", id, "--estado", "mergeado")).texto).toContain("mergeado");
  expect((await a.ok("situacao", "EP-1")).texto).toContain("Tarefas: 4 aguardando deploy");
  await a.ok("pr", "atualizar", id, "--estado", "aberto");
  expect((await a.ok("situacao", "EP-1")).texto).toContain("Tarefas: 4 PR aberto");
  expect((await a.ok("tarefa", "listar", "EP-1")).texto).toContain("T-1 · PR aberto");

  const passos = await gravar("passos.json", [
    { tipo: "preparo", titulo: "Avisar o grupo" },
    { tipo: "passo", titulo: "Subir a api" },
  ]);
  expect((await a.ok("subida", "definir", "EP-1", "--arquivo", passos)).texto).toContain("2 itens");
  await a.ok("fase", "entregar", "EP-1", "PR aberto");
  await voce.criar("/epicos/EP-1/fase/iniciar-subida");
  await voce.criar("/epicos/EP-1/passos/1/feito", { kind: "preparo" });
  await voce.criar("/epicos/EP-1/passos/1/feito");
  expect((await b.ok("proximo", "EP-1")).proximo).toBe('flux subida conferir EP-1 1 "evidência"');
  const conferido = await b.ok("subida", "conferir", "EP-1", "1", EVIDENCIA);
  expect(conferido.texto).toContain("EP-1: passo 1 conferido. 1 de 1 conferidos.");
  expect(await agora()).toEqual(["voce:encerrar"]);
  await voce.criar("/epicos/EP-1/fase/encerrar");
  expect((await a.ok("situacao")).texto).toContain("Nenhum épico aberto.");
  expect((await a.ok("tarefa", "ver", "T-1")).texto).toContain("Situação: Concluído");

  const { events } = await voce.ler("/epicos/EP-1/eventos?limite=200");
  const autores = (tipo: string) =>
    new Set(
      events
        .filter((evento) => evento.type === tipo)
        .map(({ actor }) => (actor.kind === "sessao" ? actor.sessionId : actor.kind)),
    );
  expect(autores("tarefa_entregue")).toEqual(new Set(["A"]));
  expect(autores("tarefa_conferida")).toEqual(new Set(["B"]));
  expect(autores("veredito")).toEqual(new Set(["B"]));
  expect(autores("tarefa_aprovada")).toEqual(new Set(["voce"]));
});

test("reprovação: sem dizer se há defeito é recusada; com --bug volta para a fazer", async () => {
  const { a, b, voce, gravar } = cena;
  await a.ok("epico", "criar", "--titulo", "X", "--arquivo", await gravar("o.md", "Objetivo"));
  const arquivo = await gravar("t.json", tarefa("Final", { validacaoFinal: true }));
  await a.ok("tarefa", "criar", "EP-1", "--arquivo", arquivo);
  for (const tipo of ["plano", "plano-executivo"]) await gravarDocumento(a, "EP-1", tipo);
  await a.ok("fase", "entregar", "EP-1", "Pronto");
  await voce.criar("/epicos/EP-1/fase/aprovar-sem-revisao", { reason: "Pequeno" });
  await fazerTarefa(a, "T-1");
  for (const tipo of ["relatorio", "roteiro-deploy"]) await gravarDocumento(a, "EP-1", tipo);
  await a.ok("fase", "entregar", "EP-1", "Pronto");

  const calada = await b.recusado("conferir", "T-1", "reprovar", "Sem cabeçalho");
  expect(calada.proximo).toContain("--sem-defeito");
  const bug = await gravar("bug.json", defeito("Exportação sem cabeçalho"));
  expect((await b.ok("bug", "criar", "EP-1", "--arquivo", bug)).texto).toContain("B-1");
  const repetido = await a.recusado("bug", "criar", "--arquivo", bug);
  expect(repetido.texto).toContain("B-1");
  expect(repetido.proximo).toContain("--novo");
  expect((await a.ok("bug", "criar", "--arquivo", bug, "--novo")).texto).toContain(
    "Bug registrado em EP-1",
  );
  expect((await a.ok("bug", "buscar", "cabeçalho")).texto).toContain("B-1");
  await b.errado("conferir", "T-1", "aprovar", "ok", "--bug", "B-1");
  const reprovada = await b.ok(
    ...["conferir", "T-1", "reprovar", "Sem cabeçalho", "--bug", "b-1", "--criterio", "1"],
  );
  expect(reprovada.texto).toContain("T-1 a fazer");
  expect((await a.ok("tarefa", "listar", "EP-1", "--status", "todo")).texto).toContain("T-1");
});

test("bloquear, retomar, soltar, editar, desmarcar e forçar", async () => {
  const { a, b, voce, gravar } = cena;
  await a.ok("epico", "criar", "--titulo", "X", "--arquivo", await gravar("o.md", "Objetivo"));
  const arquivo = await gravar("t.json", [tarefa("Um"), tarefa("Final", { validacaoFinal: true })]);
  await a.ok("tarefa", "criar", "EP-1", "--arquivo", arquivo);
  const edicao = await gravar("e.json", { titulo: "Outro título" });
  expect((await a.ok("tarefa", "editar", "T-1", "--arquivo", edicao)).texto).toContain("Outro");
  expect((await a.ok("tarefa", "editar", "T-1", "--arquivo", edicao)).texto).toContain(
    "já estava assim",
  );
  for (const tipo of ["plano", "plano-executivo"]) await gravarDocumento(a, "EP-1", tipo);
  await a.ok("fase", "entregar", "EP-1", "Pronto");
  await voce.criar("/epicos/EP-1/fase/aprovar-sem-revisao", { reason: "Pequeno" });

  await a.ok("assumir", "T-1");
  await a.ok("criterio", "T-1", "1", "--evidencia", EVIDENCIA);
  expect((await a.ok("criterio", "T-1", "1", "--desmarcar")).texto).toContain("0 de 1 critério");
  expect((await a.ok("bloquear", "T-1", "Falta acesso")).texto).toContain("T-1 bloqueado");
  await a.ok("retomar", "T-1");
  await b.recusado("assumir", "T-1");
  await b.ok("assumir", "T-1", "--forcar", "A outra conversa parou");
  expect((await b.ok("soltar", "T-1", "Parei")).texto).toContain("T-1 a fazer");
  expect((await a.ok("situacao", "EP-1")).texto).toContain("Fase: Executar (em trabalho)");
  expect((await a.ok("decisao", "registrar", "EP-1", "Usar CSV")).texto).toContain("D-1");
});

test("bugs globais: fila, correção, lote e subida", async () => {
  const { a, b, voce, gravar } = cena;
  const bug = await gravar("bug.json", defeito("Cabeçalho some", { aconteceNaPrincipal: true }));
  expect((await a.ok("bug", "criar", "--arquivo", bug)).texto).toContain("EP-0");
  expect((await a.ok("bug", "fila")).texto).toContain("Nenhum bug");
  await voce.criar("/tarefas/B-1/fila", { queued: true });
  expect((await a.ok("bug", "fila")).texto).toContain("B-1");
  expect((await a.ok("bug", "listar", "--situacao", "a_fazer")).texto).toContain("corrigir agora");

  await a.ok("assumir", "B-1");
  await a.ok(
    ...[
      "tarefa",
      "registrar",
      "B-1",
      "--repo",
      "api",
      "--branch",
      "hotfix/cabecalho",
      "--commit",
      "abcdef1",
    ],
  );
  await a.ok("criterio", "B-1", "1", "--evidencia", EVIDENCIA);
  await gravarDocumento(a, "EP-0", "roteiro-deploy", "--tarefa", "B-1");
  await a.ok("entregar", "B-1", "Corrigido");
  await b.ok("conferir", "B-1", "aprovar", EVIDENCIA);
  await voce.criar("/tarefas/B-1/aprovar");
  await voce.criar("/empresas/exemplo/lotes", { taskKeys: ["B-1"] });

  const falta = await a.ok("lote", "ver", "L-1");
  expect(falta.texto).toContain("Falta para entregar: PR de B-1 em api; ");
  expect(falta.proximo).toContain("flux pr registrar");
  expect((await a.ok("lote", "listar")).texto).toContain("L-1");
  await a.recusado("lote", "entregar", "L-1", "Pronto");
  const corpo = await gravar("corpo.md", descricaoDePr());
  await a.ok(
    ...[
      "pr",
      "registrar",
      "L-1",
      "--repo",
      "api",
      "--branch",
      "hotfix/cabecalho",
      "--titulo",
      "Corrigir",
    ],
    ...["--url", "https://github.com/exemplo/api/pull/2", "--arquivo", corpo, "--tarefa", "B-1"],
  );
  await gravarDocumento(a, "L-1", "pedido-aprovacao");
  const passos = await gravar("passos.json", [{ tipo: "passo", titulo: "Subir", bug: "B-1" }]);
  await a.ok("subida", "definir", "L-1", "--arquivo", passos);
  const pronto = await a.ok("lote", "ver", "L-1");
  expect(pronto.texto).toContain("Falta para entregar: nada");
  expect(pronto.proximo).toBe('flux lote entregar L-1 "nota"');
  await a.ok("lote", "entregar", "L-1", "PR aberto");
  expect((await a.ok("doc", "listar", "L-1")).texto).toContain("pedido-aprovacao");
  await voce.criar("/lotes/L-1/iniciar-subida");
  await voce.criar("/lotes/L-1/passos/1/feito");
  await b.ok("subida", "conferir", "L-1", "1", EVIDENCIA);
  expect((await a.ok("repos", "L-1")).texto).toContain("em produção");
});

test("bug listar tem os filtros da tela, e a ordem da fila deixa de fora quem espera", async () => {
  const { a, voce, gravar } = cena;
  for (const [n, titulo] of [
    "Cabeçalho some",
    "Rodapé repete",
    "Total errado",
    "Senha no log",
  ].entries()) {
    const extra = { aconteceNaPrincipal: true, criticidade: n < 2 ? "baixa" : "alta" };
    const bug = await gravar(`bug-${n}.json`, defeito(titulo, extra));
    await a.ok("bug", "criar", "--arquivo", bug, "--novo");
  }
  await voce.editar("/tarefas/B-3", { waitingOn: "o parceiro" });
  await voce.editar("/tarefas/B-2", { priority: 1 });
  await voce.criar("/empresas/exemplo/bugs/fila", { taskKeys: ["B-1", "B-2", "B-3"] });

  const listar = async (...filtros: string[]) =>
    (await a.ok("bug", "listar", ...filtros)).texto.match(/^B-\d+/gm);
  expect(await listar("--criticidade", "alta")).toEqual(["B-3", "B-4"]);
  expect(await listar("--fila")).toEqual(["B-3", "B-2", "B-1"]);
  expect(await listar("--espera")).toEqual(["B-3"]);
  expect(await listar("--busca", "rodape")).toEqual(["B-2"]);
  expect(await listar("--ordem", "-chave", "--limite", "2")).toEqual(["B-4", "B-3"]);
  expect((await a.ok("bug", "listar", "--limite", "2")).texto).toContain("Mostrando 2 de 4");
  expect((await a.ok("bug", "listar", "--situacao", "aguardando_deploy")).texto).toContain(
    "Nenhum bug",
  );

  expect((await a.ok("bug", "fila")).texto.match(/^B-\d+/gm)).toEqual(["B-2", "B-1"]);
  const { texto } = await a.ok("proximo", "--ordem", "bugs");
  expect(texto.indexOf("B-2")).toBeLessThan(texto.indexOf("B-1"));
  expect(texto).toMatch(/B-3.*espera: o parceiro/);
});
