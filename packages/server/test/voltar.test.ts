import type { EpicDetail } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  type Cena,
  conferirTarefa,
  darVeredito,
  documento,
  entregarExecucao,
  entregarTarefa,
  etapa,
  levarParaExecucao,
  montarCena,
} from "./apoio.ts";

let cena: Cena;
beforeEach(async () => {
  cena = await montarCena();
  const { a, b, voce } = cena;
  await levarParaExecucao(cena);
  await entregarTarefa(a, "T-1");
  await entregarExecucao(a, "EP-1");
  await conferirTarefa(b, "T-1");
  await darVeredito(b, "EP-1", "pode-subir");
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
});
afterEach(() => cena.servidor.parar());

const reason = "A principal mudou e o PR está em conflito";
const voltar = "/epicos/EP-1/fase/voltar-para-execucao";

test("quem atende o pedido volta o épico, cria a tarefa e assume", async () => {
  const { a, voce } = cena;
  await voce.criar("/epicos/EP-1/pedidos", { text: "Atualize a branch com a principal" });
  const ordem = await a.ler<{ text: string }>("/empresas/exemplo/ordem?nome=pedir&pedido=S-1");
  expect(ordem.text).toContain('flux fase voltar EP-1 "o que mudou"');
  expect(ordem.text).toContain("continue aqui mesmo: rode flux proximo EP-1");
  const cedo = await a.recusado("fase_sem_trabalho_novo", "POST", "/epicos/EP-1/tarefas", {
    tasks: [etapa("Trazer a principal")],
  });
  expect(cedo.next).toContain("flux fase voltar EP-1");

  await a.criar(voltar, { reason });
  await a.criar("/epicos/EP-1/tarefas", { tasks: [etapa("Trazer a principal")] });
  await a.criar("/tarefas/T-2/assumir");
  const { epic, tasks } = await voce.ler<EpicDetail>("/epicos/EP-1");
  expect(epic).toMatchObject({ phase: "executar", phaseState: "trabalho", round: 2 });
  expect(tasks.map(({ status }) => status)).toEqual(["done", "doing"]);
});

test("a sessão volta com o preparo marcado, e não depois do primeiro passo", async () => {
  const { a, b, voce } = cena;
  const iniciarSubida = async () => {
    await a.criar("/epicos/EP-1/documentos", documento("pedido-aprovacao"));
    await a.definir("/epicos/EP-1/passos", {
      steps: [
        { kind: "preparo", title: "Avisar o grupo" },
        { kind: "passo", title: "Subir a api" },
      ],
    });
    await a.criar("/epicos/EP-1/fase/entregar", { note: "Pronto" });
    await voce.criar("/epicos/EP-1/fase/iniciar-subida");
  };
  await iniciarSubida();
  await voce.criar("/epicos/EP-1/passos/1/feito", { kind: "preparo" });
  const { choices } = await voce.ler<EpicDetail>("/epicos/EP-1");
  expect(choices).toContainEqual(
    expect.objectContaining({ name: "voltar-para-execucao", place: "secundaria" }),
  );
  await a.criar(voltar, { reason });

  await entregarExecucao(a, "EP-1");
  await darVeredito(b, "EP-1", "pode-subir");
  await voce.criar("/epicos/EP-1/fase/aprovar-conferencia");
  await iniciarSubida();
  await voce.criar("/epicos/EP-1/passos/1/feito");
  const recusa = await a.recusado("subida_em_andamento", "POST", voltar, { reason });
  expect(recusa.next).toContain("na tela de EP-1");
  await voce.criar(voltar, { reason });
  expect((await voce.ler<EpicDetail>("/epicos/EP-1")).epic).toMatchObject({ round: 3 });
});
