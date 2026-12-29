import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { conferirDestino } from "../scripts/semear.ts";

let usuario: string;
beforeEach(async () => {
  usuario = await mkdtemp(join(tmpdir(), "flux-usuario-"));
  await mkdir(join(usuario, ".aiflux"));
});
afterEach(() => rm(usuario, { recursive: true, force: true }));

test("os dados de exemplo nunca vão para os dados reais", async () => {
  const real = join(usuario, ".aiflux");
  await symlink(real, join(usuario, "atalho"));
  for (const destino of [real, join(real, "exemplo"), join(usuario, "atalho")]) {
    expect(() => conferirDestino(destino, usuario)).toThrow("não vão para ~/.aiflux");
  }
  for (const vazio of [undefined, "", " "]) {
    expect(() => conferirDestino(vazio, usuario)).toThrow("Diga onde semear");
  }
});

test("só semeia em pasta vazia ou nova", async () => {
  const nova = join(usuario, "nova");
  expect(conferirDestino(nova, usuario)).toBe(nova);
  await mkdir(nova);
  expect(conferirDestino(nova, usuario)).toBe(nova);
  await writeFile(join(nova, "flux.db"), "");
  expect(() => conferirDestino(nova, usuario)).toThrow("já tem dados");
});
