import {
  type Company,
  PR_STATE_LABELS,
  type PullRequest,
  RELEASE_STATUS_LABELS,
  validatePullRequestDescription,
} from "@flux/core";
import {
  type Command,
  EPIC,
  flag,
  keyOption,
  matching,
  NUMBER,
  oneOf,
  PLACE,
  RELEASE,
  required,
  TASK,
  TEXT,
  text,
} from "../args.ts";
import type { Flux } from "../flux.ts";
import { pullRequestState, stepLine } from "../render/epics.ts";
import { joined, plural } from "../render/tasks.ts";
import type {
  EpicDetail,
  PullRequestReply,
  ReleaseReply,
  StepsReply,
  SyncReply,
} from "../replies.ts";
import { accept } from "../stop.ts";
import { placePath } from "./places.ts";

async function companyOf(flux: Flux, epicKey?: string): Promise<Company> {
  const id =
    epicKey === undefined
      ? await flux.api.companyId()
      : (await flux.api.read<EpicDetail>(`/epicos/${epicKey}`)).data.epic.companyId;
  return (await flux.api.get<Company>(`/empresas/${id}`)).data;
}

const describe = (pr: PullRequest): string =>
  joined(`${pr.repo}, ${pr.branch}`, pullRequestState(pr), `id ${pr.id}`, pr.url);

export const publishCommands: readonly Command[] = [
  {
    name: "pr padrao",
    args: [{ ...EPIC, optional: true }],
    run: async (flux, input) => {
      const epic = input.find("epico");
      const { id } = await companyOf(flux, epic);
      const { data, next } = await flux.api.get<{ text: string }>(
        `/empresas/${id}/padrao-de-pr`,
        epic === undefined ? {} : { epico: epic },
      );
      return { data, next, lines: data.text.split("\n"), anyLength: true };
    },
  },
  {
    name: "pr conferir",
    options: { arquivo: required },
    run: async (flux, input) => {
      const description = flux.readText(input.get("arquivo"));
      accept(validatePullRequestDescription(description, await companyOf(flux)));
      return {
        data: { ok: true },
        lines: ["A descrição está no padrão da empresa. Nada foi gravado."],
        next: "abra o PR no GitHub e registre: flux ajuda pr registrar",
      };
    },
  },
  {
    name: "pr registrar",
    args: [PLACE],
    options: {
      repo: required,
      url: required,
      branch: required,
      titulo: required,
      arquivo: required,
      ordem: matching(/^\d{1,4}$/, "um número"),
      exige: text,
      tarefa: keyOption(TASK),
      existente: flag,
    },
    run: async (flux, input) => {
      const [order, requires, task] = ["ordem", "exige", "tarefa"].map((name) => input.find(name));
      const { data, next } = await flux.api.write<PullRequestReply>(
        `${placePath(input.get("lugar"))}/prs`,
        {
          repo: input.get("repo"),
          url: input.get("url"),
          branch: input.get("branch"),
          title: input.get("titulo"),
          description: flux.readText(input.get("arquivo")),
          existing: input.has("existente"),
          ...(order === undefined ? {} : { order: Number(order) }),
          ...(requires === undefined ? {} : { requires }),
          ...(task === undefined ? {} : { taskKeys: [task] }),
        },
      );
      const head = data.changed ? "PR registrado:" : "O registro já estava assim:";
      return { data, next, lines: [head, describe(data.pullRequest)] };
    },
  },
  {
    name: "pr atualizar",
    args: [{ name: "id", label: "o id do PR, que aparece em flux repos", pattern: /^[\w-]+$/ }],
    options: { estado: oneOf(Object.keys(PR_STATE_LABELS)) },
    run: async (flux, input) => {
      const path = `/prs/${input.get("id")}`;
      const state = input.find("estado");
      if (state !== undefined) {
        const { data, next } = await flux.api.write<PullRequestReply>(path, { state }, "PATCH");
        const head = data.changed ? "Estado gravado:" : "O PR já estava assim:";
        return { data, next, lines: [head, describe(data.pullRequest)] };
      }
      const { data, next } = await flux.api.write<SyncReply>(`${path}/sincronizar`);
      const head = data.read
        ? "Lido do GitHub:"
        : "Não foi lido do GitHub: o gh não respondeu, ou não tem acesso. O que estava guardado:";
      return { data, next, lines: [head, describe(data.pullRequest)] };
    },
  },
  {
    name: "subida definir",
    args: [PLACE],
    options: { arquivo: required },
    run: async (flux, input) => {
      const place = input.get("lugar");
      const file = place.startsWith("L-") ? "passosDoLote" : "passos";
      const { data, next } = await flux.api.write<StepsReply>(
        `${placePath(place)}/passos`,
        flux.inputFile(file, input),
        "PUT",
      );
      const count = plural(data.steps.length, "item", "itens");
      const head = data.changed
        ? `Subida de ${place} definida, com ${count}:`
        : `A subida de ${place} já estava assim, com ${count}:`;
      return { data, next, lines: [head, ...data.steps.map(stepLine)] };
    },
  },
  {
    name: "subida conferir",
    args: [PLACE, NUMBER, TEXT],
    run: async (flux, input) => {
      const place = input.get("lugar");
      const n = input.get("n");
      const { data, next } = await flux.api.write<StepsReply>(
        `${placePath(place)}/passos/${n}/conferir`,
        { evidence: flux.text(input) },
      );
      const steps = data.steps.filter(({ kind }) => kind === "passo");
      const checked = steps.filter(({ checkedAt }) => checkedAt !== null).length;
      const state = data.changed ? "conferido" : "já estava assim: conferido";
      return {
        data,
        next,
        lines: [`${place}: passo ${n} ${state}. ${checked} de ${steps.length} conferidos.`],
      };
    },
  },
  {
    name: "lote entregar",
    args: [RELEASE, TEXT],
    run: async (flux, input) => {
      const { data, next } = await flux.api.write<ReleaseReply>(
        `/lotes/${input.get("lote")}/entregar`,
        { note: flux.text(input) },
      );
      const { changed, release } = data;
      const state = changed ? "agora está em" : "já estava assim:";
      return {
        data,
        next,
        lines: [`${release.key} ${state} ${RELEASE_STATUS_LABELS[release.status]}.`],
      };
    },
  },
];
