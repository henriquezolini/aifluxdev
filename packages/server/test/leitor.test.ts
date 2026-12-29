import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { DocumentMeta, EpicDetail, Event } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Cena, criarEpico, documento, montarCena } from "./apoio.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
  await criarEpico(cena);
});
afterEach(() => cena.servidor.parar());

const DOCUMENTOS = "/epicos/EP-1/documentos";
const status = async (rota: string) => (await fetch(`${cena.servidor.url}/api${rota}`)).status;

async function enviarReferencia(nome = "pedido.md", descricao = "Pedido"): Promise<DocumentMeta> {
  const resposta = await cena.voce.enviarArquivo(
    "/epicos/EP-1/referencias",
    Buffer.from("# Pedido\n"),
    {
      "X-Flux-Filename": encodeURIComponent(nome),
      "X-Flux-Descricao": encodeURIComponent(descricao),
    },
  );
  return ((await resposta.json()) as { document: DocumentMeta }).document;
}

test("documento de outro épico ou de outra empresa devolve 404", async () => {
  const { a, voce, servidor } = cena;
  const { document } = await a.criar(DOCUMENTOS, documento("plano"));
  await voce.criar("/empresas/exemplo/epicos", { title: "Outro" });
  const outra = join(servidor.home, "outra");
  await mkdir(outra);
  await voce.criar("/empresas", { id: "outra", name: "Outra", rootPath: outra });
  for (const rota of [`/documentos/${document.id}`, `/documentos/${document.id}/conteudo`]) {
    expect(await status(rota)).toBe(200);
    expect(await status(`${rota}?empresa=exemplo&epico=EP-1`)).toBe(200);
    expect(await status(`${rota}?empresa=exemplo&epico=EP-2`)).toBe(404);
    expect(await status(`${rota}?empresa=outra&epico=EP-1`)).toBe(404);
    expect(await status(`${rota}?empresa=outra`)).toBe(404);
  }
  expect(await status("/documentos/nao-existe/conteudo")).toBe(404);
  const [daEmpresa] = await voce.ler<DocumentMeta[]>("/empresas/outra/documentos");
  await a.recusado("nao_encontrado", "GET", `/documentos/${daEmpresa?.id}`, undefined, 404);
  const rota = `/documentos/${document.id}?empresa=outra`;
  await voce.recusado("nao_encontrado", "PATCH", rota, { description: "x" }, 404);
});

test("referência: você edita a descrição, e a mudança fica no histórico", async () => {
  const { a, voce } = cena;
  const { id } = await enviarReferencia();
  const rota = `/documentos/${id}`;
  await a.recusado("so_voce", "PATCH", rota, { description: "x" }, 403);
  await voce.recusado("dados_invalidos", "PATCH", rota, { title: "x" }, 400);
  const mudar = () =>
    voce.enviar("PATCH", rota, { description: "Pedido do cliente" }).then((r) => r.json());
  expect(await mudar()).toMatchObject({
    changed: true,
    document: { description: "Pedido do cliente", versions: [{ n: 1 }] },
  });
  expect(await mudar()).toMatchObject({ changed: false });
  const { events } = await voce.ler<{ events: Event[] }>("/epicos/EP-1/eventos?tipo=documentos");
  expect(events.map(({ type }) => type)).toEqual(["referencia_descrita", "documento_gravado"]);
  const { document: plano } = await a.criar(DOCUMENTOS, documento("plano"));
  await voce.recusado("so_referencia", "PATCH", `/documentos/${plano.id}`, { description: "x" });
});

test("referência removida some da tela e da ordem, e fica no histórico", async () => {
  const { a, voce } = cena;
  const { id } = await enviarReferencia();
  const fica = await enviarReferencia("outro.md", "Outro");
  const ordem = async () => (await a.ler<{ text: string }>("/epicos/EP-1/ordem")).text;
  expect(await ordem()).toContain("pedido.md");
  await a.recusado("so_voce", "POST", `/documentos/${id}/remover`, {}, 403);
  expect(await voce.criar(`/documentos/${id}/remover`)).toMatchObject({ changed: true });
  expect(await status(`/documentos/${id}/conteudo`)).toBe(404);
  await voce.recusado("nao_encontrado", "POST", `/documentos/${id}/remover`, {}, 404);
  const { documents } = await voce.ler<EpicDetail>("/epicos/EP-1");
  expect(documents.map((documento) => documento.id)).toEqual([fica.id]);
  expect(await ordem()).not.toContain("pedido.md");
  const { events } = await voce.ler<{ events: Event[] }>("/epicos/EP-1/eventos?tipo=documentos");
  expect(events[0]).toMatchObject({
    type: "referencia_removida",
    actor: { kind: "voce" },
    before: { title: "pedido.md", description: "Pedido" },
  });
  expect((await enviarReferencia()).title).toBe("pedido.md");
  const { document: plano } = await a.criar(DOCUMENTOS, documento("plano"));
  await voce.recusado("so_referencia", "POST", `/documentos/${plano.id}/remover`);
});
