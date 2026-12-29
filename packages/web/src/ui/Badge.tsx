import type { Criticality, Situation, Turn } from "@flux/core";
import { CRITICALITY_LABELS, SITUATION_LABELS, situationHint } from "@flux/core";
import {
  Activity,
  Ban,
  Check,
  CheckCheck,
  Circle,
  CircleDot,
  GitMerge,
  GitPullRequest,
  GitPullRequestCreate,
  Hourglass,
  type LucideIcon,
  MessagesSquare,
  Pause,
  PenLine,
  Siren,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../lib/class-names.ts";

const PILL =
  "inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-current/15 ring-inset";

export function Badge({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className={cx(PILL, "bg-surface-sunken text-text-muted")}>
      {Icon && <Icon aria-hidden className="size-3.5" />}
      <span className="self-baseline">{children}</span>
    </span>
  );
}

type TurnLook = { label: string; icon: LucideIcon; soft: string };

export const TURNS: Record<Turn, TurnLook> = {
  voce: {
    label: "Sua vez",
    icon: PenLine,
    soft: "bg-actor-you-soft text-actor-you",
  },
  claude_trabalhando: {
    label: "Claude trabalhando",
    icon: Activity,
    soft: "bg-actor-claude-working-soft text-actor-claude-working",
  },
  claude_parado: {
    label: "Claude parado",
    icon: Pause,
    soft: "bg-actor-claude-idle-soft text-actor-claude-idle",
  },
  terceiros: {
    label: "Esperando terceiros",
    icon: Hourglass,
    soft: "bg-actor-others-soft text-actor-others",
  },
};

export function TurnMark({ turn, decorative = false }: { turn: Turn; decorative?: boolean }) {
  const { icon: Icon, soft, label } = TURNS[turn];
  return (
    <span
      title={decorative ? undefined : label}
      className={cx("inline-flex size-5 shrink-0 items-center justify-center rounded-full", soft)}
    >
      <Icon aria-hidden className="size-3" />
      {!decorative && <span className="sr-only">{label}</span>}
    </span>
  );
}

export function ActorBadge({ turn, children }: { turn: Turn; children?: ReactNode }) {
  const { icon: Icon, label, soft } = TURNS[turn];
  return (
    <span className={cx(PILL, soft)}>
      <Icon aria-hidden className="size-3.5" />
      <span className="self-baseline">{children ?? label}</span>
    </span>
  );
}

const CRITICALITIES: Record<Criticality, { level: number; look: string }> = {
  critica: { level: 4, look: "bg-criticality-critica-soft text-criticality-critica" },
  alta: { level: 3, look: "bg-criticality-alta-soft text-criticality-alta" },
  media: { level: 2, look: "bg-criticality-media-soft text-criticality-media" },
  baixa: { level: 1, look: "bg-criticality-baixa-soft text-criticality-baixa" },
};

const SITUATIONS: Record<Situation, { icon: LucideIcon; look: string }> = {
  a_fazer: { icon: Circle, look: "bg-status-todo-soft text-status-todo" },
  em_andamento: { icon: CircleDot, look: "bg-status-doing-soft text-status-doing" },
  bloqueado: { icon: Ban, look: "bg-status-blocked-soft text-status-blocked" },
  em_conferencia: { icon: MessagesSquare, look: "bg-status-review-soft text-status-review" },
  conferido: { icon: Check, look: "bg-status-verified-soft text-status-verified" },
  pronto_para_pr: {
    icon: GitPullRequestCreate,
    look: "bg-situation-ready-soft text-situation-ready",
  },
  pr_aberto: { icon: GitPullRequest, look: "bg-situation-pr-soft text-situation-pr" },
  aguardando_deploy: { icon: GitMerge, look: "bg-situation-deploy-soft text-situation-deploy" },
  concluido: { icon: CheckCheck, look: "bg-status-done-soft text-status-done" },
  descartado: { icon: X, look: "bg-status-discarded-soft text-status-discarded" },
};

type EpicOfHint = Parameters<typeof situationHint>[1];
const GLOBAL_BUGS: EpicOfHint = { kind: "global", track: "completa" };

export function SituationBadge({
  situation,
  epic = GLOBAL_BUGS,
}: {
  situation: Situation;
  epic?: EpicOfHint;
}) {
  const { icon: Icon, look } = SITUATIONS[situation];
  return (
    <span
      data-situation={situation}
      title={situationHint(situation, epic)}
      className={cx(PILL, look)}
    >
      <Icon aria-hidden className="size-3.5" />
      <span className="self-baseline">{SITUATION_LABELS[situation]}</span>
    </span>
  );
}

const BAR_HEIGHTS = ["h-1", "h-2", "h-3"] as const;

function LevelBars({ level }: { level: number }) {
  return (
    <span aria-hidden className="inline-flex h-3 items-end gap-0.5" data-level={level}>
      {BAR_HEIGHTS.map((height, index) => (
        <span
          key={height}
          className={cx("w-0.75 rounded-full bg-current", height, index >= level && "opacity-25")}
        />
      ))}
    </span>
  );
}

export function CriticalityBadge({ criticality }: { criticality: Criticality }) {
  const { level, look } = CRITICALITIES[criticality];
  return (
    <span className={cx(PILL, look)}>
      {level > BAR_HEIGHTS.length ? (
        <Siren aria-hidden className="size-3.5" />
      ) : (
        <LevelBars level={level} />
      )}
      <span className="self-baseline">{CRITICALITY_LABELS[criticality]}</span>
    </span>
  );
}
