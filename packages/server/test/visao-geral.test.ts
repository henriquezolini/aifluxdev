import type {
  DocumentMeta,
  EpicDetail,
  HistoryPage,
  HomeReport,
  TaskCard,
  TaskDetail,
} from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  type Cena,
  conferirTarefa,
  criarEpico,
  descricaoDePr,
  documento,
  EVIDENCIA,
  entregarTarefa,
  etapa,
  levarParaExecucao,
  montarCena,
  registrarPr,
} from "./apoio.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await cena.servidor.parar();
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);

const enviarFormulario = (
  arquivos: [nome: string, dados: Uint8Array<ArrayBuffer>, descricao: string][],
  epico: unknown = { title: "Tela nova", objective: "Trocar a tela" },
) => {
  const formulario = new FormData();
  formulario.append("epico", typeof epico === "string" ? epico : JSON.stringify(epico));
  for (const [nome, dados, descricao] of arquivos) {
    formulario.append("arquivo", new Blob([dados]), nome);
    formulario.append("descricao", descricao);
  }
  return fetch(`${cena.servidor.url}/api/empresas/exemplo/epicos/com-referencias`, {
    method: "POST",
    headers: { "X-Flux-Actor": "voce", "X-Flux-Token": cena.servidor.token },
    body: formulario,
  });
};

test("épico: decisões possíveis, motivo do impedimento e trilho vêm prontos", async () => {
  const { a, voce } = cena;
  const epico = await criarEpico(cena);
  await a.criar(`/epicos/${epico}/tarefas`, {
    tasks: [etapa("Validação final", { isFinalValidation: true })],
  });
  for (const tipo of ["plano", "plano-executivo"]) {
    await a.criar(`/epicos/${epico}/documentos`, documento(tipo));
  }
  await a.criar(`/epicos/${epico}/pendencias`, {
    kind: "decisao",
    title: "Qual formato?",
    blocks: { scope: "inicio" },
  });
  await a.criar(`/epicos/${epico}/fase/entregar`, { note: "Pronto" });
  await voce.criar(`/epicos/${epico}/fase/pedir-revisao`);
  await a.criar(`/epicos/${epico}/fase/entregar`, { note: "Revisado" }).catch(() => null);
  const antes = await voce.ler<EpicDetail>(`/epicos/${epico}`);
  expect(antes.trail.phases[0]).toMatchObject({ phase: "planejar", state: "concluida" });
  expect(antes.trail.phases[0]?.completedAt).not.toBeNull();
  expect(antes.trail.phases[1]).toMatchObject({ phase: "revisar", state: "atual" });
  const inicio = await voce.ler<HomeReport>("/empresas/exemplo/inicio");
  expect(inicio.yours[0]?.actions[0]).toMatchObject({
    code: "responder_pendencia",
    pendency: { key: "P-1", title: "Qual formato?" },
  });
  await voce.criar("/pendencias/P-1/resolver", { answer: "CSV" });
  const depois = await voce.ler<EpicDetail>(`/epicos/${epico}`);
  expect(depois.blockedActions).toEqual({});
});

test("histórico filtra por autor e por tipo, e diz o papel da sessão", async () => {
  const { a, voce } = cena;
  const { epico } = await levarParaExecucao(cena);
  await a.criar("/sessoes", { id: "A", cwd: cena.pasta, epicKey: epico, role: "executar" });
  const ler = (filtro: string) => voce.ler<HistoryPage>(`/epicos/${epico}/eventos${filtro}`);
  const todos = await ler("");
  const suas = await ler("?autor=voce");
  const claude = await ler("?autor=claude");
  expect(suas.events.length + claude.events.length).toBe(todos.events.length);
  expect(suas.events.every(({ actor }) => actor.kind === "voce")).toBe(true);
  expect(claude.roles).toEqual({ A: "executar" });
  const documentos = await ler("?tipo=documentos&limite=1");
  expect(documentos.events[0]?.type).toBe("documento_gravado");
  expect(documentos.next).not.toBeNull();
  for (const filtro of ["?autor=outro", "?tipo=toString"]) {
    await voce.recusado(
      "dados_invalidos",
      "GET",
      `/epicos/${epico}/eventos${filtro}`,
      undefined,
      400,
    );
  }
});

test("épico com referências nasce inteiro", async () => {
  const resposta = await enviarFormulario([
    ["tela atual.png", PNG, "Tela de hoje"],
    ["tela atual.png", PNG, ""],
    ["notas.md", new TextEncoder().encode("# Notas é"), "O combinado"],
  ]);
  expect(resposta.status).toBe(201);
  const { epic, documents } = (await resposta.json()) as EpicDetail & { documents: DocumentMeta[] };
  expect(epic).toMatchObject({ phase: "planejar", objective: "Trocar a tela" });
  expect(new Set(documents.map(({ title }) => title)).size).toBe(3);
  const gravados = await cena.voce.ler<DocumentMeta[]>(`/epicos/${epic.key}/documentos`);
  expect(gravados.map(({ description }) => description).sort()).toEqual([
    "",
    "O combinado",
    "Tela de hoje",
  ]);
  const png = gravados.find(({ description }) => description === "Tela de hoje");
  const conteudo = await cena.voce.enviar("GET", `/documentos/${png?.id}/conteudo`);
  expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(PNG);
});

test("se um arquivo falha, o épico não é criado e a recusa diz qual", async () => {
  const epicos = async () => (await cena.voce.ler<unknown[]>("/empresas/exemplo/epicos")).length;
  const antes = await epicos();
  const grande = new Uint8Array(25 * 1024 * 1024 + 1);
  grande.set(PNG);
  for (const [nome, dados, codigo] of [
    ["demo.mp4", PNG, "formato_nao_aceito"],
    ["falsa.pdf", PNG, "conteudo_diferente"],
    ["grande.png", grande, "arquivo_grande"],
  ] as const) {
    const resposta = await enviarFormulario([
      ["boa.png", PNG, ""],
      [nome, dados, ""],
    ]);
    const recusa = (await resposta.json()) as { code: string; message: string };
    expect(recusa.code).toBe(codigo);
    expect(recusa.message).toContain(nome);
  }
  expect((await enviarFormulario([], "{")).status).toBe(400);
  expect((await enviarFormulario([], { title: "" })).status).toBe(400);
  const semFormulario = await cena.voce.enviar("POST", "/empresas/exemplo/epicos/com-referencias");
  expect(semFormulario.status).toBe(400);
  expect(await epicos()).toBe(antes);
});

test("sincronizar mostra a descrição do GitHub só quando é diferente", async () => {
  const { a, voce } = cena;
  await levarParaExecucao(cena, [
    etapa("Validação final", {
      isFinalValidation: true,
      targets: [{ repo: "api", branch: "feat/TS-1-exportar" }],
    }),
  ]);
  const { pullRequest } = await registrarPr(a, "EP-1");
  const ler = async (body: string) => {
    vi.stubEnv("FALSO_GH_JSON", JSON.stringify({ state: "OPEN", baseRefName: "main", body }));
    return voce.criar<{ onGitHub: string | null }>(`/prs/${pullRequest.id}/sincronizar`);
  };
  expect((await ler(descricaoDePr())).onGitHub).toBeNull();
  expect((await ler("Mudou lá")).onGitHub).toBe("Mudou lá");
});

test("quadro: cartões sem descrição, com decisões, motivo da volta e leitura de um só", async () => {
  const { a, b, voce } = cena;
  const { epico, chaves } = await levarParaExecucao(cena, [
    etapa("Consulta", { description: "Texto pesado" }),
    etapa("Validação final", { isFinalValidation: true }),
  ]);
  const [consulta = ""] = chaves;
  const ler = (filtro = "") => voce.ler<TaskCard[]>(`/epicos/${epico}/tarefas${filtro}`);
  const [inicial] = await ler();
  expect(inicial).not.toHaveProperty("description");
  expect(inicial?.choices.map(({ name }) => name)).toEqual(["descartar"]);

  await entregarTarefa(a, consulta);
  await conferirTarefa(b, consulta);
  const [conferida, ...outras] = await ler(`?chave=${consulta}`);
  expect(outras).toEqual([]);
  expect(conferida).toMatchObject({ key: consulta, status: "verified", whyHere: null });
  expect(conferida?.since).not.toBeNull();
  expect(conferida?.choices.map(({ name }) => name)).toEqual(["aprovar", "devolver"]);
  const inteira = await voce.ler<TaskDetail>(`/tarefas/${consulta}`);
  expect(inteira).toMatchObject({
    description: "Texto pesado",
    delivery: { sessionId: "A", round: 1 },
    verification: { sessionId: "B", evidence: EVIDENCIA },
    refused: null,
  });

  await voce.criar(`/tarefas/${consulta}/devolver`, { reason: "Falta o filtro" });
  const [devolvida] = await ler(`?chave=${consulta}`);
  expect(devolvida).toMatchObject({ status: "todo", whyHere: "Devolvida: Falta o filtro" });
  expect((await voce.ler<TaskDetail>(`/tarefas/${consulta}`)).refused?.text).toBe(
    "Devolvida: Falta o filtro",
  );
  expect(await ler("?chave=T-999")).toEqual([]);
});
