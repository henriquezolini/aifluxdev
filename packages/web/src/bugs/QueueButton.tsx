import { type BugFields, canQueue, isQueued, type TaskSummary } from "@flux/core";
import { useQueueBugs } from "../api/bugs.ts";
import { Button } from "../ui/Button.tsx";
import { showToast } from "../ui/toast-store.ts";

export function QueueButton({
  bug,
  companyId,
}: {
  bug: TaskSummary & BugFields;
  companyId: string;
}) {
  const queue = useQueueBugs(companyId);
  if (!canQueue(bug)) return null;
  const isIn = isQueued(bug);
  const change = () =>
    queue.mutate(
      { taskKeys: [bug.key], queued: !isIn },
      {
        onSuccess: () =>
          showToast({
            kind: "success",
            message: `${bug.key} ${isIn ? "saiu da fila" : "marcado para corrigir agora"}`,
          }),
      },
    );
  return (
    <Button variant={isIn ? "secondary" : "primary"} loading={queue.isPending} onClick={change}>
      {isIn ? "Tirar da fila" : "Corrigir agora"}
    </Button>
  );
}
