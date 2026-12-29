import type { Actor } from "./model/actor.ts";
import type { DeployStep } from "./model/deploy-step.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { Release } from "./model/release.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import { publicationOrder, sameGroup } from "./publication.ts";
import {
  cancelRelease,
  closeRelease,
  markReleaseStepDone,
  RELEASE_TRANSITIONS,
  type ReleaseCommandName,
  type ReleaseSnapshot,
  releaseStepsOf,
  removeFromRelease,
  startReleaseDeploy,
} from "./release-machine.ts";
import type { Result } from "./result.ts";
import { bugSituation, type Situation } from "./situation.ts";
import { firstUndone, type MarkableSteps, stepsOfKind } from "./step-rules.ts";

const YOU: Actor = { kind: "voce" };

export type ReleaseDecisionName = "iniciar-subida" | "encerrar" | "cancelar";
export type ReleaseDecision = {
  name: ReleaseDecisionName;
  label: string;
  blocked: string | null;
};
export type ReleaseBug = {
  key: string;
  checked: number;
  total: number;
  situation: Situation;
  removal: { blocked: string | null } | null;
};
export type GuidedStep = Pick<DeployStep, "kind" | "n"> & {
  repo: string;
  documentId: string | null;
  part: number;
  parts: number;
};
export type ReleaseView = {
  progress: ReleaseBug[];
  script: GuidedStep[];
  guides: DocumentMeta[];
  decisions: ReleaseDecision[];
  markable: MarkableSteps;
  blockedStep: string | null;
};

type Attempt = (snapshot: ReleaseSnapshot, now: Timestamp) => Result<unknown>;

const DECISIONS: Record<
  ReleaseDecisionName,
  { transition: ReleaseCommandName; label: string; attempt: Attempt }
> = {
  "iniciar-subida": {
    transition: "startReleaseDeploy",
    label: "Iniciar subida",
    attempt: (snapshot, now) => startReleaseDeploy(snapshot, {}, YOU, now),
  },
  encerrar: {
    transition: "closeRelease",
    label: "Encerrar lote",
    attempt: (snapshot, now) => closeRelease(snapshot, {}, YOU, now),
  },
  cancelar: {
    transition: "cancelRelease",
    label: "Cancelar lote",
    attempt: (snapshot, now) => cancelRelease(snapshot, {}, YOU, now),
  },
};

const isPlaced = ({ status }: Release, name: ReleaseCommandName): boolean =>
  RELEASE_TRANSITIONS[name].from === status;
const reasonOf = (tried: Result<unknown>): string | null => (tried.ok ? null : tried.message);

export function guideOf(
  bug: Task,
  bugs: readonly Task[],
  documents: readonly DocumentMeta[],
): DocumentMeta | null {
  const guides = documents.filter(
    ({ type, versions }) => type === "roteiro-deploy" && versions.length > 0,
  );
  const mates = bugs.filter((other) => sameGroup(bug, other)).map(({ key }) => key);
  return (
    guides.find(({ taskKey }) => taskKey === bug.key) ??
    guides.find(({ taskKey }) => taskKey !== null && mates.includes(taskKey)) ??
    null
  );
}

export function releaseView(
  snapshot: ReleaseSnapshot,
  documents: readonly DocumentMeta[],
  now: Timestamp,
): ReleaseView {
  const { release, tasks, pullRequests, steps } = snapshot;
  const found = release.taskKeys.flatMap((key) => tasks.find((task) => task.key === key) ?? []);
  const ordered = publicationOrder(found);
  const bugs = ordered.ok ? ordered.value : found;
  const guideByBug = new Map(bugs.map((bug) => [bug.key, guideOf(bug, bugs, documents)]));
  const guideOfStep = ({ taskKey }: DeployStep) => guideByBug.get(taskKey ?? "") ?? null;
  const markable = isPlaced(release, "markReleaseStepDone")
    ? firstUndone(steps)
    : { preparo: null, passo: null };
  return {
    progress: bugs.map((bug) => {
      const own = releaseStepsOf(bug, bugs, steps);
      return {
        key: bug.key,
        checked: own.filter(({ checkedAt }) => checkedAt !== null).length,
        total: own.length,
        situation: bugSituation(bug, tasks, pullRequests),
        removal: isPlaced(release, "removeFromRelease")
          ? { blocked: reasonOf(removeFromRelease(snapshot, { taskKeys: [bug.key] }, YOU, now)) }
          : null,
      };
    }),
    script: steps.map((step) => {
      const guide = guideOfStep(step);
      const mates = stepsOfKind(steps, step.kind).filter((other) => guideOfStep(other) === guide);
      return {
        kind: step.kind,
        n: step.n,
        repo: bugs.find(({ key }) => key === step.taskKey)?.targets[0]?.repo ?? "",
        documentId: guide?.id ?? null,
        part: mates.indexOf(step) + 1,
        parts: mates.length,
      };
    }),
    guides: [...new Set([...guideByBug.values()].filter((guide) => guide !== null))],
    decisions: Object.entries(DECISIONS)
      .filter(([, { transition }]) => isPlaced(release, transition))
      .map(([name, { label, attempt }]) => ({
        name: name as ReleaseDecisionName,
        label,
        blocked: reasonOf(attempt(snapshot, now)),
      })),
    markable,
    blockedStep:
      markable.passo === null
        ? null
        : reasonOf(markReleaseStepDone(snapshot, { n: markable.passo }, YOU, now)),
  };
}
