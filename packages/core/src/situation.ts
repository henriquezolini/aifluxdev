import { SITUATION_LABELS } from "./labels.ts";
import type { Epic } from "./model/epic.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { TaskStatus, TaskSummary } from "./model/task.ts";
import {
  type EpicPublicationScene,
  epicPublicationOf,
  type Publication,
  publicationOf,
} from "./publication.ts";

export const SITUATIONS = [
  "a_fazer",
  "em_andamento",
  "bloqueado",
  "em_conferencia",
  "conferido",
  "pronto_para_pr",
  "pr_aberto",
  "aguardando_deploy",
  "concluido",
  "descartado",
] as const;
export type Situation = (typeof SITUATIONS)[number];

const BY_STATUS: Record<Exclude<TaskStatus, "done">, Situation> = {
  todo: "a_fazer",
  doing: "em_andamento",
  blocked: "bloqueado",
  review: "em_conferencia",
  verified: "conferido",
  discarded: "descartado",
};
const BY_PUBLICATION: Record<Publication, Situation> = {
  sem_pr: "pronto_para_pr",
  pr_aberto: "pr_aberto",
  mergeado: "aguardando_deploy",
  em_producao: "concluido",
};

export const situationOf = (status: TaskStatus, publication: Publication): Situation =>
  status === "done" ? BY_PUBLICATION[publication] : BY_STATUS[status];

export const bugSituation = (
  bug: TaskSummary,
  tasks: readonly TaskSummary[],
  pullRequests: readonly PullRequest[],
): Situation => situationOf(bug.status, publicationOf(bug, tasks, pullRequests));

export type SituationScene = EpicPublicationScene & { epic: Pick<Epic, "kind"> };

export function situationIn(scene: SituationScene): (task: TaskSummary) => Situation {
  const { epic, tasks, pullRequests } = scene;
  if (epic.kind === "global") return (task) => bugSituation(task, tasks, pullRequests);
  const publication = epicPublicationOf(scene);
  return ({ status }) => situationOf(status, publication);
}

export const taskSituation = (task: TaskSummary, scene: SituationScene): Situation =>
  situationIn(scene)(task);

export const ENDED_SITUATIONS: readonly Situation[] = ["concluido", "descartado"];
export const OPEN_SITUATIONS: readonly Situation[] = SITUATIONS.filter(
  (situation) => !ENDED_SITUATIONS.includes(situation),
);

const PUBLICATION_SITUATIONS: readonly Situation[] = [
  "pronto_para_pr",
  "pr_aberto",
  "aguardando_deploy",
];

export function boardSituations({ kind, track }: Pick<Epic, "kind" | "track">): Situation[] {
  if (kind === "global") return [...SITUATIONS];
  return SITUATIONS.filter(
    (situation) =>
      situation !== "descartado" &&
      (track === "completa" || !PUBLICATION_SITUATIONS.includes(situation)),
  );
}

export function stateLabel({
  status,
  situation,
}: {
  status: TaskStatus;
  situation?: Situation;
}): string {
  if (situation) return SITUATION_LABELS[situation];
  return status === "done" ? "Aprovado" : SITUATION_LABELS[BY_STATUS[status]];
}

export function approvalEffect(scene: SituationScene): string {
  const { track } = scene.epic;
  const label = SITUATION_LABELS[situationOf("done", epicPublicationOf(scene))];
  const next = track === "simples" ? "é encerrado" : "segue para Publicar";
  return `Aprovar não sobe nada: as tarefas vão para ${label} e o épico ${next}.`;
}
