import type { DeployStep } from "@flux/core";
import { Check, CheckCheck } from "lucide-react";
import type { ReactNode } from "react";
import { FormattedText } from "../documents/FormattedText.tsx";
import { cx } from "../lib/class-names.ts";
import { CommandLine } from "../ui/CommandLine.tsx";

export function StepMark({ step: { n, doneAt, checkedAt } }: { step: DeployStep }) {
  const Icon = checkedAt ? CheckCheck : Check;
  return (
    <span
      aria-hidden
      className={cx(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        checkedAt
          ? "bg-success text-text-inverse"
          : doneAt
            ? "bg-success-soft text-success"
            : "border border-border-strong text-text-muted",
      )}
    >
      {doneAt ? <Icon className="size-4" /> : n}
    </span>
  );
}

export function StepRow({
  step,
  isNext,
  blocked,
  command,
  owner,
  excerpt,
  source,
}: {
  step: DeployStep;
  isNext: boolean;
  blocked?: string | null | undefined;
  command?: string | undefined;
  owner?: ReactNode;
  excerpt?: string | undefined;
  source?: ReactNode;
}) {
  const { n, title, doneAt, checkedAt, evidence } = step;
  return (
    <li data-step={n} className="flex gap-3 px-4 py-3">
      <StepMark step={step} />
      <div className="min-w-0 grow space-y-2">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 grow">
            <p className={cx("leading-6", isNext ? "font-semibold" : "font-medium")}>
              Passo {n}: {title}
            </p>
            {owner}
            {checkedAt && <p className="text-text-muted">Conferido. {evidence}</p>}
            {doneAt && !checkedAt && (
              <p className="text-text-muted">Aguardando conferência do Claude</p>
            )}
          </div>
          {doneAt && !checkedAt && command && <CommandLine command={command} />}
        </div>
        {blocked && <p className="text-text-muted">{blocked}</p>}
        {excerpt !== undefined && !checkedAt ? (
          <details open={isNext}>
            <summary className="w-fit font-medium text-text-muted">O que fazer</summary>
            <div className="mt-2 space-y-2 border-l-2 border-border pl-4">
              <FormattedText text={excerpt} />
              {source}
            </div>
          </details>
        ) : (
          excerpt === undefined && source
        )}
      </div>
    </li>
  );
}
