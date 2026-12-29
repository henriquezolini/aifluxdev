import { identifyFile, oracleRenameSchema } from "@flux/core";
import { contentHeaders } from "../http/headers.ts";
import { readOracleForm } from "../http/oracle-form.ts";
import { type Route, route, type WriteRequest } from "../http/route.ts";
import {
  ask,
  deleteConversation,
  listOracle,
  openAttachment,
  renameConversation,
  stopOracle,
  viewOracle,
} from "../services/oracle.ts";

const BASE = "/empresas/:c/oraculo";

async function receive({ ctx, scope, param, form }: WriteRequest, id: string | null) {
  const sent = await form();
  if (!sent.ok) return sent;
  const input = await readOracleForm(sent.value);
  return input.ok ? ask(ctx, scope, param("c"), id, input.value) : input;
}

export const oracleRoutes: Route[] = [
  route.get(BASE, "Conversas com o Oráculo, da mais recente para a mais antiga", (request) =>
    listOracle(request.ctx, request.param("c")),
  ),
  route.upload(
    BASE,
    "Pergunta ao Oráculo em conversa nova: `multipart/form-data` com `mensagem` e `arquivo`. Abre o Claude Code só para leitura. Só você",
    (request) => receive(request, null),
  ),
  route.get(
    `${BASE}/:o`,
    "Uma conversa: mensagens, situação e o andamento da análise",
    ({ ctx, param }) => viewOracle(ctx, param("c"), param("o")),
  ),
  route.upload(
    `${BASE}/:o/mensagens`,
    "Continua a conversa, na mesma sessão do Claude Code. Só você",
    (request) => receive(request, request.param("o")),
  ),
  route.post(
    `${BASE}/:o/parar`,
    "Encerra a análise em andamento. Só você",
    ({ ctx, scope, param }) => stopOracle(ctx, scope, param("c"), param("o")),
  ),
  route.patch(`${BASE}/:o`, "Renomeia a conversa. Só você", async (request) => {
    const input = await request.body(oracleRenameSchema);
    if (!input.ok) return input;
    const { ctx, scope, param } = request;
    return renameConversation(ctx, scope, param("c"), param("o"), input.value.title);
  }),
  route.post(
    `${BASE}/:o/excluir`,
    "Apaga a conversa e os anexos, e encerra a análise em andamento. Só você",
    ({ ctx, scope, param }) => deleteConversation(ctx, scope, param("c"), param("o")),
  ),
  route.get(`${BASE}/:o/anexos/:nome`, "Conteúdo de um anexo da conversa", ({ ctx, param }) => {
    const name = param("nome");
    const content = openAttachment(ctx, param("c"), param("o"), name);
    if (!content.ok) return content;
    const kind = identifyFile("anexo", name, content.value);
    const { extension, mime } = kind.ok
      ? kind.value
      : { extension: "bin", mime: "application/octet-stream" };
    return new Response(new Uint8Array(content.value), {
      headers: contentHeaders({ title: name, extension, mime }, content.value),
    });
  }),
];
