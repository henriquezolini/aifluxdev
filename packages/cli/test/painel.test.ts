import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { criarFlux, type Flux } from "./apoio.ts";

let raiz: string;
let home: string;
let url: string;
let flux: Flux;

const escutar = (servidor: Server, porta = 0) =>
  new Promise<number>((resolve) =>
    servidor.listen(porta, "127.0.0.1", () =>
      resolve((servidor.address() as { port: number }).port),
    ),
  );

async function portaLivre(): Promise<number> {
  const servidor = createServer();
  const foraDaFaixaEfemera = 21_000 + Math.floor(Math.random() * 6000);
  const porta = await escutar(servidor, foraDaFaixaEfemera);
  await new Promise((resolve) => servidor.close(resolve));
  return porta;
}

const pidDoPainel = () => Number(readFileSync(join(home, "painel.pid"), "utf8"));
const estaVivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "flux-painel-"));
  home = join(raiz, "dados");
  url = `http://127.0.0.1:${await portaLivre()}`;
  flux = criarFlux({ FLUX_URL: url, FLUX_HOME: home, FLUX_SESSION: "A" }, raiz);
});
afterEach(async () => {
  if (existsSync(join(home, "painel.pid"))) {
    const pid = pidDoPainel();
    process.kill(pid, "SIGTERM");
    await expect.poll(() => estaVivo(pid), { timeout: 5000 }).toBe(false);
  }
  await rm(raiz, { recursive: true, force: true });
});

test("painel desligado: situacao liga o servidor e responde", async () => {
  await mkdir(join(raiz, "empresa", "api"), { recursive: true });
  const vazio = await flux.recusado("situacao");
  expect(vazio.texto).toContain("Nenhuma empresa cadastrada");
  expect(vazio.proximo).toContain("flux empresa criar");
  expect(estaVivo(pidDoPainel())).toBe(true);
  expect(existsSync(join(home, "painel.log"))).toBe(true);

  const criada = await flux.ok("empresa", "criar", "--nome", "Exemplo", "--pasta", "empresa");
  expect(criada.texto).toContain(join(raiz, "empresa"));
  const situacao = await criarFlux(
    { FLUX_URL: url, FLUX_HOME: home },
    join(raiz, "empresa", "api"),
  ).ok("situacao");
  expect(situacao.texto).toContain("Nenhum épico aberto.");
});

test("iniciar, estado e parar; repetir diz que já estava assim", async () => {
  expect((await flux.ok("painel", "estado")).texto).toContain("Fora do ar");
  expect((await flux.ok("painel", "iniciar")).texto).toContain(`Painel no ar em ${url}`);
  expect((await flux.ok("painel", "iniciar")).texto).toContain("já estava assim");
  const estado = await flux.ok("painel", "estado");
  expect(estado.texto).toContain(`No ar: ${url}`);
  expect(estado.texto).toContain(`Dados: ${home}`);
  const semNavegador = criarFlux({ FLUX_URL: url, FLUX_HOME: home, PATH: raiz }, raiz);
  expect((await semNavegador.ok("painel", "abrir")).texto).toContain(`Abra no navegador: ${url}`);
  const pid = pidDoPainel();
  expect((await flux.ok("painel", "parar")).texto).toContain("Painel desligado.");
  expect(estaVivo(pid)).toBe(false);
  expect((await flux.ok("painel", "parar")).texto).toContain("já estava assim");
});

test("código 3: a porta é de outro programa, ou o endereço não é desta máquina", async () => {
  const outro = createServer((conexao) => conexao.destroy());
  await escutar(outro, Number(new URL(url).port));
  try {
    expect((await flux.foraDoAr("painel", "iniciar")).proximo).toContain("painel.log");
    await flux.foraDoAr("situacao");
  } finally {
    outro.close();
  }
  const longe = criarFlux({ FLUX_URL: "http://127.0.0.2:9", FLUX_HOME: home }, raiz);
  await longe.foraDoAr("situacao");
  expect(existsSync(join(home, "painel.pid"))).toBe(false);
});
