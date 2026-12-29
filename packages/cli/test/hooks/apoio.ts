import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Cliente,
  criarCliente,
  criarEpico,
  documento,
  etapa,
  iniciarServidorDeTeste,
  levarParaExecucao,
  type ServidorDeTeste,
} from "../../../server/test/apoio.ts";
import { type Ambiente, BINARIO, criarFlux, type Flux } from "../apoio.ts";

export type Evento = "session-start" | "stop" | "pre-edit" | "pre-bash" | "session-end";
export type SaidaDoHook = { codigo: number | null; stdout: string; stderr: string; ms: number };

export function chamarHook(
  evento: string,
  entrada: unknown,
  ambiente: Ambiente,
  cwd: string,
): Promise<SaidaDoHook> {
  const {
    FLUX_SESSION: _a,
    CLAUDE_CODE_SESSION_ID: _b,
    CLAUDE_ENV_FILE: _c,
    ...base
  } = process.env;
  const inicio = performance.now();
  return new Promise((resolve) => {
    const processo = spawn(process.execPath, [BINARIO, "hook", evento], {
      cwd,
      env: { ...base, ...ambiente },
    });
    let stdout = "";
    let stderr = "";
    processo.stdout.on("data", (parte) => {
      stdout += parte;
    });
    processo.stderr.on("data", (parte) => {
      stderr += parte;
    });
    processo.on("close", (codigo) =>
      resolve({ codigo, stdout, stderr, ms: performance.now() - inicio }),
    );
    if (entrada === undefined) return;
    processo.stdin.end(typeof entrada === "string" ? entrada : JSON.stringify(entrada));
  });
}

export type CenaDeHooks = {
  servidor: ServidorDeTeste;
  raiz: string;
  pasta: string;
  fora: string;
  voce: Cliente;
  a: Cliente;
  ambiente: Ambiente;
  flux: (sessao: string) => Flux;
  hook: (evento: Evento, extra?: object, ambiente?: Ambiente) => Promise<SaidaDoHook>;
  epicoEmExecucao: (destinos?: object[]) => Promise<void>;
  parar: () => Promise<void>;
};

export async function montarHooks(): Promise<CenaDeHooks> {
  const servidor = await iniciarServidorDeTeste();
  const raiz = await mkdtemp(join(tmpdir(), "flux-hooks-"));
  const [pasta, fora] = [join(raiz, "empresa"), join(raiz, "fora")];
  for (const repo of ["api", "web", ".worktrees/TS-1/api"]) {
    await mkdir(join(pasta, repo, "src"), { recursive: true });
  }
  await mkdir(join(pasta, "api", ".git"));
  await mkdir(join(pasta, "web", ".git"));
  await mkdir(fora);
  const voce = criarCliente(servidor, "voce");
  const a = criarCliente(servidor, "sessao:A");
  await voce.criar("/empresas", { id: "exemplo", name: "Exemplo", rootPath: pasta });
  const ambiente = { FLUX_URL: servidor.url, FLUX_HOME: servidor.home };
  const cena = { servidor, pasta, voce, a, b: a, sessao: async () => a };
  return {
    servidor,
    raiz,
    pasta,
    fora,
    voce,
    a,
    ambiente,
    flux: (sessao) => criarFlux({ ...ambiente, FLUX_SESSION: sessao }, pasta),
    hook: (evento, extra = {}, mais = {}) =>
      chamarHook(evento, { session_id: "A", cwd: pasta, ...extra }, { ...ambiente, ...mais }, raiz),
    epicoEmExecucao: async (destinos = []) => {
      await levarParaExecucao(cena, [
        etapa("Exportar", { targets: destinos }),
        etapa("Validar", { isFinalValidation: true }),
      ]);
    },
    parar: async () => {
      await servidor.parar();
      await rm(raiz, { recursive: true, force: true });
    },
  };
}

export { criarEpico, documento };
