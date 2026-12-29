import { EPIC_TRANSITIONS } from "./epic-machine.ts";
import { PHASE_LABELS } from "./labels.ts";
import type { Phase, Track } from "./model/phase.ts";
import {
  type Action,
  type ActionCode,
  type ActionReference,
  type NextActionReference,
  nextActionReference,
} from "./next-action.ts";
import { OPERATIONS } from "./operations.ts";
import { COMMAND_GROUPS, COMMANDS, type CommandReference } from "./reference.ts";
import { boardSituations, type Situation, situationOf } from "./situation.ts";
import { TASK_TRANSITIONS } from "./task-machine.ts";
import { plainWords } from "./text.ts";

const ACTION_LABELS: Record<ActionCode, string> = {
  responder_pendencia: "Responder a pendência",
  ler_pedido: "Ler resposta",
  aguardar_terceiros: "Chegou a resposta",
  planejar: "Planejar o épico",
  ler_plano: "Ler plano executivo",
  pedir_revisao: "Pedir revisão",
  aprovar_sem_revisao: "Aprovar sem revisão",
  revisar: "Revisar o plano",
  aprovar_plano: "Aprovar plano",
  executar: "Executar as tarefas",
  destravar: "Destravar as tarefas",
  fechar_execucao: "Fechar a execução",
  conferir: "Conferir a execução",
  ler_conferencia: "Ler conferência",
  aprovar_conferencia: "Aprovar e seguir para publicação",
  publicar: "Abrir os PRs e escrever o pedido",
  voltar_para_execucao: EPIC_TRANSITIONS.returnToExecution.label,
  enviar_pedido: "Abrir pedido de aprovação",
  iniciar_subida: "Iniciar subida",
  definir_passos: "Definir os passos da subida",
  fazer_preparo: "Marquei",
  fazer_passo: "Marquei como feito",
  conferir_passo: "Conferir o passo",
  escolher_bugs: "Escolher o que corrigir agora",
  analisar_comentarios: "Analisar os comentários do PR",
  revisar_comentarios: "Revisar os comentários do PR",
  decidir_bugs_abertos: "Decidir os bugs abertos",
  encerrar: "Encerrar épico",
  corrigir_bugs: "Corrigir os bugs da fila",
  conferir_bugs: "Conferir os bugs corrigidos",
  aprovar_bugs: "Aprovar os bugs conferidos",
  montar_lote: "Montar lote de publicação",
  publicar_lote: "Publicar o lote",
  encerrar_lote: "Encerrar lote",
};

export function actionLabel(code: ActionCode, track: Track = "completa"): string {
  if (code === "aprovar_conferencia" && track === "simples") return "Aprovar e encerrar";
  return ACTION_LABELS[code];
}

export type PathStep = {
  code: string;
  actor: Action["actor"];
  label: string;
  command: string | null;
  newConversation: boolean;
  condition: string | null;
};
export type PathPhase = { phase: string; label: string; steps: PathStep[] };
export type PathReturn = { from: string[]; to: string; actor: Action["actor"]; text: string };

const nameOf = (phase: string): string => PHASE_LABELS[phase as Phase] ?? phase;

function stepOf(action: ActionReference, condition: string, track: Track): PathStep {
  return {
    ...action,
    label: actionLabel(action.code, track),
    condition: condition === "—" ? null : condition,
  };
}

const trackOf = (phases: readonly string[]): Track =>
  phases.includes("publicar") ? "completa" : "simples";

export function epicPath(
  phases: readonly string[],
  reference: readonly NextActionReference[] = nextActionReference(),
): PathPhase[] {
  const track = trackOf(phases);
  return phases
    .filter((phase) => phase !== "encerrado")
    .map((phase) => ({
      phase,
      label: nameOf(phase),
      steps: reference
        .filter((rule) => rule.phase === phase && (rule.track === null || rule.track === track))
        .flatMap(({ actions, condition }) =>
          actions
            .filter(({ code }) => code !== "voltar_para_execucao")
            .map((action) => stepOf(action, condition, track)),
        ),
    }));
}

export function epicReturns(phases: readonly string[]): PathReturn[] {
  const { returnToExecution, giveVerdict } = EPIC_TRANSITIONS;
  const execution = PHASE_LABELS.executar;
  const returns = [
    {
      from: giveVerdict.from,
      actor: "claude",
      text: `Conferência reprovada: o épico volta para ${execution}, na rodada seguinte.`,
    },
    {
      from: returnToExecution.from.filter((phase) => phase !== "conferir"),
      actor: "voce",
      text: `"${returnToExecution.label}", com o motivo: PR com mudança pedida, conflito ou passo de subida com defeito. O Claude também pode voltar, de Conferir até antes do primeiro passo da subida.`,
    },
  ] as const;
  return returns
    .filter(({ from }) => from.every((phase) => phases.includes(phase)))
    .map(({ from, ...item }) => ({ ...item, from: from.map(nameOf), to: execution }));
}

export type CycleMove = { actor: "voce" | "claude"; how: string; newConversation: boolean };
export type CycleColumn = { situation: Situation; moves: CycleMove[] };

const MOVES_WITHOUT_TRANSITION: Partial<Record<Situation, Omit<CycleMove, "newConversation">[]>> = {
  a_fazer: [{ actor: "claude", how: "flux tarefa criar EP" }],
  pr_aberto: [{ actor: "claude", how: "flux pr registrar EP" }],
  aguardando_deploy: [{ actor: "voce", how: "Mesclar os PRs no GitHub" }],
  concluido: [
    { actor: "claude", how: "flux pr atualizar ID --estado em_producao" },
    { actor: "voce", how: EPIC_TRANSITIONS.closeEpic.label },
  ],
};

export function taskCycle(): CycleColumn[] {
  const transitions = Object.values(TASK_TRANSITIONS);
  return boardSituations({ kind: "normal", track: "completa" }).map((situation) => ({
    situation,
    moves: [
      ...(MOVES_WITHOUT_TRANSITION[situation] ?? []).map((move) => ({
        ...move,
        newConversation: false,
      })),
      ...transitions
        .filter(
          ({ to, from }) =>
            to !== null &&
            situationOf(to, "sem_pr") === situation &&
            !(from as readonly string[]).includes("discarded"),
        )
        .map(({ who, how }) => ({
          actor: who === "voce" ? ("voce" as const) : ("claude" as const),
          how,
          newConversation: who === "conferente",
        })),
    ],
  }));
}

export function globalBugCycle(
  reference: readonly NextActionReference[] = nextActionReference(),
): PathStep[] {
  const { who: actor, label } = OPERATIONS.queueBug;
  return [
    {
      code: "marcar_corrigir_agora",
      actor,
      label,
      command: null,
      newConversation: false,
      condition: null,
    },
    ...reference
      .filter(({ scope }) => scope !== "epico")
      .flatMap(({ actions, condition }) =>
        actions.map((action) => stepOf(action, condition, "completa")),
      ),
  ];
}

export type CommandGroup = { title: string; commands: CommandReference[] };

export function findCommands(query: string): CommandGroup[] {
  const words = plainWords(query).split(" ").filter(Boolean);
  const catalog: readonly CommandReference[] = COMMANDS;
  const matches = ({ usage, summary, when }: CommandReference) => {
    const text = plainWords(`${usage} ${summary} ${when}`);
    return words.every((word) => text.includes(word));
  };
  return COMMAND_GROUPS.map(({ title, names }) => ({
    title,
    commands: names.flatMap((name) => catalog.find((item) => item.name === name) ?? []),
  }))
    .map((group) => ({ ...group, commands: group.commands.filter(matches) }))
    .filter(({ commands }) => commands.length > 0);
}
