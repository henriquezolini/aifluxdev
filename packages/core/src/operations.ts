import { requireSession, requireYou } from "./actor-rules.ts";
import type { Actor } from "./model/actor.ts";
import { ok, type Result, refuse } from "./result.ts";

type OperationRule = {
  who: "voce" | "sessao" | "ambos" | "qualquer";
  label: string;
  condition: string;
};

export const OPERATIONS = {
  createCompany: {
    who: "ambos",
    label: "Cadastrar empresa",
    condition: "nome e pasta ainda não usados; cria o EP-0 junto",
  },
  editCompany: { who: "voce", label: "Editar empresa", condition: "a chave não muda" },
  archiveCompany: {
    who: "voce",
    label: "Arquivar ou restaurar empresa",
    condition: "some das listas e da busca por pasta; os dados ficam",
  },
  createEpic: {
    who: "ambos",
    label: "Criar épico",
    condition: "nasce em `planejar` / trabalho",
  },
  editEpic: {
    who: "ambos",
    label: "Editar épico",
    condition: "trilha e foco da conferência só por você; a fase atual tem de existir na trilha",
  },
  editTask: {
    who: "ambos",
    label: "Editar tarefa",
    condition:
      "critérios e branches só em `todo`; sessão não edita tarefa de outra sessão nem entregue; prioridade, grupo e o que segura, só você e só em bug global",
  },
  queueBug: {
    who: "voce",
    label: "Marcar para corrigir agora",
    condition:
      "só bug em `todo`; no bug do épico, segura a entrega como um bug alto; desmarcar vale sempre",
  },
  transferBug: {
    who: "voce",
    label: "Transferir para Bugs globais",
    condition: "bug do épico aberto, sem outra tarefa que dependa dele; volta a `todo`",
  },
  createPendency: {
    who: "ambos",
    label: "Criar pendência",
    condition: "escopo `tarefa` exige a tarefa do épico em `ref`",
  },
  createRequest: {
    who: "ambos",
    label: "Fazer pedido",
    condition: "texto obrigatório; em épico aberto ou em Bugs globais",
  },
  answerRequest: {
    who: "sessao",
    label: "Responder pedido",
    condition:
      "propostas só para pendência aberta do épico, uma por pendência; descarte só para bug global a fazer ou bloqueado; nada muda ainda",
  },
  concludeRequest: {
    who: "voce",
    label: "Concluir pedido",
    condition:
      "aplica só as propostas aprovadas; a de pendência ou bug que mudou depois da resposta não é aplicada",
  },
  withdrawRequest: { who: "voce", label: "Retirar pedido", condition: "só sem resposta" },
  addNote: {
    who: "ambos",
    label: "Registrar nota",
    condition: "texto obrigatório; só entra no histórico, sem mudar a tarefa nem o épico",
  },
  recordDecision: { who: "ambos", label: "Registrar decisão", condition: "texto obrigatório" },
  saveDocument: {
    who: "ambos",
    label: "Gravar documento",
    condition: "conteúdo válido para o tipo; repetir o documento cria versão nova",
  },
  draftDocument: {
    who: "sessao",
    label: "Abrir rascunho",
    condition: "parte da última versão ou do modelo; só documento de texto",
  },
  describeReference: {
    who: "voce",
    label: "Editar a descrição da referência",
    condition: "só referência; repetir o texto não muda nada",
  },
  removeReference: {
    who: "voce",
    label: "Remover referência",
    condition: "só referência; sai das listas e das ordens, e a remoção fica no histórico",
  },
  registerPullRequest: {
    who: "ambos",
    label: "Registrar PR",
    condition:
      "regra 4c; bug global só pelo lote, salvo PR que já existia; repetir o link atualiza",
  },
  editPullRequest: {
    who: "ambos",
    label: "Editar PR",
    condition: "`em_producao` só com os passos da subida conferidos; em lote, só pela conferência",
  },
  syncPullRequest: {
    who: "qualquer",
    label: "Atualizar PR pelo GitHub",
    condition: "não muda PR `em_producao`, título nem descrição",
  },
  analyzeComments: {
    who: "sessao",
    label: "Analisar comentários de PR",
    condition:
      "comentário sem resposta de PR aberto; `procede` exige o bug; nada é publicado ainda",
  },
  concludeComments: {
    who: "voce",
    label: "Decidir comentários de PR",
    condition:
      "publica as respostas aprovadas; bug marcado para agora volta o épico para `executar`, e a resposta dele espera a correção",
  },
  registerSession: {
    who: "sessao",
    label: "Registrar sessão",
    condition: "a sessão pertence a uma empresa só",
  },
  endSession: { who: "sessao", label: "Encerrar sessão", condition: "—" },
} as const satisfies Record<string, OperationRule>;

export type OperationName = keyof typeof OPERATIONS;

export function requireOperator(name: OperationName, actor: Actor, ref: string): Result<true> {
  const { who, label }: OperationRule = OPERATIONS[name];
  if (who === "voce") return requireYou(actor, label, ref);
  if (who === "sessao") {
    const session = requireSession(actor, label, ref);
    return session.ok ? ok(true) : session;
  }
  if (who === "qualquer" || actor.kind !== "sistema") return ok(true);
  return refuse(
    "autor_nao_permitido",
    `${label} é feito por uma sessão ou por quem usa o painel.`,
    `faça isso na tela, em ${ref}.`,
  );
}
