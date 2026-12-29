import {
  bugSituation,
  type DeployStep,
  type DocumentMeta,
  describeTurn,
  type Epic,
  PHASE_LABELS,
  PHASE_STATE_LABELS,
  PR_CHECKS_LABELS,
  PR_REVIEW_STATE_LABELS,
  PR_STATE_LABELS,
  type PullRequest,
  RELEASE_STATUS_LABELS,
  type Release,
  type RepoUsage,
  runningTasks,
  SITUATION_LABELS,
  situationIn,
  type Task,
} from "@flux/core";
import type { EpicDetail, EpicWithActions, ReleaseDetail, WithActions } from "../replies.ts";
import { oneLine } from "./output.ts";
import { criteriaCount, holderOf, joined, plural } from "./tasks.ts";

const phaseOf = (epic: Epic): string =>
  epic.kind === "global" ? "" : `${PHASE_LABELS[epic.phase]}, rodada ${epic.round}`;

const lowerFirst = (text: string): string =>
  /^\p{Lu}{2}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);

export const openEpics = (epics: readonly EpicWithActions[]): EpicWithActions[] =>
  epics.filter(
    (epic) => epic.closedAt === null && (epic.kind === "normal" || epic.nextActions.length > 0),
  );

export const epicLine = (epic: EpicWithActions): string =>
  joined(
    epic.key,
    oneLine(epic.title, 80),
    phaseOf(epic),
    `vez: ${oneLine(describeTurn(epic.nextActions), 160)}`,
  );

const heldLine = (task: Task): string => `- ${progressOf(task)}, ${holderOf(task)}`;

const progressOf = (task: Task): string =>
  `${task.key}, ${oneLine(task.title, 80)}, ${criteriaCount(task)}`;

export function epicPage(detail: EpicDetail, sessionId: string | null): string[] {
  const { epic, tasks, pendencies, nextActions } = detail;
  const place = situationIn(detail);
  const labels = tasks.map((task) => SITUATION_LABELS[place(task)]);
  const counts = Object.values(SITUATION_LABELS).flatMap((label) => {
    const count = labels.filter((own) => own === label).length;
    return count > 0 ? [`${count} ${lowerFirst(label)}`] : [];
  });
  const open = pendencies.filter(({ status }) => status === "aberta");
  const own = runningTasks(sessionId, tasks);
  const others = tasks.filter((task) => task.status === "doing" && !own.includes(task));
  return [
    joined(epic.key, oneLine(epic.title)),
    ...(epic.kind === "global"
      ? []
      : [
          `Fase: ${PHASE_LABELS[epic.phase]} (${PHASE_STATE_LABELS[epic.phaseState].toLowerCase()}), rodada ${epic.round}`,
        ]),
    `Vez: ${describeTurn(nextActions)}`,
    `Tarefas: ${counts.join(", ") || "nenhuma"}`,
    `Pendências abertas: ${open.map(({ key, title }) => `${key} (${oneLine(title, 80)})`).join("; ") || "nenhuma"}`,
    ...(own.length > 1 || own.some(({ agent }) => agent !== null)
      ? ["Tarefas desta conversa e dos agentes dela:", ...own.map(heldLine)]
      : [`Tarefa desta conversa: ${own.map(progressOf).join("") || "nenhuma"}`]),
    ...(others.length > 0 ? ["Em andamento em outra conversa:", ...others.map(heldLine)] : []),
  ];
}

export function documentLine({ type, title, versions, taskKey, round, extension }: DocumentMeta) {
  return joined(
    type,
    oneLine(title, 100),
    `versão ${versions.at(-1)?.n ?? 0}`,
    type === "conferencia" && `rodada ${round}`,
    extension !== "md" && `.${extension}`,
    taskKey,
  );
}

export function pullRequestState(pr: PullRequest): string {
  return [
    `PR ${pr.number === null ? "" : `#${pr.number} `}${PR_STATE_LABELS[pr.state].toLowerCase()}`,
    ...(pr.checks === "desconhecido"
      ? []
      : [`verificações: ${PR_CHECKS_LABELS[pr.checks].toLowerCase()}`]),
    ...(pr.reviewState === "desconhecido"
      ? []
      : [`revisão: ${PR_REVIEW_STATE_LABELS[pr.reviewState].toLowerCase()}`]),
    ...(pr.hasConflict ? ["com conflito"] : []),
  ].join(", ");
}

export function repoLine({ repo, branches, pr, verifiedInGit }: RepoUsage): string {
  const names = branches.map(({ branch, commits, ahead, behind }) => {
    const distance = ahead === null ? "" : `, ${ahead} à frente e ${behind} atrás`;
    return `${branch}, ${plural(commits.length, "commit", "commits")}${distance}`;
  });
  return joined(
    repo,
    names.join("; "),
    pr ? `${pullRequestState(pr)}, id ${pr.id}` : "sem PR",
    !verifiedInGit && "não conferido no git",
  );
}

export function stepLine({ kind, n, title, doneAt, checkedAt, taskKey }: DeployStep): string {
  const state = checkedAt ? "conferido" : doneAt ? "feito" : "a fazer";
  return joined(`${kind} ${n}`, state, oneLine(title, 100), taskKey);
}

export function releaseLine(release: WithActions<Release>): string {
  return joined(
    release.key,
    oneLine(release.title, 80),
    RELEASE_STATUS_LABELS[release.status],
    release.taskKeys.join(", "),
    `vez: ${oneLine(describeTurn(release.nextActions), 120)}`,
  );
}

export function releasePage(detail: ReleaseDetail): string[] {
  const { release, bugs, pullRequests, steps, missing, nextActions } = detail;
  const falta = missing.map(({ what }) => what).join("; ");
  return [
    joined(
      release.key,
      oneLine(release.title),
      RELEASE_STATUS_LABELS[release.status],
      `vez: ${describeTurn(nextActions)}`,
    ),
    ...(release.status === "publicar" ? [`Falta para entregar: ${falta || "nada"}`] : []),
    ...bugs.map((bug) => {
      const own = pullRequests.filter(({ taskKeys }) => taskKeys.includes(bug.key));
      return joined(
        bug.key,
        SITUATION_LABELS[bugSituation(bug, bugs, pullRequests)],
        oneLine(bug.title, 80),
        own.map((pr) => `${pr.repo}: ${pullRequestState(pr)}`).join("; ") || "sem PR",
      );
    }),
    ...(steps.length === 0 ? ["Passos: nenhum definido"] : steps.map(stepLine)),
  ];
}
