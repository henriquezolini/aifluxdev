import { ORACLE_VERDICT_LABELS, type OracleStatus, type OracleVerdict } from "@flux/core";
import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CirclePause,
  CircleX,
  LoaderCircle,
  type LucideIcon,
  SlidersHorizontal,
} from "lucide-react";
import { cx } from "../lib/class-names.ts";

type Look = { icon: LucideIcon; tone: string };

const VERDICTS: Record<OracleVerdict, Look> = {
  viavel: { icon: CircleCheck, tone: "bg-success-soft text-success" },
  "com-ajustes": { icon: SlidersHorizontal, tone: "bg-warning-soft text-warning" },
  "nao-recomendado": { icon: CircleX, tone: "bg-danger-soft text-danger" },
  "faltam-informacoes": {
    icon: CircleHelp,
    tone: "bg-situation-ready-soft text-situation-ready",
  },
};

export function VerdictMark({
  verdict,
  isLarge = false,
}: {
  verdict: OracleVerdict;
  isLarge?: boolean;
}) {
  const { icon: Icon, tone } = VERDICTS[verdict];
  return (
    <span
      className={cx(
        "inline-flex w-fit items-center font-medium whitespace-nowrap ring-1 ring-current/15 ring-inset",
        isLarge
          ? "gap-2 rounded-lg px-4 py-2 text-lg font-semibold"
          : "gap-1 rounded-full px-2 py-0.5 text-xs",
        tone,
      )}
    >
      <Icon aria-hidden className={isLarge ? "size-5" : "size-3.5"} />
      <span className="sr-only">Parecer: </span>
      {ORACLE_VERDICT_LABELS[verdict]}
    </span>
  );
}

const STATUSES: Record<Exclude<OracleStatus, "respondida">, Look & { label: string }> = {
  analisando: { label: "Analisando", icon: LoaderCircle, tone: "text-accent" },
  falhou: { label: "Falhou", icon: CircleAlert, tone: "text-danger" },
  parada: { label: "Parada", icon: CirclePause, tone: "text-text-muted" },
  interrompida: { label: "Interrompida", icon: CirclePause, tone: "text-text-muted" },
};

export function StatusMark({ status }: { status: OracleStatus }) {
  if (status === "respondida") return null;
  const { label, icon: Icon, tone } = STATUSES[status];
  return (
    <span className={cx("inline-flex items-center gap-1 text-xs font-medium", tone)}>
      <Icon
        aria-hidden
        className={cx("size-3.5", status === "analisando" && "motion-safe:animate-spin")}
      />
      {label}
    </span>
  );
}
