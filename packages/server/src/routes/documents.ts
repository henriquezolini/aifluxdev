import { referenceEditSchema } from "@flux/core";
import { contentHeaders } from "../http/headers.ts";
import { type ApiRequest, type Route, route } from "../http/route.ts";
import {
  type DocumentRef,
  discardReference,
  editReference,
  readContent,
  viewDocument,
} from "../services/documents.ts";

const refOf = ({ param, query }: ApiRequest): DocumentRef => ({
  id: param("id"),
  epicKey: query("epico"),
});

export const documentRoutes: Route[] = [
  route.get(
    "/documentos/:id",
    "Metadados e versões do documento, com o caminho da última em `path`. Com `empresa` ou `epico`, documento de outro lugar é 404",
    (request) => viewDocument(request.ctx, request.scope, refOf(request)),
    () => "leia o arquivo pelo caminho. Para mudar o texto: flux doc editar",
  ),
  route.get(
    "/documentos/:id/conteudo",
    "Conteúdo da última versão, ou da versão `v`. Com `links=1`, link relativo entre documentos vira endereço da API. `empresa` e `epico` limitam como acima",
    (request) => {
      const { ctx, scope, query } = request;
      const found = readContent(ctx, scope, refOf(request), {
        version: query("v"),
        links: query("links") === "1",
      });
      if (!found.ok) return found;
      const { document, content } = found.value;
      return new Response(new Uint8Array(content), { headers: contentHeaders(document, content) });
    },
  ),
  route.patch(
    "/documentos/:id",
    "Edita a descrição de uma referência. Só você",
    async ({ ctx, scope, param, body }) => {
      const edit = await body(referenceEditSchema);
      return edit.ok ? editReference(ctx, scope, param("id"), edit.value) : edit;
    },
  ),
  route.post(
    "/documentos/:id/remover",
    "Remove uma referência das listas e das ordens; fica no histórico. Só você",
    ({ ctx, scope, param }) => discardReference(ctx, scope, param("id")),
  ),
];
