import type { EpicDetail, Pendency, TaskCard, TaskDecision } from "@flux/core";
import { CircleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { PendencyDialog } from "../epic/PendencyDialog.tsx";
import { Button } from "../ui/Button.tsx";
import { Menu } from "../ui/Menu.tsx";
import { type Pending, TaskDecisionDialog } from "./TaskDecisionDialog.tsx";
import { CHANGED_MEANWHILE, useTaskDecisions } from "./use-task-decisions.ts";

export function Decisions({
  choices,
  isPending,
  onDecide,
  children,
}: {
  choices: readonly TaskDecision[];
  isPending: boolean;
  onDecide: (choice: TaskDecision) => void;
  children?: ReactNode;
}) {
  const buttons = choices.filter(({ place }) => place !== "menu").toReversed();
  const menu = choices.filter(({ place }) => place === "menu");
  const blocked = buttons.filter((choice) => choice.blocked !== null);
  return (
    <div className="max-w-full space-y-2 text-right">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {children}
        {buttons.map((choice) => (
          <Button
            key={choice.name}
            variant={choice.place === "principal" ? "primary" : "secondary"}
            disabled={choice.blocked !== null}
            loading={isPending && choice.place === "principal"}
            onClick={() => onDecide(choice)}
          >
            {choice.label}
          </Button>
        ))}
        {menu.length > 0 && (
          <Menu
            label="Outras decisões"
            items={menu.map((choice) => ({
              label: choice.label,
              blocked: choice.blocked ?? undefined,
              onSelect: () => onDecide(choice),
            }))}
          />
        )}
      </div>
      {blocked.map(({ name, blocked: reason }) => (
        <p key={name} className="max-w-80 text-text-muted">
          {reason}
        </p>
      ))}
    </div>
  );
}

export function neighborsOf(keys: readonly string[], key: string) {
  const position = keys.indexOf(key);
  return {
    previous: position > 0 ? keys[position - 1] : undefined,
    next: position >= 0 ? keys[position + 1] : undefined,
  };
}

export function usePanelDecisions(
  { companyId, key: epicKey }: EpicDetail["epic"],
  taskKey: string,
  head: Pick<TaskCard, "key" | "version"> | undefined,
  onTransferred?: () => void,
) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [answering, setAnswering] = useState<Pendency | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const decisions = useTaskDecisions(companyId, epicKey, setConflict);

  // biome-ignore lint/correctness/useExhaustiveDependencies: o aviso vale só para a tarefa aberta
  useEffect(() => setConflict(null), [taskKey]);

  const decide = (choice: TaskDecision, suggestion?: string) => {
    if (!head) return;
    setConflict(null);
    const task = { key: head.key, version: head.version };
    if (choice.needsReason || choice.name === "transferir-para-global") {
      setPending({ task, choice, suggestion });
    } else void decisions.decide({ task, choice });
  };

  const notice = conflict === taskKey && (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2 rounded-md bg-warning-soft p-3 text-warning"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        <span className="font-semibold">{CHANGED_MEANWHILE}</span> Esta já é a versão atual. Confira
        e decida de novo.
      </p>
    </div>
  );
  const dialogs = (
    <>
      {pending && (
        <TaskDecisionDialog
          pending={pending}
          decisions={decisions}
          onClose={() => {
            decisions.reset();
            setPending(null);
          }}
          onDone={(outcome) => {
            setPending(null);
            if (outcome === "feito" && pending.choice.name === "transferir-para-global") {
              onTransferred?.();
            }
          }}
        />
      )}
      {answering && (
        <PendencyDialog
          companyId={companyId}
          pendency={answering}
          onClose={() => setAnswering(null)}
        />
      )}
    </>
  );
  return { decide, isPending: decisions.isPending, answer: setAnswering, notice, dialogs };
}
