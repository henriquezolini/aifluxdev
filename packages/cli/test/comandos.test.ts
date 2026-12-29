import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Event, Task } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  type Cena as CenaDoServidor,
  criarCliente,
  criarEpico,
  documento,
  EVIDENCIA,
  etapa,
  levarParaExecucao,
  registrarPr,
} from "../../server/test/apoio.ts";
import { executar } from "./apoio.ts";
import { type Cena, montarCena, tarefa } from "./cena.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
});
afterEach(() => cena.parar());

async function noServidor(): Promise<CenaDoServidor> {
  const { servidor, pasta, voce } = cena;
  const sessao = async (id: string) => {
    const cliente = criarCliente(servidor, `sessao:${id}`);
    await cliente.criar("/sessoes", { id, cwd: pasta });
    return cliente;
  };
  return { servidor, pasta, voce, sessao, a: await sessao("A"), b: await sessao("B") };
}

test("os três exemplos do contrato, caractere por caractere", async () => {
  const { a, servidor, pasta } = cena;
  for (let n = 1; n < 12; n += 1) servidor.store.nextKey("exemplo", "EP");
  for (let n = 1; n < 101; n += 1) servidor.store.nextKey("exemplo", "T");
  const criterios = [1, 2, 3].map((n) => ({ text: `Critério ${n}`, howToVerify: "pnpm test" }));
  const { epico, chaves } = await levarParaExecucao(await noServidor(), [
    etapa("Permissão", {
      targets: [{ repo: "api", branch: "feat/LE-107-exportar" }],
      criteria: criterios,
    }),
    etapa("Final", { isFinalValidation: true }),
  ]);
  expect([epico, chaves[0]]).toEqual(["EP-12", "T-101"]);
  const saida = async (...args: string[]) =>
    executar(args, { FLUX_URL: servidor.url, FLUX_HOME: servidor.home, FLUX_SESSION: "A" }, pasta);

  expect(await saida("assumir", "T-101")).toEqual({
    codigo: 0,
    stderr: "",
    stdout: `T-101 em andamento (api, feat/LE-107-exportar). 0 de 3 critérios.

Próximo: flux tarefa ver T-101
`,
  });
  await a.ok("criterio", "T-101", "1", "--evidencia", EVIDENCIA);
  expect(await saida("entregar", "T-101", "Permissão 78 criada e recusada para não admin")).toEqual(
    {
      codigo: 1,
      stderr: "",
      stdout: `Recusado: T-101 tem 2 critérios sem marcar: #2 e #3.

Próximo: valide cada um e rode: flux criterio T-101 2 --evidencia "..."
`,
    },
  );
  for (const n of ["2", "3"]) await a.ok("criterio", "T-101", n, "--evidencia", EVIDENCIA);
  await a.ok("tarefa", "registrar", "T-101", "--commit", "abcdef1");
  await a.ok("entregar", "T-101", "Permissão 78 criada");
  expect(await saida("conferir", "T-101", "aprovar", "Refiz os testes: 946 passam")).toEqual({
    codigo: 1,
    stderr: "",
    stdout: `Recusado: esta sessão trabalhou na T-101. Quem confere não pode ser quem implementou.

Próximo: peça para abrir uma conversa nova e digitar /flux:seguir EP-12
`,
  });
});

test("código 2: uma linha com o erro e a ajuda do comando mais parecido", async () => {
  const { a, gravar } = cena;
  for (const [args, erro, ajuda] of [
    [["assumri", "T-1"], "Comando desconhecido: assumri T-1", "assumir"],
    [["tarefa"], "Comando desconhecido: tarefa", "tarefa"],
    [["assumir"], "Falta a chave da tarefa", "assumir"],
    [["assumir", "EP-1"], "esperava a chave da tarefa", "assumir"],
    [["assumir", "T-1", "T-2"], 'Sobrou "T-2"', "assumir"],
    [["assumir", "T-1", "--forca", "x"], "Opção desconhecida: --forca", "assumir"],
    [["assumir", "T-1", "--forcar"], "Falta o valor de --forcar", "assumir"],
    [["assumir", "T-1", "--como-voce"], "Opção desconhecida: --como-voce", "assumir"],
    [["criterio", "T-1", "1"], "Falta --evidencia", "criterio"],
    [["criterio", "T-1", "1", "--desmarcar=x"], "--desmarcar não leva valor", "criterio"],
    [["tarefa", "listar", "EP-1", "--status", "x"], "--status aceita todo", "tarefa listar"],
    [["tarefa", "criar", "EP-1"], "Falta --arquivo", "tarefa criar"],
    [["tarefa", "registrar", "T-1"], "Falta --branch ou --commit", "tarefa registrar"],
    [["nota", "EP-1", "--arquivo", "/nao/existe"], "Não foi possível ler", "nota"],
    [["veredito", "EP-1", "talvez", "x"], "aceita pode-subir", "veredito"],
    [["ajuda", "nadaver"], 'Não há o comando "nadaver"', ""],
    [["--nada"], "Opção desconhecida: nada", ""],
  ] as const) {
    const saida = await a.errado(...args);
    expect(saida.texto).toContain(erro);
    expect(saida.texto.trimEnd().split("\n")).toHaveLength(3);
    expect(saida.proximo.startsWith(`flux ajuda${ajuda ? ` ${ajuda}` : ""}`)).toBe(true);
  }
  const binario = await gravar("b.md", new Uint8Array([0xff, 0xfe, 0x00]));
  await a.errado("nota", "EP-1", "--arquivo", binario);
  const quebrado = await a.recusado("tarefa", "criar", "EP-1", "--arquivo", await gravar("x", "{"));
  expect(quebrado.texto).toContain("não é um JSON válido");
});

test("sem sessão: leitura funciona e escrita é recusada", async () => {
  const servidor = await noServidor();
  await criarEpico(servidor);
  const semSessao = cena.comAmbiente({});
  expect((await semSessao.ok("situacao")).texto).toContain("EP-1");
  expect((await semSessao.ok("situacao", "EP-1")).texto).toContain("Fase: Planejar");
  expect((await semSessao.ok("proximo")).texto).toContain("EP-1");
  for (const args of [
    ["nota", "EP-1", "oi"],
    ["assumir", "T-1"],
    ["arquivo", "novo", "a.json"],
    ["empresa", "criar", "--nome", "X", "--pasta", "."],
  ]) {
    const { proximo } = await semSessao.recusado(...args);
    expect(proximo).toBe("abra o Claude Code na pasta da empresa; a sessão é registrada sozinha.");
  }
  const naoRegistrada = cena.comAmbiente({ FLUX_SESSION: "nova" });
  expect((await naoRegistrada.ok("situacao")).texto).toContain("EP-1");
});

test("sessão: CLAUDE_CODE_SESSION_ID vale na falta de FLUX_SESSION, que tem preferência", async () => {
  await criarEpico(await noServidor());
  const eventos = async () => (await cena.voce.ler("/epicos/EP-1/eventos")).events;
  await cena.comAmbiente({ CLAUDE_CODE_SESSION_ID: "do-claude" }).ok("nota", "EP-1", "um");
  expect((await eventos())[0]?.actor).toEqual({ kind: "sessao", sessionId: "do-claude" });
  await cena
    .comAmbiente({ CLAUDE_CODE_SESSION_ID: "do-claude", FLUX_SESSION: "do-hook" })
    .ok("nota", "EP-1", "dois");
  expect((await eventos())[0]?.actor).toEqual({ kind: "sessao", sessionId: "do-hook" });
});

test("empresa: pela subpasta, pela opção, pela variável, e a recusa lista as existentes", async () => {
  await criarEpico(await noServidor());
  const { servidor, pasta, comAmbiente } = cena;
  expect((await comAmbiente({}, join(pasta, "api", "src")).ok("situacao")).texto).toContain("EP-1");
  const fora = servidor.home;
  const recusa = await comAmbiente({}, fora).recusado("situacao");
  expect(recusa.texto).toContain("As cadastradas são: exemplo.");
  await comAmbiente({}, fora).ok("situacao", "--empresa", "exemplo");
  await comAmbiente({ FLUX_EMPRESA: "exemplo" }, fora).ok("situacao", "EP-1");
  await comAmbiente({ FLUX_SESSION: "A" }, fora).ok("situacao");

  const outra = join(servidor.home, "outra");
  await mkdir(outra);
  const nova = comAmbiente({ FLUX_SESSION: "nova" }, servidor.home);
  const criada = await nova.ok("empresa", "criar", "--nome", "Outra", "--pasta", "outra");
  expect(criada.texto).toContain(outra);
  expect((await nova.ok("empresa", "listar")).texto).toContain("outra · Outra");
  expect((await comAmbiente({}, outra).ok("situacao")).texto).toContain("Nenhum épico");
});

test("texto difícil chega intacto por argumento e por arquivo", async () => {
  await criarEpico(await noServidor());
  const { a, voce, gravar } = cena;
  const dificil = `- "aspas", 'simples', \`crase\`, $(id) e \${HOME}\nlinha 2 \\ barra\n--não é opção`;
  const ultima = async () => (await voce.ler("/epicos/EP-1/eventos")).events[0]?.after;
  await a.ok("nota", "EP-1", dificil);
  expect(await ultima()).toMatchObject({ text: dificil });
  await a.ok("nota", "EP-1", "--arquivo", await gravar("nota.md", `${dificil}\n`));
  expect(await ultima()).toMatchObject({ text: dificil });
  await a.ok("nota", "EP-1", "ep-1");
  expect(await ultima()).toMatchObject({ text: "ep-1" });
  expect((await a.ok("historico", "EP-1")).texto).toContain("Nota: ");
});

test("--json: a resposta crua da API, também na recusa", async () => {
  const { chaves } = await levarParaExecucao(await noServidor());
  const { a, voce, servidor, pasta } = cena;
  const chave = chaves[0] ?? "";
  expect(await a.json("tarefa", "ver", chave)).toEqual(await voce.ler(`/tarefas/${chave}`));
  expect(await a.json("situacao")).toEqual(await voce.ler("/empresas/exemplo/epicos"));
  expect(await a.json<{ task: Task }>("assumir", chave)).toMatchObject({
    changed: true,
    task: { status: "doing" },
  });
  expect(await a.json<unknown[]>("ajuda")).not.toHaveLength(0);
  const ambiente = { FLUX_URL: servidor.url, FLUX_HOME: servidor.home, FLUX_SESSION: "B" };
  const recusa = await executar(["assumir", chave, "--json"], ambiente, pasta);
  expect(recusa.codigo).toBe(1);
  expect(Object.keys(JSON.parse(recusa.stdout))).toEqual(["code", "message", "next"]);
});

test("ordens por nome, e a forma do atalho /flux:bugs", async () => {
  const servidor = await noServidor();
  await criarEpico(servidor);
  const { a } = cena;
  const { bug } = await servidor.a.criar("/epicos/EP-0/bugs", {
    title: "Cabeçalho some",
    criticality: "baixa",
    happensOnMain: true,
    criteria: [{ text: "Aparece", howToVerify: "pnpm test" }],
  });
  expect(bug.key).toBe("B-1");
  const agora = new Date().toISOString();
  servidor.servidor.store.releases.save({
    key: "L-1",
    companyId: "exemplo",
    title: "Lote de teste",
    window: null,
    status: "publicar",
    taskKeys: ["B-1"],
    createdAt: agora,
    closedAt: null,
  } as never);
  for (const args of [
    ["novo"],
    ["bug"],
    ["bugs-globais"],
    ["bugs-globais", "B-1", "B-2"],
    ["bugs-conferir"],
    ["bugs-publicar", "L-1"],
    ["bugs-subir", "L-1"],
    ["mudar", "EP-1"],
    ["mudar"],
    ["bugs"],
    ["bugs", "b-1"],
    ["bugs", "conferir", "B-1"],
    ["bugs", "publicar", "L-1"],
    ["bugs", "subir", "L-1"],
  ]) {
    const { texto } = await a.ok("proximo", "--ordem", ...args);
    expect(texto.split("\n")[0], args.join(" ")).toContain(" · ");
  }
  expect((await a.ok("proximo", "--novo")).texto).toBe(
    (await a.ok("proximo", "--ordem", "novo")).texto,
  );
  for (const args of [
    ["bugs-publicar"],
    ["bugs-subir"],
    ["bugs", "publicar"],
    ["bugs", "o cabeçalho some"],
    ["novo", "exportar"],
    ["bugs-publicar", "B-1"],
    ["outra"],
  ]) {
    await a.errado("proximo", "--ordem", ...args);
  }
  await a.ok("proximo", "EP-1", "--fase", "planejar");
  await a.recusado("proximo", "EP-1", "--fase", "subir");
});

test("pedido: criar, seguir a ordem, propor e reler", async () => {
  const { a, voce, gravar } = cena;
  await criarEpico(await noServidor());
  const pendencia = await gravar("pendencia.json", {
    tipo: "pergunta",
    titulo: "Qual separador?",
    detalhe: "Linha um\nLinha dois",
    bloqueia: { escopo: "inicio" },
  });
  await a.ok("pendencia", "criar", "EP-1", "--arquivo", pendencia);
  const inteira = (await a.ok("pendencia", "listar", "EP-1", "--abertas")).texto;
  expect(inteira).toContain("Detalhe: Linha um\nLinha dois");

  const criado = await a.ok("pedido", "criar", "EP-1", "Revise as pendências");
  expect(criado.texto).toContain("S-1 · Aberto · Revise as pendências");
  expect(criado.proximo).toBe("flux proximo --ordem pedir S-1");
  expect((await a.ok("proximo", "--ordem", "pedir", "s-1")).texto).toContain("O pedido S-1");
  await a.errado("proximo", "--ordem", "pedir", "EP-1");
  await a.ok("proximo", "--ordem", "pedir");

  const resposta = await gravar("resposta.md", "Perdeu o sentido.");
  const errada = await gravar("errada.json", [{ pendencia: "P-1", acao: "apagar", motivo: "x" }]);
  await a.recusado("pedido", "responder", "S-1", "--arquivo", resposta, "--propostas", errada);
  const propostas = await gravar("propostas.json", [
    { pendencia: "P-1", acao: "encerrar", motivo: "A tela saiu" },
  ]);
  const feito = await a.ok(
    ...["pedido", "responder", "S-1", "--arquivo", resposta, "--propostas", propostas],
  );
  expect(feito.texto).toContain("S-1 respondido, com 1 proposta");
  expect(feito.proximo).toContain("na tela, em EP-1");
  const { answeredAt } = await voce.ler<{ answeredAt: string }>("/pedidos/S-1");
  await voce.criar("/pedidos/S-1/concluir", { accepted: ["P-1"], answeredAt });
  const visto = (await a.ok("pedido", "ver", "S-1")).texto;
  expect(visto).toContain("P-1 · Encerrar · A tela saiu · Aplicada");
  expect((await a.ok("pedido", "listar", "EP-1")).texto).toContain("S-1 · Concluído");
  await a.recusado("pedido", "responder", "S-1", "De novo");
});

test("pedido sobre bugs globais: a lista inteira e os descartes", async () => {
  const { a, voce, gravar } = cena;
  await criarEpico(await noServidor());
  for (let n = 1; n <= 20; n++) {
    const arquivo = await gravar("bug.json", {
      titulo: `Defeito ${n}`,
      criticidade: "baixa",
      categoria: "bug",
      aconteceNaPrincipal: true,
      vistoSoNoCodigo: false,
      criterios: [{ texto: "Some", comoVerificar: "Abrir a tela" }],
    });
    await a.ok("bug", "criar", "EP-0", "--arquivo", arquivo, "--novo");
  }
  expect((await a.ok("bug", "listar")).texto).not.toContain("Defeito 20");
  const inteira = (await a.ok("bug", "listar", "--tudo")).texto;
  for (const n of [1, 12, 20]) expect(inteira).toContain(`Defeito ${n}`);
  await a.errado("bug", "listar", "--tudo", "--limite", "5");

  await a.ok("pedido", "criar", "EP-0", "Descarte os da v1");
  const descartes = await gravar("descartes.json", [{ bug: "B-2", motivo: "Só na v1" }]);
  const feito = await a.ok("pedido", "responder", "S-1", "Um é da v1", "--descartes", descartes);
  expect(feito.texto).toContain("1 descarte proposto");
  expect(feito.proximo).toContain("na tela, em Bugs globais");
  const { answeredAt } = await voce.ler<{ answeredAt: string }>("/pedidos/S-1");
  await voce.criar("/pedidos/S-1/concluir", { accepted: ["B-2"], answeredAt });
  const visto = (await a.ok("pedido", "ver", "S-1")).texto;
  expect(visto).toContain("B-2 · Defeito 2 · Só na v1 · Aplicada");
});

test("fase voltar: exige o motivo e diz por que não vale agora", async () => {
  const { a } = cena;
  await criarEpico(await noServidor());
  await a.errado("fase", "voltar", "EP-1");
  const recusa = await a.recusado("fase", "voltar", "EP-1", "A principal mudou");
  expect(recusa.texto).toContain("Voltar para execução não vale agora");
});

test("arquivo novo: caminho na pasta de entrada da conversa, sem sair dela", async () => {
  const { a, servidor } = cena;
  await criarEpico(await noServidor());
  const { texto } = await a.ok("arquivo", "novo", "tarefas.json");
  const caminho = texto.split("\n")[0] ?? "";
  expect(caminho).toBe(join(servidor.home, "rascunhos", "A", "entrada", "tarefas.json"));
  expect(existsSync(caminho)).toBe(false);
  await writeFile(caminho, JSON.stringify([tarefa("Um")]));
  await a.ok("tarefa", "criar", "EP-1", "--arquivo", caminho);
  for (const nome of ["../fora.json", "a/b.json", "semextensao", ".oculto"]) {
    await a.errado("arquivo", "novo", nome);
  }
});

test("documentos: anexo, referência, da empresa, e a escolha entre vários", async () => {
  const { a, voce, gravar } = cena;
  await criarEpico(await noServidor());
  const imagem = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  ]);
  const png = await gravar("tela.png", imagem);
  await a.ok("doc", "anexar", "EP-1", "--arquivo", png, "--titulo", "Tela nova");
  const nota = await gravar("nota.md", "# Nota\n\nTexto");
  await a.ok(
    ...["doc", "anexar", "EP-1", "--arquivo", nota, "--titulo", "Pedido", "--tipo", "referencia"],
  );
  const lista = await a.ok("doc", "listar", "EP-1");
  expect(lista.texto).toContain("anexo · Tela nova");
  expect(lista.texto).toContain("referencia · Pedido");
  const lido = await a.ok("doc", "ler", "EP-1", "anexo", "--titulo", "Tela nova");
  expect(lido.texto.split("\n")[0]).toMatch(/\.png$/);
  await a.recusado("doc", "ler", "EP-1", "plano");

  await a.ok("doc", "empresa", "ler", "regras");
  const rascunho = await a.ok("doc", "empresa", "editar", "regras");
  await writeFile(rascunho.texto.split("\n")[1] ?? "", documento("regras").content);
  await a.ok("doc", "empresa", "gravar", "regras");
  await a.ok("doc", "empresa", "gravar", "regras", "--arquivo", nota);
  const regras = await a.ok("doc", "empresa", "ler", "regras");
  expect(existsSync(regras.texto.split("\n")[0] ?? "")).toBe(true);
  await a.errado("doc", "empresa", "ler", "plano");
  expect((await voce.ler<{ type: string }[]>("/empresas/exemplo/documentos")).length).toBe(3);
});

test("lista longa é cortada em 15 linhas e diz como ver tudo", async () => {
  const servidor = await noServidor();
  await criarEpico(servidor);
  const { a } = cena;
  const tasks = Array.from({ length: 20 }, (_, n) => etapa(`Tarefa ${n}`));
  await servidor.a.criar("/epicos/EP-1/tarefas", { tasks });
  const { texto } = await a.ok("tarefa", "listar", "EP-1");
  expect(texto.trimEnd().split("\n")).toHaveLength(15);
  expect(texto).toContain("… e mais 8 linhas. Tudo: repita com --json");
  expect(await a.json<Task[]>("tarefa", "listar", "EP-1")).toHaveLength(20);
  expect(
    (await a.json<{ events: Event[] }>("historico", "EP-1", "--limite", "5")).events,
  ).toHaveLength(5);
  expect((await a.ok("tarefa", "esquema")).texto).toContain("comoVerificar");
});

test("pr atualizar sem conseguir ler: diz que não leu e sai com 0", async () => {
  const servidor = await noServidor();
  await criarEpico(servidor);
  await servidor.a.criar("/epicos/EP-1/tarefas", {
    tasks: [etapa("Exportar", { targets: [{ repo: "api", branch: "feat/TS-1-exportar" }] })],
  });
  const { pullRequest } = await registrarPr(servidor.a, "EP-1");
  const saida = await cena.a.ok("pr", "atualizar", pullRequest.id);
  expect(saida.texto).toContain("Não foi lido do GitHub");
  expect(saida.proximo).toContain(`flux pr atualizar ${pullRequest.id} --estado`);
});
