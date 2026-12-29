import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import { iniciarServidorDeTeste } from "../../server/test/apoio.ts";
import { type Ambiente, BINARIO, criarFlux } from "./apoio.ts";

const PLUGIN = fileURLToPath(new URL("../../plugin", import.meta.url)).replace(/\/$/, "");
const FALSO = `#!/bin/sh
printf '%s|%s\\n' "$PWD" "$*" >> "$HOME/chamadas.txt"
case "$*" in
  *"marketplace add"*) [ -n "$JA_EXISTE" ] && { echo "Marketplace 'aiflux' already exists"; exit 1; } ;;
  *"plugin install"*) [ -n "$FALHA" ] && { echo "sem rede"; exit 1; } ;;
  *"list --json"*) cat "$HOME/lista.json" 2>/dev/null || echo '[]' ;;
  *validate*) echo "Validation passed" ;;
esac
exit 0
`;

let casa: string;
let ajustes: string;
beforeEach(async () => {
  casa = await mkdtemp(join(tmpdir(), "flux-plugin-"));
  ajustes = join(casa, ".claude", "settings.json");
  await mkdir(join(casa, "bin"));
  await mkdir(join(casa, ".claude"));
  await writeFile(join(casa, "bin", "claude"), FALSO);
  await chmod(join(casa, "bin", "claude"), 0o755);
  await symlink(BINARIO, join(casa, "bin", "flux"));
});
afterEach(() => rm(casa, { recursive: true, force: true }));

const criar = (extra: Ambiente = {}) =>
  criarFlux(
    {
      HOME: casa,
      CLAUDE_CONFIG_DIR: undefined,
      FLUX_HOME: join(casa, "dados"),
      PATH: `${join(casa, "bin")}:/usr/bin:/bin`,
      ...extra,
    },
    casa,
  );
const chamadas = async () =>
  (await readFile(join(casa, "chamadas.txt"), "utf8").catch(() => "")).trim().split("\n");
const lerAjustes = async (caminho = ajustes) => JSON.parse(await readFile(caminho, "utf8"));
const permissoes = () => ({
  allow: ["Bash(flux *)", `Edit(/${casa}/dados/rascunhos/**)`, `Read(/${casa}/dados/arquivos/**)`],
  additionalDirectories: [join(casa, "dados", "rascunhos")],
});

test("sem confirmação, mostra o trecho e não muda nada", async () => {
  const { texto, proximo } = await criar().rodar(["plugin", "instalar"]);
  expect(texto).toContain('"Bash(flux *)"');
  expect(texto).toContain(ajustes);
  expect(texto).toContain("Nada foi mudado.");
  expect(proximo).toBe("para confirmar, rode: flux plugin instalar --escopo user --sim");
  expect(await chamadas()).toEqual([""]);
  await expect(lerAjustes()).rejects.toThrow();
});

test("instala, preserva as chaves, repete sem duplicar e remove o que pôs", async () => {
  const antes = {
    model: "opus",
    permissions: { deny: ["Read(.env)"], allow: ["Bash(git status)"], defaultMode: "default" },
    hooks: { Stop: [] },
  };
  await writeFile(ajustes, JSON.stringify(antes));
  const { texto } = await criar().rodar(["plugin", "instalar", "--sim"]);
  expect(await chamadas()).toEqual([
    `${casa}|plugin marketplace add ${PLUGIN}/`.replace(/\/$/, ""),
    `${casa}|plugin install flux@aiflux --scope user`,
    `${casa}|plugin validate ${PLUGIN}/flux`,
  ]);
  expect(texto).toContain("Validation passed");
  expect(texto).toContain("CLAUDE.md");
  expect(texto).not.toContain("Atenção");
  const depois = {
    ...antes,
    permissions: {
      ...antes.permissions,
      allow: ["Bash(git status)", ...permissoes().allow],
      additionalDirectories: permissoes().additionalDirectories,
    },
  };
  expect(await lerAjustes()).toEqual(depois);

  const repetido = await criar({ JA_EXISTE: "1" }).rodar(["plugin", "instalar", "--sim"]);
  expect(repetido.codigo).toBe(0);
  expect(repetido.texto).toContain("já estavam assim");
  expect(await lerAjustes()).toEqual(depois);

  await criar().ok("plugin", "remover", "--sim");
  expect(await lerAjustes()).toEqual(antes);
  expect((await chamadas()).slice(-3)).toEqual([
    `${casa}|plugin uninstall flux@aiflux --scope user`,
    `${casa}|plugin list --json`,
    `${casa}|plugin marketplace remove aiflux`,
  ]);
});

test("settings.json inválido não é tocado; link continua link", async () => {
  await writeFile(ajustes, "{ // comentário\n}");
  const { texto } = await criar().rodar(["plugin", "instalar", "--sim"]);
  expect(texto).toContain("não é um JSON que eu entenda");
  expect(await readFile(ajustes, "utf8")).toBe("{ // comentário\n}");
  await rm(ajustes);
  const real = join(casa, "meus-ajustes.json");
  await writeFile(real, "{}");
  await symlink(real, ajustes);
  await criar().rodar(["plugin", "instalar", "--sim"]);
  expect(await lerAjustes(real)).toEqual({ permissions: permissoes() });
});

test("falha do claude, claude ausente e outro flux no PATH são ditos", async () => {
  const falhou = await criar({ FALHA: "1" }).recusado("plugin", "instalar", "--sim");
  expect(falhou.texto).toContain("sem rede");
  await expect(lerAjustes()).rejects.toThrow();
  await rm(join(casa, "bin", "flux"));
  await writeFile(join(casa, "bin", "flux"), "#!/bin/sh\n");
  await chmod(join(casa, "bin", "flux"), 0o755);
  expect((await criar().ok("plugin", "estado")).texto).toContain("o flux do PATH é outro");
  const semClaude = await criar({ PATH: "/nada" }).recusado("plugin", "estado");
  expect(semClaude.texto).toContain("claude não está no PATH");
});

test("estado diz escopo e versão", async () => {
  expect((await criar().ok("plugin", "estado")).proximo).toBe("flux plugin instalar");
  const lista = [
    { id: "outro@x", scope: "user", version: "9" },
    { id: "flux@aiflux", scope: "project", version: "0.1.0", enabled: true },
  ];
  await writeFile(join(casa, "lista.json"), JSON.stringify(lista));
  expect((await criar().ok("plugin", "estado")).texto).toContain(
    "Instalado no escopo project, versão 0.1.0.",
  );
});

test("escopo project grava na pasta da empresa, e diz antes qual arquivo", async () => {
  const servidor = await iniciarServidorDeTeste();
  try {
    const empresa = join(casa, "empresa");
    await mkdir(empresa);
    const flux = criar({ FLUX_URL: servidor.url, FLUX_SESSION: "A" });
    await flux.ok("empresa", "criar", "--nome", "Exemplo", "--pasta", empresa);
    const args = ["plugin", "instalar", "--empresa", "exemplo", "--escopo", "project"];
    const arquivo = join(empresa, ".claude", "settings.json");
    expect((await flux.rodar(args)).texto).toContain(`${arquivo}, dentro da pasta da empresa`);
    await flux.rodar([...args, "--sim"]);
    expect(await lerAjustes(arquivo)).toEqual({ permissions: permissoes() });
    expect(await chamadas()).toContain(`${empresa}|plugin install flux@aiflux --scope project`);
  } finally {
    await servidor.parar();
  }
});
