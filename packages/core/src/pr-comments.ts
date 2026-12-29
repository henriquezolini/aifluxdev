import { z } from "zod";
import { newEvent } from "./changes.ts";
import type { commentAnalysisBatchSchema, concludeCommentsSchema } from "./commands.ts";
import type { Actor } from "./model/actor.ts";
import type { Company } from "./model/company.ts";
import type { Epic } from "./model/epic.ts";
import type { NewEvent } from "./model/event.ts";
import type { CommentAnalysis, CommentResult, PrComment } from "./model/pr-comment.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";

const MAX_BODY = 20_000;

export const COMMENT_RESULT_LABELS: Record<CommentResult, string> = {
  procede: "Procede",
  nao_procede: "Não procede",
  duvida: "Dúvida",
  sem_resposta: "Não pede resposta",
  corrigido: "Corrigido",
};

const author = z
  .object({ login: z.string(), __typename: z.string().optional() })
  .nullish()
  .transform((found) => ({
    login: found?.login ?? "conta removida",
    isBot: found?.__typename === "Bot",
  }));
const remark = z.object({
  databaseId: z.coerce.number().pipe(z.int().positive()),
  author,
  body: z.string(),
  url: z.string(),
  createdAt: z.string(),
});
const nodes = <Item extends z.ZodType>(item: Item) => z.object({ nodes: z.array(item) });

export const gitHubCommentsSchema = z.object({
  data: z.object({
    viewer: z.object({ login: z.string() }),
    resource: z.object({
      author,
      comments: nodes(remark),
      reviews: nodes(remark)
        .nullable()
        .transform((found) => found ?? { nodes: [] }),
      reviewThreads: nodes(
        z.object({
          isResolved: z.boolean(),
          path: z.string().nullable(),
          line: z.int().nullable(),
          comments: nodes(remark),
        }),
      ),
    }),
  }),
});
export type GitHubComments = z.infer<typeof gitHubCommentsSchema>;
type Remark = z.infer<typeof remark>;

const CITES_A_COMMENT = /#(issuecomment|pullrequestreview)-\d+/;

function answers(own: Remark, { url, createdAt }: Remark): boolean {
  if (own.body.includes(url)) return true;
  return Date.parse(own.createdAt) > Date.parse(createdAt) && !CITES_A_COMMENT.test(own.body);
}

const fresh = { analysis: null, note: null };
const cut = (text: string) => (text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}…` : text);

export function unansweredComments({ data }: GitHubComments): PrComment[] {
  const { viewer, resource } = data;
  const ours = new Set([viewer.login, resource.author.login]);
  const isOurs = (item: Remark) => ours.has(item.author.login);
  const describe = (item: Remark) => ({
    author: item.author.login,
    isBot: item.author.isBot,
    url: item.url,
    createdAt: new Date(item.createdAt).toISOString(),
    ...fresh,
  });
  const threads = resource.reviewThreads.nodes.flatMap((thread): PrComment[] => {
    const [first] = thread.comments.nodes;
    const last = thread.comments.nodes.at(-1);
    if (!first || !last || thread.isResolved || isOurs(last)) return [];
    const talk = thread.comments.nodes;
    const body =
      talk.length === 1
        ? last.body
        : talk.map((item) => `${item.author.login}: ${item.body}`).join("\n\n");
    return [
      {
        ...describe(last),
        id: `l${last.databaseId}`,
        source: "linha",
        replyTo: first.databaseId,
        body: cut(body),
        path: thread.path,
        line: thread.line,
      },
    ];
  });
  const own = resource.comments.nodes.filter(isOurs);
  const loose = (items: Remark[], source: "conversa" | "revisao"): PrComment[] =>
    items
      .filter((item) => item.body.trim() && !isOurs(item))
      .filter((item) => !own.some((reply) => answers(reply, item)))
      .map((item) => ({
        ...describe(item),
        id: `${source === "conversa" ? "c" : "r"}${item.databaseId}`,
        source,
        replyTo: null,
        body: cut(item.body),
        path: null,
        line: null,
      }));
  return [
    ...threads,
    ...loose(resource.comments.nodes, "conversa"),
    ...loose(resource.reviews.nodes, "revisao"),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function keepAnalyses(saved: readonly PrComment[], found: PrComment[]): PrComment[] {
  return found.map((comment) => {
    const known = saved.find(({ id }) => id === comment.id);
    return known ? { ...comment, analysis: known.analysis, note: known.note } : comment;
  });
}

type WithComments = Pick<PullRequest, "state" | "comments">;
export type FoundComment<P extends WithComments = PullRequest> = { pr: P; comment: PrComment };

function commentsWhere<P extends WithComments>(
  pullRequests: readonly P[],
  matches: (analysis: CommentAnalysis | null) => boolean,
): FoundComment<P>[] {
  return pullRequests
    .filter(({ state }) => state === "aberto")
    .flatMap((pr) =>
      pr.comments.filter(({ analysis }) => matches(analysis)).map((comment) => ({ pr, comment })),
    );
}

export const commentsToAnalyze = <P extends WithComments>(pullRequests: readonly P[]) =>
  commentsWhere(pullRequests, (analysis) => analysis === null);
export const commentsToReview = <P extends WithComments>(pullRequests: readonly P[]) =>
  commentsWhere(
    pullRequests,
    (analysis) => analysis?.status === "proposta" || analysis?.status === "publicar",
  );
export const commentsAwaitingFix = <P extends WithComments>(pullRequests: readonly P[]) =>
  commentsWhere(pullRequests, (analysis) => analysis?.status === "espera_correcao");

export const hasCommentWork = (pr: WithComments): boolean =>
  commentsWhere([pr], (analysis) => analysis?.status !== "encerrada").length > 0;

export type AnalysisInput = z.infer<typeof commentAnalysisBatchSchema>["comments"][number];
export type CommentDecision = z.infer<typeof concludeCommentsSchema>["decisions"][number];
export type CommentsChange = { pullRequests: PullRequest[]; events: NewEvent[] };

const SEE = (epicKey: string) => `veja os comentários: flux pr comentarios ${epicKey}`;

function withAnalyses(
  pullRequests: readonly PullRequest[],
  changes: ReadonlyMap<string, Partial<PrComment>>,
): PullRequest[] {
  return pullRequests
    .filter(({ comments }) => comments.some(({ id }) => changes.has(id)))
    .map((pr) => ({
      ...pr,
      comments: pr.comments.map((comment) => ({ ...comment, ...changes.get(comment.id) })),
    }));
}

type AnalysisState = {
  epic: Epic;
  company: Company;
  pullRequests: PullRequest[];
  bugs: Task[];
  forbidden: (reply: string) => string[];
};

function problemOf(
  { epic, pullRequests, bugs, forbidden }: AnalysisState,
  { id, result, bugKey, reply }: AnalysisInput,
): string | null {
  const waiting = [...commentsToAnalyze(pullRequests), ...commentsToReview(pullRequests)];
  const fixing = commentsAwaitingFix(pullRequests);
  const isFixed = result === "corrigido";
  if (!(isFixed ? [...fixing, ...waiting] : waiting).some(({ comment }) => comment.id === id)) {
    return `${id} não é um comentário à espera de análise em ${epic.key}.`;
  }
  if (result === "procede" && !bugKey) return `${id}: "procede" precisa do bug registrado.`;
  if (bugKey && !bugs.some(({ key, type }) => key === bugKey && type === "bug")) {
    return `${id}: ${bugKey} não é um bug desta empresa.`;
  }
  if (result !== "sem_resposta" && !reply.trim()) return `${id}: falta a resposta.`;
  const terms = forbidden(reply);
  return terms.length > 0 ? `${id}: a resposta tem termo proibido: ${terms.join(", ")}.` : null;
}

export function analyzeComments(
  state: AnalysisState,
  inputs: readonly AnalysisInput[],
  actor: Actor,
  now: Timestamp,
): Result<CommentsChange> {
  const { epic, pullRequests } = state;
  const allowed = requireOperator("analyzeComments", actor, epic.key);
  if (!allowed.ok) return allowed;
  const problem = inputs.map((input) => problemOf(state, input)).find((text) => text !== null);
  if (problem) return refuse("analise_invalida", problem, SEE(epic.key));
  const changes = new Map(
    inputs.map(({ id, result, reason, reply, bugKey }) => [
      id,
      {
        analysis: { result, reason, reply: reply.trim(), bugKey, status: "proposta" as const },
      },
    ]),
  );
  const event = {
    type: "comentarios_analisados",
    summary: `${changes.size === 1 ? "1 comentário de PR analisado" : `${changes.size} comentários de PR analisados`}`,
    epicKey: epic.key,
    after: { comments: inputs },
  };
  return ok({
    pullRequests: withAnalyses(pullRequests, changes),
    events: [newEvent(event, actor, now)],
  });
}

export const isAwaitingBugChoice = (
  { analysis }: PrComment,
  bug: Pick<Task, "status" | "epicKey"> | undefined,
  epicKey: string,
): boolean =>
  analysis?.status === "proposta" &&
  analysis.result === "procede" &&
  bug?.epicKey === epicKey &&
  bug.status === "todo";

export type CommentsConclusion = CommentsChange & { now: string[]; later: string[] };

export function concludeComments(
  { epic, pullRequests, tasks }: { epic: Epic; pullRequests: PullRequest[]; tasks: Task[] },
  decisions: readonly CommentDecision[],
  actor: Actor,
  now: Timestamp,
): Result<CommentsConclusion> {
  const allowed = requireOperator("concludeComments", actor, epic.key);
  if (!allowed.ok) return allowed;
  const waiting = commentsToReview(pullRequests);
  const changes = new Map<string, Partial<PrComment>>();
  const fixNow = new Set<string>();
  const later = new Set<string>();
  const again = `veja os comentários na tela, em ${epic.key}, e decida de novo.`;
  for (const { id, action, reply, note, bug: choice } of decisions) {
    const comment = waiting.find((item) => item.comment.id === id)?.comment;
    const analysis = comment?.analysis;
    if (!comment || !analysis) {
      return refuse("comentario_mudou", `O comentário ${id} não espera mais a sua decisão.`, again);
    }
    if (action === "reanalisar") {
      if (!note?.trim()) {
        return refuse(
          "motivo_obrigatorio",
          "Pedir outra análise exige dizer o que rever.",
          "escreva na tela o que o Claude deve olhar de novo.",
        );
      }
      changes.set(id, { analysis: null, note: note.trim() });
      continue;
    }
    const text = (reply ?? analysis.reply).trim();
    if (action === "responder" && !text) {
      return refuse(
        "resposta_obrigatoria",
        "Falta o texto da resposta.",
        "escreva a resposta na tela.",
      );
    }
    const bug = tasks.find(({ key }) => key === analysis.bugKey);
    if (isAwaitingBugChoice(comment, bug, epic.key) && bug) {
      if (!choice) {
        return refuse(
          "escolha_do_bug",
          `Falta dizer se ${bug.key} é corrigido agora ou fica para depois.`,
          "escolha na tela, no próprio comentário.",
        );
      }
      (choice === "agora" ? fixNow : later).add(bug.key);
    }
    const isFixing =
      action === "responder" && analysis.bugKey !== null && fixNow.has(analysis.bugKey);
    const status =
      action === "nao_responder" ? "encerrada" : isFixing ? "espera_correcao" : "publicar";
    changes.set(id, { analysis: { ...analysis, reply: text, status } });
  }
  const event = {
    type: "comentarios_decididos",
    summary: `${changes.size === 1 ? "1 comentário de PR decidido" : `${changes.size} comentários de PR decididos`}`,
    epicKey: epic.key,
    after: { decisions },
  };
  return ok({
    pullRequests: withAnalyses(pullRequests, changes),
    events: [newEvent(event, actor, now)],
    now: [...fixNow],
    later: [...later].filter((key) => !fixNow.has(key)),
  });
}

export function markPublished(
  { pullRequest, epicKey }: { pullRequest: PullRequest; epicKey: string },
  id: string,
  actor: Actor,
  now: Timestamp,
): CommentsChange {
  const comment = pullRequest.comments.find((item) => item.id === id);
  if (!comment?.analysis) return { pullRequests: [], events: [] };
  const analysis = { ...comment.analysis, status: "encerrada" as const };
  const event = {
    type: "comentario_respondido",
    summary: `Comentário de ${comment.author} respondido no PR de ${pullRequest.repo}`,
    epicKey,
    after: { url: comment.url, reply: analysis.reply },
  };
  return {
    pullRequests: withAnalyses([pullRequest], new Map([[id, { analysis }]])),
    events: [newEvent(event, actor, now)],
  };
}

export function replyRequest(
  { url }: Pick<PullRequest, "url">,
  { replyTo, url: commentUrl, author: to, analysis }: PrComment,
): { path: string; body: string } | null {
  const [, repo, number] =
    /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/pull\/(\d+)$/.exec(url) ?? [];
  const reply = analysis?.reply.trim();
  if (!repo || !number || !reply) return null;
  return replyTo === null
    ? {
        path: `repos/${repo}/issues/${number}/comments`,
        body: `Sobre o [comentário de ${to}](${commentUrl}):\n\n${reply}`,
      }
    : { path: `repos/${repo}/pulls/${number}/comments/${replyTo}/replies`, body: reply };
}
