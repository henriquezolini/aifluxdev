import { mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { type DocType, type DocumentMeta, draftNameOf, pickDocument } from "@flux/core";
import { type Command, EPIC, oneOf, PLACE, required, text } from "../args.ts";
import type { Flux } from "../flux.ts";
import { homeOf } from "../panel.ts";
import { documentLine } from "../render/epics.ts";
import type { Answer } from "../render/output.ts";
import type { DocumentReply, DraftReply } from "../replies.ts";
import { accept } from "../stop.ts";
import { DOCUMENT_OPTIONS, docType, documentRequest, placePath } from "./places.ts";
import { documentPath } from "./read.ts";

const COMPANY_TYPES = ["visao-geral", "regras", "guia-testes"] as const satisfies DocType[];

const DRAFT_ORIGINS = {
  rascunho: "Rascunho que já estava aberto:",
  versao: "Rascunho da última versão:",
  modelo: "Rascunho novo, do modelo:",
} as const;

const companyPath = async (flux: Flux): Promise<string> =>
  `/empresas/${await flux.api.companyId()}/documentos`;

async function openDraft(flux: Flux, path: string, request: unknown): Promise<Answer> {
  const { data, next } = await flux.api.write<DraftReply>(`${path}/rascunho`, request);
  return { data, next, lines: [DRAFT_ORIGINS[data.from], data.path] };
}

async function save(flux: Flux, path: string, body: unknown): Promise<Answer> {
  const { data, next } = await flux.api.write<DocumentReply>(path, body);
  return { data, next, lines: ["Gravado:", documentLine(data.document)] };
}

export const documentCommands: readonly Command[] = [
  {
    name: "doc editar",
    args: [PLACE, docType()],
    options: DOCUMENT_OPTIONS,
    run: (flux, input) =>
      openDraft(flux, `${placePath(input.get("lugar"))}/documentos`, documentRequest(input)),
  },
  {
    name: "doc gravar",
    args: [PLACE, docType()],
    options: { arquivo: text, ...DOCUMENT_OPTIONS },
    run: (flux, input) => {
      const place = input.get("lugar");
      const file = input.find("arquivo");
      const request = documentRequest(input);
      const body =
        file === undefined
          ? { draft: draftNameOf(place, request) }
          : { content: flux.readText(file) };
      return save(flux, `${placePath(place)}/documentos`, { ...request, ...body });
    },
  },
  {
    name: "doc anexar",
    args: [EPIC],
    options: {
      arquivo: required,
      ...DOCUMENT_OPTIONS,
      titulo: required,
      tipo: oneOf(["anexo", "referencia"]),
    },
    run: (flux, input) => {
      const file = input.get("arquivo");
      return save(flux, `${placePath(input.get("epico"))}/documentos`, {
        ...documentRequest(input, (input.find("tipo") ?? "anexo") as DocType),
        contentBase64: flux.readBytes(file).toString("base64"),
        fileName: basename(file),
      });
    },
  },
  {
    name: "doc empresa ler",
    args: [docType(COMPANY_TYPES)],
    run: async (flux, input) => {
      const { data } = await flux.api.get<DocumentMeta[]>(await companyPath(flux));
      return documentPath(flux, accept(pickDocument(data, documentRequest(input), "")).id);
    },
  },
  {
    name: "doc empresa editar",
    args: [docType(COMPANY_TYPES)],
    run: async (flux, input) =>
      openDraft(flux, await companyPath(flux), { type: input.get("tipo") }),
  },
  {
    name: "doc empresa gravar",
    args: [docType(COMPANY_TYPES)],
    options: { arquivo: text },
    run: async (flux, input) => {
      const file = input.find("arquivo");
      const request = documentRequest(input);
      const body =
        file === undefined
          ? { draft: draftNameOf("empresa", request) }
          : { content: flux.readText(file) };
      return save(flux, await companyPath(flux), { ...request, ...body });
    },
  },
  {
    name: "arquivo novo",
    args: [
      {
        name: "nome",
        label: "um nome simples com extensão, como tarefas.json",
        pattern: /^[\p{L}\d_][\p{L}\d_.-]{0,150}\.[a-z\d]{1,16}$/iu,
      },
    ],
    run: (flux, input) => {
      const session = flux.api.requireSession();
      const folder = join(homeOf(flux.env), "rascunhos", session, "entrada");
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const path = join(folder, input.get("nome"));
      return {
        data: { path },
        lines: [path],
        next: "escreva o arquivo nesse caminho e use em --arquivo. Os comandos: flux ajuda",
      };
    },
  },
];
