import type { TaskDecisionName } from "@flux/core";
import type { ApiError } from "../api/client.ts";
import { type Decided, useDecideTask } from "../api/tasks.ts";
import { showToast } from "../ui/toast-store.ts";
import type { Pending } from "./TaskDecisionDialog.tsx";

export const CHANGED_MEANWHILE = "A tarefa mudou enquanto você decidia.";

export type Outcome = "feito" | "mudou" | "falhou";

const DONE: Record<TaskDecisionName, string> = {
  aprovar: "aprovada",
  "aprovar-sem-conferencia": "aprovada sem conferência",
  devolver: "devolvida",
  descartar: "descartada",
  restaurar: "restaurada",
  "transferir-para-global": "transferido para Bugs globais",
};

export function useTaskDecisions(
  companyId: string,
  epicKey: string,
  onConflict: (taskKey: string) => void,
) {
  const { mutateAsync, isPending, error, variables, reset } = useDecideTask(companyId, epicKey);
  const decide = async ({
    task,
    choice,
    reason,
  }: Pending & Pick<Decided, "reason">): Promise<Outcome> => {
    try {
      await mutateAsync({ task, choice, ...(reason ? { reason } : {}) });
      showToast({ kind: "success", message: `${task.key} ${DONE[choice.name]}` });
      return "feito";
    } catch (failure) {
      const { code, message, next } = failure as ApiError;
      if (code === "mudou") {
        reset();
        onConflict(task.key);
        return "mudou";
      }
      if (choice.name === "aprovar" || choice.name === "restaurar") {
        showToast({ kind: "error", message, next });
      }
      return "falhou";
    }
  };
  return {
    decide,
    reset,
    isPending,
    error: error?.code === "mudou" ? null : error,
    deciding: isPending ? (variables?.task.key ?? null) : null,
  };
}
