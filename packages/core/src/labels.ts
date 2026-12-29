import type { BugCategory, BugOrigin, Reproduced } from "./model/bug.ts";
import type { Decision } from "./model/decision.ts";
import type { DeployStep } from "./model/deploy-step.ts";
import type { DocType } from "./model/document.ts";
import type { Epic, Verdict } from "./model/epic.ts";
import type { ProposalAction, ProposalOutcome, RequestStatus } from "./model/epic-request.ts";
import type { Pendency, PendencyScope } from "./model/pendency.ts";
import type { Phase, PhaseState, Track } from "./model/phase.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import type { Session } from "./model/session.ts";
import type { Criticality, Task } from "./model/task.ts";
import type { Situation } from "./situation.ts";

export const TRACK_LABELS: Record<Track, string> = { completa: "Completa", simples: "Simples" };

export const PHASE_LABELS: Record<Phase, string> = {
  planejar: "Planejar",
  revisar: "Revisar",
  executar: "Executar",
  conferir: "Conferir",
  publicar: "Publicar",
  subir: "Subir",
  encerrado: "Encerrado",
};

export const PHASE_STATE_LABELS: Record<PhaseState, string> = {
  trabalho: "Em trabalho",
  entregue: "Entregue",
};

export const EPIC_KIND_LABELS: Record<Epic["kind"], string> = {
  normal: "Épico",
  global: "Bugs globais",
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  "pode-subir": "Pode subir",
  ressalvas: "Com ressalvas",
  "nao-pode": "Não pode subir",
};

export const SITUATION_LABELS: Record<Situation, string> = {
  a_fazer: "A fazer",
  em_andamento: "Em andamento",
  bloqueado: "Bloqueado",
  em_conferencia: "Aguardando conferência",
  conferido: "Conferido",
  pronto_para_pr: "Pronto para PR",
  pr_aberto: "PR aberto",
  aguardando_deploy: "Aguardando deploy",
  concluido: "Concluído",
  descartado: "Descartado",
};

const SITUATION_HINTS: Record<Situation, string> = {
  a_fazer: "Ninguém começou",
  em_andamento: "O Claude está trabalhando",
  bloqueado: "O Claude parou e disse o motivo",
  em_conferencia: "Falta outra conversa conferir",
  conferido: "Falta você aprovar",
  pronto_para_pr: "Aprovado, ainda sem PR",
  pr_aberto: "Falta revisar e mesclar",
  aguardando_deploy: "PR mesclado, fora de produção",
  concluido: "Em produção",
  descartado: "Não será feito",
};

export function situationHint(
  situation: Situation,
  { kind, track }: Pick<Epic, "kind" | "track">,
): string {
  if (kind === "normal" && situation === "conferido") {
    return "Você aprova tudo no fim";
  }
  if (kind === "normal" && track === "simples" && situation === "concluido") {
    return "Aprovado; este épico não tem deploy";
  }
  return SITUATION_HINTS[situation];
}

export const TASK_TYPE_LABELS: Record<Task["type"], string> = { etapa: "Etapa", bug: "Bug" };

export const CRITICALITY_LABELS: Record<Criticality, string> = {
  critica: "Crítica",
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export const BUG_ORIGIN_LABELS: Record<BugOrigin, string> = {
  epico: "Do épico",
  global: "Global",
};

export const BUG_CATEGORY_LABELS: Record<BugCategory, string> = {
  bug: "Bug",
  seguranca: "Segurança",
};

export const REPRODUCED_LABELS: Record<Reproduced, string> = {
  sim: "Reproduzido",
  so_codigo: "A confirmar",
  nao_conferido: "Não conferido",
};

export const PENDENCY_KIND_LABELS: Record<Pendency["kind"], string> = {
  decisao: "Decisão",
  dependencia: "Dependência externa",
  pergunta: "Pergunta",
};

export const PENDENCY_SCOPE_LABELS: Record<PendencyScope, string> = {
  inicio: "Início",
  tarefa: "Tarefa",
  publicacao: "Publicação",
  subida: "Subida",
  nada: "Não segura nada",
};

export const PENDENCY_STATUS_LABELS: Record<Pendency["status"], string> = {
  aberta: "Aberta",
  resolvida: "Resolvida",
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  aberto: "Aberto",
  respondido: "Respondido",
  concluido: "Concluído",
  retirado: "Retirado",
};

export const PROPOSAL_ACTION_LABELS: Record<ProposalAction, string> = {
  manter: "Manter",
  reescrever: "Reescrever",
  juntar: "Juntar com outra",
  responder: "Responder",
  encerrar: "Encerrar",
};

export const PROPOSAL_OUTCOME_LABELS: Record<ProposalOutcome, string> = {
  aplicada: "Aplicada",
  recusada: "Não aprovada",
  desatualizada: "Não aplicada: a pendência mudou antes da aprovação",
};

export const DECISION_SOURCE_LABELS: Record<Decision["source"], string> = {
  voce: "Você",
  sessao: "Claude",
  pendencia: "Resposta de pendência",
};

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  plano: "Plano",
  "plano-executivo": "Plano executivo",
  relatorio: "Relatório",
  conferencia: "Conferência",
  "roteiro-deploy": "Roteiro de deploy",
  "pedido-aprovacao": "Pedido de aprovação",
  referencia: "Referência",
  anexo: "Anexo",
  "visao-geral": "Visão geral",
  regras: "Regras",
  "guia-testes": "Guia de testes",
};

export const DOC_AUDIENCE_LABELS: Record<DocType, string> = {
  plano: "Para quem implementa",
  "plano-executivo": "Para a diretoria",
  relatorio: "Para você",
  conferencia: "Para você",
  "roteiro-deploy": "Para você, no dia",
  "pedido-aprovacao": "Para o grupo de tecnologia",
  referencia: "Para o Claude",
  anexo: "Para quem precisar",
  "visao-geral": "Para o Claude",
  regras: "Para o Claude",
  "guia-testes": "Para o Claude",
};

export const PR_STATE_LABELS: Record<PullRequest["state"], string> = {
  aberto: "Aberto",
  mergeado: "Mergeado",
  em_producao: "Em produção",
  fechado: "Fechado",
};

export const PR_CHECKS_LABELS: Record<PullRequest["checks"], string> = {
  passando: "Passando",
  falhando: "Falhando",
  pendente: "Pendente",
  desconhecido: "Desconhecido",
};

export const PR_REVIEW_STATE_LABELS: Record<PullRequest["reviewState"], string> = {
  aprovado: "Aprovado",
  mudancas_pedidas: "Mudanças pedidas",
  sem_revisao: "Sem revisão",
  desconhecido: "Desconhecido",
};

export const DEPLOY_STEP_KIND_LABELS: Record<DeployStep["kind"], string> = {
  preparo: "Preparo",
  passo: "Passo",
};

export const RELEASE_STATUS_LABELS: Record<Release["status"], string> = {
  publicar: "Publicar",
  publicado: "Publicado",
  subindo: "Subindo",
  encerrado: "Encerrado",
};

export const SESSION_ROLE_LABELS: Record<Session["role"], string> = {
  planejar: "Planejar",
  executar: "Executar",
  conferir: "Conferir",
  publicar: "Publicar",
  subir: "Subir",
  livre: "Livre",
};

export const SESSION_ROLE_NAMES: Record<Session["role"], string> = {
  planejar: "planejador",
  executar: "executor",
  conferir: "conferente",
  publicar: "publicador",
  subir: "acompanhante",
  livre: "ajudante",
};
