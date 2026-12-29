import { type EpicDetail, holdsTask, type TaskCard, taskSituation } from "@flux/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTask } from "../api/tasks.ts";
import { Badge, CriticalityBadge, SituationBadge } from "../ui/Badge.tsx";
import { IconButton } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Drawer } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { typeLabel } from "./labels.ts";
import { TaskContent } from "./TaskContent.tsx";
import { Decisions, neighborsOf, usePanelDecisions } from "./task-panel.tsx";

export function TaskDrawer({
  detail,
  cards,
  taskKey,
  neighbors,
  onOpen,
  onClose,
}: {
  detail: EpicDetail;
  cards: readonly TaskCard[];
  taskKey: string;
  neighbors: readonly string[];
  onOpen: (taskKey: string) => void;
  onClose: () => void;
}) {
  const { companyId, key: epicKey } = detail.epic;
  const { data, error } = useTask(companyId, taskKey);
  const task = data?.epicKey === epicKey ? data : undefined;
  const head = task ?? cards.find(({ key }) => key === taskKey);
  const panel = usePanelDecisions(detail.epic, taskKey, head, onClose);
  const held = detail.pendencies.filter((pendency) => holdsTask(pendency, taskKey));
  const { previous, next } = neighborsOf(neighbors, taskKey);
  return (
    <>
      <Drawer
        title={head?.title ?? taskKey}
        contentKey={taskKey}
        onClose={onClose}
        onStep={(step) => {
          const target = step === 1 ? next : previous;
          if (target) onOpen(target);
        }}
        meta={
          head && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{head.key}</span>
              <SituationBadge situation={taskSituation(head, detail)} epic={detail.epic} />
              <CriticalityBadge criticality={head.criticality} />
              <Badge>{typeLabel(head)}</Badge>
            </div>
          )
        }
        tools={
          neighbors.length > 1 && (
            <>
              <IconButton
                icon={ArrowUp}
                label="Tarefa anterior da coluna"
                aria-disabled={!previous}
                onClick={() => previous && onOpen(previous)}
              />
              <IconButton
                icon={ArrowDown}
                label="Próxima tarefa da coluna"
                aria-disabled={!next}
                onClick={() => next && onOpen(next)}
              />
            </>
          )
        }
        actions={
          head &&
          head.choices.length > 0 && (
            <Decisions
              choices={head.choices}
              isPending={panel.isPending}
              onDecide={(choice) => panel.decide(choice)}
            />
          )
        }
        footer={
          head && (
            <div className="flex grow flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-text-muted">
                Título, descrição e critérios mudam com o Claude, pelo plano.
              </p>
              <CommandLine command={`/flux:mudar ${epicKey}`} />
            </div>
          )
        }
      >
        {panel.notice}
        {task ? (
          <TaskContent
            detail={detail}
            task={task}
            held={held}
            onOpen={onOpen}
            onAnswer={panel.answer}
          />
        ) : error || data ? (
          <EmptyState title={error?.message ?? `${taskKey} não está neste épico`}>
            {error ? <p>Próximo: {error.next}</p> : <p>Ela está em {data?.epicKey}.</p>}
          </EmptyState>
        ) : (
          <Skeleton label="Carregando a tarefa" lines={8} />
        )}
      </Drawer>
      {panel.dialogs}
    </>
  );
}
