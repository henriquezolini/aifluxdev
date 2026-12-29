import type { z } from "zod";
import { changedFields, newEvent, previousFields } from "./changes.ts";
import type { concludeRequestSchema, requestAnswerSchema } from "./commands.ts";
import { GLOBAL_EPIC_KEY } from "./global-epic.ts";
import type { Actor } from "./model/actor.ts";
import type { Epic } from "./model/epic.ts";
import type {
  DiscardProposal,
  EpicRequest,
  PendencyChanges,
  Proposal,
  ProposalOutcome,
} from "./model/epic-request.ts";
import type { NewEvent } from "./model/event.ts";
import type { Pendency } from "./model/pendency.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { requireOperator } from "./operations.ts";
import { resolvePendency } from "./pendency-rules.ts";
import { ok, type Result, refuse } from "./result.ts";
import { stateLabel } from "./situation.ts";
import { discard } from "./task-machine.ts";

export type RequestAnswer = z.infer<typeof requestAnswerSchema>;
export type RequestConclusion = z.infer<typeof concludeRequestSchema>;
export type RequestChange = { request: EpicRequest; events: NewEvent[] };
export type RequestConcluded = RequestChange & {
  pendencies: Pendency[];
  answered: Pendency[];
  tasks: Task[];
};
type ProposalInput = RequestAnswer["proposals"][number];
type DiscardInput = RequestAnswer["discards"][number];

export const requestPlace = (epicKey: string): string =>
  epicKey === GLOBAL_EPIC_KEY ? "Bugs globais" : epicKey;

const excerpt = (text: string): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
};

export function createRequest(
  { epic, key }: { epic: Epic; key: string },
  command: { text: string },
  actor: Actor,
  now: Timestamp,
): Result<RequestChange> {
  const allowed = requireOperator("createRequest", actor, epic.key);
  if (!allowed.ok) return allowed;
  if (epic.closedAt !== null) {
    return refuse(
      "epico_encerrado",
      `${epic.key} está encerrado e não recebe pedido.`,
      `reabra o épico na tela, em ${epic.key}, e peça de novo.`,
    );
  }
  const text = command.text.trim();
  if (!text) {
    return refuse(
      "texto_obrigatorio",
      "O pedido precisa de um texto.",
      `diga o que você quer: flux pedido criar ${epic.key} "texto"`,
    );
  }
  const request: EpicRequest = {
    key,
    epicKey: epic.key,
    text,
    status: "aberto",
    createdAt: now,
    sessionId: actor.kind === "sessao" ? actor.sessionId : null,
    answer: null,
    answeredAt: null,
    proposals: [],
    discards: [],
    closedAt: null,
  };
  const event = {
    type: "pedido_criado",
    summary: `${key} pedido: ${excerpt(text)}`,
    epicKey: epic.key,
    after: { key, text },
  };
  return ok({ request, events: [newEvent(event, actor, now)] });
}

export function takeRequest(request: EpicRequest, sessionId: string): EpicRequest {
  return request.status === "aberto" ? { ...request, sessionId } : request;
}

const holdsTheSame = (a: Pendency, b: Pendency): boolean =>
  a.blocks.scope === "nada" ||
  (a.blocks.scope === b.blocks.scope && (a.blocks.ref ?? null) === (b.blocks.ref ?? null));

const patchOf = (changes: PendencyChanges | null | undefined) =>
  (changes ?? {}) as Partial<Pendency>;

const EXTRAS = { reescrever: "changes", juntar: "into", responder: "answer" } as const;
const EXTRA_NAMES = { changes: "mudancas", into: "com", answer: "resposta" } as const;

function checkExtras({ action, pendencyKey, ...input }: ProposalInput): string | null {
  const needed = action in EXTRAS ? EXTRAS[action as keyof typeof EXTRAS] : null;
  for (const extra of Object.values(EXTRAS)) {
    const isSaid = input[extra] !== undefined;
    if (extra === needed && !isSaid) {
      return `${pendencyKey}: "${action}" precisa de ${EXTRA_NAMES[extra]}.`;
    }
    if (extra !== needed && isSaid) {
      return `${pendencyKey}: "${action}" não leva ${EXTRA_NAMES[extra]}.`;
    }
  }
  return null;
}

type AnswerState = { request: EpicRequest; pendencies: Pendency[]; tasks: Task[] };

function checkProposals(
  { request: { epicKey }, pendencies, tasks }: AnswerState,
  inputs: readonly ProposalInput[],
): string | null {
  const proposed = new Map<string, ProposalInput>();
  for (const input of inputs) {
    const { pendencyKey, action, changes } = input;
    const pendency = pendencies.find(({ key }) => key === pendencyKey);
    if (!pendency) return `${pendencyKey} não é uma pendência de ${epicKey}.`;
    if (pendency.status !== "aberta") return `${pendencyKey} já foi resolvida.`;
    if (proposed.has(pendencyKey)) return `${pendencyKey} aparece em mais de uma proposta.`;
    proposed.set(pendencyKey, input);
    const extras = checkExtras(input);
    if (extras) return extras;
    if (action !== "reescrever") continue;
    if (Object.keys(changedFields(pendency, patchOf(changes))).length === 0) {
      return `${pendencyKey}: as mudancas são iguais ao que já está escrito.`;
    }
    const blocks = changes?.blocks;
    if (blocks?.scope === "tarefa" && !tasks.some(({ key }) => key === blocks.ref)) {
      return `${pendencyKey}: a tarefa em bloqueia.ref não é de ${epicKey}.`;
    }
  }
  for (const { pendencyKey, into } of inputs) {
    if (into === undefined) continue;
    const target = pendencies.find(({ key }) => key === into);
    const plan = proposed.get(into);
    const staysOpen = !plan || plan.action === "manter" || plan.action === "reescrever";
    if (into === pendencyKey || target?.status !== "aberta" || !staysOpen) {
      return `${pendencyKey}: ${into} precisa ser outra pendência de ${epicKey} que continue aberta.`;
    }
    const source = pendencies.find(({ key }) => key === pendencyKey);
    if (source && !holdsTheSame(source, { ...target, ...plan?.changes } as Pendency)) {
      return `${pendencyKey} e ${into} seguram coisas diferentes, e juntar soltaria uma delas.`;
    }
  }
  return null;
}

const DISCARDABLE: readonly Task["status"][] = ["todo", "blocked"];

const canProposeDiscard = ({ status }: Pick<Task, "status">): boolean =>
  DISCARDABLE.includes(status);

function checkDiscards(
  { request: { epicKey }, tasks }: AnswerState,
  inputs: readonly DiscardInput[],
): string | null {
  if (inputs.length > 0 && epicKey !== GLOBAL_EPIC_KEY) {
    return `descarte só vale em pedido sobre Bugs globais, e este é sobre ${epicKey}.`;
  }
  const proposed = new Set<string>();
  for (const { bugKey } of inputs) {
    const bug = tasks.find(({ key }) => key === bugKey);
    if (!bug) return `${bugKey} não é um bug global.`;
    if (!canProposeDiscard(bug)) {
      return `${bugKey} está em "${stateLabel(bug)}". Só dá para propor o descarte de bug a fazer ou bloqueado.`;
    }
    if (proposed.has(bugKey)) return `${bugKey} aparece em mais de um descarte.`;
    proposed.add(bugKey);
  }
  return null;
}

const toDiscard = ({ bugKey, reason }: DiscardInput, tasks: readonly Task[]): DiscardProposal[] => {
  const bug = tasks.find(({ key }) => key === bugKey);
  return bug ? [{ bugKey, reason, title: bug.title, version: bug.version, outcome: null }] : [];
};

const toProposal = (input: ProposalInput, pendencies: Pendency[]): Proposal[] => {
  const before = pendencies.find(({ key }) => key === input.pendencyKey);
  if (!before) return [];
  const { pendencyKey, action, reason, into = null, answer = null, changes = null } = input;
  return [{ pendencyKey, action, reason, into, answer, changes, before, outcome: null }];
};

export function answerRequest(
  state: AnswerState,
  command: RequestAnswer,
  actor: Actor,
  now: Timestamp,
): Result<RequestChange> {
  const { request, pendencies, tasks } = state;
  const { key, epicKey, status } = request;
  const allowed = requireOperator("answerRequest", actor, epicKey);
  if (!allowed.ok) return allowed;
  if (status !== "aberto" && status !== "respondido") {
    return refuse(
      "pedido_encerrado",
      `${key} já foi ${status === "retirado" ? "retirado" : "concluído"} por quem pediu.`,
      `veja os outros pedidos: flux pedido listar ${epicKey}`,
    );
  }
  const answer = command.answer.trim();
  if (!answer) {
    return refuse(
      "resposta_obrigatoria",
      `${key} precisa de uma resposta em texto.`,
      `escreva a resposta e repita: flux pedido responder ${key} --arquivo resposta.md`,
    );
  }
  const problem = checkProposals(state, command.proposals);
  if (problem) {
    return refuse(
      "proposta_invalida",
      problem,
      `corrija o arquivo de propostas e repita. As pendências de agora: flux pendencia listar ${epicKey} --abertas`,
    );
  }
  const wrong = checkDiscards(state, command.discards);
  if (wrong) {
    return refuse(
      "proposta_invalida",
      wrong,
      "corrija o arquivo de descartes e repita. Os bugs de agora: flux bug listar --tudo",
    );
  }
  const answered: EpicRequest = {
    ...request,
    status: "respondido",
    sessionId: actor.kind === "sessao" ? actor.sessionId : request.sessionId,
    answer,
    answeredAt: now,
    proposals: command.proposals.flatMap((input) => toProposal(input, pendencies)),
    discards: command.discards.flatMap((input) => toDiscard(input, tasks)),
  };
  const event = {
    type: "pedido_respondido",
    summary: `${key} respondido: ${excerpt(answer)}`,
    epicKey,
    after: { key, answer, proposals: answered.proposals.length + answered.discards.length },
  };
  return ok({ request: answered, events: [newEvent(event, actor, now)] });
}

export const isApproval = ({ action }: Pick<Proposal, "action">): boolean => action !== "manter";

export const isStale = ({ before }: Proposal, current: Pendency | undefined): boolean =>
  JSON.stringify(before) !== JSON.stringify(current);

export const isStaleDiscard = (
  { version }: DiscardProposal,
  current: Pick<Task, "version" | "status"> | undefined,
): boolean => current === undefined || current.version !== version || !canProposeDiscard(current);

function applyProposal(
  proposal: Proposal,
  board: ReadonlyMap<string, Pendency>,
  actor: Actor,
  now: Timestamp,
): { pendency: Pendency; events: NewEvent[] } | null {
  const { pendencyKey, action, reason, into, answer, changes, before } = proposal;
  if (isStale(proposal, board.get(pendencyKey))) return null;
  if (action === "reescrever") {
    const patch = changedFields(before, patchOf(changes));
    const event = {
      type: "pendencia_editada",
      summary: `${pendencyKey} reescrita: ${changes?.title ?? before.title}`,
      epicKey: before.epicKey,
      before: previousFields(before, patch),
      after: patch,
    };
    return { pendency: { ...before, ...patch }, events: [newEvent(event, actor, now)] };
  }
  const target = into === null ? undefined : board.get(into);
  if (action === "juntar" && (target?.status !== "aberta" || !holdsTheSame(before, target))) {
    return null;
  }
  const words = {
    juntar: `Juntada com ${into}. ${reason}`,
    encerrar: `Encerrada sem resposta. ${reason}`,
    responder: answer ?? "",
    manter: "",
  }[action];
  const resolved = resolvePendency(before, { answer: words }, actor, now);
  return resolved.ok ? resolved.value : null;
}

export function concludeRequest(
  { request, pendencies, tasks }: AnswerState,
  { accepted, answeredAt }: RequestConclusion,
  actor: Actor,
  now: Timestamp,
): Result<RequestConcluded> {
  const { key, epicKey, status, proposals, discards } = request;
  const allowed = requireOperator("concludeRequest", actor, epicKey);
  if (!allowed.ok) return allowed;
  if (status === "concluido")
    return ok({ request, events: [], pendencies: [], answered: [], tasks: [] });
  if (status !== "respondido") {
    return refuse(
      "pedido_sem_resposta",
      `${key} não tem uma resposta para concluir.`,
      `veja o pedido na tela, em ${requestPlace(epicKey)}.`,
    );
  }
  const choices = [
    ...proposals.filter(isApproval).map(({ pendencyKey }) => pendencyKey),
    ...discards.map(({ bugKey }) => bugKey),
  ];
  const unknown = accepted.find((wanted) => !choices.includes(wanted));
  if (answeredAt !== request.answeredAt || unknown) {
    return refuse(
      "mudou",
      `A resposta de ${key} mudou depois que você a abriu.`,
      `leia a resposta de agora na tela, em ${requestPlace(epicKey)}, e aprove de novo.`,
    );
  }
  const board = new Map(pendencies.map((pendency) => [pendency.key, pendency]));
  const outcomes = new Map<string, ProposalOutcome>();
  const events: NewEvent[] = [];
  const answered: Pendency[] = [];
  const chosen = proposals.filter((item) => accepted.includes(item.pendencyKey));
  const inOrder = [
    ...chosen.filter(({ action }) => action !== "juntar"),
    ...chosen.filter(({ action }) => action === "juntar"),
  ];
  const changed = inOrder.flatMap((proposal) => {
    const applied = applyProposal(proposal, board, actor, now);
    outcomes.set(proposal.pendencyKey, applied ? "aplicada" : "desatualizada");
    if (!applied) return [];
    board.set(proposal.pendencyKey, applied.pendency);
    events.push(...applied.events);
    if (proposal.action === "responder") answered.push(applied.pendency);
    return [applied.pendency];
  });
  const discarded = discards.flatMap((proposal) => {
    const { bugKey, reason } = proposal;
    if (!accepted.includes(bugKey)) return [];
    const bug = tasks.find((item) => item.key === bugKey);
    const applied =
      bug && !isStaleDiscard(proposal, bug) ? discard({ task: bug }, { reason }, actor, now) : null;
    outcomes.set(bugKey, applied?.ok ? "aplicada" : "desatualizada");
    if (!applied?.ok) return [];
    events.push(...applied.value.events);
    return [applied.value.task];
  });
  const concluded: EpicRequest = {
    ...request,
    status: "concluido",
    closedAt: now,
    proposals: proposals.map((item) => ({
      ...item,
      outcome: isApproval(item) ? (outcomes.get(item.pendencyKey) ?? "recusada") : "aplicada",
    })),
    discards: discards.map((item) => ({
      ...item,
      outcome: outcomes.get(item.bugKey) ?? "recusada",
    })),
  };
  const total = choices.length;
  const event = {
    type: "pedido_concluido",
    summary:
      total === 0
        ? `${key} concluído`
        : `${key} concluído: ${changed.length + discarded.length} de ${total} propostas aplicadas`,
    epicKey,
    after: { key, accepted },
  };
  return ok({
    request: concluded,
    pendencies: changed,
    answered,
    tasks: discarded,
    events: [...events, newEvent(event, actor, now)],
  });
}

export function withdrawRequest(
  request: EpicRequest,
  actor: Actor,
  now: Timestamp,
): Result<RequestChange> {
  const { key, epicKey, status } = request;
  const allowed = requireOperator("withdrawRequest", actor, epicKey);
  if (!allowed.ok) return allowed;
  if (status === "retirado") return ok({ request, events: [] });
  if (status !== "aberto") {
    return refuse(
      "pedido_respondido",
      `${key} já foi respondido.`,
      `leia a resposta na tela, em ${requestPlace(epicKey)}, e conclua o pedido.`,
    );
  }
  const event = { type: "pedido_retirado", summary: `${key} retirado`, epicKey, after: { key } };
  return ok({
    request: { ...request, status: "retirado", closedAt: now },
    events: [newEvent(event, actor, now)],
  });
}
