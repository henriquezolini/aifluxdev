import {
  type EpicDetail,
  SITUATION_LABELS,
  SITUATIONS,
  type Situation,
  situationIn,
} from "@flux/core";
import { useRecentlyChanged } from "../api/live.tsx";
import { cx } from "../lib/class-names.ts";
import { SituationBadge } from "../ui/Badge.tsx";
import { Key } from "../ui/Key.tsx";
import { Block } from "./Block.tsx";

const FILLS: Record<Situation, string> = {
  a_fazer: "bg-border-strong",
  em_andamento: "bg-status-doing",
  bloqueado: "bg-status-blocked",
  em_conferencia: "bg-status-review",
  conferido: "bg-status-verified",
  pronto_para_pr: "bg-situation-ready",
  pr_aberto: "bg-situation-pr",
  aguardando_deploy: "bg-situation-deploy",
  concluido: "bg-status-done",
  descartado: "bg-border",
};
const NEAREST_TO_DONE = SITUATIONS.toReversed();

export const taskLink = (key: string) => `?aba=quadro&tarefa=${key}`;

function TaskRow({
  task,
  situation,
  epic,
}: {
  task: EpicDetail["tasks"][number];
  situation: Situation;
  epic: EpicDetail["epic"];
}) {
  const isChanged = useRecentlyChanged(task.key);
  const repos = [...new Set(task.targets.map(({ repo }) => repo))].join(", ");
  return (
    <li
      data-changed={isChanged || undefined}
      className={cx(
        "grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 md:grid-cols-[3.5rem_minmax(0,1fr)_6rem_3rem_12rem]",
        isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
      )}
    >
      <Key to={taskLink(task.key)}>{task.key}</Key>
      <span className="truncate" title={task.title}>
        {task.title}
      </span>
      <span className="hidden truncate text-text-muted md:block">{repos}</span>
      <span className="hidden text-right text-text-muted tabular-nums md:block">
        {task.criteria.filter(({ checked }) => checked).length}/{task.criteria.length}
        <span className="sr-only"> critérios</span>
      </span>
      <span className="justify-self-start">
        <SituationBadge situation={situation} epic={epic} />
      </span>
    </li>
  );
}

export function Progress({ detail, startsOpen }: { detail: EpicDetail; startsOpen: boolean }) {
  const tasks = detail.tasks.filter((task) => task.status !== "discarded");
  if (tasks.length === 0) return null;
  const place = situationIn(detail);
  const groups = NEAREST_TO_DONE.map((situation) => ({
    situation,
    tasks: tasks.filter((task) => place(task) === situation),
  })).filter((group) => group.tasks.length > 0);
  const finished = tasks.filter(({ status }) => status === "verified" || status === "done").length;
  return (
    <Block
      id="progresso"
      title="Progresso"
      summary={`Tarefas conferidas: ${finished} de ${tasks.length}`}
      startsOpen={startsOpen}
    >
      <div className="space-y-3 p-4">
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {groups.flatMap((group) =>
            group.tasks.map(({ key }) => (
              <span key={key} className={cx("grow", FILLS[group.situation])} />
            )),
          )}
        </div>
        <ul aria-label="Tarefas por situação" className="flex flex-wrap gap-x-5 gap-y-1">
          {groups.map(({ situation, tasks: { length } }) => (
            <li key={situation} data-situation={situation} className="flex items-center gap-1.5">
              <span aria-hidden className={cx("size-2 rounded-full", FILLS[situation])} />
              <span className="font-semibold tabular-nums">{length}</span>
              <span className="text-text-muted">{SITUATION_LABELS[situation]}</span>
            </li>
          ))}
        </ul>
      </div>
      <ul aria-label="Tarefas" className="divide-y divide-border border-t border-border">
        {tasks.map((task) => (
          <TaskRow key={task.key} task={task} situation={place(task)} epic={detail.epic} />
        ))}
      </ul>
    </Block>
  );
}
