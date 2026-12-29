import type { TaskCard, TaskDecision } from "@flux/core";
import { useCallback, useState } from "react";
import { showToast } from "../ui/toast-store.ts";
import { type Pending, TaskDecisionDialog } from "./TaskDecisionDialog.tsx";
import { CHANGED_MEANWHILE, useTaskDecisions } from "./use-task-decisions.ts";

export function useCardDecisions(companyId: string, epicKey: string) {
  const [pending, setPending] = useState<Pending | null>(null);
  const decisions = useTaskDecisions(companyId, epicKey, () =>
    showToast({ kind: "error", message: CHANGED_MEANWHILE, next: "confira o cartão e repita." }),
  );
  const { decide } = decisions;
  const decideOnCard = useCallback(
    (task: TaskCard, choice: TaskDecision) => {
      if (choice.needsReason) setPending({ task, choice });
      else void decide({ task, choice });
    },
    [decide],
  );
  const dialog = pending && (
    <TaskDecisionDialog
      pending={pending}
      decisions={decisions}
      onClose={() => {
        decisions.reset();
        setPending(null);
      }}
      onDone={() => setPending(null)}
    />
  );
  return { deciding: decisions.deciding, decideOnCard, dialog };
}
