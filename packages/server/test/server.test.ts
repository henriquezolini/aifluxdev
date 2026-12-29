import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { VERSION } from "@flux/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { iniciarServidorDeTeste, type ServidorDeTeste } from "./apoio.ts";

let servidor: ServidorDeTeste;

beforeEach(async () => {
  servidor = await iniciarServidorDeTeste();
});

afterEach(() => servidor.parar());

test("GET /api/saude responde ok, a versão e o caminho dos dados", async () => {
  const response = await fetch(`${servidor.url}/api/saude`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    ok: true,
    painel: "aifluxdev-v2",
    versao: VERSION,
    dados: servidor.home,
  });
});

test("escuta só no endereço local", () => {
  expect(new URL(servidor.url).hostname).toBe("127.0.0.1");
});

test("rota de API inexistente devolve erro em JSON, não a tela", async () => {
  const response = await fetch(`${servidor.url}/api/nada`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "rota_inexistente" });
});

test("serve arquivos da tela e devolve index.html nas demais rotas", async () => {
  const webDir = join(servidor.home, "web");
  await mkdir(webDir);
  await writeFile(join(webDir, "index.html"), "<head></head><p>tela</p>");
  await writeFile(join(webDir, "app.js"), "export {}");
  const comTela = await iniciarServidorDeTeste({ webDir });

  try {
    const script = await fetch(`${comTela.url}/app.js`);
    expect(script.headers.get("content-type")).toContain("javascript");

    for (const path of ["/", "/index.html", "/loja/epicos/EP-1"]) {
      const response = await fetch(`${comTela.url}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(await response.text()).toBe(
        `<head><script>window.__FLUX__={"token":"${comTela.token}"}</script></head><p>tela</p>`,
      );
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  } finally {
    await comTela.parar();
  }
});

test("sem a tela compilada, diz o que rodar", async () => {
  const semTela = await iniciarServidorDeTeste({ webDir: join(servidor.home, "nada") });
  try {
    const response = await fetch(semTela.url);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("pnpm build");
  } finally {
    await semTela.parar();
  }
});

test("o token muda a cada partida", async () => {
  const outro = await iniciarServidorDeTeste();
  expect(outro.token).toMatch(/^[0-9a-f]{64}$/);
  expect(outro.token).not.toBe(servidor.token);
  await outro.parar();
});

test("parar apaga a pasta temporária", async () => {
  const outro = await iniciarServidorDeTeste();
  expect(existsSync(outro.home)).toBe(true);
  await outro.parar();
  expect(existsSync(outro.home)).toBe(false);
});
