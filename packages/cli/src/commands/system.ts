import { resolve } from "node:path";
import { type Company, OVERVIEW_STEP } from "@flux/core";
import { type Command, required } from "../args.ts";
import type { Flux } from "../flux.ts";
import { homeOf, openInBrowser, readHealth, startPanel, stopPanel } from "../panel.ts";
import { helpFor } from "../render/help.ts";
import type { Answer } from "../render/output.ts";
import { joined } from "../render/tasks.ts";
import type { CompanyReply } from "../replies.ts";
import { EXIT, Stop } from "../stop.ts";

async function turnOn(flux: Flux): Promise<string> {
  const { url } = flux.api;
  if (await readHealth(url)) return `O painel já estava assim: no ar em ${url}`;
  if (await startPanel(url, flux.env)) return `Painel no ar em ${url}`;
  throw new Stop(EXIT.offline, {
    code: "painel_fora_do_ar",
    message: `Não foi possível ligar o painel em ${url}.`,
    next: `veja a causa em ${homeOf(flux.env)}/painel.log e confira: flux painel estado`,
  });
}

const OUTCOMES = {
  parado: "Painel desligado.",
  ja_parado: "O painel já estava assim: desligado.",
} as const;
const FAILURES = {
  nao_e_o_painel: "O processo gravado em painel.json não respondeu como o painel. Nada foi parado.",
  nao_parou: "O painel recebeu o pedido e não parou em 5 s.",
} as const;

const describeCompany = ({ id, name, rootPath }: Company): string => joined(id, name, rootPath);

export const systemCommands: readonly Command[] = [
  {
    name: "painel iniciar",
    run: async (flux): Promise<Answer> => {
      const line = await turnOn(flux);
      return { data: { url: flux.api.url }, lines: [line], next: OVERVIEW_STEP };
    },
  },
  {
    name: "painel parar",
    run: async (flux) => {
      const result = await stopPanel(flux.env);
      if (result === "parado" || result === "ja_parado") {
        return { data: { result }, lines: [OUTCOMES[result]], next: "flux painel iniciar" };
      }
      throw new Stop(EXIT.refused, {
        code: result,
        message: FAILURES[result],
        next: "confira: flux painel estado",
      });
    },
  },
  {
    name: "painel estado",
    run: async (flux) => {
      const { url } = flux.api;
      const health = await readHealth(url);
      if (!health) {
        const lines = [`Fora do ar: ${url}`, `Dados: ${homeOf(flux.env)}`];
        return { data: { url, health }, lines, next: "flux painel iniciar" };
      }
      const lines = [`No ar: ${url}`, `Versão: ${health.versao}`, `Dados: ${health.dados}`];
      return { data: { url, health }, lines, next: OVERVIEW_STEP };
    },
  },
  {
    name: "painel abrir",
    run: async (flux) => {
      const { url } = flux.api;
      await turnOn(flux);
      const isOpen = openInBrowser(url, flux.env);
      const line = isOpen
        ? `Tela aberta em ${url}`
        : `Não achei wslview nem xdg-open. Abra no navegador: ${url}`;
      return { data: { url, isOpen }, lines: [line], next: "decida na tela o que é seu" };
    },
  },
  {
    name: "empresa listar",
    run: async (flux) => {
      const { data, next } = await flux.api.get<Company[]>("/empresas");
      const lines = data.length > 0 ? data.map(describeCompany) : ["Nenhuma empresa cadastrada."];
      return { data, next, lines };
    },
  },
  {
    name: "empresa criar",
    options: { nome: required, pasta: required },
    run: async (flux, input) => {
      const { data, next } = await flux.api.createCompany<CompanyReply>({
        name: input.get("nome"),
        rootPath: resolve(flux.cwd, input.get("pasta")),
      });
      return { data, next, lines: ["Empresa cadastrada:", describeCompany(data.company)] };
    },
  },
  {
    name: "ajuda",
    args: [{ name: "comando", label: "o comando", rest: true }],
    run: (_flux, input) => helpFor(input.rest.join(" ")),
  },
];
