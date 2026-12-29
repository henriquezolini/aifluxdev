import { type Epic, PHASE_LABELS, PHASE_STATE_LABELS } from "@flux/core";
import type { Flux } from "../flux.ts";
import type { Answer } from "../render/output.ts";
import type { EpicReply } from "../replies.ts";

const placeOf = ({ phase, phaseState, round }: Epic): string =>
  `${PHASE_LABELS[phase]} (${PHASE_STATE_LABELS[phaseState].toLowerCase()}), rodada ${round}`;

export async function phaseReply(
  flux: Flux,
  epicKey: string,
  action: "entregar" | "voltar-para-execucao" | "veredito",
  body: unknown,
  said = "",
): Promise<Answer> {
  const { data, next } = await flux.api.write<EpicReply>(`/epicos/${epicKey}/fase/${action}`, body);
  const { changed, epic } = data;
  const state = changed ? "agora está em" : "já estava assim:";
  return { data, next, lines: [`${said}${epic.key} ${state} ${placeOf(epic)}.`] };
}
