import { expect, test } from "vitest";
import {
  analyzeComments,
  type CommentDecision,
  concludeComments,
  type GitHubComments,
  gitHubCommentsSchema,
  keepAnalyses,
  markPublished,
  type PrComment,
  replyRequest,
  unansweredComments,
} from "../src/index.ts";
import {
  accepted,
  analysis,
  bug,
  company,
  epic,
  NOW,
  pr,
  prComment,
  refused,
  session,
  you,
} from "./support.ts";

const A = session("A");
const remark = (databaseId: number, login: string, body: string, minute = databaseId) => ({
  databaseId,
  author: { login, __typename: login === "robo" ? "Bot" : "User" },
  body,
  url: `https://github.com/exemplo/api/pull/1#issuecomment-${databaseId}`,
  createdAt: `2026-05-04T09:${String(minute).padStart(2, "0")}:00Z`,
});
type Remark = ReturnType<typeof remark>;
const thread = (nodes: Remark[], isResolved = false) => ({
  isResolved,
  path: "src/login.ts",
  line: 32,
  comments: { nodes },
});

function reading({
  comments = [],
  reviews = [],
  threads = [],
}: {
  comments?: Remark[];
  reviews?: Remark[];
  threads?: ReturnType<typeof thread>[];
}): GitHubComments {
  return gitHubCommentsSchema.parse({
    data: {
      viewer: { login: "conta" },
      resource: {
        author: { login: "autora" },
        comments: { nodes: comments },
        reviews: { nodes: reviews },
        reviewThreads: { nodes: threads },
      },
    },
  });
}

const ids = (input: Parameters<typeof reading>[0]) =>
  unansweredComments(reading(input)).map(({ id }) => id);

test("conversa por linha: conta a última fala, e resolvida não conta", () => {
  const first = remark(1, "revisora", "Falta o limite");
  expect(ids({ threads: [thread([first])] })).toEqual(["l1"]);
  expect(ids({ threads: [thread([first], true)] })).toEqual([]);
  expect(ids({ threads: [thread([first, remark(2, "conta", "Feito")])] })).toEqual([]);
  expect(ids({ threads: [thread([first, remark(2, "autora", "Feito")])] })).toEqual([]);
  const again = [first, remark(2, "conta", "Feito"), remark(3, "revisora", "Ainda falta")];
  const [comment] = unansweredComments(reading({ threads: [thread(again)] }));
  expect(comment).toMatchObject({ id: "l3", replyTo: 1, path: "src/login.ts", line: 32 });
  expect(comment?.body).toBe("revisora: Falta o limite\n\nconta: Feito\n\nrevisora: Ainda falta");
});

test("o número do comentário vem do GitHub como texto, e passa de 32 bits", () => {
  const big = { ...remark(1, "revisora", "Olá"), databaseId: "3456789012" };
  const [comment] = unansweredComments(reading({ threads: [thread([big as unknown as Remark])] }));
  expect(comment).toMatchObject({ id: "l3456789012", replyTo: 3456789012 });
});

test("comentário solto: vale a resposta posterior, ou a que cita o endereço dele", () => {
  const first = remark(1, "revisora", "Por que assim?");
  const second = remark(2, "robo", "Cobertura caiu");
  expect(ids({ comments: [first, second] })).toEqual(["c1", "c2"]);
  expect(ids({ comments: [first, second, remark(3, "conta", "Vi os dois")] })).toEqual([]);
  const quoted = remark(3, "conta", `Sobre o [comentário](${second.url}): é esperado`);
  expect(ids({ comments: [first, second, quoted] })).toEqual(["c1"]);
  expect(ids({ reviews: [remark(4, "revisora", "  "), remark(5, "revisora", "Mude X")] })).toEqual([
    "r5",
  ]);
});

test("nova leitura preserva a análise do que continua aberto", () => {
  const saved = [prComment({ analysis: analysis(), note: "olhe a rota" })];
  const found = [prComment({ body: "Texto editado" }), prComment({ id: "l9" })];
  expect(keepAnalyses(saved, found)).toMatchObject([
    { id: "l1", body: "Texto editado", analysis: { status: "proposta" }, note: "olhe a rota" },
    { id: "l9", analysis: null, note: null },
  ]);
});

const input = (patch: object = {}) => ({
  id: "l1",
  result: "nao_procede" as const,
  reason: "Já conferido",
  reply: "A rota já confere.",
  bugKey: null,
  ...patch,
});
const state = (comments: PrComment[] = [prComment()]) => ({
  epic: epic({ phase: "publicar", phaseState: "entregue" }),
  company: company(),
  pullRequests: [pr({ comments })],
  bugs: [bug()],
  forbidden: (text: string) => (text.includes("flux") ? ["flux"] : []),
});

test("analisar: só sessão, com bug no que procede e resposta sem termo proibido", () => {
  const { pullRequests, events } = accepted(analyzeComments(state(), [input()], A, NOW));
  expect(pullRequests[0]?.comments[0]?.analysis).toMatchObject({
    result: "nao_procede",
    status: "proposta",
  });
  expect(events).toMatchObject([{ type: "comentarios_analisados", epicKey: "EP-1" }]);
  refused(analyzeComments(state(), [input()], you, NOW), "so_sessao");
  for (const wrong of [
    { id: "l7" },
    { result: "procede" },
    { result: "procede", bugKey: "B-99" },
    { reply: " " },
    { reply: "Veja no flux" },
  ]) {
    refused(analyzeComments(state(), [input(wrong)], A, NOW), "analise_invalida");
  }
  const waiting = state([prComment({ analysis: analysis({ status: "espera_correcao" }) })]);
  refused(analyzeComments(waiting, [input()], A, NOW), "analise_invalida");
  accepted(analyzeComments(waiting, [input({ result: "corrigido" })], A, NOW));
});

const valid = analysis({ result: "procede", bugKey: "B-1" });
const conclude = (decision: Partial<CommentDecision>, found = valid, actor = you) =>
  concludeComments(
    {
      epic: epic({ phase: "publicar", phaseState: "entregue" }),
      pullRequests: [pr({ comments: [prComment({ analysis: found })] })],
      tasks: [bug()],
    },
    [{ id: "l1", action: "responder", ...decision }],
    actor,
    NOW,
  );
const statusOf = (result: ReturnType<typeof conclude>) =>
  accepted(result).pullRequests[0]?.comments[0]?.analysis?.status;

test("decidir: bug para agora segura a resposta; para depois, publica já", () => {
  const now = conclude({ bug: "agora" });
  expect(statusOf(now)).toBe("espera_correcao");
  expect(accepted(now)).toMatchObject({ now: ["B-1"], later: [] });
  const later = conclude({ bug: "depois" });
  expect(statusOf(later)).toBe("publicar");
  expect(accepted(later)).toMatchObject({ now: [], later: ["B-1"] });
  expect(statusOf(conclude({ action: "nao_responder", bug: "agora" }))).toBe("encerrada");
  refused(conclude({}), "escolha_do_bug");
  refused(conclude({ bug: "agora" }, valid, A), "so_voce");
});

test("decidir: resposta editada, outra análise e comentário que mudou", () => {
  const edited = accepted(conclude({ reply: " Texto meu " }, analysis()));
  expect(edited.pullRequests[0]?.comments[0]?.analysis?.reply).toBe("Texto meu");
  refused(conclude({ reply: " " }, analysis()), "resposta_obrigatoria");
  refused(conclude({ action: "reanalisar" }, analysis()), "motivo_obrigatorio");
  const again = accepted(conclude({ action: "reanalisar", note: "olhe a rota" }));
  expect(again.pullRequests[0]?.comments[0]).toMatchObject({ analysis: null, note: "olhe a rota" });
  refused(conclude({}, analysis({ status: "encerrada" })), "comentario_mudou");
});

test("publicar: na conversa da linha, ou no PR citando o comentário", () => {
  const line = prComment({ analysis: analysis() });
  expect(replyRequest(pr(), line)).toEqual({
    path: "repos/exemplo/api/pulls/1/comments/1/replies",
    body: "A rota já confere.",
  });
  const loose = { ...line, id: "c2", replyTo: null, url: "https://github.com/x#issuecomment-2" };
  expect(replyRequest(pr(), loose)).toEqual({
    path: "repos/exemplo/api/issues/1/comments",
    body: "Sobre o [comentário de revisora](https://github.com/x#issuecomment-2):\n\nA rota já confere.",
  });
  expect(replyRequest(pr({ url: "https://exemplo.com/pull/1" }), line)).toBeNull();
  const done = markPublished(
    { pullRequest: pr({ comments: [line] }), epicKey: "EP-1" },
    "l1",
    you,
    NOW,
  );
  expect(done.pullRequests[0]?.comments[0]?.analysis?.status).toBe("encerrada");
  expect(done.events).toMatchObject([{ type: "comentario_respondido" }]);
});
