import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OracleDetail, OracleLive, OracleSummary } from "@flux/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDatabase } from "../src/db/database.ts";
import type { OracleSettings } from "../src/oracle/runner.ts";
import {
  type Cliente,
  criarCliente,
  iniciarServidorDeTeste,
  type ServidorDeTeste,
} from "./apoio.ts";

type Chamada = {
  args: string[];
  env: Record<string, string>;
  message: string;
  cwd: string;
  pid: number;
};

const BASE = "/empresas/loja/oraculo";
let raiz: string;
let home: string;
let pasta: string;
let servidor: ServidorDeTeste;
let voce: Cliente;

async function abrir(oraculo: Partial<OracleSettings> = {}) {
  servidor = await iniciarServidorDeTeste({ home, oraculo });
  voce = criarCliente(servidor, "voce");
}

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "flux-oraculo-"));
  home = join(raiz, "flux");
  pasta = join(raiz, "loja");
  await mkdir(join(pasta, "api"), { recursive: true });
  await mkdir(join(raiz, "outra"));
  await abrir();
  await voce.criar("/empresas", { id: "loja", name: "Loja", rootPath: pasta });
  await voce.criar("/empresas", { id: "outra", name: "Outra", rootPath: join(raiz, "outra") });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await servidor.parar();
  await rm(raiz, { recursive: true, force: true });
});

const plano = (valor: object) =>
  writeFileSync(join(pasta, ".oraculo-falso.json"), JSON.stringify(valor));

const enviar = (
  mensagem: string,
  { rota = BASE, autor = "voce", arquivos = {} as Record<string, string> } = {},
) => {
  const form = new FormData();
  form.set("mensagem", mensagem);
  for (const [nome, texto] of Object.entries(arquivos))
    form.append("arquivo", new File([texto], nome));
  return fetch(`${servidor.url}/api${rota}`, {
    method: "POST",
    headers: {
      "X-Flux-Actor": autor,
      ...(autor === "voce" ? { "X-Flux-Token": servidor.token } : {}),
    },
    body: form,
  });
};

async function perguntar(
  mensagem: string,
  opcoes: Parameters<typeof enviar>[1] = {},
): Promise<OracleDetail> {
  const resposta = await enviar(mensagem, opcoes);
  const corpo = await resposta.text();
  expect(resposta.ok, corpo).toBe(true);
  return JSON.parse(corpo);
}

const ver = (id: string) => voce.ler<OracleDetail>(`${BASE}/${id}`);

async function ate(id: string, status: string): Promise<OracleDetail> {
  await vi.waitFor(
    async () =>
      expect((await ver(id)).conversation.status, JSON.stringify(await ver(id))).toBe(status),
    { timeout: 8000, interval: 30 },
  );
  return ver(id);
}

const chamadas = (id: string): Chamada[] =>
  readFileSync(join(home, "oraculo/loja", id, "chamadas.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((linha) => JSON.parse(linha));

async function escrevendo(id: string) {
  await vi.waitFor(async () => expect((await ver(id)).progress?.text).not.toBe(""), {
    timeout: 8000,
    interval: 30,
  });
  return chamadas(id).at(-1)?.pid ?? 0;
}

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("pergunta: responde com parecer, tempo e custo, e abre o claude só para leitura", async () => {
  vi.stubEnv("FLUX_HOME", home);
  vi.stubEnv("CLAUDECODE", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "chave");
  plano({ resposta: "**Parecer:** Viável com ajustes\n\nVale fazer." });
  const criada = await perguntar("Separar o estoque?");
  expect(criada.conversation).toMatchObject({ status: "analisando", title: "Separar o estoque?" });
  const { conversation, messages, progress } = await ate(criada.conversation.id, "respondida");
  expect(conversation).toMatchObject({ verdict: "com-ajustes", costUsd: 0.05, failure: null });
  expect(messages.map(({ author }) => author)).toEqual(["voce", "oraculo"]);
  expect(messages[1]).toMatchObject({ filesRead: 2 });
  expect(progress).toBeNull();

  const [chamada] = chamadas(conversation.id);
  expect(chamada?.cwd).toBe(pasta);
  expect(chamada?.message).toContain("Empresa: Loja");
  expect(chamada?.message).toContain("<mensagem>\nSeparar o estoque?\n</mensagem>");
  const { args = [], env = {} } = chamada ?? {};
  expect(args.join(" ")).not.toContain("Separar o estoque");
  expect(args.filter((arg) => arg.startsWith("--") || arg === "Read,Grep,Glob")).toEqual([
    "--print",
    "--output-format",
    "--verbose",
    "--include-partial-messages",
    "--model",
    "--effort",
    "--restricted",
    "--safe-mode",
    "--tools",
    "Read,Grep,Glob",
    "--permission-mode",
    "--permission-prompts",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-chrome",
    "--settings",
    "--system-prompt-file",
    "--system-prompt-snapshot",
    "--add-dir",
    "--session-id",
  ]);
  expect(args.slice(args.indexOf("--add-dir") + 1, -2)).toEqual([
    join(home, "oraculo/loja", conversation.id),
    join(home, "arquivos/loja"),
  ]);
  expect(existsSync(args[args.indexOf("--system-prompt-file") + 1] ?? "")).toBe(true);
  expect(Object.keys(env).filter((nome) => /^FLUX|^CLAUDECODE|ANTHROPIC/.test(nome))).toEqual([]);
});

test("continuação: retoma a mesma sessão e soma o custo uma vez", async () => {
  const { conversation } = await perguntar("Primeira");
  await ate(conversation.id, "respondida");
  plano({ custo: 0.12 });
  await perguntar("Segunda", { rota: `${BASE}/${conversation.id}/mensagens` });
  const fim = await ate(conversation.id, "respondida");
  expect(fim.messages).toHaveLength(4);
  expect(fim.conversation.costUsd).toBeCloseTo(0.12);
  const [primeira, segunda] = chamadas(conversation.id);
  expect(segunda?.args.slice(-2)).toEqual(["--resume", primeira?.args.at(-1)]);
  expect(segunda?.message).not.toContain("<historico>");
});

test("sessão perdida: abre outra com o histórico, sem falhar", async () => {
  const { conversation } = await perguntar("Primeira", { arquivos: { "antes.md": "x" } });
  await ate(conversation.id, "respondida");
  plano({ modo: "sessao-perdida" });
  await perguntar("Segunda", { rota: `${BASE}/${conversation.id}/mensagens` });
  const fim = await ate(conversation.id, "respondida");
  expect(fim.conversation.costUsd).toBeCloseTo(0.1);
  const ultima = chamadas(conversation.id).at(-1);
  expect(ultima?.args).toContain("--session-id");
  expect(ultima?.message).toContain("<historico>");
  expect(ultima?.message).toContain("/anexos/antes.md");
  const historico = readFileSync(
    join(home, "oraculo/loja", conversation.id, "historico.md"),
    "utf8",
  );
  expect(historico).toContain("# Pergunta\n\nPrimeira");
  expect(historico).not.toContain("Segunda");
});

test("ao vivo: o texto e o que está lendo chegam pelo stream só da própria empresa", async () => {
  plano({ resposta: "Texto que vai chegando.", pausaMs: 200 });
  const ouvir = async (empresa: string) => {
    const controle = new AbortController();
    const resposta = await fetch(`${servidor.url}/api/eventos/stream?empresa=${empresa}`, {
      signal: controle.signal,
    });
    let recebido = "";
    const leitura = (async () => {
      const decodificador = new TextDecoder();
      for await (const parte of resposta.body ?? []) recebido += decodificador.decode(parte);
    })().catch(() => {});
    return {
      vivos: () =>
        [...recebido.matchAll(/event: oraculo\ndata: (.+)\n/g)].map(
          ([, dado]) => JSON.parse(dado ?? "") as OracleLive,
        ),
      fechar: async () => {
        controle.abort();
        await leitura;
      },
    };
  };
  const loja = await ouvir("loja");
  const outra = await ouvir("outra");
  const { conversation } = await perguntar("E agora?");
  await ate(conversation.id, "respondida");
  await vi.waitFor(() => expect(loja.vivos().at(-1)?.progress).toBeNull());
  const passos = loja.vivos().map(({ progress }) => progress?.activity);
  expect(passos).toContain("Lendo api/LEIA.txt");
  expect(loja.vivos().every(({ conversationId }) => conversationId === conversation.id)).toBe(true);
  expect(outra.vivos()).toEqual([]);
  await Promise.all([loja.fechar(), outra.fechar()]);
});

test("parar: encerra o processo, inclusive o que ignora o primeiro sinal", async () => {
  plano({ modo: "teimoso", partes: 1 });
  const { conversation } = await perguntar("Longa");
  const pid = await escrevendo(conversation.id);
  expect(vivo(pid)).toBe(true);
  const parada = await voce.criar<OracleDetail>(`${BASE}/${conversation.id}/parar`);
  expect(parada.conversation.status).toBe("parada");
  expect(vivo(pid)).toBe(false);
  await voce.recusado("oraculo_parado", "POST", `${BASE}/${conversation.id}/parar`);
}, 10_000);

test("limite: três ao mesmo tempo, somando as empresas; excluir encerra e apaga", async () => {
  plano({ modo: "pendura", partes: 1 });
  const ids: string[] = [];
  for (const texto of ["um", "dois", "três"]) {
    ids.push((await perguntar(texto)).conversation.id);
  }
  const quarta = await enviar("quatro", { rota: "/empresas/outra/oraculo" });
  expect(quarta.status).toBe(409);
  expect(await quarta.json()).toMatchObject({ code: "oraculo_cheio" });
  const [id = ""] = ids;
  const pid = await escrevendo(id);
  const ocupada = await enviar("de novo", { rota: `${BASE}/${id}/mensagens` });
  expect(ocupada.status).toBe(409);
  await voce.criar(`${BASE}/${id}/excluir`);
  expect(vivo(pid)).toBe(false);
  expect(existsSync(join(home, "oraculo/loja", id))).toBe(false);
  expect(await voce.ler<OracleSummary[]>(BASE)).toHaveLength(2);
  await perguntar("agora cabe");
});

test("falhas: motivo claro e a conversa continua de onde parou", async () => {
  for (const [modo, motivo] of [
    ["sem-login", "sem login"],
    ["limite", "limite de uso"],
    ["quebra", "falha interna"],
    ["excesso", "ferramenta Bash"],
  ] as const) {
    plano({ modo });
    const { conversation } = await perguntar("Oi");
    const fim = await ate(conversation.id, "falhou");
    expect(fim.conversation.failure?.message, modo).toContain(motivo);
    plano({});
    await perguntar("De novo", { rota: `${BASE}/${conversation.id}/mensagens` });
    await ate(conversation.id, "respondida");
  }
});

test("claude ausente e tempo esgotado viram falha", async () => {
  await servidor.parar();
  await abrir({ program: "claude-que-nao-existe" });
  const ausente = await perguntar("Oi");
  expect((await ate(ausente.conversation.id, "falhou")).conversation.failure?.message).toContain(
    "não foi encontrado",
  );
  await servidor.parar();
  await abrir({ timeLimitMs: 400 });
  plano({ modo: "pendura", partes: 1 });
  const lenta = await perguntar("Oi");
  expect((await ate(lenta.conversation.id, "falhou")).conversation.failure?.message).toContain(
    "foi encerrada",
  );
});

test("desligar o painel encerra o processo; a análise fica interrompida e pode continuar", async () => {
  plano({ modo: "pendura", partes: 1 });
  const { conversation } = await perguntar("Longa");
  const pid = await escrevendo(conversation.id);
  await servidor.parar();
  expect(vivo(pid)).toBe(false);
  await abrir();
  expect((await ver(conversation.id)).conversation.status).toBe("interrompida");
  plano({});
  await perguntar("Continue", { rota: `${BASE}/${conversation.id}/mensagens` });
  await ate(conversation.id, "respondida");
});

test("queda do painel: a partida encerra só o processo que é da conversa", async () => {
  const { conversation } = await perguntar("Oi");
  await ate(conversation.id, "respondida");
  const sessao = chamadas(conversation.id)[0]?.args.at(-1) ?? "";
  await servidor.parar();
  const dormir = (nome: string) =>
    spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)", nome], {
      detached: true,
      stdio: "ignore",
    });
  const orfao = dormir(sessao);
  const alheio = dormir("outro");
  const deixar = (pid: number) => {
    const db = openDatabase(home);
    db.run("UPDATE oracle_conversations SET status = 'analisando', pid = :pid", { pid });
    db.close();
  };
  try {
    for (const processo of [alheio, orfao]) {
      deixar(processo.pid ?? 0);
      await abrir();
      expect((await ver(conversation.id)).conversation.status).toBe("interrompida");
      await servidor.parar();
    }
    await vi.waitFor(() => expect(orfao.signalCode).toBe("SIGKILL"));
    expect(alheio.exitCode ?? alheio.signalCode).toBeNull();
  } finally {
    alheio.kill("SIGKILL");
    orfao.kill("SIGKILL");
    await abrir();
  }
});

test("anexos: vão para a pasta da conversa, entram no pedido e abrem de volta", async () => {
  const { conversation, messages } = await perguntar("Veja", {
    arquivos: { "proposta.md": "# Proposta", "pagina.html": "<script>1</script>" },
  });
  expect(messages[0]?.attachments).toEqual(["proposta.md", "pagina.html"]);
  await ate(conversation.id, "respondida");
  const caminho = join(home, "oraculo/loja", conversation.id, "anexos/proposta.md");
  expect(chamadas(conversation.id)[0]?.message).toContain(caminho);
  const aberto = await voce.enviar("GET", `${BASE}/${conversation.id}/anexos/proposta.md`);
  expect(await aberto.text()).toBe("# Proposta");
  const pagina = await voce.enviar("GET", `${BASE}/${conversation.id}/anexos/pagina.html`);
  expect(pagina.headers.get("Content-Disposition")).toMatch(/^attachment/);
  for (const nome of ["historico.md", "..%2Fchamadas.jsonl"]) {
    const fora = await voce.enviar("GET", `${BASE}/${conversation.id}/anexos/${nome}`);
    expect(fora.status).toBe(404);
  }
  const segredo = await enviar("Veja", { arquivos: { ".env": "SENHA=1" } });
  expect(await segredo.json()).toMatchObject({ code: "anexo_secreto" });
  expect(readdirSync(join(home, "oraculo/loja"))).toEqual([conversation.id]);
});

test("isolamento e autoria: outra empresa não vê e sessão do Claude não pergunta", async () => {
  const { conversation } = await perguntar("Nossa");
  await ate(conversation.id, "respondida");
  const deFora = `/empresas/outra/oraculo/${conversation.id}`;
  expect(await voce.ler("/empresas/outra/oraculo")).toEqual([]);
  await voce.recusado("nao_encontrado", "GET", deFora, undefined, 404);
  await voce.recusado("nao_encontrado", "POST", `${deFora}/excluir`, {}, 404);
  const sessionId = "22222222-2222-4222-8222-222222222222";
  const autor = `sessao:${sessionId}`;
  const sessao = criarCliente(servidor, autor);
  await sessao.criar("/sessoes", { id: sessionId, cwd: pasta });
  expect((await enviar("Oi", { autor })).status).toBe(403);
  await sessao.recusado("so_voce", "POST", `${BASE}/${conversation.id}/excluir`, {}, 403);
  await sessao.recusado("so_voce", "PATCH", `${BASE}/${conversation.id}`, { title: "x" }, 403);
  const semToken = await fetch(`${servidor.url}/api${BASE}`, {
    method: "POST",
    headers: { "X-Flux-Actor": "voce" },
    body: new FormData(),
  });
  expect(semToken.status).toBe(403);
  const renomeada = await voce.editar<OracleDetail>(`${BASE}/${conversation.id}`, {
    title: "Novo",
  });
  expect(renomeada.conversation.title).toBe("Novo");
});
