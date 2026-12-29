import type { z } from "zod";
import type { TaskCard } from "./board.ts";
import { isQueued, isWaiting } from "./bug-rules.ts";
import { type BugSort, bugQuerySchema } from "./commands.ts";
import { BUG_CATEGORIES, type BugCategory } from "./model/bug.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import { CRITICALITIES, type Criticality, type TaskSummary } from "./model/task.ts";
import { hasDeployGuide, pullRequestsOf } from "./publication.ts";
import { ok, type Result, refuse } from "./result.ts";
import { bugSituation, ENDED_SITUATIONS, SITUATIONS, type Situation } from "./situation.ts";

export type BugPublication = {
  situation: Situation;
  pullRequests: Pick<PullRequest, "id" | "repo" | "number" | "url" | "state">[];
  release: Pick<Release, "key" | "status"> | null;
  lacksGuide: boolean;
};
export type BugCard = Extract<TaskCard, { type: "bug" }> & BugPublication;
export type BugQuery = z.input<typeof bugQuerySchema>;
export type BugFilter = Omit<z.output<typeof bugQuerySchema>, "q" | "ordem" | "limite" | "cursor">;
export type BugPage = { bugs: BugCard[]; total: number; next: string | null };

export const isOpenRelease = ({ status }: Pick<Release, "status">): boolean =>
  status !== "encerrado";

export function lacksDeployGuide(
  bug: TaskSummary,
  tasks: readonly TaskSummary[],
  documents: readonly DocumentMeta[],
): boolean {
  const isWorking = bug.status === "doing" || bug.status === "blocked";
  return (
    isWorking &&
    bug.type === "bug" &&
    bug.origin === "global" &&
    !hasDeployGuide(bug, tasks, documents)
  );
}

export function releaseOf<T extends Pick<Release, "status" | "taskKeys">>(
  taskKey: string,
  releases: readonly T[],
): T | null {
  const own = releases.filter(({ taskKeys }) => taskKeys.includes(taskKey));
  return own.find(isOpenRelease) ?? own.at(-1) ?? null;
}

export type BugScene = {
  tasks: readonly TaskSummary[];
  pullRequests: readonly PullRequest[];
  documents: readonly DocumentMeta[];
  releases: readonly Release[];
};

export function bugPublication(bug: TaskSummary, scene: BugScene): BugPublication {
  const release = releaseOf(bug.key, scene.releases);
  return {
    situation: bugSituation(bug, scene.tasks, scene.pullRequests),
    pullRequests: pullRequestsOf(bug, scene.tasks, scene.pullRequests).map(
      ({ id, repo, number, url, state }) => ({ id, repo, number, url, state }),
    ),
    release: release && { key: release.key, status: release.status },
    lacksGuide: lacksDeployGuide(bug, scene.tasks, scene.documents),
  };
}

export const bugCard = (card: Extract<TaskCard, { type: "bug" }>, scene: BugScene): BugCard => ({
  ...card,
  ...bugPublication(card, scene),
});

export const isEndedBug = ({ situation }: Pick<BugCard, "situation">): boolean =>
  ENDED_SITUATIONS.includes(situation);

export const isUnproven = ({ reproduced }: Pick<BugCard, "reproduced">): boolean =>
  reproduced !== "sim";

const accepts = <T>(wanted: readonly T[] | undefined, value: T): boolean =>
  wanted === undefined || wanted.includes(value);
const agrees = (wanted: boolean | undefined, value: boolean): boolean =>
  wanted === undefined || wanted === value;

export function matchesBugFilter(bug: BugCard, filter: BugFilter): boolean {
  const { situacao, criticidade, categoria, comprovacao, repo, achadoEm } = filter;
  return (
    (situacao === undefined ? !isEndedBug(bug) : situacao.includes(bug.situation)) &&
    accepts(criticidade, bug.criticality) &&
    accepts(categoria, bug.category) &&
    (comprovacao === undefined || (comprovacao === "a_confirmar") === isUnproven(bug)) &&
    (repo === undefined || bug.targets.some((target) => target.repo === repo)) &&
    agrees(filter.fila, isQueued(bug)) &&
    agrees(filter.espera, isWaiting(bug)) &&
    agrees(filter.lote, bug.release !== null && isOpenRelease(bug.release)) &&
    (achadoEm === undefined || bug.foundInEpicKey === achadoEm)
  );
}

type Compare = (a: BugCard, b: BugCard) => number;

const byText = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });
const byKey: Compare = (a, b) => a.key.localeCompare(b.key, "en", { numeric: true });
const rankOf =
  <T>(order: readonly T[], pick: (bug: BugCard) => T): Compare =>
  (a, b) =>
    order.indexOf(pick(a)) - order.indexOf(pick(b));

const SORTS: Record<BugSort, Compare> = {
  chave: byKey,
  titulo: (a, b) => byText(a.title, b.title),
  criticidade: rankOf(CRITICALITIES, ({ criticality }) => criticality),
  prioridade: (a, b) => (a.priority ?? 5) - (b.priority ?? 5),
  repositorio: (a, b) =>
    Number(a.targets.length === 0) - Number(b.targets.length === 0) ||
    byText(a.targets[0]?.repo ?? "", b.targets[0]?.repo ?? ""),
  situacao: rankOf(SITUATIONS, ({ situation }) => situation),
};

const byDefault: Compare = (a, b) =>
  Number(isQueued(b)) - Number(isQueued(a)) ||
  SORTS.criticidade(a, b) ||
  SORTS.prioridade(a, b) ||
  byKey(a, b);

export type BugOrder = { by: BugSort; descending: boolean };

export function compareBugs(order: BugOrder | undefined): Compare {
  if (!order) return byDefault;
  const compare = SORTS[order.by];
  const direction = order.descending ? -1 : 1;
  return (a, b) => direction * compare(a, b) || byDefault(a, b);
}

export function bugPage(
  bugs: readonly BugCard[],
  { ordem, cursor, limite, ...filter }: Omit<z.output<typeof bugQuerySchema>, "q">,
  found: ReadonlySet<string> | null = null,
): Result<BugPage> {
  const compare = compareBugs(ordem);
  const listed = bugs
    .filter(({ key }) => found === null || found.has(key))
    .filter((bug) => matchesBugFilter(bug, filter))
    .sort(compare);
  const last = bugs.find(({ key }) => key === cursor);
  if (cursor !== undefined && !last) {
    return refuse(
      "dados_invalidos",
      `A página depois de ${cursor} não existe: ${cursor} não está em Bugs globais.`,
      "comece do início: flux bug listar",
    );
  }
  const rest = last ? listed.filter((bug) => compare(bug, last) > 0) : listed;
  const page = rest.slice(0, limite);
  return ok({
    bugs: page,
    total: listed.length,
    next: rest.length > page.length ? (page.at(-1)?.key ?? null) : null,
  });
}

const UNFIXED = "a_fazer,em_andamento,bloqueado";

export const BUG_NUMBERS = {
  abertos: { label: ["aberto", "abertos"], filter: {} },
  critica: { label: ["crítica", "críticas"], filter: { criticidade: "critica" } },
  alta: { label: ["alta", "altas"], filter: { criticidade: "alta" } },
  media: { label: ["média", "médias"], filter: { criticidade: "media" } },
  baixa: { label: ["baixa", "baixas"], filter: { criticidade: "baixa" } },
  segurancaSemCorrecao: {
    label: ["falha de segurança grave sem correção", "falhas de segurança graves sem correção"],
    filter: { situacao: UNFIXED, criticidade: "critica,alta", categoria: "seguranca" },
  },
  semReproducao: {
    label: ["a corrigir sem reprodução", "a corrigir sem reprodução"],
    filter: { situacao: UNFIXED, comprovacao: "a_confirmar" },
  },
  conferidos: {
    label: ["conferido", "conferidos"],
    filter: { situacao: "conferido" },
  },
  prontos: {
    label: ["pronto para publicar", "prontos para publicar"],
    filter: { situacao: "pronto_para_pr,pr_aberto,aguardando_deploy", lote: "0" },
  },
} as const satisfies Record<
  string,
  { label: readonly [one: string, many: string]; filter: BugQuery }
>;

export type BugNumber = keyof typeof BUG_NUMBERS;
export const BUG_NUMBER_NAMES = Object.keys(BUG_NUMBERS) as BugNumber[];

export type BugSummary = {
  numbers: Record<BugNumber, number>;
  criticality: Record<Criticality, number>;
  category: Record<BugCategory, number>;
  situation: Record<Situation, number>;
  repositories: { repo: string; bugs: number }[];
};

export function bugSummary(bugs: readonly BugCard[]): BugSummary {
  const count = (query: BugQuery): number => {
    const filter = bugQuerySchema.parse(query);
    return bugs.filter((bug) => matchesBugFilter(bug, filter)).length;
  };
  const each = <T extends string>(values: readonly T[], queryOf: (value: T) => BugQuery) =>
    Object.fromEntries(values.map((value) => [value, count(queryOf(value))])) as Record<T, number>;
  const repos = new Set(bugs.flatMap(({ targets }) => targets.map(({ repo }) => repo)));
  return {
    numbers: each(BUG_NUMBER_NAMES, (name) => BUG_NUMBERS[name].filter),
    criticality: each(CRITICALITIES, (criticidade) => ({ criticidade })),
    category: each(BUG_CATEGORIES, (categoria) => ({ categoria })),
    situation: each(SITUATIONS, (situacao) => ({ situacao })),
    repositories: [...repos]
      .sort(byText)
      .map((repo) => ({ repo, bugs: count({ repo }) }))
      .filter((item) => item.bugs > 0),
  };
}
