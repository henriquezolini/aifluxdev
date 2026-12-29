import {
  type Action,
  type DocumentMeta,
  followOrder,
  GLOBAL_EPIC_KEY,
  nextStep,
  OVERVIEW_STEP,
  type Viewer,
} from "@flux/core";
import type { ApiRequest } from "./route.ts";

export const sessionOf = ({ scope }: ApiRequest): Viewer => ({
  sessionId: scope.actor?.kind === "sessao" ? scope.actor.sessionId : null,
});

export const nextOfDraft = ({ saveCommand }: { saveCommand: string }): string =>
  `edite o arquivo e grave: ${saveCommand}`;

export function readStep(ref: string, { type, taskKey }: DocumentMeta): string {
  return `flux doc ler ${ref} ${type}${taskKey === null ? "" : ` --tarefa ${taskKey}`}`;
}

export function nextOfReply(value: unknown, { param }: ApiRequest): string {
  const ref = param("l") || param("e");
  const { epic, pendency, request, pullRequest, nextActions } = (value ?? {}) as {
    epic?: { key: string };
    pendency?: { epicKey: string };
    request?: { epicKey: string };
    pullRequest?: { releaseKey: string | null; epicKey: string | null };
    nextActions?: Action[];
  };
  const place =
    epic?.key ??
    pendency?.epicKey ??
    request?.epicKey ??
    pullRequest?.releaseKey ??
    pullRequest?.epicKey ??
    ref;
  if (nextActions) return nextStep(nextActions, place || GLOBAL_EPIC_KEY);
  return place ? followOrder(place) : OVERVIEW_STEP;
}
