import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  type Cliente,
  criarCliente,
  iniciarServidorDeTeste,
  type ServidorDeTeste,
} from "../../server/test/apoio.ts";
import { type Ambiente, criarFlux, type Flux, pastaDeArquivos } from "./apoio.ts";

export type Cena = {
  servidor: ServidorDeTeste;
  pasta: string;
  voce: Cliente;
  a: Flux;
  b: Flux;
  comAmbiente: (ambiente: Ambiente, cwd?: string) => Flux;
  gravar: (nome: string, conteudo: unknown) => Promise<string>;
  parar: () => Promise<void>;
};

export async function montarCena(): Promise<Cena> {
  const servidor = await iniciarServidorDeTeste();
  const arquivos = await pastaDeArquivos();
  const pasta = join(servidor.home, "empresa");
  await mkdir(join(pasta, "api", "src"), { recursive: true });
  const voce = criarCliente(servidor, "voce");
  await voce.criar("/empresas", { id: "exemplo", name: "Exemplo", rootPath: pasta });
  const comAmbiente = (ambiente: Ambiente, cwd = pasta) =>
    criarFlux({ FLUX_URL: servidor.url, FLUX_HOME: servidor.home, ...ambiente }, cwd);
  return {
    servidor,
    pasta,
    voce,
    comAmbiente,
    a: comAmbiente({ FLUX_SESSION: "A" }),
    b: comAmbiente({ FLUX_SESSION: "B" }),
    gravar: arquivos.gravar,
    parar: async () => {
      await servidor.parar();
      await arquivos.apagar();
    },
  };
}

export const tarefa = (titulo: string, extra: object = {}) => ({
  titulo,
  criterios: [{ texto: "A exportação funciona", comoVerificar: "pnpm test" }],
  ...extra,
});

export const defeito = (titulo: string, extra: object = {}) => ({
  ...tarefa(titulo),
  descricao: "A exportação sai sem o cabeçalho.",
  criticidade: "baixa",
  aconteceNaPrincipal: false,
  ...extra,
});
