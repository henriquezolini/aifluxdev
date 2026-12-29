import { homedir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";

test("usa os padrões sem variáveis de ambiente", () => {
  expect(loadConfig({})).toMatchObject({
    home: join(homedir(), ".aiflux"),
    host: "127.0.0.1",
    port: 27420,
  });
});

test("lê FLUX_HOME e FLUX_PORT", () => {
  expect(loadConfig({ FLUX_HOME: "/tmp/flux", FLUX_PORT: "27499" })).toMatchObject({
    home: "/tmp/flux",
    port: 27499,
  });
});

test.each(["abc", "-1", "70000", "1.5"])("recusa a porta %s", (port) => {
  expect(() => loadConfig({ FLUX_PORT: port })).toThrow("FLUX_PORT inválida");
});
