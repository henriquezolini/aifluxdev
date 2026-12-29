export const EVENT_GROUPS = {
  fases: {
    label: "Fases",
    types: [
      "epico_criado",
      "epico_editado",
      "fase_entregue",
      "revisao_pedida",
      "plano_aprovado",
      "plano_aprovado_sem_revisao",
      "ajustes_pedidos",
      "veredito",
      "conferencia_aprovada",
      "conferencia_devolvida",
      "subida_iniciada",
      "volta_para_execucao",
      "epico_encerrado",
      "epico_reaberto",
    ],
  },
  tarefas: {
    label: "Tarefas e bugs",
    types: [
      "tarefa_criada",
      "tarefa_editada",
      "tarefa_assumida",
      "tarefa_assumida_a_forca",
      "tarefa_passada_a_agente",
      "criterio_marcado",
      "criterio_desmarcado",
      "branch_registrada",
      "commit_registrado",
      "tarefa_entregue",
      "tarefa_bloqueada",
      "tarefa_retomada",
      "tarefa_solta",
      "tarefa_conferida",
      "tarefa_reprovada",
      "tarefa_aprovada",
      "tarefa_aprovada_sem_conferencia",
      "tarefa_devolvida",
      "tarefa_descartada",
      "tarefa_restaurada",
      "bug_na_fila",
      "bug_fora_da_fila",
      "bug_transferido",
    ],
  },
  pendencias: {
    label: "Pendências e decisões",
    types: ["pendencia_criada", "pendencia_editada", "pendencia_resolvida", "decisao_registrada"],
  },
  pedidos: {
    label: "Pedidos",
    types: ["pedido_criado", "pedido_respondido", "pedido_concluido", "pedido_retirado"],
  },
  documentos: {
    label: "Documentos",
    types: ["documento_gravado", "referencia_descrita", "referencia_removida"],
  },
  prs: {
    label: "Pull requests",
    types: [
      "pr_registrado",
      "pr_editado",
      "pr_lido_do_github",
      "comentarios_analisados",
      "comentarios_decididos",
      "comentario_respondido",
    ],
  },
  subida: {
    label: "Subida",
    types: [
      "passos_definidos",
      "preparo_feito",
      "passo_feito",
      "passo_conferido",
      "lote_criado",
      "lote_bug_incluido",
      "lote_bug_retirado",
      "lote_passos_definidos",
      "lote_entregue",
      "lote_subida_iniciada",
      "lote_encerrado",
      "lote_cancelado",
    ],
  },
  conversas: {
    label: "Conversas e notas",
    types: ["sessao_iniciada", "sessao_retomada", "sessao_ligada", "sessao_encerrada", "nota"],
  },
} as const satisfies Record<string, { label: string; types: readonly string[] }>;

export type EventGroup = keyof typeof EVENT_GROUPS;
export const EVENT_GROUP_NAMES = Object.keys(EVENT_GROUPS) as [EventGroup, ...EventGroup[]];

export const typesOfGroup = (group: EventGroup): readonly string[] => EVENT_GROUPS[group].types;
