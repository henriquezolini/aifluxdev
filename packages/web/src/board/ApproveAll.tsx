import { type EpicDetail, SITUATION_LABELS, type TaskCard, taskSituation } from "@flux/core";
import { useState } from "react";
import type { ApiError } from "../api/client.ts";
import { useDecideTask } from "../api/tasks.ts";
import { plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";

type Failure = { key: string; message: string };

export function ApproveAll({
  cards,
  detail,
  onClose,
}: {
  cards: readonly TaskCard[];
  detail: EpicDetail;
  onClose: () => void;
}) {
  const [shown] = useState(cards);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [isRunning, setRunning] = useState(false);
  const { mutateAsync } = useDecideTask(detail.epic.companyId, detail.epic.key);
  const [first] = shown;
  const destination = first && taskSituation({ ...first, status: "done" }, detail);

  const approveAll = async () => {
    setRunning(true);
    const failed: Failure[] = [];
    for (const task of shown) {
      await mutateAsync({ task, choice: { command: "aprovar" } }).catch(({ message }: ApiError) =>
        failed.push({ key: task.key, message }),
      );
    }
    setRunning(false);
    const approved = shown.length - failed.length;
    if (approved > 0) {
      showToast({
        kind: "success",
        message: plural(approved, "tarefa aprovada", "tarefas aprovadas"),
      });
    }
    if (failed.length === 0) onClose();
    else setFailures(failed);
  };

  return (
    <Dialog
      title={`Aprovar as ${shown.length}`}
      onClose={onClose}
      footer={
        failures.length > 0 ? (
          <Button onClick={onClose}>Fechar</Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" loading={isRunning} onClick={approveAll}>
              Aprovar as {shown.length}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <p>
          Estas tarefas vão para {destination && SITUATION_LABELS[destination]}, e nada sobe agora.
          Não é obrigatório: aprovar a conferência do épico já aprova todas de uma vez.
        </p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {shown.map(({ key, title }) => {
            const failure = failures.find((item) => item.key === key);
            return (
              <li key={key} className="px-3 py-2">
                <span className="font-mono text-text-muted">{key}</span> {title}
                {failure && (
                  <p role="alert" className="text-danger">
                    Não foi aprovada. {failure.message}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
