import { existsSync } from "node:fs";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  bug,
  documento,
  EVIDENCIA,
  entregarExecucao,
  entregarTarefa,
  type Resposta,
} from "../../../server/test/apoio.ts";
import { defeito } from "../cena.ts";
import {
  type CenaDeHooks,
  chamarHook,
  type Evento,
  montarHooks,
  type SaidaDoHook,
} from "./apoio.ts";

const EVENTOS: Evento[] = ["session-start", "stop", "pre-edit", "pre-bash", "session-end"];
const DEFEITO = "é registrado na hora com flux bug criar e não é corrigido junto";

let cena: CenaDeHooks;
beforeEach(async () => {
  cena = await montarHooks();
});
afterEach(() => cena.parar());

function limpo({ codigo, stderr, stdout }: SaidaDoHook): string {
  expect({ codigo, stderr }).toEqual({ codigo: 0, stderr: "" });
  return stdout.trimEnd();
}
const decisao = (saida: SaidaDoHook) => {
  const texto = limpo(saida);
  if (texto === "") return null;
  const { hookSpecificOutput } = JSON.parse(texto);
  expect(hookSpecificOutput.hookEventName).toBe("PreToolUse");
  return {
    decisao: hookSpecificOutput.permissionDecision as string,
    motivo: hookSpecificOutput.permissionDecisionReason as string,
  };
};
const editar = async (caminho: string, extra: object = {}) =>
  decisao(
    await cena.hook("pre-edit", {
      tool_name: "Edit",
      tool_input: { file_path: caminho },
      ...extra,
    }),
  );
const abrir = async (extra: object = {}) =>
  limpo(await cena.hook("session-start", { source: "startup", ...extra }));
const sessao = () => cena.voce.ler<Resposta["session"]>("/sessoes/A");

describe("session-start", () => {
  test("registra a sessão, grava o ambiente e mostra as regras sem épico ligado", async () => {
    const arquivo = join(cena.raiz, "env.sh");
    await writeFile(arquivo, "export OUTRA=1\n");
    const texto = limpo(
      await cena.hook("session-start", { source: "startup" }, { CLAUDE_ENV_FILE: arquivo }),
    );
    expect(await sessao()).toMatchObject({ companyId: "exemplo", cwd: cena.pasta, epicKey: null });
    expect(await readFile(arquivo, "utf8")).toBe(
      "export OUTRA=1\nexport FLUX_SESSION=A\nexport FLUX_EMPRESA=exemplo\n",
    );
    expect(texto).toContain("Empresa Exemplo (exemplo)");
    expect(texto).toContain("Nenhum épico aberto.");
    expect(texto).toContain(DEFEITO);

    const bug = join(cena.raiz, "bug.json");
    await writeFile(bug, JSON.stringify(defeito("Cabeçalho some")));
    const criado = await cena.flux("A").ok("bug", "criar", "--arquivo", bug);
    expect(criado.texto).toContain("Bug registrado em EP-0");
    expect((await sessao()).epicKey).toBeNull();
  });

  test("com muitos épicos e tarefa em andamento, cabe em 25 linhas e cita a tarefa", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    for (let n = 0; n < 12; n += 1) {
      await cena.voce.criar("/empresas/exemplo/epicos", { title: `Épico ${n}` });
    }
    const criteria = [1, 2, 3, 4, 5, 6].map((n) => ({ text: `Critério ${n}`, howToVerify: "x" }));
    await cena.a.editar("/tarefas/T-1", { criteria });
    await cena.a.criar("/tarefas/T-1/assumir");
    await cena.a.criar("/tarefas/T-1/criterio", { n: 1, evidence: EVIDENCIA });
    const texto = await abrir({ source: "compact" });
    expect(texto.split("\n").length).toBeLessThanOrEqual(25);
    expect(texto).toContain("EP-1 · Exportar · Executar, rodada 1 · vez: Claude (Continuar T-1)");
    expect(texto).toContain("… e mais 4: flux situacao");
    expect(texto).toContain("Tarefa desta conversa, em andamento: T-1 · Exportar");
    expect(texto).not.toContain("critério #1:");
    expect(texto).toContain("falta o critério #2");
    expect(texto).toContain("Rode flux proximo antes de continuar.");
    expect(texto).toContain(DEFEITO);
  });

  test("compactação depois de sair da pasta mantém a empresa e lembra o épico", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    await cena.flux("A").ok("proximo", "EP-1");
    const texto = await abrir({ source: "compact", cwd: cena.fora });
    expect(texto).toContain("Esta conversa está em EP-1. Rode flux proximo antes de continuar.");
  });
});

describe("ligação com o épico", () => {
  test("flux proximo liga a conversa, mesmo ainda não registrada, e vale a proteção da fase", async () => {
    await cena.voce.criar("/empresas/exemplo/epicos", { title: "Exportar" });
    const arquivo = join(cena.pasta, "api", "src", "a.ts");
    expect(await editar(arquivo)).toBeNull();
    await cena.flux("A").ok("proximo", "EP-1");
    expect(await sessao()).toMatchObject({ epicKey: "EP-1", role: "planejar" });
    expect((await editar(arquivo))?.motivo).toBe("Nesta fase o código não é alterado.");
  });

  test("assumir e as ordens de bugs ligam; situação e ordem de bug, não", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    await cena.flux("A").ok("situacao", "EP-1");
    await cena.flux("A").ok("proximo", "--ordem", "bug");
    expect((await sessao()).epicKey).toBeNull();
    await cena.flux("A").ok("assumir", "T-1");
    expect(await sessao()).toMatchObject({ epicKey: "EP-1", role: "executar" });
    await cena.flux("A").ok("proximo", "--ordem", "bugs", "conferir");
    expect((await sessao()).epicKey).toBe("EP-1");
    await cena.flux("A").ok("soltar", "T-1", "Parei");
    await cena.flux("A").ok("proximo", "--ordem", "bugs", "conferir");
    expect(await sessao()).toMatchObject({ epicKey: "EP-0", role: "conferir" });
  });
});

describe("stop", () => {
  test("cobra a tarefa em andamento uma vez, fora de subagente e sem pendência", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    expect(limpo(await cena.hook("stop"))).toBe("");
    await cena.a.criar("/tarefas/T-1/assumir");
    const cobrado = JSON.parse(limpo(await cena.hook("stop", { stop_hook_active: false })));
    expect(cobrado.decision).toBe("block");
    expect(cobrado.reason).toContain("T-1 continua em andamento");
    expect(limpo(await cena.hook("stop", { stop_hook_active: true }))).toBe("");
    expect(limpo(await cena.hook("stop", { agent_id: "x" }))).toBe("");
    const comEmSegundoPlano = (type: string) =>
      cena.hook("stop", { background_tasks: [{ id: "1", type, status: "running" }] });
    expect(limpo(await comEmSegundoPlano("subagent"))).toBe("");
    expect(limpo(await comEmSegundoPlano("shell"))).toContain("T-1 continua em andamento");
    await cena.a.criar("/epicos/EP-1/pendencias", {
      kind: "pergunta",
      title: "Qual separador?",
      blocks: { scope: "tarefa", ref: "T-1" },
    });
    expect(limpo(await cena.hook("stop"))).toBe("");
  });

  test("agentes: calado enquanto um roda; sem nenhum, cobra todas e a volta lembra todas", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    await cena.flux("A").ok("assumir", "T-1", "--agente", "ana");
    await cena.voce.criar("/epicos/EP-0/bugs", bug("Um", { happensOnMain: true }));
    const dele = await cena.flux("A").ok("assumir", "B-1", "--agente", "rui");
    expect(dele.texto).toContain("B-1 em andamento com o agente rui");
    const rodando = [{ id: "1", type: "subagent", status: "running" }];
    expect(limpo(await cena.hook("stop", { background_tasks: rodando }))).toBe("");
    const { reason } = JSON.parse(limpo(await cena.hook("stop")));
    expect(reason).toMatch(/^2 tarefas continuam em andamento: /);
    expect(reason).toContain("T-1 (agente ana)");
    expect(reason).toContain("B-1 (agente rui)");
    const texto = await abrir({ source: "compact" });
    expect(texto).toMatch(/^- T-1 · .* · agente ana · 0 de /m);
    expect(texto).toMatch(/^- B-1 · .* · agente rui · 0 de /m);
    const situacao = await cena.flux("B").ok("situacao", "EP-1");
    expect(situacao.texto).toContain("agente ana, lançado pela sessão A");
    const tarefa = await cena.flux("B").ok("tarefa", "ver", "T-1");
    expect(tarefa.texto).toContain("Com quem: agente ana, lançado pela sessão A");
  });

  test("fase pronta e não entregue é cobrada uma vez só", async () => {
    await abrir();
    await cena.voce.criar("/empresas/exemplo/epicos", { title: "Exportar" });
    await cena.flux("A").ok("proximo", "EP-1");
    expect(limpo(await cena.hook("stop"))).toBe("");
    await cena.a.criar("/epicos/EP-1/tarefas", {
      tasks: [
        {
          title: "Final",
          isFinalValidation: true,
          criteria: [{ text: "Funciona", howToVerify: "pnpm test" }],
        },
      ],
    });
    for (const tipo of ["plano", "plano-executivo"]) {
      await cena.a.criar("/epicos/EP-1/documentos", documento(tipo));
    }
    expect(JSON.parse(limpo(await cena.hook("stop"))).reason).toContain(
      'Próximo: flux fase entregar EP-1 "nota"',
    );
    expect(limpo(await cena.hook("stop"))).toBe("");
  });
});

describe("pre-edit", () => {
  const arquivo = (...partes: string[]) => join(cena.pasta, ...partes);
  const API = { repo: "api", branch: "feat/exportar" };

  test("rascunho permite; o resto dos dados nega, também por link", async () => {
    await abrir();
    const { home } = cena.servidor;
    const rascunho = await editar(join(home, "rascunhos", "A", "EP-1", "plano.md"));
    expect(rascunho?.decisao).toBe("allow");
    await mkdir(join(home, "arquivos"), { recursive: true });
    await symlink(join(home, "arquivos"), arquivo("api", "docs"));
    for (const caminho of [
      join(home, "arquivos", "exemplo", "plano.md"),
      join(home, "rascunhos", "..", "flux.db"),
      arquivo("api", "docs", "plano.md"),
    ]) {
      expect(await editar(caminho)).toMatchObject({
        decisao: "deny",
        motivo: expect.stringContaining("Documento guardado não é editado. Rode flux doc editar"),
      });
    }
  });

  test("conversa livre, arquivo de fora e arquivo solto na empresa: sem decisão", async () => {
    await abrir();
    expect(await editar(arquivo("api", "src", "a.ts"))).toBeNull();
    await cena.epicoEmExecucao();
    await cena.flux("A").ok("proximo", "EP-1");
    expect(await editar(join(cena.fora, "a.ts"))).toBeNull();
    expect(await editar(arquivo("notas.md"))).toBeNull();
  });

  test("executar: sem tarefa nega; com tarefa, só o repositório dela passa", async () => {
    await abrir();
    await cena.epicoEmExecucao([API]);
    await cena.flux("A").ok("proximo", "EP-1");
    const negado = {
      decisao: "deny",
      motivo: "Assuma uma tarefa antes de editar: flux assumir T-n",
    };
    expect(await editar(arquivo("api", "src", "novo", "a.ts"))).toEqual(negado);
    expect(await editar(arquivo("api", "src", "a.ts"), { agent_id: "sub" })).toEqual(negado);
    const caderno = {
      tool_name: "NotebookEdit",
      tool_input: { notebook_path: arquivo("api/a.ipynb") },
    };
    expect(decisao(await cena.hook("pre-edit", caderno))).toEqual(negado);

    await cena.a.criar("/tarefas/T-1/assumir");
    expect(await editar(arquivo("api", "src", "a.ts"))).toBeNull();
    expect(await editar(arquivo("api", "src", "a.ts"), { agent_id: "sub" })).toBeNull();
    expect(await editar(arquivo("web", "src", "a.ts"))).toMatchObject({ decisao: "ask" });
    const copia = arquivo(".worktrees", "TS-1", "api");
    await writeFile(join(copia, ".git"), "gitdir: /x/.git/worktrees/api\n");
    expect(await editar(join(copia, "src", "a.ts"))).toBeNull();
    await cena.a.criar("/tarefas/T-1/soltar", { reason: "Parei" });
    expect(await editar(join(copia, "src", "a.ts"))).toEqual(negado);
  });

  test("planejar, revisar, conferir, publicar e subir negam, cada um com o seu texto", async () => {
    await abrir();
    await cena.epicoEmExecucao();
    const codigo = arquivo("api", "src", "a.ts");
    await cena.flux("A").ok("proximo", "EP-1");
    for (const [phase, texto] of [
      ["planejar", "Nesta fase o código não é alterado."],
      ["revisar", "Nesta fase o código não é alterado."],
      ["conferir", "Defeito é registrado, não corrigido: flux bug criar"],
      ["publicar", "peça para eu voltar o épico para a execução, na tela."],
      ["subir", "peça para eu voltar o épico para a execução, na tela."],
    ] as const) {
      const epico = cena.servidor.store.epics.find("exemplo", "EP-1");
      if (!epico) throw new Error("sem épico");
      cena.servidor.store.epics.update({ ...epico, phase });
      const negado = await editar(codigo);
      expect(negado?.decisao, phase).toBe("deny");
      expect(negado?.motivo, phase).toContain(texto);
      expect(await editar(codigo, { agent_id: "sub" }), phase).toEqual(negado);
    }
  });

  test("épico global sem tarefa nega", async () => {
    await abrir();
    await cena.flux("A").ok("proximo", "--ordem", "bugs");
    expect((await editar(arquivo("api", "a.ts")))?.motivo).toContain("Assuma uma tarefa");
  });
});

test("pre-bash: nega API e banco; o resto segue a permissão normal", async () => {
  await abrir();
  const rodar = async (command: string) =>
    decisao(await cena.hook("pre-bash", { tool_name: "Bash", tool_input: { command } }));
  for (const comando of [
    `curl ${cena.servidor.url}/api/empresas`,
    `sqlite3 ${cena.servidor.home}/flux.db .tables`,
    "echo x > $FLUX_HOME/flux.db",
  ]) {
    expect(await rodar(comando), comando).toEqual({
      decisao: "deny",
      motivo: "O quadro só muda pelo comando flux.",
    });
  }
  for (const comando of ["flux situacao", "git status", "curl https://exemplo.com"]) {
    expect(await rodar(comando), comando).toBeNull();
  }
});

test("session-end: encerra e deixa a tarefa para retomar", async () => {
  await abrir();
  await cena.epicoEmExecucao();
  await cena.a.criar("/tarefas/T-1/assumir");
  const acao = async () => (await cena.voce.ler("/epicos/EP-1")).nextActions[0];
  expect(await acao()).toHaveProperty("working");
  expect(limpo(await cena.hook("session-end", { reason: "other" }))).toBe("");
  expect((await sessao()).endedAt).not.toBeNull();
  expect(await acao()).toMatchObject({ title: "Continuar T-1", command: "/flux:seguir EP-1" });
  const { events } = await cena.voce.ler("/epicos/EP-1/eventos?limite=5");
  expect(events[0]?.summary).toBe("Sessão encerrada com T-1 em andamento");
  await abrir({ source: "resume" });
  expect((await sessao()).endedAt).toBeNull();
});

describe("o hook nunca atrapalha", () => {
  const entrada = (cwd: string) => ({
    session_id: "Z",
    cwd,
    source: "startup",
    tool_input: { file_path: join(cwd, "a.ts"), command: "curl http://127.0.0.1:1/api" },
  });

  test.each(EVENTOS)("%s: fora de empresa e com o painel desligado, sai calado", async (evento) => {
    const calado = async (ambiente: object, cwd: string) => {
      const saida = await chamarHook(evento, entrada(cwd), { ...cena.ambiente, ...ambiente }, cwd);
      expect(limpo(saida)).toBe("");
      expect(saida.stdout).toBe("");
      expect(saida.ms).toBeLessThan(2500);
    };
    await calado({}, cena.fora);
    const vazia = join(cena.raiz, "dados");
    await calado({ FLUX_URL: "http://127.0.0.1:1", FLUX_HOME: vazia }, cena.pasta);
    expect(existsSync(vazia)).toBe(false);
  });

  test("entrada ruim, evento desconhecido e entrada que não chega: código 0 e uma linha no log", async () => {
    const casos: [string, unknown][] = [
      ["stop", "isto não é json"],
      ["pre-edit", { session_id: "../fora", cwd: cena.pasta }],
      ["outro", {}],
      ["stop", undefined],
    ];
    for (const [evento, corpo] of casos) {
      const saida = await chamarHook(evento, corpo, cena.ambiente, cena.pasta);
      expect(limpo(saida)).toBe("");
      expect(saida.ms).toBeLessThan(2500);
    }
    const log = await readFile(join(cena.servidor.home, "painel.log"), "utf8");
    expect(
      log.split("\n").filter((linha) => / hook (stop|pre-edit|outro): /.test(linha)),
    ).toHaveLength(4);
  });

  test("painel que aceita a conexão e não responde: sai calado no limite", async () => {
    const { createServer } = await import("node:net");
    const mudo = createServer(() => {});
    await new Promise<void>((resolve) => mudo.listen(0, "127.0.0.1", resolve));
    const { port } = mudo.address() as { port: number };
    try {
      const url = { ...cena.ambiente, FLUX_URL: `http://127.0.0.1:${port}` };
      const saida = await chamarHook("stop", { session_id: "A", cwd: cena.pasta }, url, cena.pasta);
      expect(limpo(saida)).toBe("");
      expect(saida.ms).toBeLessThan(2500);
    } finally {
      mudo.close();
    }
  });
});

test("em conferir, quem executou continua sem editar", async () => {
  await abrir();
  await cena.epicoEmExecucao();
  for (const chave of ["T-1", "T-2"]) await entregarTarefa(cena.a, chave);
  await entregarExecucao(cena.a, "EP-1");
  expect((await editar(join(cena.pasta, "api", "a.ts")))?.decisao).toBe("deny");
});
