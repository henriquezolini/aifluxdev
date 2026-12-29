import { BUG_CATEGORY_LABELS, type Bug, TASK_TYPE_LABELS, type TaskSummary } from "@flux/core";

export const typeLabel = (task: TaskSummary): string =>
  task.type === "bug" ? BUG_CATEGORY_LABELS[task.category] : TASK_TYPE_LABELS[task.type];

export function onMainText({ reproduced, origin }: Pick<Bug, "reproduced" | "origin">): string {
  if (reproduced === "so_codigo") return "Só visto no código";
  if (reproduced === "nao_conferido") return "Não conferido";
  return origin === "global" ? "Sim" : "Não, só com o código do épico";
}
